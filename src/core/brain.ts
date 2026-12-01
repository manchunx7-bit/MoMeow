import type {
  Activity,
  Expression,
  HitZone,
  LineKey,
  PetDefinition,
  PetRenderer,
  PetState,
  PetVoice,
  PlayOptions,
  SoundKey,
  Vec2,
} from '../pets/types';
import type { CaretPoint, OverlayMode, OverlayState, WinInfo } from '../platform';
import type { Bubble } from './bubble';
import type { Fx } from './fx';
import { chance, clamp, damp, pick, rand, weightedPick } from './math';
import { CHEW_SPEED, GROOM_SPEED } from './rhythm';
import { GROUND_Y, PET_X } from './stage';
import type { KnockReason, World } from './world';

export interface FrameInput {
  /** 光标在画布坐标系中的位置（可以在窗口外） */
  cursor: Vec2;
  cursorKnown: boolean;
  /** 本帧最后一次按键的插入位置，逻辑屏幕坐标。 */
  caret: CaretPoint | null;
  /** 光标移动速度（逻辑像素/秒，已平滑） */
  cursorSpeed: number;
  /** 光标静止了多少秒 */
  cursorIdle: number;
  /** 距整台电脑的上一次键鼠输入多少秒，与动画帧率无关。 */
  userIdle: number;
  /** 本帧新按下的键数（不含修饰键） */
  keys: number;
  /** 其中回车 / 退格 / 空格各几次 */
  enter: number;
  back: number;
  space: number;
  /** 光标下是宠物的哪个部位 */
  hover: HitZone | null;
}

export interface Needs {
  /** 精力：清醒时下降，睡觉恢复 */
  energy: number;
  /** 乐趣：无聊时下降，玩耍恢复 */
  fun: number;
  /** 亲密：被撸、喂食上升 */
  affection: number;
}

export interface Settings {
  roam: boolean;
  muteChat: boolean;
  /** 音效总开关 */
  sound: boolean;
  /** 主音量 0~1 */
  volume: number;
  /** 说话时发出"喵语" */
  babble: boolean;
  /** 允许跳上应用窗口 */
  perch: boolean;
  /** 工作时保持安静：你在用电脑时不乱跑、不闲聊 */
  quiet: boolean;
  /** 你停手多少秒后它才开始自由活动 */
  idleBeforeRoam: number;
  /** 桌宠大小（相对原画的倍数）。缺省时由系统按屏幕大小自动决定；大脑本身不使用它。 */
  size?: number;
}

type NuzzlePhase = 'approach' | 'rub' | 'pass' | 'turn' | 'return' | 'rubAgain';
interface NuzzleVisit {
  spot: Vec2; // 屏幕坐标。猫挪动窗口时，停着的光标仍在同一个点。
  side: 1 | -1;
  phase: NuzzlePhase;
  t: number;
  firstStop: number;
}

/** 小鱼干的重力（逻辑像素/秒²） */
const FISH_G = 1700;
/** 激光笔模式最长持续时间：玩够了就累了 */
const LASER_MAX = 90;
/** 专注多久提醒休息（番茄钟） */
const FOCUS_BREAK = 25 * 60;

const WORK_GESTURES = ['earTwitch', 'slowBlink', 'tailFlick', 'headTilt'] as const;
const WORK_WALK_MIN_GAP = 135;
const WORK_WALK_MAX_GAP = 210;
const WORK_WALK_MIN_ROOM = 64;
interface WorkStroll {
  hwnd: number;
  dir: 1 | -1;
  distance: number;
  seconds: number;
}

interface FishToss {
  /** held：挂在光标上；flying：飞行中；landed：掉在地上 */
  phase: 'held' | 'flying' | 'landed';
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  t: number;
  /** 拿在手里时光标的峰值速度（用来判断"甩出去"） */
  peak: { vx: number; vy: number; speed: number; at: number };
  bounced: boolean;
  /** 落在猫正站着的窗口顶上 */
  onLedge: boolean;
  missLine: boolean;
}

/** 不允许被"自主决策"打断的行为 */
const LOCKED: ReadonlySet<Activity> = new Set(['dragged', 'falling', 'pounce', 'eat', 'prepLeap', 'leap']);

/** 探头时宠物中心越出屏幕边缘的距离：完全躲起来 / 探出半个脑袋 */
const PEEK_HIDE = 120;
const PEEK_OUT = 38;

interface LeapPlan {
  /** 落点（屏幕 x） */
  x: number;
  /** 跳上去的窗口；null = 跳到任务栏 */
  target: WinInfo | null;
  groundMon?: number;
  /** 从任务栏走访打字窗口，抵达后安静地走一小段。 */
  workBoarding?: boolean;
  /** 起跳时说的话 */
  line?: LineKey;
}

/**
 * 通用行为大脑：需求驱动 + 性格加权的状态机。
 * 它只决定"做什么、什么表情、看哪里"，具体怎么动由各 IP 的渲染器演绎。
 */
export class Brain {
  readonly state: PetState = {
    time: 0,
    activity: 'idle',
    activityTime: 0,
    expression: 'neutral',
    facing: -1,
    lookAt: null,
    workGaze: null,
    moveSpeed: 0,
    airborne: 0,
    dragVelocity: { x: 0, y: 0 },
    purring: false,
    blush: 0,
    nuzzle: null,
    ledge: false,
    windowSlip: null,
    peek: 0,
    skid: 0,
    spin: false,
    doze: 0,
  };
  needs: Needs = { energy: 85, fun: 70, affection: 60 };

  private duration = 5;
  private exprOverride: { expr: Expression; until: number } | null = null;
  private blushTarget = 0;
  private nextMicro = 2;
  private nextWorkGesture = rand(4, 8);
  private lastWorkGestureAt = -Infinity;
  private lastWorkGlanceAt = -Infinity;
  private workCaret: CaretPoint | null = null;
  private lastPointerMoveAt = -Infinity;
  private manualSleep = false;
  private lastWorkGesture: typeof WORK_GESTURES[number] | null = null;
  private typingWindow: { hwnd: number; readyAt: number } | null = null;
  private nextWorkWalkAt = 0;
  private workStroll: WorkStroll | null = null;
  private knocked: { reason: KnockReason; quiet: boolean } | null = null;
  private nextChatter = 25;
  private lastLine = '';
  private lastSpeakAt = -99;

  private walkTarget = 0;
  /** 散步途中停下张望的剩余时间 */
  private walkPause = 0;
  private nextWalkPause = 5;
  private walkPauseLook: { x: number; y: number } | null = null;
  private seeking = false;
  private visit: NuzzleVisit | null = null;
  private lastNuzzleSpot: Vec2 | null = null;
  private nextNuzzle = 0;
  private pokeTimes: number[] = [];
  private strokeAcc = 0;
  private lastCursor: Vec2 | null = null;
  private typingRate = 0;
  private startleCooldown = 0;
  /** 菜单等主动命令触发的行为，不受"工作时安静"限制 */
  private commanded = false;

  // —— 玩耍：激光笔 / 扔小鱼干 ——
  private fish: FishToss | null = null;
  private laser = { on: false, t: 0, still: 0, spin: 0, spinFlip: 0, spinAcc: 0, lastAng: 0, jumpCd: 0, pounceCd: 2, leapCd: 0, nextLine: 6 };
  /** 冲刺状态：速度、是否在急刹 */
  private run = { v: 0, skidding: false, dustT: 0, stepT: 0 };
  /** 窗口内的原地起跳（接鱼、扑高处的红点） */
  private hop: { t: number; dur: number; h: number } | null = null;
  private laserPounce = false;
  /** 接住了鱼：等落地后再吃，奖励翻倍 */
  private pendingEat = false;
  private doubleJoy = false;
  private cursorScreen = { x: -9999, y: -9999 };
  private cursorVel = { x: 0, y: 0 };

  // —— 打字陪伴 ——
  private lastKeyAt = -99;
  /** 最近一段时间敲了多少键（30 秒衰减） */
  private sessionKeys = 0;
  private backTimes: number[] = [];
  private lastStampAt = -99;
  private stampAt = -1;
  private facepawCd = 0;
  private concernShown = false;
  private fireflyKeys = 0;
  private swatCd = 0;
  private pendingPop: { f: import('./fx').Firefly; t: number } | null = null;
  /** 连续专注的时长（番茄钟） */
  private focusT = 0;
  private wanderLook: Vec2 | null = null;
  private nextWanderLook = 0;
  private pounce = { from: 0, to: 0, dur: 0.55, height: 70 };
  private wakeChain: Activity[] = [];
  private nextZ = 0;
  private nextHeart = 0;
  private biteTimer = 0;
  private distanceToStep = 0;
  private nextLick = 0;

  // —— 桌面环境 ——
  private leapPlan: LeapPlan | null = null;
  /** 散步到目的地之后接着做什么 */
  private afterWalk: 'leap' | 'peek' | null = null;
  /** 指定散步目的地（否则随机） */
  private presetWalk: number | null = null;
  private peekSide: 1 | -1 = 1;
  private peekPhase: 'out' | 'hidden' | 'in' | 'watch' | 'retreat' = 'out';
  private peekT = 0;
  private peekRounds = 0;
  private booJump = false;
  /** 刚启动 / 刚下来时先别急着跳窗口 */
  private perchCooldown = 10;
  /** 站着的窗口不再是前台窗口的时长 */
  private awayT = 0;
  private input: FrameInput = { cursor: { x: -999, y: -999 }, cursorKnown: false, caret: null, cursorSpeed: 0, cursorIdle: 99, userIdle: 0, keys: 0, enter: 0, back: 0, space: 0, hover: null };

  constructor(
    private pet: PetDefinition,
    private renderer: PetRenderer,
    private world: World,
    private fx: Fx,
    private bubble: Bubble,
    private voice: PetVoice,
    public settings: Settings,
  ) {
    world.onLand = (impact, surface) => this.onLand(impact, surface.kind === 'ledge');
    world.onKnocked = (reason) => this.onKnocked(reason);
    world.onMonitorChange = () => {
      if (this.state.activity !== 'dragged' && chance(0.6)) this.say('newScreen');
    };
  }

  // ───────────────────────────── 对外事件 ─────────────────────────────

  greet() {
    const h = new Date().getHours();
    const key: LineKey = h < 5 ? 'greetNight' : h < 11 ? 'greetMorning' : h < 17 ? 'greetNoon' : h < 22 ? 'greetEvening' : 'greetNight';
    this.renderer.trigger('meow');
    this.sfx('greet');
    this.say(key, true);
  }

  poke(zone: HitZone) {
    const s = this.state;
    const p = this.personality;
    if (s.activity === 'nuzzle') {
      this.go('idle');
      this.flashExpr('smug', 1.4);
      this.blushTarget = 0.58;
      this.renderer.trigger('earTwitch');
      this.sfx('question');
      this.say('nuzzlePoke', true);
      return;
    }
    if (s.activity === 'sleep' || s.activity === 'loaf') {
      if (s.activity === 'sleep') {
        this.say('wakeGrumpy', true);
        this.sfx('annoyed');
        this.flashExpr('angry', 1.4);
        this.fx.emit('anger', this.renderer.anchors.headTop.x + 30, this.renderer.anchors.headTop.y + 10);
      }
      this.go('idle');
      this.renderer.trigger('shake');
      this.sfx('jingle');
      return;
    }
    if (LOCKED.has(s.activity)) return;
    if (s.activity === 'peek') {
      if (this.peekPhase === 'watch' || this.peekPhase === 'in') this.peekBoo();
      return;
    }

    if (zone === 'tail') {
      this.say('tailTouched', true);
      this.go('angry');
      return;
    }

    const now = s.time;
    this.pokeTimes = this.pokeTimes.filter((t) => now - t < 5);
    this.pokeTimes.push(now);
    const n = this.pokeTimes.length;
    const angryAt = Math.round(6 - p.tsundere * 2);
    const head = this.renderer.anchors.headTop;

    if (s.activity === 'sulk' || n >= angryAt) {
      this.pokeTimes = [];
      this.go('angry');
      return;
    }
    if (n >= angryAt - 2) {
      this.say('pokeAnnoyed', true);
      this.flashExpr('angry', 1.3);
      this.renderer.trigger('shake');
      this.sfx('annoyed');
      this.fx.emit('anger', head.x + 32, head.y + 12);
    } else {
      this.say('poke');
      this.flashExpr('surprised', 0.7);
      this.renderer.trigger('hop');
      this.renderer.trigger('meow');
      this.sfx('question');
      this.fx.emit(chance(0.5) ? 'question' : 'exclaim', head.x + 30, head.y);
    }
    this.needs.fun = clamp(this.needs.fun + 2, 0, 100);
  }

  /** 面板上的一次抚摸与光标抚摸共用呼噜、亲密度和结束条件。 */
  strokeHead(): boolean {
    const { activity, activityTime } = this.state;
    if (this.playing || LOCKED.has(activity) || activity === 'angry' || (activity === 'sulk' && activityTime < 2.5)) return false;
    this.strokeAcc = Math.max(this.strokeAcc, 400);
    if (activity !== 'petted') this.go('petted');
    return true;
  }

  startDrag() {
    if (this.state.activity === 'dragged') return;
    this.go('dragged');
  }

  endDrag() {
    if (this.state.activity !== 'dragged') return;
    this.go('falling');
  }

  private treatOrigin(): Vec2 {
    // 键盘也能从小窝投喂。还没有真实光标时，先把鱼放在墨丸看得到的地方。
    return this.input.cursorKnown ? this.cursorScreen : { x: this.world.petScreenX + 18, y: this.world.supportY - 240 };
  }

  /** 喂小鱼干：鱼先挂在光标上，甩一下扔出去，或者停住不动时自然落下 */
  feed() {
    if (this.fish || this.laser.on) return;
    const c = this.treatOrigin();
    this.fish = {
      phase: 'held', x: c.x + 10, y: c.y + 22, vx: 0, vy: 0, rot: 0, vr: 0, t: 0,
      peak: { vx: 0, vy: 0, speed: 0, at: 0 }, bounced: false, onLedge: false, missLine: false,
    };
    this.say('treatSpot', true);
    this.renderer.trigger('earTwitch');
    if (!LOCKED.has(this.state.activity)) this.go('chase');
  }

  get laserOn() {
    return this.laser.on;
  }

  setLaser(on: boolean) {
    if (on === this.laser.on) return;
    const L = this.laser;
    if (on) {
      if (this.fish?.phase === 'held') this.fish = null;
      Object.assign(L, { on: true, t: 0, still: 0, spin: 0, spinAcc: 0, jumpCd: 0, pounceCd: 2, leapCd: 0, nextLine: rand(5, 9) });
      this.say('laserStart', true);
      this.sfx('chatter');
      this.renderer.trigger('earTwitch');
      if (!LOCKED.has(this.state.activity)) this.go('chase');
    } else {
      L.on = false;
      this.state.spin = false;
      const a = this.state.activity;
      if (a === 'chase' || a === 'hunt') {
        this.go('idle');
        this.flashExpr('curious', 2);
        this.say('laserEnd', true);
      }
    }
  }

  /** 特效层要画什么 */
  get overlayMode(): OverlayMode {
    return this.laser.on ? 'laser' : this.fish ? 'passive' : 'off';
  }
  get overlayState(): OverlayState {
    const f = this.fish;
    return { laser: this.laser.on, fish: f ? { x: f.x, y: f.y - 6, rot: f.rot } : null };
  }

  forceSleep() {
    if (LOCKED.has(this.state.activity)) return;
    this.go('sleep');
    this.manualSleep = true;
  }

  wake() {
    if (this.state.activity === 'sleep' || this.state.activity === 'loaf') this.wakeUp();
  }

  dropFromSky() {
    this.go('falling');
  }

  /** 立刻尝试跳上当前前台窗口（菜单 / 调试用） */
  perchNow(): boolean {
    if (LOCKED.has(this.state.activity) || this.world.onLedge) return false;
    const c = this.world.perchCandidate();
    if (!c || !this.planPerch(c, true)) return false;
    this.commanded = true;
    return true;
  }

  /** 立刻去最近的屏幕边缘探头（调试用） */
  peekNow(): boolean {
    const side = this.nearestOpenEdge(99999);
    if (!side || LOCKED.has(this.state.activity) || this.world.onLedge) return false;
    this.commanded = true;
    this.peekSide = side;
    this.presetWalk = this.world.screenEdgeX(side) - side * 45;
    this.afterWalk = 'peek';
    this.go('walk');
    return true;
  }

  // ───────────────────────────── 主循环 ─────────────────────────────

  update(dt: number, input: FrameInput) {
    const s = this.state;
    const delay = this.settings.idleBeforeRoam;
    const breakStarted = this.settings.quiet && this.input.userIdle < delay && input.userIdle >= delay;
    const workResumed = this.settings.quiet && this.input.userIdle >= delay && input.userIdle < delay;
    const hadCursor = this.input.cursorKnown;
    this.input = input;
    s.time += dt;
    s.activityTime += dt;
    this.startleCooldown -= dt;

    if (input.cursorKnown) this.trackCursor(dt, hadCursor);
    // 恢复工作时停下的这个位置不算邀请，把光标重新递到脸边仍能蹭脸。
    if (workResumed) this.lastNuzzleSpot = { ...this.cursorScreen };
    if (s.activity === 'sleep' && !this.manualSleep && this.keepAwake) {
      this.wakeChain.length = 0;
      this.go('loaf');
    }
    this.settleDownIfWorking();
    // 停手满一轮，精神好的猫直接出门。让熟睡、主动互动和已经起飞的动作自然结束。
    const resting = s.activity === 'idle' || s.activity === 'loaf' || s.activity === 'groom';
    if (breakStarted && resting && this.settings.roam && !this.playing && !this.commanded &&
        this.world.onGround && this.needs.energy >= 35) this.decide(true);
    this.updateFish(dt);
    this.updateHop(dt);
    this.updateFocus(dt);

    this.updateNeeds(dt);
    this.detectPetting(dt);
    const typingResumed = input.keys > 0 && s.time - this.lastKeyAt >= 2;
    this.detectTyping(dt);
    this.updateWorkCompany(dt, typingResumed);
    this.detectStartle();
    this.detectNuzzle();
    this.updateActivity(dt);
    this.updateChatter(dt);

    // 桌面环境
    this.perchCooldown -= dt;
    this.checkPerchAway(dt);
    s.ledge = this.world.onLedge;
    s.windowSlip = this.world.windowSlip;
    s.peek = s.activity === 'peek' && (this.peekPhase === 'in' || this.peekPhase === 'watch' || this.peekPhase === 'retreat') ? this.peekSide : 0;
    // 从屏幕外走回来之后，取消"允许越界"
    if (s.activity !== 'peek' && this.world.peekOut > 0 && this.insideScreen()) this.world.peekOut = 0;

    // 玩耍中：一闲下来就接着追
    if (this.playing && s.activity === 'idle' && !this.pendingEat) this.go('chase');
    if (this.pendingEat && !this.hop && !LOCKED.has(s.activity)) {
      this.pendingEat = false;
      this.go('eat');
    }
    if (s.activity !== 'chase') {
      s.skid = 0;
      s.spin = false;
      this.run.v = 0;
      this.run.skidding = false;
    }
    if (s.activity !== 'typing') s.doze = Math.max(0, s.doze - dt * 2);
    this.swatCd -= dt;
    this.facepawCd -= dt;
    if (this.pendingPop) {
      this.pendingPop.t -= dt;
      if (this.pendingPop.t <= 0) {
        this.fx.popFirefly(this.pendingPop.f);
        this.sfx('pop');
        this.pendingPop = null;
      }
    }
    if (this.stampAt >= 0 && s.time >= this.stampAt) {
      this.stampAt = -1;
      const paw = this.renderer.anchors.head;
      this.fx.emit('pawprint', paw.x + s.facing * 26, GROUND_Y - 10);
      this.sfx('land', { intensity: 0.12 });
    }

    // 被撸时大声呼噜；亲密度高时趴着也会小声呼噜
    const purr = s.purring ? (s.nuzzle ? 0.42 : 1) : !this.working && s.activity === 'loaf' && this.needs.affection > 70 ? 0.35 : 0;
    this.voice.setLoop('purr', this.settings.sound ? purr : 0);

    // 猫和窗口可能刚挪了一步。用本帧最终位置把真实注视点投回画布。
    this.updateLook();
    s.dragVelocity = this.world.dragVel;
    s.blush = damp(s.blush, this.blushTarget, 3, dt);
    if (this.exprOverride && s.time > this.exprOverride.until) this.exprOverride = null;
  }

  // ───────────────────────────── 行为切换 ─────────────────────────────

  private get personality() {
    return this.pet.personality;
  }

  private go(a: Activity) {
    const s = this.state;
    const prev = s.activity;
    this.manualSleep = false;
    if (a !== 'walk') this.workStroll = null;
    if (a !== 'prepLeap' && a !== 'leap') this.leapPlan = null;
    this.knocked = null;
    if (prev === 'nuzzle') {
      this.visit = null;
      s.nuzzle = null;
      this.nextNuzzle = s.time + 8;
    }
    s.activity = a;
    s.activityTime = 0;
    s.purring = false;
    this.exprOverride = null; // 换行为时清掉上一个行为残留的临时表情
    s.airborne = 0;
    this.blushTarget = 0;
    if (a !== 'walk') s.moveSpeed = 0;
    if (prev === 'eat' && a !== 'eat' && this.fx.hasProp) this.fx.biteFish(99);

    const head = this.renderer.anchors.headTop;
    switch (a) {
      case 'idle':
        this.commanded = false;
        this.duration = this.working ? rand(10, 18) : rand(3, 6);
        s.expression = this.working ? 'attentive' : this.needs.energy < 25 ? 'sleepy' : 'neutral';
        break;
      case 'walk': {
        this.walkPause = 0;
        if (this.workStroll) {
          s.facing = this.workStroll.dir;
          s.expression = 'attentive';
          break;
        }
        const sx = this.world.petScreenX;
        const ledge = this.world.onLedge ? this.world.ledge : null;
        const area = ledge ? { x: ledge.x - 30, w: ledge.w + 60 } : this.world.area;
        this.duration = 25;
        if (this.presetWalk !== null) {
          this.walkTarget = this.presetWalk;
          this.presetWalk = null;
          this.duration = 60;
        } else if (this.seeking) {
          this.walkTarget = this.cursorScreenX();
        } else {
          let tx = sx;
          for (let i = 0; i < 6 && Math.abs(tx - sx) < 160; i++) tx = rand(area.x + 80, area.x + area.w - 80);
          this.walkTarget = tx;
        }
        this.nextWalkPause = rand(3, 7);
        s.expression = this.seeking ? 'curious' : 'neutral';
        break;
      }
      case 'loaf':
        this.duration = rand(8, 18);
        s.expression = this.working ? 'attentive' : 'smug';
        break;
      case 'sleep':
        this.duration = rand(60, 180);
        s.expression = 'asleep';
        this.say('sleep');
        this.nextZ = 1;
        break;
      case 'groom':
        this.duration = rand(3, 5);
        this.nextLick = 1.5 * Math.PI / GROOM_SPEED; // 爪子第一次抬到嘴边。
        s.expression = 'blissful';
        break;
      case 'stretch':
        this.duration = 2.2;
        s.expression = 'happy';
        break;
      case 'yawn':
        this.duration = 1.9;
        s.expression = 'sleepy';
        break;
      case 'petted':
        this.duration = 999;
        s.expression = 'blissful';
        s.purring = true;
        this.blushTarget = 0.85;
        this.nextHeart = 0.2;
        if (chance(0.5)) this.sfx('happy');
        break;
      case 'nuzzle':
        s.nuzzle = { press: 0, turn: 0 };
        s.expression = 'curious';
        this.strokeAcc = 0;
        break;
      case 'typing':
        this.duration = 999;
        s.expression = 'curious';
        s.doze = 0;
        if (chance(0.5)) this.say('typingStart');
        break;
      case 'hunt':
        this.duration = rand(1.3, 2.8);
        s.expression = 'hunt';
        if (chance(0.4)) this.say('huntStart');
        if (chance(0.75)) this.sfx('chatter');
        break;
      case 'pounce': {
        if (!this.booJump) {
          const from = this.world.petScreenX;
          const dx = clamp(this.cursorScreenX() - from, -380, 380);
          this.pounce = { from, to: from + dx, dur: 0.45 + Math.abs(dx) / 1400, height: 60 + Math.abs(dx) * 0.08 };
        }
        this.duration = this.pounce.dur;
        s.expression = 'hunt';
        this.sfx('jump');
        break;
      }
      case 'startled':
        this.duration = 1.3;
        s.expression = 'surprised';
        this.renderer.trigger('hop');
        this.fx.emit('exclaim', head.x + 28, head.y - 4);
        if (chance(0.6)) this.say('startled', true);
        this.sfx('yowl');
        this.sfx('jump');
        this.startleCooldown = 25;
        break;
      case 'angry':
        this.duration = 1.7;
        s.expression = 'angry';
        this.renderer.trigger('hop');
        this.fx.emit('anger', head.x + 32, head.y + 10);
        this.say('angry', true);
        this.sfx('hiss');
        break;
      case 'sulk':
        this.duration = rand(5, 9);
        s.expression = 'smug';
        s.facing = this.input.cursor.x > PET_X ? -1 : 1; // 背对光标
        this.say('sulk', true);
        break;
      case 'dragged':
        this.duration = 999;
        s.expression = 'surprised';
        this.say('dragged', true);
        this.sfx('complain');
        break;
      case 'falling':
        this.duration = 999;
        s.expression = 'surprised';
        break;
      case 'eat':
        this.duration = 999;
        s.expression = 'happy';
        this.fx.addFish(PET_X + s.facing * 38, GROUND_Y);
        this.biteTimer = 2 * Math.PI / CHEW_SPEED; // 张嘴两拍后，第一次合嘴咬下。
        this.sfx('happy');
        break;
      case 'chase':
        this.duration = 999;
        s.expression = 'hunt';
        this.run.v = 0;
        break;
      case 'facepaw':
        this.duration = 1.8;
        s.expression = 'sad';
        this.say('facepaw');
        this.sfx('annoyed');
        break;
      case 'prepLeap':
        this.duration = rand(0.55, 0.85);
        s.expression = 'hunt';
        if (this.leapPlan) s.facing = this.leapPlan.x >= this.world.petScreenX ? 1 : -1;
        break;
      case 'leap':
        this.duration = 999;
        s.expression = 'curious';
        break;
      case 'peek':
        this.duration = 999;
        this.peekPhase = 'out';
        this.peekT = 0;
        this.peekRounds = 0;
        this.world.peekOut = PEEK_HIDE + 20;
        s.facing = this.peekSide;
        s.expression = 'curious';
        break;
    }
  }

  private decide(startOuting = false) {
    const p = this.personality;
    const n = this.needs;
    const h = new Date().getHours();
    const night = h >= 23 || h < 6;
    this.commanded = false;
    this.seeking = false;
    if (this.working) {
      this.go(n.energy < 35 || chance(0.6) ? 'loaf' : 'idle');
      return;
    }
    const cursorNear = this.cursorDistance() < 650 && this.input.cursorIdle < 1.5;
    const roam = this.settings.roam;
    const onLedge = this.world.onLedge;
    const perchTo = !onLedge && roam && this.settings.perch && this.perchCooldown <= 0 ? this.world.perchCandidate() : null;
    if (startOuting) {
      if (!perchTo || !this.planPerch(perchTo)) this.go('walk');
      return;
    }
    const peekSide = !onLedge && roam ? this.nearestOpenEdge(900) : 0;
    const exploreDir = !onLedge && roam ? ([1, -1] as const).find((d) => this.world.neighbor(d) >= 0) : undefined;

    const next = weightedPick<Activity | 'seek' | 'stay' | 'perch' | 'jumpDown' | 'peekEdge' | 'explore'>({
      stay: onLedge ? 2.5 : 1.2,
      walk: roam ? 3.6 * (0.4 + p.curiosity) * (n.energy > 30 ? 1 : 0.3) * (onLedge ? 0.5 : 1) : 0,
      seek: roam && !onLedge && n.affection < 45 ? 2.5 * p.clinginess : 0,
      perch: perchTo ? 3 * (0.5 + p.curiosity) * (n.energy > 25 ? 1 : 0.3) : 0,
      jumpDown: onLedge && roam ? 0.9 : 0,
      peekEdge: peekSide ? 0.9 * p.curiosity * (0.5 + p.playfulness) : 0,
      explore: exploreDir ? 0.9 * p.curiosity : 0,
      groom: 1,
      stretch: 0.5,
      yawn: n.energy < 50 ? 0.8 : 0.15,
      loaf: 0.7 + p.sleepiness,
      sleep: this.keepAwake ? 0 : (n.energy < 35 ? 3 : n.energy < 60 ? 0.4 : 0) * (1 + p.sleepiness) * (night ? 2 : 1),
      hunt: cursorNear && n.energy > 30 ? 2.5 * p.playfulness * (n.fun < 70 ? 1.5 : 0.6) : 0,
    });

    this.seeking = next === 'seek';
    if (next === 'stay') {
      this.go('idle');
    } else if (next === 'seek') {
      this.go('walk');
    } else if (next === 'perch') {
      if (!perchTo || !this.planPerch(perchTo)) this.go('idle');
    } else if (next === 'jumpDown') {
      this.planJumpDown();
    } else if (next === 'peekEdge' && peekSide) {
      this.peekSide = peekSide;
      this.presetWalk = this.world.screenEdgeX(peekSide) - peekSide * 45;
      this.afterWalk = 'peek';
      this.go('walk');
    } else if (next === 'explore' && exploreDir) {
      // 溜达到隔壁屏幕
      const m = this.world.monitors[this.world.neighbor(exploreDir)];
      this.presetWalk = m.x + m.w * rand(0.2, 0.8);
      this.go('walk');
    } else if (next !== 'peekEdge' && next !== 'explore') {
      this.go(next);
    } else {
      this.go('idle');
    }
  }

  // ───────────────────────────── 桌面环境：跳窗口 / 探头 ─────────────────────────────

  /** 计划跳上某个窗口；太远就先走到它下面 */
  private planPerch(w: WinInfo, force = false): boolean {
    const px = this.world.petScreenX;
    const x = clamp(px, w.x + 70, w.x + w.w - 70);
    if (Math.abs(x - px) > 420 && this.world.surface.kind === 'ground') {
      const a = this.world.area;
      const approach = clamp(x, a.x + 60, a.x + a.w - 60);
      if (Math.abs(approach - px) < 8) return false; // 目标在别屏，已走到本屏尽头
      this.presetWalk = approach;
      this.afterWalk = 'leap';
      this.seeking = false;
      this.go('walk');
      return true;
    }
    if (Math.abs(x - px) > 640 && !force) return false;
    this.leapPlan = { x, target: w };
    this.go('prepLeap');
    return true;
  }

  private planJumpDown(toX?: number) {
    const px = this.world.petScreenX;
    const want = toX ?? px + (chance(0.5) ? 1 : -1) * rand(40, 140);
    const mon = this.world.monitorIndexAt(clamp(want, px - 600, px + 600));
    const a = this.world.monitors[mon];
    const x = clamp(want, a.x + 60, a.x + a.w - 60);
    this.leapPlan = { x, target: null, groundMon: mon, line: toX === undefined ? 'jumpDown' : undefined };
    this.go('prepLeap');
  }

  /** 站着的窗口被切到后台超过 3 秒：跳到新的前台窗口上，或者跳下来 */
  private checkPerchAway(dt: number) {
    if (!this.world.onLedge || this.working || !this.settings.roam || this.playing || LOCKED.has(this.state.activity)) {
      this.awayT = 0;
      return;
    }
    this.awayT = this.world.perchIsForeground ? 0 : this.awayT + dt;
    if (this.awayT < 3) return;
    this.awayT = 0;
    const next = this.world.perchCandidate();
    if (next && this.settings.perch && chance(0.5) && this.planPerch(next)) return;
    this.planJumpDown();
  }

  /** 离得最近、且外面没有别的屏幕的那条边（-1 左 / 1 右 / 0 太远） */
  private nearestOpenEdge(maxDist: number): 0 | 1 | -1 {
    const px = this.world.petScreenX;
    let best: 0 | 1 | -1 = 0;
    let bestD = maxDist;
    for (const d of [1, -1] as const) {
      if (this.world.neighbor(d) >= 0) continue;
      const dist = Math.abs(this.world.screenEdgeX(d) - px);
      if (dist < bestD) {
        bestD = dist;
        best = d;
      }
    }
    return best;
  }

  private insideScreen() {
    const a = this.world.area;
    const px = this.world.petScreenX;
    return px >= a.x + 40 && px <= a.x + a.w - 40;
  }

  private updatePeek(dt: number) {
    const s = this.state;
    const side = this.peekSide;
    const edge = this.world.screenEdgeX(side);
    const px = this.world.petScreenX;
    this.peekT += dt;
    /** 朝 target 平移，到了返回 true */
    const slide = (target: number, speed: number) => {
      const d = target - px;
      this.world.setPetX(px + Math.sign(d) * Math.min(Math.abs(d), speed * dt));
      return Math.abs(d) < 1;
    };
    s.moveSpeed = 0;
    switch (this.peekPhase) {
      case 'out': // 走出屏幕，完全躲起来
        s.facing = side;
        if (slide(edge + side * PEEK_HIDE, this.personality.walkSpeed)) {
          this.peekPhase = 'hidden';
          this.peekT = 0;
          this.duration = rand(1.5, 3.5);
        }
        break;
      case 'hidden':
        if (this.peekT > this.duration) {
          this.peekPhase = 'in';
          this.peekT = 0;
        }
        break;
      case 'in': // 慢慢探出半个脑袋
        s.facing = side > 0 ? -1 : 1;
        if (slide(edge + side * PEEK_OUT, 26)) {
          this.peekPhase = 'watch';
          this.peekT = 0;
          this.duration = rand(6, 14);
          if (chance(0.5)) this.renderer.trigger('earTwitch');
        }
        break;
      case 'watch': {
        s.facing = side > 0 ? -1 : 1;
        s.expression = 'curious';
        const head = this.renderer.anchors.head;
        const c = this.input.cursor;
        if (Math.hypot(c.x - head.x, c.y - head.y) < 170 && this.input.cursorIdle < 1) {
          // 被发现了：要么跳出来吓你，要么"嗖"地缩回去
          if (chance(0.35 + this.personality.playfulness * 0.3)) this.peekBoo();
          else {
            this.peekPhase = 'retreat';
            this.peekT = 0;
            this.sfx('jump');
          }
          break;
        }
        if (this.peekT > this.duration) this.leavePeek();
        break;
      }
      case 'retreat':
        if (slide(edge + side * PEEK_HIDE, 900)) {
          this.peekRounds++;
          if (this.peekRounds >= 2) this.leavePeek();
          else {
            this.peekPhase = 'hidden';
            this.peekT = 0;
            this.duration = rand(2, 4);
          }
        }
        break;
    }
  }

  /** 从屏幕边缘跳出来：哇！ */
  private peekBoo() {
    const side = this.peekSide;
    const from = this.world.petScreenX;
    this.booJump = true;
    this.pounce = { from, to: this.world.screenEdgeX(side) - side * 120, dur: 0.5, height: 75 };
    this.go('pounce');
    this.sfx('greet');
    this.fx.emit('exclaim', this.renderer.anchors.headTop.x - side * 40, this.renderer.anchors.headTop.y);
  }

  private leavePeek() {
    const side = this.peekSide;
    this.presetWalk = this.world.screenEdgeX(side) - side * rand(160, 320);
    this.go('walk');
  }

  private wakeUp() {
    this.say('wake');
    this.wakeChain = ['stretch'];
    this.go('yawn');
  }

  private finish() {
    const chain = this.wakeChain.shift();
    if (chain) this.go(chain);
    else this.go('idle');
  }

  // ───────────────────────────── 每种行为的逐帧逻辑 ─────────────────────────────

  private updateActivity(dt: number) {
    const s = this.state;
    const t = s.activityTime;
    const head = this.renderer.anchors.headTop;

    switch (s.activity) {
      case 'nuzzle':
        this.updateNuzzle(dt);
        break;
      case 'idle': {
        if (!this.working) this.faceCursorIfNear();
        const watching = !this.working && this.input.cursorIdle < 1 && this.cursorDistance() < 250;
        s.expression = this.working ? 'attentive' : this.needs.energy < 25 ? 'sleepy' : watching ? 'curious' : 'neutral';
        if (!this.working) this.nextMicro -= dt;
        if (!this.working && this.nextMicro <= 0) {
          this.nextMicro = rand(1.5, 4);
          const micro = weightedPick({ earTwitch: 3, tailFlick: 3, headTilt: 1.5, blep: 0.5, shake: 0.3, meow: 0.4 } as const);
          this.renderer.trigger(micro);
          if (micro === 'meow') this.sfx('meow');
          else if (micro === 'shake') this.sfx('jingle');
        }
        if (t > this.duration) this.decide();
        break;
      }
      case 'walk': {
        if (this.workStroll) {
          this.stepWorkStroll(this.workStroll, dt);
          break;
        }
        if (this.seeking) this.walkTarget = this.cursorScreenX();
        const dir = Math.sign(this.walkTarget - this.world.petScreenX) || s.facing;
        const dist = Math.abs(this.walkTarget - this.world.petScreenX);
        // 走一段停一下、四处看看，再接着走（长距离散步时）
        if (this.walkPause > 0) {
          this.walkPause -= dt;
          this.duration += dt;
        } else if (!this.seeking && dist > 140) {
          this.nextWalkPause -= dt;
          if (this.nextWalkPause <= 0) {
            this.walkPause = rand(0.9, 2.2);
            this.nextWalkPause = rand(3.5, 8);
            this.walkPauseLook = chance(0.5) ? null : { x: PET_X + rand(-220, 220), y: GROUND_Y - rand(60, 220) };
          }
        }
        if (this.walkPause <= 0) s.facing = dir > 0 ? 1 : -1;
        const cruise = this.personality.walkSpeed * (this.seeking ? 1.5 : 1) * (this.needs.energy < 30 ? 0.7 : 1);
        // 快到目的地时逐渐放慢，而不是一下子刹住
        const ease = this.seeking ? 1 : clamp(dist / 70, 0.3, 1);
        const speed = this.walkPause > 0 ? 0 : cruise * ease;
        const requested = damp(s.moveSpeed, dir * speed, this.walkPause > 0 ? 6 : 3.5, dt);
        const moved = this.world.moveX(requested * dt);
        s.moveSpeed = dt > 0 ? moved / dt : 0;
        this.needs.energy -= 0.03 * dt;
        const gaitSpeed = Math.abs(s.moveSpeed);
        this.distanceToStep -= gaitSpeed * dt;
        if (this.distanceToStep <= 0) {
          this.distanceToStep += this.pet.stridePixels('walk', gaitSpeed) / 2;
          if (gaitSpeed > 15) this.sfx('step', { intensity: clamp(gaitSpeed / 175, 0.15, 0.65) });
        }
        const arrived = dist < (this.seeking ? 70 : 8);
        const edge = this.world.edge(dir);
        // 隔壁屏幕的任务栏更高：跳上去
        if (edge.blocked && edge.kind === 'stepUp' && this.walkPause <= 0) {
          const n = this.world.neighbor(dir);
          this.leapPlan = { x: this.world.screenEdgeX(dir) + dir * rand(80, 150), target: null, groundMon: n };
          this.go('prepLeap');
          break;
        }
        if (arrived || edge.blocked || t > this.duration) {
          if (this.seeking && arrived) {
            this.say('wantAttention', true);
            this.renderer.trigger('meow');
            this.sfx('meow');
            this.fx.emit('heart', head.x + 20, head.y);
          }
          this.seeking = false;
          const after = this.afterWalk;
          this.afterWalk = null;
          if (after === 'peek' && (arrived || edge.blocked)) {
            this.go('peek');
            break;
          }
          if (after === 'leap') {
            const c = this.world.perchCandidate();
            if (c && this.planPerch(c, true)) break;
          }
          this.go('idle');
        }
        break;
      }
      case 'loaf':
        s.expression = this.working ? 'attentive' : 'smug';
        if (t > this.duration) {
          if (!this.keepAwake && this.needs.energy < 55 && chance(0.6)) this.go('sleep');
          else this.go('idle');
        }
        break;
      case 'sleep':
        this.nextZ -= dt;
        if (this.nextZ <= 0 && !this.working) {
          this.nextZ = rand(2.6, 3.9);
          this.fx.emit('zzz', head.x + 26, head.y + 16);
          this.sfx('snore');
        }
        if (!this.keepAwake && this.needs.energy >= 98 && t > this.duration * 0.3) this.wakeUp();
        break;
      case 'groom':
        this.nextLick -= dt;
        if (this.nextLick <= 0) {
          this.nextLick += 2 * Math.PI / GROOM_SPEED;
          this.sfx('lick');
        }
        if (t > this.duration) this.finish();
        break;
      case 'stretch':
      case 'startled':
        if (t > this.duration) this.finish();
        break;
      case 'yawn':
        if (t >= 0.45 && t - dt < 0.45) this.sfx('yawn');
        if (t > this.duration) {
          if (!this.wakeChain.length && this.needs.energy < 40) this.go('loaf');
          else this.finish();
        }
        break;
      case 'petted': {
        this.nextHeart -= dt;
        if (this.nextHeart <= 0) {
          this.nextHeart = rand(0.35, 0.7);
          this.fx.emit(chance(0.7) ? 'heart' : 'note', head.x + rand(-30, 30), head.y + 10);
        }
        this.needs.affection = clamp(this.needs.affection + 3 * dt, 0, 100);
        this.needs.fun = clamp(this.needs.fun + 1 * dt, 0, 100);
        // 傲娇：撸久了会突然翻脸
        if (t > 7 && chance(this.personality.tsundere * 0.12 * dt)) {
          this.say('pettedLong', true);
          this.renderer.trigger('hop');
          this.sfx('swat');
          this.go('sulk');
          break;
        }
        if (this.strokeAcc < 40) {
          if (chance(0.6)) this.say('petted');
          this.go('idle');
          this.flashExpr('happy', 2.5);
          this.blushTarget = 0.5;
        }
        break;
      }
      case 'typing':
        this.updateTyping(dt);
        break;
      case 'facepaw':
        if (t > this.duration) this.go('typing');
        break;
      case 'chase':
        if (this.laser.on) this.updateLaserChase(dt);
        else if (this.fish) this.updateFishChase(dt);
        else this.go('idle');
        break;
      case 'hunt': {
        s.facing = this.input.cursor.x > PET_X ? 1 : -1;
        const dist = this.cursorDistance();
        if (dist > 900 || this.input.cursorIdle > 5) {
          this.say('bored');
          this.go('idle');
        } else if (t > this.duration) {
          this.go('pounce');
        }
        break;
      }
      case 'pounce': {
        const p = this.pounce;
        const k = clamp(t / p.dur, 0, 1);
        const targetX = p.from + (p.to - p.from) * k;
        this.world.moveX(targetX - this.world.petScreenX);
        s.airborne = 4 * p.height * k * (1 - k);
        s.facing = p.to >= p.from ? 1 : -1;
        if (k >= 1) {
          s.airborne = 0;
          this.renderer.trigger('land');
          this.sfx('land', { intensity: 0.4 });
          this.fx.burst('dust', PET_X, GROUND_Y - 2, 5, 60);
          const hit = this.input.hover !== null || this.cursorDistance() < 90;
          this.needs.energy -= 3;
          if (this.laserPounce) {
            this.laserPounce = false;
            this.go('idle');
            // 经典桥段：扑住了，抬起爪子一看……没了？
            this.renderer.trigger('tap');
            this.fx.emit('question', head.x + 28, head.y);
            if (chance(0.5)) this.say('laserLook', true);
            this.flashExpr('curious', 1.2);
          } else if (this.booJump) {
            this.booJump = false;
            this.needs.fun = clamp(this.needs.fun + 15, 0, 100);
            this.say('peekBoo', true);
            this.go('idle');
            this.flashExpr('happy', 2);
          } else if (hit) {
            this.needs.fun = clamp(this.needs.fun + 25, 0, 100);
            this.say('pounceHit', true);
            this.sfx('happy');
            this.sfx('sparkle');
            this.fx.burst('sparkle', head.x, head.y + 20, 5, 50);
            this.go('idle');
            this.flashExpr('happy', 2);
          } else {
            this.needs.fun = clamp(this.needs.fun + 8, 0, 100);
            this.say('pounceMiss');
            this.go('idle');
            this.flashExpr('smug', 2);
          }
        }
        break;
      }
      case 'angry':
        if (t > this.duration) this.go('sulk');
        break;
      case 'sulk':
        if (t > this.duration) {
          this.go('idle');
          this.flashExpr('smug', 2);
        }
        break;
      case 'dragged':
        if (t > 1.2) s.expression = this.personality.tsundere > 0.5 ? 'smug' : 'sad';
        if (t > 1 && chance(0.6 * dt)) this.fx.emit('sweat', head.x - 30, head.y + 20);
        break;
      case 'falling':
        if (this.world.onGround) this.onLand(0, this.world.onLedge);
        break;
      case 'prepLeap': {
        const plan = this.leapPlan;
        if (!plan) {
          this.go('idle');
          break;
        }
        if (plan.target) {
          // 盯着的窗口被移走 / 关掉 / 最大化了：算了
          const c = this.world.fg;
          if (!this.world.perchable(c) || c.hwnd !== plan.target.hwnd) {
            this.leapPlan = null;
            this.go('idle');
            this.flashExpr('smug', 1.5);
            break;
          }
          plan.target = c;
          if (plan.workBoarding) {
            const x = this.workBoardingX(c);
            if (x === null) { this.go('idle'); break; }
            plan.x = x;
          } else {
            plan.x = clamp(plan.x, c.x + 50, c.x + c.w - 50);
          }
        }
        if (t > this.duration) {
          this.go('leap');
          this.world.leapTo(plan.x, plan.target, plan.groundMon, plan.workBoarding);
          if (plan.line) this.say(plan.line);
          if (!plan.workBoarding) this.sfx('jump');
        }
        break;
      }
      case 'leap':
        if (!this.world.inFlight && t > 0.1) this.onLand(0, this.world.onLedge);
        else if (t > 5) this.go('falling');
        break;
      case 'peek':
        this.updatePeek(dt);
        break;
      case 'eat':
        this.biteTimer -= dt;
        if (this.biteTimer <= 0) {
          this.biteTimer += Math.PI / CHEW_SPEED; // 合嘴点。
          this.sfx('crunch');
          if (this.fx.biteFish(0.13)) {
            this.needs.fun = clamp(this.needs.fun + 20, 0, 100);
            this.needs.energy = clamp(this.needs.energy + 15, 0, 100);
            this.needs.affection = clamp(this.needs.affection + 10, 0, 100);
            this.fx.burst('heart', head.x, head.y + 10, this.doubleJoy ? 8 : 4, 40);
            if (this.doubleJoy) {
              this.needs.fun = clamp(this.needs.fun + 20, 0, 100);
              this.needs.affection = clamp(this.needs.affection + 10, 0, 100);
              this.doubleJoy = false;
            }
            this.say('treat', true);
            this.sfx('happy');
            this.go('idle');
            this.flashExpr('love', 2.5);
            this.blushTarget = 0.6;
          }
        }
        break;
    }

    if (this.exprOverride) s.expression = this.exprOverride.expr;
  }

  private onKnocked(reason: KnockReason) {
    if (this.state.activity === 'dragged') return;
    const head = this.renderer.anchors.headTop;
    this.go('falling');
    this.perchCooldown = Math.max(this.perchCooldown, 40);
    this.knocked = { reason, quiet: this.working && reason !== 'shake' };
    if (this.knocked.quiet) return;
    if (reason === 'shake') {
      this.say('knockedOff', true);
      this.sfx('yowl');
      this.fx.emit('exclaim', head.x + 28, head.y);
    } else if (reason === 'gone') {
      this.say('windowGone', true);
      this.sfx('question');
      this.fx.emit('question', head.x + 28, head.y);
    }
  }

  private onLand(impact: number, ledge: boolean) {
    if (this.state.activity === 'leap' && this.leapPlan?.workBoarding) {
      const target = this.leapPlan.target;
      this.renderer.trigger('land');
      this.go('idle');
      if (ledge && target && this.typingWindow?.hwnd === target.hwnd && this.typingWindow.readyAt <= this.state.time &&
          this.world.fg?.hwnd === target.hwnd && this.world.perchIsForeground && this.working && this.settings.roam && this.settings.perch) {
        this.beginWorkStroll(target.hwnd);
      }
      return;
    }
    if (this.state.activity === 'leap') {
      // 主动跳跃：轻巧落地
      this.renderer.trigger('land');
      this.sfx('land', { intensity: 0.3 });
      this.fx.burst('dust', PET_X, GROUND_Y - 2, 4, 50);
      this.leapPlan = null;
      this.go('idle');
      if (this.playing) return;
      if (ledge) {
        this.say('perchUp');
        this.flashExpr('happy', 1.5);
        this.perchCooldown = rand(60, 150);
      } else {
        this.perchCooldown = Math.max(this.perchCooldown, rand(40, 90));
      }
      return;
    }
    if (this.state.activity !== 'falling') return;
    this.renderer.trigger('land');
    if (this.knocked?.reason === 'gone') {
      if (!this.knocked.quiet && !this.working) this.sfx('land', { intensity: 0.3 });
      this.go('idle');
      this.flashExpr('smug', 1.2);
      return;
    }
    if (this.knocked?.quiet) { this.go('idle'); return; }
    this.sfx('land', { intensity: clamp(impact / 2200, 0.25, 1) });
    this.fx.burst('dust', PET_X, GROUND_Y - 2, impact > 1200 ? 9 : 5, impact > 1200 ? 90 : 60);
    this.say('dropped', true);
    if (impact > 1500) {
      this.go('startled');
    } else {
      this.go('idle');
      this.flashExpr('smug', 1.5);
      this.renderer.trigger('shake');
    }
  }

  // ───────────────────────────── 感知 ─────────────────────────────

  private updateNeeds(dt: number) {
    const n = this.needs;
    const a = this.state.activity;
    if (a === 'sleep') n.energy += 0.4 * dt;
    else if (a === 'loaf' && this.working) n.energy += Math.min(Math.max(0, 65 - n.energy), 0.12 * dt);
    else n.energy -= (a === 'typing' ? 0.012 : 0.022) * dt;
    n.fun -= 0.03 * dt;
    n.affection -= 0.02 * dt;
    n.energy = clamp(n.energy, 0, 100);
    n.fun = clamp(n.fun, 0, 100);
    n.affection = clamp(n.affection, 0, 100);
  }

  /** 光标在头/身体上来回划动 = 撸猫 */
  private detectPetting(dt: number) {
    const c = this.cursorScreen;
    const moved = this.lastCursor ? Math.hypot(c.x - this.lastCursor.x, c.y - this.lastCursor.y) : 0;
    this.lastCursor = { ...c };
    const zone = this.input.hover;
    if (this.state.activity !== 'nuzzle' && (zone === 'head' || zone === 'body') && moved < 80) this.strokeAcc += moved;
    this.strokeAcc *= Math.exp(-1.6 * dt);

    const a = this.state.activity;
    if (this.strokeAcc > 260 && !LOCKED.has(a) && a !== 'petted' && a !== 'angry') {
      if (a === 'sulk' && this.state.activityTime < 2.5) return; // 刚生气，先别碰
      this.go('petted');
    }
  }

  /** 脸旁停稳才算邀请。同一个光标停放位置只拜访一次。 */
  private detectNuzzle() {
    const s = this.state;
    const c = this.cursorScreen;
    if (this.lastNuzzleSpot && Math.hypot(c.x - this.lastNuzzleSpot.x, c.y - this.lastNuzzleSpot.y) > 22) this.lastNuzzleSpot = null;
    const pose = this.renderer.nuzzle;
    if (!this.input.cursorKnown || !pose || this.lastNuzzleSpot || s.time < this.nextNuzzle) return;
    // 邀请只在光标刚停稳时有效，避免猫散步时把早已停放的光标当成新邀请。
    if (this.input.cursorIdle < 0.75 || this.input.cursorIdle > 2) return;
    if (this.playing || !this.world.onGround || this.world.peekOut || this.afterWalk || this.workStroll || this.wakeChain.length) return;
    if (this.input.keys || s.time - this.lastKeyAt < 2 || this.typingRate > 1.2) return;
    if (this.working && this.input.cursorIdle >= s.time - this.lastKeyAt) return;
    const a = s.activity;
    if (a !== 'idle' && a !== 'loaf' && a !== 'groom' && a !== 'walk') return;
    const head = this.renderer.anchors.head;
    const local = this.input.cursor;
    if (local.y < pose.minY || local.y > pose.maxY || Math.abs(local.y - head.y) > 34 || Math.abs(local.x - head.x) > 82) return;

    const x = this.world.petScreenX;
    const side = c.x === x ? s.facing : c.x > x ? 1 : -1;
    const [lo, hi] = this.world.localWalkSpan;
    if (x < lo || x > hi) return;
    // 已经就在脸边时，脚留在原地。更远一点才向前挪步。
    const step = this.settings.roam ? Math.max(0, Math.abs(c.x - x) - pose.reach) : 0;
    const firstStop = clamp(x + side * step, lo, hi);
    if (Math.abs(c.x - firstStop) > pose.reach + 12) return;
    this.seeking = false;
    this.lastNuzzleSpot = { ...c };
    this.visit = { spot: this.lastNuzzleSpot, side, phase: 'approach', t: 0, firstStop };
    this.go('nuzzle');
    s.facing = side;
  }

  /** 蹭脸的短步沿用距离驱动步态，落脚点始终留在同一个窗口或屏幕上。 */
  private nuzzleStep(goal: number, dt: number) {
    const x = this.world.petScreenX;
    const dx = goal - x;
    const speed = Math.min(this.personality.walkSpeed * 1.65, 30 + Math.abs(dx) * 3);
    const moved = this.world.moveX(Math.sign(dx) * Math.min(Math.abs(dx), speed * dt));
    this.state.moveSpeed = moved / Math.max(dt, 0.001);
    return Math.abs(goal - this.world.petScreenX) < 1;
  }

  private updateNuzzle(dt: number) {
    const s = this.state;
    const v = this.visit;
    const anim = s.nuzzle;
    const pose = this.renderer.nuzzle;
    if (!v || !anim || !pose) return this.go('idle');
    const c = this.cursorScreen;
    const [lo, hi] = this.world.localWalkSpan;
    // 也处理猫站着的窗口被挪走，或互动途中恢复打字的情况。
    const local = this.world.toLocal(c.x, c.y);
    const resumedInput = this.working && this.userIdleSeconds < 0.5;
    if (resumedInput || Math.hypot(c.x - v.spot.x, c.y - v.spot.y) > 14 || this.input.keys || !this.world.onGround ||
        local.y < pose.minY - 5 || local.y > pose.maxY + 5 || this.world.petScreenX < lo || this.world.petScreenX > hi ||
        (v.phase !== 'approach' && Math.abs(c.x - this.world.petScreenX) > pose.reach + 45) || s.activityTime > 8) return this.go('idle');

    v.t += dt;
    const advance = (phase: NuzzlePhase) => { v.phase = phase; v.t = 0; };
    const turnX = v.spot.x + v.side * (pose.reach + 17);
    const canPass = this.settings.roam && turnX >= lo && turnX <= hi;
    s.moveSpeed = 0;
    s.purring = false;
    switch (v.phase) {
      case 'approach':
      case 'return': {
        const first = v.phase === 'approach';
        const stop = first ? v.firstStop : v.spot.x - s.facing * pose.reach;
        if (stop < lo || stop > hi || (!this.settings.roam && Math.abs(stop - this.world.petScreenX) > 1)) return this.go('idle');
        if (this.nuzzleStep(stop, dt)) advance(first ? 'rub' : 'rubAgain');
        break;
      }
      case 'rub':
      case 'rubAgain': {
        anim.press = clamp(v.t / 0.30, 0, 1);
        const touching = anim.press > 0.65 && Math.hypot(local.x - pose.cheek.x, local.y - pose.cheek.y) < 10;
        s.purring = touching;
        s.expression = touching ? 'blissful' : 'curious';
        this.blushTarget = touching ? 0.75 : 0.25;
        if (v.t > 1.45) {
          if (touching) this.needs.affection = Math.min(100, this.needs.affection + 1.5);
          this.renderer.trigger('tailFlick');
          if (!touching || v.phase === 'rubAgain' || !canPass) {
            this.go('idle');
            this.flashExpr('smug', 0.9);
            return;
          }
          this.blushTarget = 0.18;
          advance('pass');
        }
        break;
      }
      case 'pass':
        if (!canPass) return this.go('idle');
        anim.press = Math.max(0, 1 - v.t / 0.25);
        s.expression = 'smug';
        if (this.nuzzleStep(turnX, dt)) advance('turn');
        break;
      case 'turn': {
        if (!canPass) return this.go('idle');
        // 先站住，回头看一眼，身体经过正面才换向。
        anim.turn = Math.sin(Math.PI * clamp(v.t / 0.60, 0, 1));
        s.expression = 'curious';
        if (v.t >= 0.30) s.facing = v.side === 1 ? -1 : 1;
        if (v.t >= 0.60) { anim.turn = 0; advance('return'); }
        break;
      }
    }
    // 本帧走路已经移动了舞台。用最新原点把真实光标交给头部弹簧。
    s.lookAt = v.phase === 'pass' && anim.press === 0
      ? { x: PET_X + v.side * 180, y: GROUND_Y - 110 }
      : this.world.toLocal(c.x, c.y);
  }

  /** 打字节奏：slow 断断续续 / normal 正常 / fast 飞快 */
  private get tempo(): 'slow' | 'normal' | 'fast' {
    return this.typingRate < 2.2 ? 'slow' : this.typingRate > 5.5 ? 'fast' : 'normal';
  }

  private detectTyping(dt: number) {
    const s = this.state;
    const inp = this.input;
    const k = inp.keys;
    this.typingRate = this.typingRate * Math.exp(-0.7 * dt) + k * 0.7;
    this.sessionKeys = this.sessionKeys * Math.exp(-dt / 30) + k;
    if (k <= 0) return;
    const a = s.activity;
    const wasDozing = s.doze > 0.45;
    this.lastKeyAt = s.time;
    this.concernShown = false;
    s.doze = 0;
    if (this.settings.quiet) return;

    if (a === 'typing' || a === 'idle' || a === 'loaf') {
      if (wasDozing && a === 'typing') {
        // 打瞌睡被键盘声惊醒
        this.renderer.trigger('hop');
        this.renderer.trigger('earTwitch');
        this.flashExpr('surprised', 0.6);
      }
      this.renderer.trigger('nod');
      if (this.tempo !== 'slow') this.renderer.trigger('tap');
      this.sfx('tap');
    }
    if (a === 'typing') {
      // 回车：抬爪盖章
      if (inp.enter > 0 && s.time - this.lastStampAt > 0.45) {
        this.lastStampAt = s.time;
        this.renderer.trigger('stamp');
        this.stampAt = s.time + 0.16;
      }
      // 狂按退格：捂眼睛
      for (let i = 0; i < inp.back; i++) this.backTimes.push(s.time);
      this.backTimes = this.backTimes.filter((t) => s.time - t < 2.5);
      if (this.backTimes.length >= 6 && this.facepawCd <= 0) {
        this.facepawCd = 20;
        this.backTimes = [];
        this.go('facepaw');
        return;
      }
      // 打得顺手时，飘出"按键萤火虫"
      if (this.tempo !== 'slow') {
        this.fireflyKeys += k;
        if (this.fireflyKeys >= 7 && this.fx.fireflies.length < 3) {
          this.fireflyKeys = 0;
          this.fx.spawnFirefly(PET_X + rand(-95, 95), GROUND_Y - rand(115, 175));
        }
      }
      // 飞快：爪子冒火花
      if (this.tempo === 'fast' && chance(0.3)) {
        this.fx.emit('sparkle', PET_X + rand(-22, 22), GROUND_Y - rand(4, 16), { vy: -40 });
      }
    }
    if (a === 'sleep' && chance(0.05)) this.renderer.trigger('earTwitch');
    if (this.typingRate > 1.2 && (a === 'idle' || a === 'loaf' || a === 'groom')) this.go('typing');
  }

  private updateTyping(dt: number) {
    const s = this.state;
    const idleFor = s.time - this.lastKeyAt;
    const tempo = this.tempo;
    s.expression = tempo === 'fast' && idleFor < 1 ? 'hunt' : idleFor > 4 ? 'neutral' : 'curious';
    const head = this.renderer.anchors.headTop;

    // 你打着打着停下来想事情：抬头看你、歪头
    if (!this.concernShown && idleFor > 5 && this.sessionKeys > 20) {
      this.concernShown = true;
      this.renderer.trigger('headTilt');
      this.fx.emit('question', head.x + 28, head.y + 4);
      this.say('typingPause');
    }
    // 断断续续地打：坐着打瞌睡，头一点一点往下掉
    if (this.keepAwake) s.doze = Math.max(0, s.doze - dt * 2);
    else if (idleFor > 7) s.doze = Math.min(1, s.doze + dt / 5);
    if (idleFor > 16) {
      s.doze = 0;
      this.go(!this.keepAwake && this.needs.energy < 50 ? 'sleep' : 'loaf');
      return;
    }
    // 伸爪拍够得着的萤火虫
    if (this.swatCd <= 0 && s.doze < 0.3 && !this.pendingPop) {
      const reachX = PET_X + s.facing * 14;
      const reachY = GROUND_Y - 70;
      const f = this.fx.fireflies.find((ff) => ff.popping === 0 && Math.hypot(ff.x - reachX, ff.y - reachY) < 72);
      if (f) {
        this.swatCd = rand(0.8, 1.6);
        s.facing = f.x >= PET_X ? 1 : -1;
        this.renderer.swat(f.x, f.y);
        this.pendingPop = { f, t: 0.13 };
      }
    }
  }

  /** 番茄钟：连续专注 25 分钟，提醒你起来伸个懒腰 */
  private updateFocus(dt: number) {
    if (this.userIdleSeconds < 60) this.focusT += dt;
    else if (this.userIdleSeconds > 300 && this.focusT < FOCUS_BREAK) this.focusT = 0;
    // 安静模式把提醒留到停手后，再趁猫坐定时伸个懒腰。
    const a = this.state.activity;
    if (this.focusT >= FOCUS_BREAK && !this.working && !this.playing && (a === 'idle' || a === 'loaf' || a === 'typing')) {
      this.focusT = 0;
      this.say('typingLong', true);
      this.sfx('sparkle');
      this.fx.burst('sparkle', this.renderer.anchors.headTop.x, this.renderer.anchors.headTop.y + 20, 6, 50);
      this.go('stretch');
    }
  }

  // ───────────────────────────── 玩耍：冲刺 / 扔小鱼干 / 激光笔 ─────────────────────────────

  /** 正在玩（激光笔开着，或者有鱼在飞 / 在地上） */
  get playing() {
    return this.laser.on || this.fish !== null;
  }

  private trackCursor(dt: number, hadCursor: boolean) {
    const c = { x: this.world.x + this.input.cursor.x, y: this.world.y + this.input.cursor.y };
    if (dt > 0 && hadCursor) {
      const dx = c.x - this.cursorScreen.x, dy = c.y - this.cursorScreen.y;
      if (Math.hypot(dx, dy) > 0.5) this.lastPointerMoveAt = this.state.time;
      const k = 1 - Math.exp(-14 * dt);
      this.cursorVel.x += (dx / dt - this.cursorVel.x) * k;
      this.cursorVel.y += (dy / dt - this.cursorVel.y) * k;
    } else if (!hadCursor && !this.input.keys && this.input.cursorIdle < 0.2) {
      this.lastPointerMoveAt = this.state.time;
    }
    this.cursorScreen = c;
  }

  /** 在当前落脚面上朝 tx 冲刺：有加速度、反向时急刹滑铲 */
  private runToward(tx: number, maxSpeed: number, dt: number) {
    const s = this.state;
    const r = this.run;
    const dx = tx - this.world.petScreenX;
    // 4px 以内算到了（调用方判断"到达"要用比它宽的阈值，否则会停在半路）
    const desired = Math.abs(dx) < 4 ? 0 : Math.sign(dx) * Math.min(maxSpeed, Math.abs(dx) * 3.5 + 30);
    if (!r.skidding && Math.abs(r.v) > 280 && desired !== 0 && Math.sign(desired) !== Math.sign(r.v)) {
      r.skidding = true;
      this.sfx('skid');
    }
    const accel = r.skidding ? 1400 : 2600;
    const dv = desired - r.v;
    r.v += Math.sign(dv) * Math.min(Math.abs(dv), accel * dt);
    if (r.skidding && (Math.abs(r.v) < 50 || Math.sign(r.v) === Math.sign(desired))) r.skidding = false;
    const want = r.v * dt;
    const moved = this.world.moveX(want);
    if (Math.abs(want) > 0.5 && Math.abs(moved) < Math.abs(want) * 0.3) r.v = 0; // 撞到边了
    if (!r.skidding && Math.abs(r.v) > 15) s.facing = r.v > 0 ? 1 : -1;
    s.moveSpeed = r.v;
    s.skid = r.skidding ? 1 : 0;
    // 急刹扬起尘土
    if (r.skidding) {
      r.dustT -= dt;
      if (r.dustT <= 0) {
        r.dustT = 0.035;
        this.fx.emit('dust', PET_X + s.facing * 8, GROUND_Y - 2, { vx: -s.facing * rand(30, 80), vy: rand(-30, -10) });
      }
    }
    // 跑起来的脚步声更密
    r.stepT -= dt;
    if (r.stepT <= 0 && Math.abs(r.v) > 60 && !r.skidding && s.airborne < 2) {
      r.stepT = Math.max(0.12, 26 / Math.abs(r.v));
      this.sfx('step', { intensity: clamp(Math.abs(r.v) / 400, 0.4, 1) });
    }
    this.needs.energy = clamp(this.needs.energy - Math.abs(r.v) * 0.0012 * dt, 0, 100);
  }

  /** 原地起跳（窗口内的 airborne 弧线） */
  private startHop(h: number) {
    this.hop = { t: 0, dur: 0.32 + h / 380, h };
    this.sfx('jump');
  }

  private updateHop(dt: number) {
    const hp = this.hop;
    if (!hp) return;
    hp.t += dt;
    const k = clamp(hp.t / hp.dur, 0, 1);
    this.state.airborne = 4 * hp.h * k * (1 - k);
    if (k >= 1) {
      this.state.airborne = 0;
      this.hop = null;
      this.renderer.trigger('land');
      this.sfx('land', { intensity: 0.2 });
    }
  }

  /** 预测鱼落到 y 时的时间和 x（不考虑撞墙） */
  private predictFish(f: FishToss, y: number): { t: number; x: number } | null {
    const disc = f.vy * f.vy + 2 * FISH_G * (y - f.y);
    if (disc < 0) return null;
    const t = (-f.vy + Math.sqrt(disc)) / FISH_G;
    return t >= 0 ? { t, x: f.x + f.vx * t } : null;
  }

  /** 小鱼干的物理：挂在光标上 → 甩出去 / 自然落下 → 落地弹一下 */
  private updateFish(dt: number) {
    const f = this.fish;
    if (!f) return;
    f.t += dt;
    if (f.phase === 'held') {
      const c = this.treatOrigin();
      f.x = c.x + 10;
      f.y = c.y + 22;
      f.rot = Math.sin(f.t * 6) * 0.35; // 挂在光标上晃悠
      const v = this.cursorVel;
      const speed = Math.hypot(v.x, v.y);
      if (speed > f.peak.speed || this.state.time - f.peak.at > 0.2) f.peak = { vx: v.x, vy: v.y, speed, at: this.state.time };
      const flung = f.t > 0.35 && f.peak.speed > 900 && speed < f.peak.speed * 0.45;
      const rested = f.t > 0.6 && this.input.cursorIdle > 0.8;
      if (flung || rested || f.t > 5) {
        const k = flung ? 0.6 : 0;
        f.vx = flung ? clamp(f.peak.vx * k, -1500, 1500) : rand(-70, 70);
        f.vy = flung ? clamp(f.peak.vy * k, -1400, 900) : -160;
        f.vr = clamp(f.vx / 180, -9, 9) + rand(-2, 2);
        f.phase = 'flying';
        this.sfx('jump');
      }
      return;
    }
    if (f.phase === 'flying') {
      const prevY = f.y;
      f.vy += FISH_G * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
      const [left, right] = this.world.desktopSpan;
      if (f.x < left + 12 || f.x > right - 12) {
        f.x = clamp(f.x, left + 12, right - 12);
        f.vx *= -0.5;
      }
      const landY = this.world.landingYAt(f.x, prevY);
      if (f.vy > 0 && f.y >= landY) {
        f.y = landY;
        if (!f.bounced && f.vy > 350) {
          f.bounced = true;
          f.vy = -f.vy * 0.28;
          f.vx *= 0.5;
          f.vr *= 0.5;
        } else {
          f.phase = 'landed';
          f.onLedge = this.world.onLedge && landY === this.world.ledge?.y;
          f.vx = f.vy = 0;
          f.rot = 0;
          f.t = 0;
        }
      }
      return;
    }
    // 落地太久没人吃（比如猫被拎走了）就收起来
    if (f.t > 40) this.fish = null;
  }

  private updateFishChase(dt: number) {
    const s = this.state;
    const f = this.fish!;
    const px = this.world.petScreenX;
    s.lookAt = this.world.toLocal(f.x, f.y);

    if (f.phase === 'held') {
      // 鱼还在你手里：小跑到下面，仰头眼巴巴地看
      s.expression = 'love';
      this.runToward(f.x, 220, dt);
      return;
    }
    if (f.phase === 'flying') {
      s.expression = 'hunt';
      const mouth = this.renderer.anchors.mouth;
      const mouthY = this.world.y + mouth.y;
      // 站在窗口上、鱼却要掉到下面去：先跳下去
      if (this.world.onLedge && f.vy > 0) {
        const p = this.predictFish(f, this.world.landingYAt(f.x, f.y));
        if (p && this.world.landingYAt(p.x, f.y) !== this.world.supportY) {
          this.planJumpDown(p.x);
          return;
        }
      }
      // 盯着鱼会经过嘴巴高度的那个点跑
      const atMouth = f.y < mouthY ? this.predictFish(f, mouthY) : null;
      const landing = this.predictFish(f, this.world.supportY);
      const target = atMouth?.x ?? landing?.x ?? f.x;
      // 侧身奔跑时，嘴巴在重心前面。让嘴巴迎上鱼，不要让身体中心跑过接球点。
      const distance = target - px;
      const noseLead = (mouth.x - PET_X) * Math.sign(distance);
      const approach = Math.max(0, Math.abs(distance) - Math.max(0, noseLead));
      this.runToward(px + Math.sign(distance) * approach, 600, dt);
      // 时机到了：凌空一跃
      if (!this.hop && atMouth && f.vy > 0 && atMouth.t < 0.34 && atMouth.t > 0.1 && Math.abs(atMouth.x - px) < 60) {
        this.startHop(70);
      }
      // 嘴碰到鱼 = 接住
      const mx = this.world.x + mouth.x;
      if (Math.hypot(f.x - mx, f.y - mouthY) < 44) {
        this.fish = null;
        this.pendingEat = true;
        this.doubleJoy = true;
        this.needs.affection = clamp(this.needs.affection + 10, 0, 100);
        this.fx.burst('heart', mouth.x, mouth.y - 10, 6, 60);
        this.fx.burst('sparkle', mouth.x, mouth.y, 6, 70);
        this.say('treatCatch', true);
        this.sfx('happy');
        this.sfx('sparkle');
        s.expression = 'happy';
      }
      return;
    }
    // 没接住：装作若无其事，慢悠悠走过去吃
    if (!f.missLine) {
      f.missLine = true;
      this.say('treatMiss', true);
      this.flashExpr('smug', 2.5);
    }
    if (this.world.onLedge && !f.onLedge) {
      this.planJumpDown(f.x);
      return;
    }
    const side = px < f.x ? -1 : 1;
    const target = f.x + side * 38;
    this.runToward(target, 95, dt);
    if (Math.abs(target - this.world.petScreenX) < 8) {
      s.facing = side > 0 ? -1 : 1;
      this.fish = null;
      this.go('eat');
    }
  }

  private updateLaserChase(dt: number) {
    const s = this.state;
    const L = this.laser;
    L.t += dt;
    L.jumpCd -= dt;
    L.pounceCd -= dt;
    L.leapCd -= dt;
    // 玩累了 / 玩够了
    if (L.t > LASER_MAX || this.needs.energy < 12) {
      this.setLaser(false);
      this.go('loaf');
      this.renderer.trigger('blep');
      this.say('laserTired', true);
      return;
    }
    const dot = this.cursorScreen;
    const px = this.world.petScreenX;
    const surf = this.world.supportY;
    const dx = dot.x - px;
    const height = surf - dot.y;
    const dotSpeed = Math.hypot(this.cursorVel.x, this.cursorVel.y);
    L.still = dotSpeed < 60 ? L.still + dt : 0;
    s.expression = 'hunt';
    s.lookAt = this.input.cursor;
    this.needs.energy = clamp(this.needs.energy - 0.25 * dt, 0, 100);
    this.needs.fun = clamp(this.needs.fun + 1.5 * dt, 0, 100);

    L.nextLine -= dt;
    if (L.nextLine <= 0) {
      L.nextLine = rand(8, 14);
      this.say('laserChase', true);
    }

    // 红点绕着猫转圈 → 原地转圈追
    const cx = px;
    const cy = surf - 60;
    const ang = Math.atan2(dot.y - cy, dot.x - cx);
    if (Math.hypot(dot.x - cx, dot.y - cy) < 150 && dotSpeed > 150) {
      let d = ang - L.lastAng;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      L.spinAcc += d;
    }
    L.spinAcc *= Math.exp(-0.9 * dt);
    L.lastAng = ang;
    if (Math.abs(L.spinAcc) > Math.PI * 1.6 && L.spin <= 0) {
      L.spin = 1.2;
      L.spinAcc = 0;
      this.sfx('happy');
    }
    if (L.spin > 0) {
      L.spin -= dt;
      s.spin = true;
      this.run.v *= Math.exp(-8 * dt);
      s.moveSpeed = this.run.v;
      L.spinFlip -= dt;
      if (L.spinFlip <= 0) {
        L.spinFlip = 0.16;
        s.facing = s.facing > 0 ? -1 : 1;
        this.fx.emit('dust', PET_X + rand(-20, 20), GROUND_Y - 2);
      }
      return;
    }
    s.spin = false;

    // 红点停在窗口顶上 → 跳上去
    const w = this.world.fg;
    if (
      L.still > 0.6 && L.leapCd <= 0 && this.world.perchable(w) &&
      dot.x > w.x + 30 && dot.x < w.x + w.w - 30 && dot.y > w.y - 70 && dot.y < w.y + 25 &&
      !(this.world.onLedge && this.world.ledge?.hwnd === w.hwnd)
    ) {
      L.leapCd = 4;
      this.leapPlan = { x: dot.x, target: w };
      this.go('prepLeap');
      return;
    }
    // 站在窗口上、红点跑到下面去了 → 跳下来
    if (this.world.onLedge && dot.y > surf + 150 && L.still > 0.4 && L.leapCd <= 0) {
      L.leapCd = 4;
      this.planJumpDown(dot.x);
      return;
    }
    // 红点停在地上不动 → 压低、扭屁股、扑！
    if (L.still > 0.35 && height < 90 && height > -40 && Math.abs(dx) < 180 && L.pounceCd <= 0 && Math.abs(this.run.v) < 140 && !this.hop) {
      L.pounceCd = 2.5;
      this.laserPounce = true;
      this.go('hunt');
      this.duration = 0.45;
      return;
    }
    // 红点在头顶上方够得着的地方 → 原地跳起来拍
    if (height > 130 && height < 330 && Math.abs(dx) < 70 && L.jumpCd <= 0 && !this.hop && Math.abs(this.run.v) < 200) {
      L.jumpCd = 1.4;
      this.startHop(Math.min(110, height - 90));
    }
    this.runToward(dot.x, 560, dt);
  }

  /** 鼠标在身边猛甩会把它吓一跳 */
  private detectStartle() {
    const a = this.state.activity;
    if (this.working || this.startleCooldown > 0) return;
    if (!(a === 'idle' || a === 'loaf' || a === 'groom' || a === 'walk')) return;
    if (this.input.cursorSpeed > 3200 && this.cursorDistance() < 160) this.go('startled');
  }

  private updateLook() {
    const s = this.state;
    const a = s.activity;
    s.workGaze = null;
    if (a === 'sleep') {
      s.lookAt = null;
      return;
    }
    if (this.working && (a === 'idle' || a === 'loaf' || this.workStroll)) {
      const caret = s.time - this.lastPointerMoveAt >= 0.2 ? this.workCaret : null;
      const focus = caret ?? (this.input.cursorKnown ? this.cursorScreen : null);
      const t = s.time - this.lastWorkGlanceAt;
      s.workGaze = !this.workStroll && t < 1.1 && this.userIdleSeconds >= 1.5 ? Math.sin(Math.PI * t / 1.1) ** 2 : 0;
      s.lookAt = focus && this.world.toLocal(focus.x, focus.y);
      return;
    }
    if (a === 'walk') {
      // 停下张望时看别处（或看看光标），走路时看前方
      if (this.walkPause > 0) {
        s.lookAt = this.walkPauseLook ?? (this.cursorDistance() < 900 ? this.input.cursor : null);
        return;
      }
      s.lookAt = { x: PET_X + s.facing * 200, y: GROUND_Y - 120 };
      return;
    }
    if (a === 'sulk') {
      s.lookAt = { x: PET_X + s.facing * 200, y: GROUND_Y - 160 };
      return;
    }
    if (a === 'prepLeap' && this.leapPlan) {
      // 盯准落点
      const p = this.leapPlan;
      const ty = p.target ? p.target.y : this.world.monitors[p.groundMon ?? this.world.mon].y + this.world.monitors[p.groundMon ?? this.world.mon].h;
      s.lookAt = this.world.toLocal(p.x, ty - 20);
      return;
    }
    if (a === 'peek') {
      s.lookAt = this.peekPhase === 'watch' || this.peekPhase === 'in' ? this.input.cursor : null;
      return;
    }
    if (a === 'chase' || a === 'nuzzle') return; // 两者都要在本帧移动之后选注视点
    if (a === 'typing' && s.doze < 0.3 && this.fx.fireflies.length) {
      // 打字时盯着飘出来的萤火虫
      const f = this.fx.fireflies[0];
      s.lookAt = { x: f.x, y: f.y };
      return;
    }
    const tracking = this.input.cursorIdle < 3 || a === 'hunt' || a === 'pounce' || a === 'typing';
    if (tracking && this.cursorDistance() < 1400) {
      s.lookAt = this.input.cursor;
      return;
    }
    if (s.time > this.nextWanderLook) {
      this.nextWanderLook = s.time + rand(1.5, 4);
      this.wanderLook = chance(0.3) ? null : { x: PET_X + rand(-260, 260), y: GROUND_Y - rand(40, 260) };
    }
    s.lookAt = this.wanderLook;
  }

  private updateChatter(dt: number) {
    this.nextChatter -= dt * (0.3 + this.personality.chattiness);
    if (this.nextChatter > 0) return;
    this.nextChatter = rand(45, 110);
    if (this.state.activity !== 'idle') return;
    const h = new Date().getHours();
    if (this.world.onLedge && chance(0.6)) this.say('perchIdle');
    else if (h >= 0 && h < 5 && chance(0.6)) this.say('lateNight');
    else if (this.needs.fun < 30) this.say('bored');
    else this.say('idle');
  }

  // ───────────────────────────── 工具 ─────────────────────────────

  private say(key: LineKey, priority = false) {
    if (!priority && this.working) return;
    if (!priority && this.state.time - this.lastSpeakAt < 6) return;
    if (this.settings.muteChat && !priority) return;
    const pool = this.pet.lines[key];
    if (!pool?.length) return;
    let line = pick(pool);
    if (pool.length > 1 && line === this.lastLine) line = pick(pool);
    this.lastLine = line;
    this.lastSpeakAt = this.state.time;
    this.bubble.say(line, { priority });
  }

  private sfx(key: SoundKey, opts?: PlayOptions) {
    if (this.settings.sound) this.voice.play(key, opts);
  }

  /** 你正在工作（且开启了"工作时安静"） */
  get working() {
    return this.settings.quiet && !this.playing && this.userIdleSeconds < this.settings.idleBeforeRoam;
  }

  private get keepAwake() {
    return this.working || (!this.playing && this.userIdleSeconds < 2);
  }

  /** 你停手了多少秒（调试 / 显示用） */
  get userIdleSeconds() {
    return this.input.userIdle;
  }

  /** 工作中，安静的小动作各自出现。只有同一扇窗里的持续打字能约到短途散步。 */
  private updateWorkCompany(dt: number, typingResumed: boolean) {
    const s = this.state;
    const resting = s.activity === 'idle' || s.activity === 'loaf';
    const keyAge = s.time - this.lastKeyAt;
    const w = this.world.fg;
    if (this.input.keys) this.workCaret = this.input.caret;
    // 停笔后留一小会儿。滚动、切窗、窗口移开后只信仍在活动窗口内的新坐标。
    const caret = this.workCaret;
    if (caret && (!this.working || this.lastPointerMoveAt >= this.lastKeyAt || keyAge > 4 ||
        !w || caret.hwnd !== w.hwnd || caret.x < w.x || caret.x >= w.x + w.w || caret.y < w.y || caret.y >= w.y + w.h)) {
      this.workCaret = null;
    }
    if (this.working && resting) {
      // 一串键声停下来才抬一次眼。以停顿起点计时，绝不按每个键播放。
      if (keyAge >= 1.6 && keyAge - dt < 1.6 && this.sessionKeys >= 5 &&
          this.userIdleSeconds >= 1.5 && s.time - this.lastWorkGlanceAt >= 12) this.lastWorkGlanceAt = s.time;
      this.nextWorkGesture -= dt;
      const listen = typingResumed && this.lastWorkGesture !== 'earTwitch' && s.time - this.lastWorkGestureAt >= 8;
      if (listen || this.nextWorkGesture <= 0) {
        const gesture = listen ? 'earTwitch' : pick(WORK_GESTURES.filter(g => g !== this.lastWorkGesture));
        this.renderer.trigger(gesture);
        this.lastWorkGesture = gesture;
        this.lastWorkGestureAt = s.time;
        this.nextWorkGesture = rand(8, 16);
      }
    }

    const mouseTookOver = keyAge > 1.25 && this.userIdleSeconds < 0.4;
    const eligible = this.working && this.settings.roam && this.settings.perch && !this.commanded &&
      this.world.perchable(w) && keyAge <= 4 && !mouseTookOver;
    if (!eligible || this.typingWindow?.hwnd !== w.hwnd) this.typingWindow = null;

    const walking = this.workStroll;
    const boarding = s.activity === 'prepLeap' && this.leapPlan?.workBoarding;
    if (walking || boarding) {
      const hwnd = walking ? walking.hwnd : this.leapPlan?.target?.hwnd;
      if (!eligible || hwnd !== w.hwnd || (walking && (!this.world.onLedge || !this.world.perchIsForeground))) {
        this.go('idle');
      }
      return;
    }
    if (!eligible || !this.input.keys) return;
    this.typingWindow ??= { hwnd: w.hwnd, readyAt: s.time + rand(35, 55) };
    if (!resting || !this.world.onGround || this.world.peekOut || this.needs.energy < 35 || this.typingRate < 0.9 ||
        s.time < this.typingWindow.readyAt || s.time < this.nextWorkWalkAt) return;

    if (this.world.onLedge) {
      if (this.world.ledge?.hwnd === w.hwnd && this.world.perchIsForeground) this.beginWorkStroll(w.hwnd);
    } else if (this.perchCooldown <= 0) {
      const x = this.workBoardingX(w);
      if (x === null) return;
      // 预留本次机会，即使在起跳前切窗，也不会马上重试。
      this.nextWorkWalkAt = s.time + rand(WORK_WALK_MIN_GAP, WORK_WALK_MAX_GAP);
      this.leapPlan = { target: w, x, workBoarding: true };
      this.go('prepLeap');
    }
  }

  /** 只从当前屏幕就近跃上窗沿。窗口太远时把长距离接近留到用户停手。 */
  private workBoardingX(w: WinInfo): number | null {
    const area = this.world.area;
    if (w.y < area.y + 190 || w.y >= area.y + area.h - 80) return null;
    const [lo, hi] = this.world.visibleWalkSpan(w);
    if (hi - lo < 2 * WORK_WALK_MIN_ROOM) return null;
    const x = this.world.petScreenX;
    const landing = clamp(x, lo + 18, hi - 18);
    return Math.abs(landing - x) <= 220 ? landing : null;
  }

  private beginWorkStroll(hwnd: number) {
    const x = this.world.petScreenX;
    const [lo, hi] = this.world.localWalkSpan;
    const left = x - lo, right = hi - x;
    if (left < 0 || right < 0 || Math.max(left, right) < WORK_WALK_MIN_ROOM) return;
    const seconds = rand(3, 5);
    const want = seconds * this.personality.walkSpeed * 0.5;
    const dir = left >= want && right >= want ? (chance(0.5) ? 1 : -1) : (right > left ? 1 : -1);
    this.workStroll = { hwnd, dir, seconds, distance: Math.min(want, dir > 0 ? right : left) };
    this.nextWorkWalkAt = this.state.time + rand(WORK_WALK_MIN_GAP, WORK_WALK_MAX_GAP);
    this.go('walk');
  }

  private stepWorkStroll(walk: WorkStroll, dt: number) {
    // 每帧只迈出曲线上这一小段。拖动窗口时保持相对位置，缩窄时提前收步。
    const progress = (t: number) => {
      const u = clamp(t / walk.seconds, 0, 1);
      return u * u * (3 - 2 * u);
    };
    const t = this.state.activityTime;
    const stride = (progress(t) - progress(t - dt)) * walk.distance;
    const [lo, hi] = this.world.localWalkSpan;
    const x = this.world.petScreenX;
    if (x < lo || x > hi) { this.go('idle'); return; }
    const room = walk.dir > 0 ? hi - x : x - lo;
    const moved = this.world.moveX(walk.dir * Math.min(stride, room));
    this.state.moveSpeed = dt > 0 ? moved / dt : 0;
    if (t >= walk.seconds || stride >= room) this.go('idle');
  }

  /** 你开始工作了：正在溜达的猫就地坐下（主动命令、正在从屏幕外走回来的除外） */
  private settleDownIfWorking() {
    if (!this.working || this.commanded) return;
    const a = this.state.activity;
    // 打字时获准的短途由 updateWorkCompany 逐帧检查目标和输入。
    if (this.workStroll || (a === 'prepLeap' && this.leapPlan?.workBoarding)) return;
    if (a === 'typing' || a === 'facepaw') {
      this.stampAt = -1;
      this.pendingPop = null;
      this.go('loaf');
      return;
    }
    if (a !== 'walk' && a !== 'peek' && a !== 'hunt' && a !== 'prepLeap') return;
    // 探头时先走回可见处。真正起飞的 leap / pounce 交给落地逻辑。
    if (this.world.peekOut > 0 && !this.insideScreen()) {
      if (a === 'peek') this.leavePeek();
      return;
    }
    this.afterWalk = null;
    this.presetWalk = null;
    this.leapPlan = null;
    this.seeking = false;
    this.go('idle');
  }

  private flashExpr(expr: Expression, seconds: number) {
    this.exprOverride = { expr, until: this.state.time + seconds };
  }

  private faceCursorIfNear() {
    const c = this.input.cursor;
    if (this.input.cursorIdle < 2 && Math.abs(c.x - PET_X) > 70 && this.cursorDistance() < 900) {
      this.state.facing = c.x > PET_X ? 1 : -1;
    }
  }

  private cursorDistance() {
    if (!this.input.cursorKnown) return Infinity;
    const c = this.input.cursor;
    return Math.hypot(c.x - PET_X, c.y - (GROUND_Y - 80));
  }

  private cursorScreenX() {
    return this.world.x + this.input.cursor.x;
  }
}
