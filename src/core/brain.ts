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
  TreasureId,
  TrickId,
  Vec2,
  FishingPrize,
} from '../pets/types';
import type { CaretPoint, OverlayMode, OverlayState, WinInfo } from '../platform';
import type { Bubble } from './bubble';
import { MOUTH_FISH, type Fx } from './fx';
import { chance, clamp, damp, lerp, pick, rand, weightedPick } from './math';
import { AWAY } from './pace';
import { FOLLOW_CENTER, MouseFollow } from './mouse-follow';
import { CursorOrbit, FollowPlay, isFollowTrick, ORBIT_REACH, PLAY_TIMING, type FollowGesture } from './follow-play';
import { CHEW_SPEED, GROOM_SPEED, WALK_STRETCH_SECONDS } from './rhythm';
import { GROUND_Y, PET_X } from './stage';
import {
  ASKED_ONLY, dangling, drawFortune, DRY_SPAN, LEDGE_ROOM, LEDGE_TRICKS, MAX_REDRAWS, POKED_TO, ROPE_SPAN, SHOW_AT, SNATCH_AT, STUCK_SPAN, POP_AT, TRICKS,
} from './tricks';
import { Balance, Pendulum } from './balance';
import { DeskPlay } from './desk-play';
import { LedgeCup } from './cup';
import { ACCESSORY_META, CompanionBook, FOCUS_BREAK } from './companion';
import { FishingTrip, SETTLE_END } from './fishing';
import { YarnBall } from './yarn';
import { BLOOM, Garden, GROW, PET_FLOWER, type FlowerSpecies, type GardenSave } from './garden';
import { DEFAULT_BED, NEST, NEST_ROOM, type BedId } from './bed';
import { resolveSeason, type Season, type SeasonSetting } from './season';
import { BOX_TIME, MAX_BOX_SWATS, cardboardBoxHitTest as hitTestCardboardBox, sniffDip, toCardboardBoxView, type CardboardBoxState, type CardboardBoxView } from './cardboard';
import type { KnockReason, World } from './world';
import type { AgentReaction, AgentStats } from './agent';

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
  /** 本帧实际输入的可显示字符。 */
  text: string;
  /** 左键按住时由戳、拖拽处理。 */
  pointerDown: boolean;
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

export interface TypingSave {
  date: string;
  count: number;
}

export interface TypingStatus extends TypingSave {
  recent: string;
  lastInputAt: number;
}

export interface Settings {
  roam: boolean;
  /** 主动追随光标，可在桌面中央跑动。与闲时自由活动的偏好分开保存。 */
  followMouse?: boolean;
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
  /** 截图时隐藏猫咪及其桌面特效 */
  hideInScreenshots: boolean;
  /** 你停手多少秒后它才开始自由活动 */
  idleBeforeRoam: number;
  /** 桌宠大小（相对原画的倍数）。缺省时由系统按屏幕大小自动决定；大脑本身不使用它。 */
  size?: number;
  /** 窗沿花圃的季节；缺省或 auto 时跟随日期 */
  season?: SeasonSetting;
  /** 睡哪个猫窝 */
  bed?: BedId;
}

type NuzzlePhase = 'approach' | 'rub' | 'pass' | 'turn' | 'return' | 'rubAgain';
interface NuzzleVisit {
  spot: Vec2; // 屏幕坐标。猫挪动窗口时，停着的光标仍在同一个点。
  side: 1 | -1;
  phase: NuzzlePhase;
  t: number;
  firstStop: number;
}

/** 走钢丝时左右各迈一步走多远（舞台像素） */
const ROPE_STRIDE = 20;
/** 小鱼干的重力（逻辑像素/秒²） */
const FISH_G = 1700;
/** 激光笔模式最长持续时间：玩够了就累了 */
const LASER_MAX = 90;
/** 边缘的毛线球慢到这个速度后，猫才伸爪把它拨回来。 */
const YARN_HOOK_SPEED = 85;
/** 专注多久提醒休息（番茄钟） */
export { FOCUS_BREAK } from './companion';
/** 电脑长时间无操作多久后进入静默休眠（秒） */
export const HIBERNATE_IDLE = AWAY.hibernateAfter;
const CLOSE_THREAT_COOLDOWN = 150;
const CLOSE_PAW_GAP = 49; // 脚底中心到悬爪的默认距离（舞台像素），渲染器可按体型给出 closePawGap
const smoothstep = (t: number) => t * t * (3 - 2 * t);

type GardenJobStage = 'walk' | 'dig' | 'seed' | 'water' | 'pop' | 'pick';

const ease = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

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
  /** 落脚窗沿和鱼相对于窗口左边的位置。 */
  ledge: { hwnd: number; offsetX: number } | null;
  missLine: boolean;
}

/** AI 改代码时猫"踩"出来的字符 */
const AGENT_GLYPHS: readonly [string, 'char' | 'symbol' | 'enter'][] = [
  ['{', 'symbol'], ['}', 'symbol'], [';', 'symbol'], ['(', 'symbol'], [')', 'symbol'], ['=', 'symbol'],
  ['<', 'symbol'], ['/', 'symbol'], ['>', 'symbol'], ['f', 'char'], ['n', 'char'], ['x', 'char'],
  ['i', 'char'], ['o', 'char'], ['↵', 'enter'],
];

/** 不允许被"自主决策"打断的行为 */
const LOCKED: ReadonlySet<Activity> = new Set([
  'dragged', 'falling', 'pounce', 'eat', 'prepLeap', 'leap',
  'threatClose', 'cupPush', 'cardboardBox', 'fishing', 'ledgeHang', 'bellyUp', 'trick', 'nest',
]);

/** 探头时宠物中心越出屏幕边缘的距离：完全躲起来 / 探出半个脑袋 */
const PEEK_HIDE = 120;
const PEEK_OUT = 38;

/** 毛线球收尾：缠成一团（tangle）或抱着球趴下（hug） */
interface YarnEnd {
  kind: 'tangle' | 'hug';
  stage: number;
  t: number;
  flip: number;
}

interface CloseThreatPlan {
  hwnd: number;
}

interface LeapPlan {
  /** 落点（屏幕 x） */
  x: number;
  /** 跳上去的窗口；null = 跳到任务栏 */
  target: WinInfo | null;
  groundMon?: number;
  /** 追逐道具而跨屏，蓄力期间仍要确认目标在对面。 */
  chaseScreen?: boolean;
  /** 从任务栏走访打字窗口，抵达后安静地走一小段。 */
  workBoarding?: boolean;
  /** 起跳时说的话 */
  line?: LineKey;
  /** 落地后蹲到窗口右上角举爪威胁关闭键。 */
  closeThreat?: boolean;
  /** 落地后立刻在窗沿触发一次慢动作推水杯。 */
  cupPush?: boolean;
  /** 落地后立刻在窗沿坐下钓鱼。 */
  fishing?: boolean;
  /** 落地后在窗沿上种花 / 浇水 / 摘花 */
  garden?: 'plant' | 'water' | 'pick';
  /** 落地后表演一段窗沿动作 */
  trick?: TrickId;
}

/**
 * 通用行为大脑：需求驱动 + 性格加权的状态机。
 * 它只决定"做什么、什么表情、看哪里"，具体怎么动由各 IP 的渲染器演绎。
 */
export class Brain {
  readonly deskPlay = new DeskPlay();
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
    headPet: null,
    nuzzle: null,
    ledge: false,
    windowSlip: null,
    ledgePrank: null,
    fishing: null,
    peek: 0,
    skid: 0,
    spin: false,
    doze: 0,
    wardrobe: { item: null },
    displayTreasure: null,
    focusReward: 0,
  };
  needs: Needs = { energy: 85, fun: 70, affection: 60 };

  private duration = 5;
  private exprOverride: { expr: Expression; until: number } | null = null;
  private blushTarget = 0;
  private nextMicro = 2;
  private nextResettleAt = 6;
  private nextShakeAt = 0;
  private nextDream = 0;
  private nextWorkGesture = rand(4, 8);
  private lastWorkGestureAt = -Infinity;
  private lastWorkGlanceAt = -Infinity;
  private workCaret: CaretPoint | null = null;
  private lastPointerMoveAt = -Infinity;
  private manualSleep = false;
  private idleHibernate = false;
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
  private nextWalkStretchAt = 0;
  private walkPauseLook: { x: number; y: number } | null = null;
  private seeking = false;
  private visit: NuzzleVisit | null = null;
  private lastNuzzleSpot: Vec2 | null = null;
  private nextNuzzle = 0;
  private pokeTimes: number[] = [];
  private strokeAcc = 0;
  private crownDwell = 0;
  private crownAway = 0;
  private crownEffort = 0;
  private lastCursor: Vec2 | null = null;
  private typingRate = 0;
  private startleCooldown = 0;
  /** 菜单等主动命令触发的行为，不受"工作时安静"限制 */
  private commanded = false;

  // —— 玩耍：激光笔 / 扔小鱼干 ——
  private fish: FishToss | null = null;
  private laser = { on: false, t: 0, still: 0, highWatch: 0, spin: 0, spinFlip: 0, spinAcc: 0, lastAng: 0, jumpCd: 0, pounceCd: 2, leapCd: 0, nextLine: 6 };
  /** 冲刺状态：速度、是否在急刹 */
  private run = { v: 0, skidding: false, dustT: 0, stepT: 0 };
  private readonly follow = new MouseFollow();
  private readonly followPlay = new FollowPlay();
  private readonly cursorOrbit = new CursorOrbit();
  private returningFromFollow: { done?: (landed: boolean) => void } | null = null;
  /** 窗口内的原地起跳（接鱼、扑高处的红点） */
  private hop: { t: number; dur: number; h: number } | null = null;
  /** 毛线球：挂在光标下 / 在地上滚，猫追着拍 */
  private yarn: YarnBall | null = null;
  private yarnGame = {
    bats: 0, goal: 7, time: 0, swatCd: 0, pounceCd: 0, pendingSwat: -1,
    swatKind: 'side' as 'side' | 'up', line: 0, pouncing: false, end: null as YarnEnd | null,
    /** 猫站在球的哪一侧（带滞回，球从脚下滚过时不来回翻） */
    side: 1 as 1 | -1,
    /** 挂着的球左右摆，猫跟的是摆动的平均位置 */
    aimX: NaN,
  };
  // 固定初值：构造时不额外消耗随机数。
  private nextYarnAt = 240;
  /** 花圃自然生长用的真实时钟（Date.now 毫秒）；0 表示还没开始计时 */
  private gardenClock = 0;
  private seasonCheckAt = 0;
  private seasonWas: SeasonSetting | undefined;
  /** 睡着时盖的小毛毯：reach 是拉到的最高处，away / still 是光标离开、停住的时长 */
  private blanket: { cover: number; reach: number; color: number; tucked: boolean; away: number; still: number; slipping: boolean } | null = null;
  private blanketPrevY: number | null = null;
  /** 睡着时，鼠标在猫身边以外累计挪动的距离 */
  private sleepStir = 0;
  private stirPrev: Vec2 | null = null;
  /** 举腿舔毛：每第三次舔毛换成举腿；ending 为开始放下腿的时刻（-1 未开始） */
  private groomTurns = 0;
  /** 跳跃动画的时钟：dur 本次飞行时长，landT 落地缓冲进度（-1 未在缓冲） */
  private leapLandT = -1;
  /** 偷光标：猫的进度，以及画在特效层上的假光标替身（猫放手后它还要掉落、淡出） */
  private heist: {
    stage: 'sneak' | 'grab' | 'drag' | 'guard'; t: number; cursor: Vec2; side: 1 | -1;
    dist0: number; paused: boolean; pauseT: number; acted: boolean;
  } | null = null;
  private heistFake: {
    x: number; y: number; vx: number; vy: number; rot: number; vr: number;
    held: boolean; grabT: number; alpha: number; landed: boolean; t: number;
  } | null = null;
  // 固定初值：构造时不额外消耗随机数。
  private nextHeistAt = 200;
  /** 窗沿小花圃（换搭子时保留，混种出一片混搭花园） */
  private readonly garden = new Garden();
  private hadMovingOverlayProp = false;
  private landedFishX?: number;
  private landedFishY?: number;
  private gardenJob: { kind: 'plant' | 'water' | 'pick'; stage: GardenJobStage; t: number; u: number; side: 1 | -1; anchorId?: number; cloudEndId?: number; beat: number; drip?: number; watered?: number; wait?: number; settled?: boolean } | null = null;
  private earFlowerUntil = 0;
  private butterflyWatch = false;
  private flowerSniff: { t: number; dir: 1 | -1; catnip: boolean } | null = null;
  private nextFlowerSniff = 40;
  // 固定初值：构造时不额外消耗随机数。
  private nextGardenAt = 320;
  private legLick = { lickT: 0, caughtT: 0, awayT: 0, ending: -1, caught: false, said: false };
  private loafTurns = 0;
  private bellyTrapsLanded = 0;
  private nextTrickAt = 45;
  private lastTrick: TrickId | null = null;
  private rope: Balance | null = null;
  private hangSwing: Pendulum | null = null;
  private ledgeSeen = 0;
  private bellyMeta = { rubT: 0, awayT: 0, phaseT: 0, ignoreT: 0, headT: 0, scoots: 0, nextBeat: 0, lickCount: 0, busted: false };
  private laserPounce = false;
  private lastLaserStrike: Vec2 | null = null;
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
  private facepawCd = 0;
  private concernShown = false;
  private fireflyKeys = 0;
  private swatCd = 0;
  private pendingPop: import('./fx').Firefly | null = null;
  private typingDay = this.dayKey();
  private typingToday = 0;
  private typingRecent = '';
  private typingLastInputAt = -Infinity;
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
  /** 当前或即将执行的窗口右上角威胁动作。只存句柄，矩形每帧从桌面快照取。 */
  private closeThreat: CloseThreatPlan | null = null;
  private nextCloseThreatAt = 0;
  private lastAttentionAt = 0;
  /** 窗沿上的小恶作剧，既可由菜单触发，也会在闲置时偶尔出现。 */
  private cup: LedgeCup | null = null;
  private nextCupPrank = rand(18, 34);
  private fishingTrip: FishingTrip | null = null;
  // 固定初值：构造时不额外消耗随机数，自检里按固定种子复现的行为序列保持不变。
  private nextFishing = 90;
  /** 刚钓上来的小鱼干已经落在窗沿上：吃的时候直接用它，不再从无到有长出来。 */
  private caughtFish = false;
  /** 任务栏纸箱恶作剧，纸箱坐标独立于宠物窗口。 */
  private cardboardBox: CardboardBoxState | null = null;
  private nextCardboardBoxAt = rand(24, 42);
  private focusModeEnabled = false;
  /** AI 陪写代码：钓鱼等 AI 干完（从何时开始等）、假装打字剩余秒数、捂脸冷却 */
  private agentFishHold = false;
  private agentFishSince = 0;
  private agentTypeT = 0;
  private agentTypeNext = 0;
  private agentFailCd = 0;
  private agentFacepaw = false;

  // —— 桌面环境 ——
  private leapPlan: LeapPlan | null = null;
  /** 散步到目的地之后接着做什么 */
  private afterWalk: 'leap' | 'peek' | 'closeThreat' | 'cupPush' | 'fishing' | 'garden' | 'trick' | 'nest' | null = null;
  /** 在窝里的第几觉、第几个梦；摸了它还会呼噜多久；是不是被哄进窝的 */
  private sleepTurns = 0;
  private dreamTurns = 0;
  private nestPurr = 0;
  private nestAsked = false;
  private nestBeat = 0;
  private afterWalkTrick: TrickId = 'chinUp';
  private afterWalkGarden: 'plant' | 'water' | 'pick' = 'plant';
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
  /** 窗沿挂边连续获救次数（>=3 次触发淡定信任彩蛋） */
  private rescueStreak = 0;
  private surfDustT = 0;
  private surfSkidCd = 0;
  private hangSweatT = 0;
  private lastRightingProgress = 0;
  private input: FrameInput = { cursor: { x: -999, y: -999 }, cursorKnown: false, caret: null, cursorSpeed: 0, cursorIdle: 99, userIdle: 0, keys: 0, enter: 0, back: 0, space: 0, text: '', pointerDown: false, hover: null };

  constructor(
    private pet: PetDefinition,
    private renderer: PetRenderer,
    private world: World,
    private fx: Fx,
    private bubble: Pick<Bubble, 'say' | 'hide'>,
    private voice: PetVoice,
    public settings: Settings,
    private readonly companion: CompanionBook = new CompanionBook(),
  ) {
    world.onLand = (impact, surface) => this.onLand(impact, surface.kind === 'ledge');
    world.onKnocked = (reason) => this.onKnocked(reason);
    world.onHangStart = (side) => this.onHangStart(side);
    world.onHangRescued = (side) => this.onHangRescued(side);
    world.onMonitorChange = () => {
      if (this.state.activity !== 'dragged' && chance(0.6)) this.say('newScreen');
    };
  }

  get typingStatus(): TypingStatus {
    this.rollTypingDay();
    return { date: this.typingDay, count: this.typingToday, recent: this.typingRecent, lastInputAt: this.typingLastInputAt };
  }

  get typingSave(): TypingSave {
    this.rollTypingDay();
    return { date: this.typingDay, count: this.typingToday };
  }

  restoreTyping(record?: TypingSave) {
    this.rollTypingDay();
    if (!record || record.date !== this.typingDay) return;
    this.typingToday = Number.isFinite(record.count) ? Math.max(0, Math.round(record.count)) : 0;
  }

  get companionState() {
    return this.companion.panelState;
  }

  get companionSnapshot() {
    return this.companion.snapshot;
  }

  get focusMode() {
    return this.focusModeEnabled;
  }

  get focusRemaining() {
    return this.focusModeEnabled ? Math.max(0, FOCUS_BREAK - this.focusT) : 0;
  }

  toggleFocusMode(): boolean {
    if (this.focusModeEnabled) {
      this.focusModeEnabled = false;
      this.focusT = 0;
      this.commanded = false;
      this.state.wardrobe = this.companion.wardrobe(new Date(), false);
      if (LOCKED.has(this.state.activity) || this.state.activity === 'loaf' || this.state.activity === 'idle') this.go('idle');
      return true;
    }
    if (this.playing || this.state.activity === 'dragged' || this.state.activity === 'falling') return false;
    this.focusModeEnabled = true;
    this.agentFishHold = false;
    this.focusT = 0;
    this.commanded = true;
    this.state.wardrobe = this.companion.wardrobe(new Date(), true);
    this.cup = null;
    this.dropYarn();
    this.fishingTrip = null;
    this.state.ledgePrank = null;
    this.state.fishing = null;
    if (this.state.activity !== 'loaf') this.go('loaf');
    return true;
  }

  equipAccessory(id: import('../pets/types').AccessoryId | null): boolean {
    const ok = this.companion.equip(id);
    if (ok) this.state.wardrobe = this.companion.wardrobe(new Date(), this.focusModeEnabled);
    return ok;
  }

  setDisplayedTreasure(id: TreasureId | null): boolean {
    const ok = this.companion.setDisplayedTreasure(id);
    if (ok) this.state.displayTreasure = this.companion.snapshot.displayedTreasure;
    return ok;
  }

  celebrateTicket(): boolean {
    if (this.state.activity === 'sleep' || this.focusModeEnabled || LOCKED.has(this.state.activity)) return false;
    this.renderer.trigger('hop');
    this.renderer.trigger('meow');
    this.sfx('happy');
    this.fx.burst('sparkle', this.renderer.anchors.headTop.x, this.renderer.anchors.headTop.y + 18, 8, 56);
    this.flashExpr('happy', 2.4);
    this.bubble.say(
      pick([
        '小票打好啦，快发群里炫耀一下本喵！',
        '盖好猫爪章了，本周摸鱼认证通过～',
        '嘿嘿，这周的战绩本喵都很满意！',
      ]),
      { priority: true, duration: 4.2 },
    );
    return true;
  }

  canStartVisit(): boolean {
    const s = this.state;
    const surfaceReady = this.world.onGround || this.world.onLedge;
    const resting = s.activity === 'idle' || s.activity === 'loaf' || s.activity === 'groom';
    return (
      !this.idleHibernate &&
      this.settings.roam && !this.settings.followMouse &&
      !this.focusModeEnabled &&
      !this.working &&
      !this.playing &&
      !this.propsActive &&
      surfaceReady &&
      this.world.peekOut <= 0 &&
      !this.cardboardBox &&
      !this.fishingTrip &&
      !this.cup &&
      resting
    );
  }

  prepareForVisit() {
    this.prepareForHandover();
  }

  /** facing：特效层里在岗猫收尾时的朝向，接回主窗口时保持一致。 */
  finishVisit(facing?: 1 | -1) {
    this.companion.recordVisit();
    this.needs.fun = clamp(this.needs.fun + 6, 0, 100);
    if (facing) this.state.facing = facing;
    this.state.activity = 'idle';
    this.state.activityTime = 0;
    this.state.expression = 'happy';
    this.state.moveSpeed = 0;
    this.state.lookAt = null;
    this.exprOverride = null;
    this.duration = rand(4, 7);
    this.flashExpr('happy', 1.6);
  }

  // ───────────────────────────── 对外事件 ─────────────────────────────

  greet() {
    const h = new Date().getHours();
    const key: LineKey = h < 5 ? 'greetNight' : h < 11 ? 'greetMorning' : h < 17 ? 'greetNoon' : h < 22 ? 'greetEvening' : 'greetNight';
    this.renderer.trigger('meow');
    this.sfx('greet');
    this.say(key, true);
  }

  /** 开始摸鱼换班演出前收起当前动作、道具与泡泡，让在岗猫干净入场。 */
  prepareForHandover() {
    const s = this.state;
    // 换班期间由双猫演出接管画面。保留桌面落脚点，新角色从静止开始追。
    if (s.follow) {
      this.follow.stop();
      this.resetFollowPlay();
      s.follow.vertical = 0;
      s.follow.crouch = false;
    }
    this.fish = null;
    this.dropYarn();
    this.heist = null;
    this.heistFake = null;
    this.gardenJob = null;
    this.garden.cloud = null;
    this.laser.on = false;
    this.laserPounce = false;
    this.lastLaserStrike = null;
    this.afterWalk = null;
    this.agentFishHold = false;
    this.presetWalk = null;
    this.leapPlan = null;
    this.seeking = false;
    this.cup = null;
    this.fishingTrip = null;
    this.cardboardBox = null;
    this.closeThreat = null;
    this.visit = null;
    this.workStroll = null;
    this.typingWindow = null;
    this.caughtFish = false;
    this.manualSleep = false;
    this.idleHibernate = false;
    this.commanded = false;
    this.exprOverride = null;
    this.pendingEat = false;
    this.doubleJoy = false;
    this.hop = null;
    this.leapLandT = -1;
    this.voice.setLoop('purr', 0);
    this.fx.clear();
    this.bubble.hide();
    Object.assign(s, {
      activity: 'idle' as Activity,
      activityTime: 0,
      expression: 'neutral' as Expression,
      moveSpeed: 0,
      airborne: 0,
      leap: null,
      purring: false,
      blush: 0,
      headPet: null,
      nuzzle: null,
      windowSlip: null,
      ledgePrank: null,
      fishing: null,
      handoverSwat: null,
      ledgeSurf: null,
      ledgeHang: null,
      airRighting: null,
      bellyTrap: null,
      closeThreatTip: undefined,
      boxSniff: undefined,
      walkStretch: undefined,
      peek: 0,
      skid: 0,
      spin: false,
      doze: 0,
      workGaze: null,
      lookAt: null,
    });
  }

  /** 接过演出镜像，或把同一只猫更新为新外观，保留正在进行的互动。 */
  adoptRenderer(renderer: PetRenderer, pet = this.pet) {
    this.pendingPop = null;
    this.renderer = renderer;
    this.pet = pet;
  }

  /** 换班完成后热切换角色定义、渲染器和声音。 */
  swapPet(pet: PetDefinition, renderer: PetRenderer, voice: PetVoice, facing: 1 | -1) {
    this.deskPlay.stop();
    this.state.deskGesture = null;
    this.pendingPop = null;
    this.pet = pet;
    this.renderer = renderer;
    this.voice = voice;
    this.state.activity = 'idle';
    this.state.activityTime = 0;
    this.state.expression = 'happy';
    this.state.facing = facing;
    this.state.moveSpeed = 0;
    this.state.lookAt = null;
    this.exprOverride = null;
    this.duration = rand(4, 7);
    this.nextChatter = this.state.time + rand(18, 35);
    this.renderer.trigger('meow');
    const h = new Date().getHours();
    const key: LineKey = h < 5 ? 'greetNight' : h < 11 ? 'greetMorning' : h < 17 ? 'greetNoon' : h < 22 ? 'greetEvening' : 'greetNight';
    this.say(key, true);
  }

  poke(zone: HitZone, at?: Vec2) {
    const s = this.state;
    if (this.deskPlay.game) { this.go('idle'); return; }
    this.idleHibernate = false;
    this.lastAttentionAt = s.time;
    const p = this.personality;
    if (zone === 'gum') {
      if (s.trick?.id === 'bubblegum' && s.trick.time < POP_AT) {
        s.trick.poppedAt = s.trick.time;
        this.commanded = true;
      }
      return;
    }
    if (zone === 'soul') {
      if (s.trick?.id === 'soulOut' && s.trick.time < SNATCH_AT) {
        s.trick.poppedAt = s.trick.time;
        this.commanded = true;
      }
      return;
    }
    if (zone === 'lift') {
      const trick = s.trick;
      if (trick?.id === 'chinUp' && trick.poppedAt === undefined && trick.time >= STUCK_SPAN[0] && trick.time < STUCK_SPAN[1]) {
        trick.poppedAt = trick.time;
        this.commanded = true;
        this.needs.affection = clamp(this.needs.affection + 4, 0, 100);
      }
      return;
    }
    if (zone === 'pin') {
      const trick = s.trick;
      if (trick?.id === 'airDry' && trick.poppedAt === undefined && trick.time >= DRY_SPAN[0] && trick.time < DRY_SPAN[1]) {
        trick.poppedAt = trick.time;
        trick.pin = (at?.x ?? 0) >= PET_X ? 1 : -1;
        this.commanded = true;
      }
      return;
    }
    if (zone === 'nudge') {
      if (s.trick?.id === 'tightrope' && s.trick.time < ROPE_SPAN[1]) {
        this.rope?.nudge((at?.x ?? 0) >= PET_X ? 1 : -1);
        this.sfx('tap', { intensity: 0.3 });
      }
      return;
    }
    if (zone === 'slip') {
      const trick = s.trick;
      if (trick?.id === 'hairballFortune' && (trick.redraws ?? 0) < MAX_REDRAWS) {
        trick.redraws = (trick.redraws ?? 0) + 1;
        trick.fortune = drawFortune(trick.fortune);
        // 回到亮签的那一刻，留足时间看新的签。
        trick.time = trick.redrawnAt = Math.min(trick.time, SHOW_AT);
        this.sfx('sparkle', { intensity: 0.5 });
      }
      return;
    }
    if (s.headPet) this.go('idle');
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
    if (s.activity === 'bellyUp' && s.bellyTrap) {
      const B = s.bellyTrap;
      if (B.roll >= 0.7 && (B.phase === 'invite' || B.phase === 'rub')) {
        if (zone === 'belly') this.triggerBellyKick();
        else if (zone === 'head') this.triggerBellyBusted();
      }
      return;
    }
    if (s.activity === 'ledgeHang') {
      this.world.rescueHang();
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
    this.returningFromFollow?.done?.(false);
    this.returningFromFollow = null;
    this.state.follow = undefined;
    this.follow.stop();
    this.resetFollowPlay();
    this.idleHibernate = false;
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
    if (this.focusModeEnabled || this.fish || this.laser.on || this.yarnPlaying || LOCKED.has(this.state.activity)) return;
    const c = this.treatOrigin();
    this.fish = {
      phase: 'held', x: c.x + 10, y: c.y + 22, vx: 0, vy: 0, rot: 0, vr: 0, t: 0,
      peak: { vx: 0, vy: 0, speed: 0, at: 0 }, bounced: false, ledge: null, missLine: false,
    };
    this.sfx('treatRustle');
    this.say('treatSpot', true);
    this.renderer.trigger('earTwitch');
    if (!LOCKED.has(this.state.activity)) this.go('chase');
  }

  get laserOn() {
    return this.laser.on;
  }

  setLaser(on: boolean) {
    if (on && this.focusModeEnabled) return;
    if (on === this.laser.on) return;
    const L = this.laser;
    if (on) {
      if (LOCKED.has(this.state.activity)) return;
      this.lastLaserStrike = null;
      if (this.fish?.phase === 'held') this.fish = null;
      if (this.yarn) this.dropYarn();
      Object.assign(L, { on: true, t: 0, still: 0, highWatch: 0, spin: 0, spinAcc: 0, jumpCd: 0, pounceCd: 2, leapCd: 0, nextLine: rand(5, 9) });
      this.say('laserStart', true);
      this.sfx('preyChirp');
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
    return this.laser.on ? 'laser' : this.fish || this.cup || this.yarn || this.heistFake || this.garden.needsOverlay ? 'passive' : 'off';
  }
  get overlayState(): OverlayState {
    const f = this.fish;
    return {
      laser: this.laser.on,
      fish: f ? { x: f.x, y: f.y - 6, rot: f.rot } : null,
      cup: this.cup?.overlay ?? null,
      yarn: this.yarn?.overlay ?? null,
      garden: this.garden.overlay,
      heist: this.heistFake ? { x: this.heistFake.x, y: this.heistFake.y, rot: this.heistFake.rot, alpha: this.heistFake.alpha } : null,
    };
  }

  forceSleep() {
    if (LOCKED.has(this.state.activity)) return;
    this.go('sleep');
    this.manualSleep = true;
  }

  /** 进猫窝睡觉。身边放不下就先走到宽敞的地方；窗沿也行，只要够宽。 */
  nestNow(requested = true): boolean {
    const s = this.state, w = this.world;
    if (this.focusModeEnabled || this.playing || this.propsActive || this.idleHibernate || LOCKED.has(s.activity) || s.nest ||
        s.activity === 'garden' || s.activity === 'heist' || w.peekOut || !(w.onGround || w.onLedge)) return false;
    const { area } = w, ledge = w.onLedge ? w.ledge : null;
    const lo = Math.max(area.x, ledge ? ledge.x : -Infinity) + NEST_ROOM;
    const hi = Math.min(area.x + area.w, ledge ? ledge.x + ledge.w : Infinity) - NEST_ROOM;
    if (lo > hi) return false;
    const x = clamp(w.petScreenX, lo, hi);
    this.nestAsked = requested;
    if (Math.abs(x - w.petScreenX) > 10) {
      if (!requested && !this.settings.roam) return false;
      this.presetWalk = x;
      this.afterWalk = 'nest';
      this.seeking = false;
      this.commanded = requested;
      this.go('walk');
      return true;
    }
    this.go('nest');
    this.commanded = requested;
    return true;
  }

  /** 换猫窝。正睡在窝里时直接在身下换掉。 */
  setBed(bed: BedId) {
    this.settings.bed = bed;
    const nest = this.state.nest;
    if (!nest || nest.bed === bed) return;
    nest.bed = bed;
    this.sfx('pop', { intensity: 0.5 });
  }

  /** 自己犯困了：一次睡窝里，一次随地打盹。 */
  private dozeOff() {
    if (this.working || this.world.onLedge || ++this.sleepTurns % 2 === 0 || !this.nestNow(false)) this.go('sleep');
  }

  wake() {
    this.idleHibernate = false;
    if (this.state.activity === 'sleep' || this.state.activity === 'loaf') this.wakeUp();
  }

  dropFromSky() {
    this.go('falling');
  }

  /** 立刻尝试跳上当前前台窗口（菜单 / 调试用） */
  perchNow(): boolean {
    if (this.focusModeEnabled || LOCKED.has(this.state.activity) || this.world.onLedge) return false;
    const c = this.world.perchCandidate();
    if (!c || !this.planPerch(c, true)) return false;
    this.commanded = true;
    return true;
  }

  /**
   * AI 陪写代码：开工时跳上它的窗口盯着、改代码时跟着踩键盘、等批准时越催越凶、
   * 干得久就坐下钓鱼（收竿时成败决定钓上小鱼干还是 bug）、失败捂脸、修好欢呼、提交盖章。
   * 只有"等你批准"会打断正在进行的事；陪学模式和正在玩的时候不凑热闹。
   */
  agentReact(r: AgentReaction) {
    const s = this.state;
    const a = s.activity;
    const busy = LOCKED.has(a) || this.playing || !!s.follow;
    const calm = !this.focusModeEnabled && !busy;
    const chatty = !this.settings.muteChat;
    const head = this.renderer.anchors.headTop;
    if (this.agentFishHold && (r.kind === 'cancelFishing' || (r.kind === 'done' && r.fishing))) {
      this.agentFishHold = false;
      if (this.afterWalk === 'fishing') this.afterWalk = null;
      if (this.leapPlan?.fishing) this.leapPlan.fishing = false;
      if (this.fishingTrip?.holding) {
        if (r.kind === 'cancelFishing') this.fishingTrip.cancel();
        else if (this.fishingTrip.release(r.failed ? 'bug' : 'fish') && !r.failed) this.feedGarden(0.3);
        return;
      }
    }
    if (r.kind === 'cancelFishing') return;
    if (this.idleHibernate) return;
    if (a === 'sleep' && r.kind !== 'waiting' && r.kind !== 'done') return;
    switch (r.kind) {
      case 'start': {
        if (!calm || a === 'sleep') return;
        const fg = this.world.fg;
        // 提交任务时记下的窗口仍在前台，才跳上去；你已经切走了就原地看着。
        const same = !fg || r.hwnd === undefined || fg.hwnd === r.hwnd;
        if (same) this.perchNow();
        if (chatty && chance(0.6)) this.say('agentStart', true);
        return;
      }
      case 'waiting': {
        if (this.focusModeEnabled || (a === 'sleep' && r.level !== 1)) return;
        if (r.level === 3) {
          // 两分钟没人理：跳上窗沿，盯着你推杯子。
          if (!s.follow && !this.focusModeEnabled && a !== 'sleep' && !this.fishingTrip && this.cupPushNow()) {
            if (chatty) this.say('agentNag', true);
            return;
          }
          this.flashExpr('angry', 2.2);
          this.fx.emit('anger', head.x + 14, head.y + 6);
          this.sfx('annoyed');
          if (chatty) this.say('agentNag', true);
          return;
        }
        if (a === 'sleep' || a === 'loaf') this.wakeUp();
        if (!busy) this.renderer.trigger('meow');
        this.sfx(r.level === 1 ? 'question' : 'meow');
        this.fx.emit('exclaim', head.x, head.y - 4);
        if (chatty) this.say('agentWaiting', true);
        return;
      }
      case 'resume':
        return;
      case 'longTask': {
        if (this.focusModeEnabled || (busy && !this.fishingTrip)) return;
        this.agentFishHold = true;
        this.agentFishSince = s.time;
        if (this.fishingTrip) {
          this.agentFishHold = this.fishingTrip.hold();
          return;
        }
        if (this.fishingNow()) {
          if (chatty) this.say('agentFish', true);
        } else {
          this.agentFishHold = false;
        }
        return;
      }
      case 'done': {
        if (this.focusModeEnabled || busy || a === 'sleep') return;
        if (r.failed) {
          this.fx.emit('sweat', head.x + 12, head.y + 8);
          this.flashExpr('sad', 1.8);
          this.sfx('question');
          if (chatty) this.say('agentDoneFail', true);
          return;
        }
        this.sfx('happy');
        this.fx.burst('sparkle', head.x, head.y + 20, 6, 50);
        if (chatty) this.say('agentDone', true);
        if (a === 'idle' || a === 'loaf' || a === 'typing') this.go('stretch');
        // AI 干完的活，变成窗沿花圃的一点养分。
        this.feedGarden(0.3);
        return;
      }
      case 'editing': {
        if (!calm || !(a === 'idle' || a === 'loaf' || a === 'groom')) return;
        // AI 在改代码：猫跟着踩几下键盘，按键字符往上飘。
        this.commanded = true;
        this.go('typing');
        this.lastKeyAt = s.time;
        this.agentTypeT = rand(3.5, 5.5);
        this.agentTypeNext = 0;
        return;
      }
      case 'install': {
        if (!calm || !(a === 'idle' || a === 'groom')) return;
        this.go('loaf');
        if (chatty && chance(0.5)) this.say('agentInstall', true);
        return;
      }
      case 'fail': {
        if (this.focusModeEnabled) return;
        const hard = r.test || r.streak >= 2;
        if (!hard || s.time < this.agentFailCd || busy || !['idle', 'loaf', 'typing', 'groom'].includes(a)) {
          this.fx.emit('sweat', head.x + 12, head.y + 8);
          return;
        }
        this.agentFailCd = s.time + 30;
        this.agentFacepaw = true;
        this.go('facepaw');
        this.commanded = true;
        if (chatty) this.say('agentFail', true);
        return;
      }
      case 'recover': {
        if (this.focusModeEnabled) return;
        if (!busy) this.renderer.trigger('hop');
        this.renderer.trigger('meow');
        this.sfx('happy');
        this.fx.burst('heart', head.x, head.y + 10, 4, 40);
        this.fx.burst('sparkle', head.x, head.y + 18, 8, 56);
        this.flashExpr('happy', 2.4);
        if (chatty) this.say('agentFixed', true);
        return;
      }
      case 'commit': {
        if (this.focusModeEnabled) return;
        // 啪：朱红"摸喵认证"章盖在猫面朝的一侧。
        const x = clamp(PET_X + s.facing * 78, 66, 234);
        this.fx.emit('seal', x, head.y + 26, { rot: -0.22 + s.facing * 0.06 });
        this.fx.burst('pawprint', x, head.y + 26, 3, 30);
        if (!busy) this.renderer.trigger('nod');
        this.sfx('tap', { intensity: 1 });
        this.sfx('jingle');
        if (chatty) this.say(r.push ? 'agentPush' : 'agentCommit', true);
        return;
      }
      case 'compact': {
        if (!calm || a === 'sleep') return;
        this.fx.emit('question', head.x, head.y - 6);
        if (chatty && chance(0.7)) this.say('agentCompact', true);
        return;
      }
      case 'helperIn':
      case 'helperOut':
        // 叫帮手串门由主窗口负责（需要特效层演出）。
        return;
    }
  }

  /** AI 陪写代码的打工统计：并入本周记录，新解锁的配饰当场宣布。 */
  recordAgentStats(delta: AgentStats) {
    const fresh = this.companion.recordAgent(delta);
    if (this.focusModeEnabled || this.idleHibernate || this.state.activity === 'sleep') return;
    for (const id of fresh) {
      const head = this.renderer.anchors.headTop;
      this.sfx('jingle');
      this.fx.burst('sparkle', head.x, head.y + 18, 10, 64);
      this.flashExpr('happy', 2.4);
      if (!this.settings.muteChat) this.bubble.say(`衣橱解锁了「${ACCESSORY_META[id].label}」！快去试戴～`, { priority: true, duration: 5 });
    }
  }

  /** AI 开了子代理：叫帮手来串门。不看"自由活动"和"专注时安静"，这是你主动开启的功能。 */
  canStartHelperVisit(): boolean {
    const s = this.state;
    return (
      !this.idleHibernate && !this.settings.followMouse &&
      !this.focusModeEnabled &&
      !this.playing &&
      !this.propsActive &&
      (this.world.onGround || this.world.onLedge) &&
      this.world.peekOut <= 0 &&
      !this.cardboardBox &&
      !this.fishingTrip &&
      !this.cup &&
      (s.activity === 'idle' || s.activity === 'loaf' || s.activity === 'groom' || s.activity === 'typing')
    );
  }

  /** AI 在改代码时的假装打字；钓鱼等 AI 等太久（多半是没收到结束事件）就自己收竿。 */
  private updateAgent(dt: number) {
    const s = this.state;
    if (this.agentFishHold) {
      const approaching = (s.activity === 'walk' && this.afterWalk === 'fishing') || this.leapPlan?.fishing;
      if (!approaching && !this.fishingTrip?.holding) this.agentFishHold = false;
      else if (s.time - this.agentFishSince > 20 * 60) this.agentReact({ kind: 'cancelFishing', client: '' });
    }
    if (this.agentTypeT <= 0) return;
    if (s.activity !== 'typing') {
      this.agentTypeT = 0;
      return;
    }
    this.agentTypeT -= dt;
    this.lastKeyAt = s.time;
    this.agentTypeNext -= dt;
    if (this.agentTypeNext <= 0) {
      this.agentTypeNext = rand(0.13, 0.26);
      this.renderer.trigger('tap');
      if (chance(0.3)) this.renderer.trigger('nod');
      this.sfx('tap', { intensity: 0.25 });
      const [ch, kind] = pick(AGENT_GLYPHS);
      if (kind === 'enter') this.renderer.trigger('stamp');
      if (this.world.peekOut <= 0) this.fx.emitKeyGlyph(ch, PET_X + rand(-14, 14), GROUND_Y - 16, kind);
    }
    if (this.agentTypeT <= 0) {
      this.commanded = false;
      this.go('idle');
    }
  }

  /** 立刻执行一次“窗口右上角举爪威胁”动作，供菜单调试和自检使用。 */
  threatCloseNow(): boolean {
    if (this.focusModeEnabled) return false;
    const started = this.startCloseThreat(this.world.fg);
    if (started) this.nextCloseThreatAt = this.state.time + CLOSE_THREAT_COOLDOWN;
    return started;
  }

  /** 立刻在当前窗沿（或自动跳上当前前台窗沿）执行一次慢动作推水杯。 */
  cupPushNow(): boolean {
    if (this.focusModeEnabled || LOCKED.has(this.state.activity) || this.state.activity === 'sleep' || this.playing) return false;
    const cup = LedgeCup.place(this.world, this.state.facing);
    if (cup) {
      this.cup = cup;
      this.state.ledgePrank = cup.pose(this.world);
      this.nextCupPrank = this.state.time + rand(45, 75);
      this.commanded = true;
      this.go('cupPush');
      return true;
    }
    if (this.world.onLedge || !this.world.onGround || this.world.peekOut) return false;
    const target = this.world.perchCandidate() ?? (this.world.perchable(this.world.fg) ? this.world.fg : null);
    if (!target) return false;
    const px = this.world.petScreenX;
    const x = this.world.visiblePerchX(target, clamp(px, target.x + 70, target.x + target.w - 70));
    if (x === null) return false;
    if (Math.abs(x - px) > 420 && this.world.surface.kind === 'ground') {
      const a = this.world.area;
      const approach = clamp(x, a.x + 60, a.x + a.w - 60);
      if (Math.abs(approach - px) < 8) return false;
      this.presetWalk = approach;
      this.afterWalk = 'cupPush';
      this.seeking = false;
      this.commanded = true;
      this.go('walk');
      return true;
    }
    if (Math.abs(x - px) > 640) return false;
    this.leapPlan = { x, target, cupPush: true };
    this.commanded = true;
    this.go('prepLeap');
    return true;
  }

  rescaleCup(ratio: number) {
    this.follow.rescale(ratio);
    this.resetFollowPlay();
    this.cup?.rescale(ratio);
    this.yarn?.rescale(ratio);
    this.garden.rescale(ratio);
    if (this.fish) {
      this.fish.x *= ratio;
      this.fish.y *= ratio;
      this.fish.vx *= ratio;
      this.fish.vy *= ratio;
      if (this.fish.ledge) this.fish.ledge.offsetX *= ratio;
    }
    const strike = this.lastLaserStrike;
    if (strike) this.lastLaserStrike = { x: strike.x * ratio, y: strike.y * ratio };
    // 光标的记录也换成新单位，免得被当成一次猛甩，或者打断蹭脸、吵醒睡着的猫。
    this.cursorScreen = { x: this.cursorScreen.x * ratio, y: this.cursorScreen.y * ratio };
    this.cursorVel.x *= ratio;
    this.cursorVel.y *= ratio;
    if (this.lastNuzzleSpot) { this.lastNuzzleSpot.x *= ratio; this.lastNuzzleSpot.y *= ratio; } // 与 visit.spot 是同一个对象
    this.lastCursor = null;
    this.stirPrev = null;
  }

  /** 毛线球：挂在光标下晃，甩出去或停手让它落下，猫会追着拍、扑、挑飞，最后缠成一团或抱着它趴下。 */
  yarnNow(): boolean {
    if (this.focusModeEnabled || this.laser.on || this.fish || this.yarnPlaying || LOCKED.has(this.state.activity)) return false;
    this.dropYarn();
    this.yarn = YarnBall.held(this.treatOrigin());
    this.resetYarnGame();
    this.say('yarnSpot', true);
    this.renderer.trigger('earTwitch');
    this.sfx('chatter');
    this.go('chase');
    return true;
  }

  /** 闲得无聊时，从屏幕另一头自己滚进来一个毛线球。 */
  private yarnRollIn() {
    const w = this.world, area = w.area, px = w.petScreenX;
    const fromLeft = px - area.x > area.x + area.w - px;
    const x = fromLeft ? area.x + 14 : area.x + area.w - 14;
    this.dropYarn();
    this.yarn = YarnBall.rolling(x, w.supportY, (fromLeft ? 1 : -1) * rand(420, 560));
    this.resetYarnGame();
    this.say('yarnSpot', true);
    this.renderer.trigger('earTwitch');
    this.go('chase');
  }

  private resetYarnGame() {
    Object.assign(this.yarnGame, {
      bats: 0, goal: Math.round(rand(6, 9)), time: 0, swatCd: 0.4, pounceCd: 1.5, pendingSwat: -1, line: rand(6, 10), pouncing: false, end: null,
      side: 1, aimX: NaN,
    });
  }

  private dropYarn() {
    this.yarn = null;
    this.yarnGame.end = null;
    this.yarnGame.pouncing = false;
    this.yarnGame.pendingSwat = -1;
    this.fx.yarnWrap = null;
  }

  /** 毛线球还在玩（挂着 / 在滚 / 正在收尾） */
  private get yarnPlaying() {
    return !!this.yarn && (this.yarn.active || !!this.yarnGame.end);
  }

  /** 立刻在当前窗沿（或先跳上当前前台窗口）坐下来钓鱼。prize 只给自检用来指定结局。 */
  fishingNow(prize?: FishingPrize): boolean {
    if (LOCKED.has(this.state.activity) || this.state.activity === 'sleep' || this.playing || this.focusModeEnabled) return false;
    const trip = FishingTrip.start(this.world, prize);
    if (trip) {
      this.fishingTrip = trip;
      if (this.agentFishHold) trip.hold();
      this.companion.recordFishingTrip();
      this.nextFishing = this.state.time + rand(80, 150);
      this.nextCupPrank = Math.max(this.nextCupPrank, this.state.time + rand(30, 50));
      this.commanded = true;
      this.go('fishing');
      return true;
    }
    if (this.world.onLedge || !this.world.onGround || this.world.peekOut) return false;
    const target = this.world.perchCandidate() ?? (this.world.perchable(this.world.fg) ? this.world.fg : null);
    if (!target) return false;
    const px = this.world.petScreenX;
    const x = this.world.visiblePerchX(target, clamp(px, target.x + 70, target.x + target.w - 70));
    if (x === null) return false;
    if (Math.abs(x - px) > 420 && this.world.surface.kind === 'ground') {
      const a = this.world.area;
      const approach = clamp(x, a.x + 60, a.x + a.w - 60);
      if (Math.abs(approach - px) < 8) return false;
      this.presetWalk = approach;
      this.afterWalk = 'fishing';
      this.seeking = false;
      this.commanded = true;
      this.go('walk');
      return true;
    }
    if (Math.abs(x - px) > 640) return false;
    this.leapPlan = { x, target, fishing: true };
    this.commanded = true;
    this.go('prepLeap');
    return true;
  }

  /** 光标是否停在浮漂上（舞台坐标）。 */
  fishingHitTest(x: number, y: number): boolean {
    return this.state.activity === 'fishing' && !!this.fishingTrip?.hitFloat({ x, y });
  }

  /** 你点了一下浮漂，假装是鱼在咬钩。 */
  fishingPoke(x: number, y: number): boolean {
    const trip = this.fishingTrip;
    if (!trip || !this.fishingHitTest(x, y) || !trip.poke()) return false;
    this.lastAttentionAt = this.state.time;
    this.state.fishing = trip.state;
    this.state.expression = 'surprised';
    this.sfx('chatter', { intensity: 0.6 });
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
    if (s.nest) s.nest.time += dt;
    this.recordTyping(input.text, input.enter, input.back);
    this.startleCooldown -= dt;
    this.companion.observe(Date.now(), input.keys > 0 || input.userIdle < 2);
    this.companion.recordKeys(this.typingRate);
    this.state.wardrobe = this.companion.wardrobe(new Date(), this.focusModeEnabled);
    this.state.displayTreasure = this.companion.snapshot.displayedTreasure;

    if (input.cursorKnown) this.trackCursor(dt, hadCursor);
    this.syncFollowMouse();
    // 恢复工作时停下的这个位置不算邀请，把光标重新递到脸边仍能蹭脸。
    if (workResumed) this.lastNuzzleSpot = { ...this.cursorScreen };
    this.updateHibernation();
    if (s.activity === 'sleep' && !this.manualSleep && this.keepAwake && this.sleeperDisturbed) {
      this.wakeChain.length = 0;
      this.go('loaf');
    }
    this.settleDownIfWorking();
    // 停手满一轮，精神好的猫直接出门。让熟睡、主动互动和已经起飞的动作自然结束。
    const resting = s.activity === 'idle' || s.activity === 'loaf' || s.activity === 'groom';
    if (breakStarted && resting && this.settings.roam && !s.follow && !this.playing && !this.commanded &&
        this.world.onGround && this.needs.energy >= 35) this.decide(true);
    this.updateFish(dt);
    this.updateYarn(dt);
    this.updateHeistFake(dt);
    this.updateGarden(dt);
    if (!s.follow) this.considerHeist();
    this.updateHop(dt);
    this.updateFocus(dt);

    this.updateNeeds(dt);
    this.updateBlanket(dt);
    if (s.follow) {
      const w = this.world, c = this.cursorScreen;
      if ((s.activity === 'idle' || s.activity === 'chase') && input.cursorKnown && !input.pointerDown &&
          !input.keys && s.time - this.lastKeyAt >= 0.45 && w.monitorIndexAt(c.x, c.y) === w.mon) {
        this.cursorOrbit.observe(dt, c, w.petScreenX, w.petScreenY - FOLLOW_CENTER);
      } else this.cursorOrbit.reset();
    }
    this.detectPetting(dt);
    const typingResumed = input.keys > 0 && s.time - this.lastKeyAt >= 2;
    this.detectTyping(dt);
    this.updateAgent(dt);
    this.companion.recordKeys(this.typingRate);
    if (!s.follow) {
      this.updateWorkCompany(dt, typingResumed);
      this.detectStartle();
      this.detectNuzzle();
    }
    if (this.laser.on) this.updateLaserSession(dt);
    this.updateActivity(dt);
    if (!this.deskPlay.game) {
      const { area } = this.world;
      this.deskPlay.invite(dt, this.canOfferPlay() && input.cursorKnown &&
        (!input.pointerDown || this.deskPlay.hit(input.cursor) !== null) && !input.keys,
        !!input.hover, input.cursor, this.world.toLocal(area.x, 0).x, this.world.toLocal(area.x + area.w, 0).x);
    }
    this.updateChatter(dt);

    // 桌面环境
    this.perchCooldown -= dt;
    this.checkPerchAway(dt);
    s.ledge = this.world.onLedge;
    s.windowSlip = this.world.windowSlip;
    // 抓着窗沿表演时，窗口晃动由动作自己接住，不再滑步。
    this.world.gripped = s.trick != null && LEDGE_TRICKS.has(s.trick.id);
    s.ledgeSurf = this.world.gripped ? null : this.world.ledgeSurf;
    s.ledgeHang = this.world.ledgeHang;
    s.airRighting = this.world.airRighting;
    if (s.airRighting) this.lastRightingProgress = Math.max(this.lastRightingProgress, s.airRighting.progress);
    else if (s.activity !== 'falling') this.lastRightingProgress = 0;
    this.surfSkidCd = Math.max(0, this.surfSkidCd - dt);
    if (s.ledgeSurf && (Math.abs(s.ledgeSurf.lean) > 0.32 || s.ledgeSurf.slip > 0.25)) {
      if (s.activity === 'sleep' || s.activity === 'loaf' || s.activity === 'groom' || s.activity === 'legLick' || s.activity === 'bellyUp' || s.activity === 'trick' || s.activity === 'nest') {
        this.go('idle');
      }
      if (s.ledgeSurf.slip > 0.3) {
        this.surfDustT -= dt;
        if (this.surfDustT <= 0) {
          this.surfDustT = 0.12;
          this.fx.burst('dust', PET_X, GROUND_Y - 2, 2, 42);
        }
        if (this.surfSkidCd <= 0 && !this.working) {
          this.surfSkidCd = 0.75;
          this.sfx('skid');
        }
      }
    }
    s.touchdownIn = s.activity === 'falling' ? this.world.dropTimeLeft
      : s.activity === 'pounce' ? this.pounce.dur - s.activityTime : undefined;
    this.updateLeapPose(dt);
    s.peek = s.activity === 'peek' && (this.peekPhase === 'in' || this.peekPhase === 'watch' || this.peekPhase === 'retreat') ? this.peekSide : 0;
    if (!this.idleHibernate && !this.focusModeEnabled && !this.cup && s.activity === 'idle' && this.world.onLedge && this.world.perchIsForeground && !this.playing && !this.working &&
        this.settings.roam && this.settings.perch && s.time >= this.nextCupPrank) {
      this.nextCupPrank = s.time + rand(42, 78);
      if (chance(0.68)) this.cupPushNow();
    }
    // 坐在窗沿上闲着时，偶尔把鱼竿掏出来。
    if (!this.idleHibernate && !this.focusModeEnabled && !this.fishingTrip && s.activity === 'idle' && this.world.onLedge && this.world.perchIsForeground && !this.playing &&
        !this.working && this.settings.roam && this.settings.perch && s.time >= this.nextFishing) {
      this.nextFishing = s.time + rand(70, 140);
      if (chance(0.55)) this.fishingNow();
    }
    // 无聊的时候，偶尔有个毛线球自己滚进来。
    if (!s.follow && !this.idleHibernate && s.time >= this.nextYarnAt && !this.focusModeEnabled && !this.working && !this.playing && s.activity === 'idle' &&
        this.world.onGround && this.settings.roam && !this.propsActive) {
      this.nextYarnAt = s.time + rand(150, 280);
      if (this.needs.fun < 55 && this.needs.energy > 40 && chance(0.5)) this.yarnRollIn();
    }
    // 站在窗沿上闲着时，偶尔会自己侍弄一下花圃。
    if (!this.idleHibernate && !this.focusModeEnabled && s.activity === 'idle' && this.world.onLedge && this.world.perchIsForeground && !this.playing &&
        !this.working && this.settings.roam && this.settings.perch && s.time >= this.nextGardenAt) {
      this.nextGardenAt = s.time + rand(240, 420);
      if (this.garden.plants.length < 5 && chance(0.45)) this.gardenNow('plant');
      else if (this.garden.plants.length > 0 && Date.now() - this.garden.wateredAt >= GROW.waterCooldown && chance(0.35)) this.gardenNow('water');
    }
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

    let purr = 0;
    let warmth = 0;
    if (this.idleHibernate) {
      purr = 0;
    } else if (s.headPet) purr = s.purring ? s.headPet.settle * (0.46 + 0.50 * s.headPet.rub) : 0;
    else if (s.activity === 'sleep' && this.blanket?.tucked) {
      // 盖着毯子：呼噜放轻、放慢、更闷，像从被窝里传出来
      purr = 0.55;
      warmth = 1;
    } else if (s.purring) purr = s.nuzzle ? 0.42 : 1;
    else if (!this.working && s.activity === 'loaf' && this.needs.affection > 70) purr = 0.35;
    this.voice.setLoop('purr', this.settings.sound ? purr : 0, warmth);

    // 猫和窗口可能刚挪了一步。用本帧最终位置把真实注视点投回画布。
    this.updateLook();
    s.dragVelocity = this.world.dragVel;
    s.blush = damp(s.blush, this.blushTarget, 3, dt);
    if (this.exprOverride && s.time > this.exprOverride.until) this.exprOverride = null;
  }

  /** 与本帧画出的爪垫同步，打断动作时不再补发特效。 */
  resolvePawContact() {
    const contact = this.renderer.pawContact;
    if (!contact || this.state.activity !== 'typing') return;
    if (contact.kind === 'stamp') {
      this.fx.emit('pawprint', contact.x, contact.y);
      this.sfx('land', { intensity: 0.12 });
    } else if (this.pendingPop) {
      if (this.pendingPop.life > 0 && Math.hypot(contact.x - this.pendingPop.x, contact.y - this.pendingPop.y) < 9) {
        this.fx.popFirefly(this.pendingPop);
        this.sfx('pop');
      }
      this.pendingPop = null;
    }
  }

  // ───────────────────────────── 行为切换 ─────────────────────────────

  private get personality() {
    return this.pet.personality;
  }

  private go(a: Activity) {
    const s = this.state;
    const prev = s.activity;
    if (s.follow && a !== 'idle') {
      // 画大圈时可能刚迈出第一步。起跑由 updateFollowMouse 收爪，保留屏幕上的那段弧线。
      if (a !== 'chase') this.resetFollowPlay();
      s.follow.crouch = false;
    }
    if (a !== 'typing') this.pendingPop = null;
    this.manualSleep = false;
    if (a !== 'walk') {
      this.workStroll = null;
      this.afterWalk = null;
      this.seeking = false;
    }
    if (a !== 'prepLeap' && a !== 'leap') this.leapPlan = null;
    if (a === 'petted' || a === 'dragged' || a === 'eat' || a === 'chase') this.lastAttentionAt = s.time;
    if (a !== 'facepaw') this.agentFacepaw = false;
    else if (!this.agentFacepaw) this.companion.recordFacepaw();
    if (a !== 'threatClose') s.closeThreatTip = undefined;
    if (a !== 'legLick') s.legLick = null;
    if (a !== 'trick') s.trick = null;
    if (a !== 'trick' && this.deskPlay.game) {
      this.deskPlay.stop();
      s.deskGesture = null;
    }
    // 醒来先在窝里坐起来打个哈欠；除此之外一换动作就离开窝。
    if (s.nest && a !== 'nest' && a !== 'sleep' && !(a === 'yawn' && prev === 'sleep')) s.nest = undefined;
    if (a !== 'heist') this.heist = null;
    if (a !== 'hunt') this.butterflyWatch = false;
    if (a !== 'hunt' && a !== 'pounce') this.laserPounce = false;
    if (a !== 'garden') {
      if (this.gardenJob) this.garden.seed = null;
      this.gardenJob = null;
      this.garden.cloud = null;
    }
    if (prev === 'threatClose' && a !== prev) this.bubble.hide();
    if (a !== 'threatClose' && !(a === 'walk' && this.afterWalk === 'closeThreat') &&
        !((a === 'prepLeap' || a === 'leap') && this.leapPlan?.closeThreat)) this.closeThreat = null;
    if (a !== 'cupPush') { this.cup = null; s.ledgePrank = null; }
    if (a !== 'fishing') { this.fishingTrip = null; s.fishing = null; }
    if (a !== 'ledgeHang') s.ledgeHang = null;
    if (a !== 'bellyUp') s.bellyTrap = null;
    if (a !== 'falling') {
      s.airRighting = null;
      this.lastRightingProgress = 0;
    }
    if (prev === 'cardboardBox') {
      this.cardboardBox = null;
      s.boxSniff = undefined;
    }
    this.knocked = null;
    this.crownDwell = 0;
    this.crownAway = 0;
    this.crownEffort = 0;
    if (a !== 'petted') s.headPet = null;
    if (prev === 'nuzzle') {
      this.visit = null;
      s.nuzzle = null;
      this.nextNuzzle = s.time + 8;
    }
    s.activity = a;
    s.activityTime = 0;
    s.walkStretch = undefined;
    s.purring = false;
    this.exprOverride = null; // 换行为时清掉上一个行为残留的临时表情
    s.airborne = 0;
    this.blushTarget = 0;
    if (a !== 'walk') s.moveSpeed = 0;
    if (prev === 'eat' && a !== 'eat' && this.fx.hasProp) this.fx.biteFish(99);

    const head = this.renderer.anchors.headTop;
    switch (a) {
      case 'trick':
        this.bubble.hide();
        s.expression = 'neutral';
        s.doze = 0;
        break;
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
        this.duration = 25;
        if (this.presetWalk !== null) {
          this.walkTarget = this.presetWalk;
          this.presetWalk = null;
          this.duration = 60;
        } else if (this.seeking) {
          this.walkTarget = this.cursorScreenX();
        } else {
          const [lo, hi] = this.world.localWalkSpan;
          if (hi <= lo) { this.go('idle'); return; }
          const inset = Math.min(this.world.onLedge ? 16 : 40, (hi - lo) / 2);
          let tx = sx;
          for (let i = 0; i < 6 && Math.abs(tx - sx) < 160; i++) tx = rand(lo + inset, hi - inset);
          this.walkTarget = tx;
        }
        const freeStroll = !this.afterWalk && !this.seeking && !this.commanded;
        this.nextWalkPause = freeStroll && s.time >= this.nextWalkStretchAt ? rand(1.8, 3.8) : rand(3, 7);
        s.expression = this.seeking ? 'curious' : 'neutral';
        break;
      }
      case 'loaf':
        this.duration = rand(8, 18);
        s.expression = this.working ? 'attentive' : 'smug';
        break;
      case 'sleep':
        this.sleepStir = 0;
        this.nextDream = rand(7, 14);
        this.blanket = null;
        this.duration = rand(60, 180);
        s.expression = 'asleep';
        this.nestPurr = 0;
        if (s.nest) {
          s.nest.phase = 'asleep';
          s.nest.time = 0;
        } else if (!this.idleHibernate) this.say('sleep');
        this.nextZ = 1;
        break;
      case 'nest':
        s.nest = { bed: this.settings.bed ?? DEFAULT_BED, side: s.facing, phase: 'enter', time: 0 };
        s.expression = 'happy';
        s.doze = 0;
        this.nestBeat = 0;
        this.renderer.trigger('hop');
        this.sfx('pop');
        this.say('nest');
        break;
      case 'heist':
        this.duration = 999;
        s.expression = 'hunt';
        break;
      case 'garden':
        this.duration = 999;
        s.expression = 'curious';
        break;
      case 'legLick':
        this.duration = rand(6, 9);
        this.nextLick = 0.95;
        s.expression = 'blissful';
        s.legLick = { side: s.facing, lift: 0, lickTime: 0, freeze: 0 };
        Object.assign(this.legLick, { lickT: 0, caughtT: 0, awayT: 0, ending: -1, caught: false, said: false });
        break;
      case 'groom':
        this.duration = rand(3, 5);
        this.nextLick = 1.5 * Math.PI / GROOM_SPEED; // 爪子第一次抬到嘴边。
        s.expression = 'blissful';
        break;
      case 'stretch':
        this.duration = WALK_STRETCH_SECONDS + 0.15;
        s.expression = 'happy';
        break;
      case 'yawn':
        if (s.nest) {
          s.nest.phase = 'wake';
          s.nest.time = 0;
        }
        this.duration = 1.9;
        s.expression = 'sleepy';
        break;
      case 'petted':
        this.duration = 999;
        s.expression = s.headPet ? 'attentive' : 'blissful';
        s.purring = !s.headPet;
        this.blushTarget = s.headPet ? 0 : 0.85;
        this.nextHeart = s.headPet ? 1.2 : 0.2;
        this.sfx('mrrp');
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
        if (this.butterflyWatch) this.sfx('preyChirp');
        else if (chance(0.75)) this.sfx('chatter');
        break;
      case 'pounce': {
        if (!this.booJump && !this.yarnGame.pouncing) {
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
      case 'ledgeHang':
        this.duration = 999;
        break;
      case 'bellyUp': {
        this.duration = 11;
        const side: 1 | -1 = this.input.cursorKnown
          ? (this.cursorScreen.x >= this.world.petScreenX ? 1 : -1)
          : s.facing;
        const baiting = this.bellyTrapsLanded > 0;
        s.bellyTrap = {
          side,
          roll: 0,
          phase: 'invite',
          rub: 0,
          baiting,
          peekEye: baiting ? side : 0,
          kickT: 0,
          fakeCursor: null,
        };
        Object.assign(this.bellyMeta, {
          rubT: 0, awayT: 0, phaseT: 0, ignoreT: 0, headT: 0, scoots: 0, nextBeat: 0, lickCount: 0, busted: false,
        });
        s.expression = 'blissful';
        s.purring = true;
        break;
      }
      case 'eat':
        this.duration = 999;
        s.expression = 'happy';
        if (this.caughtFish) {
          // 刚钓上来的小鱼干已经叼在嘴里，无缝交接继续嚼。
          const m = this.renderer.anchors.mouth;
          this.fx.addFish(m.x + s.facing * MOUTH_FISH.dx, m.y + MOUTH_FISH.dy, 1, {
            inMouth: true,
            dir: s.facing,
            rot: s.facing * MOUTH_FISH.rot,
          });
          this.caughtFish = false;
          this.biteTimer = Math.PI / CHEW_SPEED;
        } else {
          this.fx.addFish(PET_X + s.facing * 38, GROUND_Y, 0);
          this.biteTimer = 2 * Math.PI / CHEW_SPEED; // 张嘴两拍后，第一次合嘴咬下。
        }
        break;
      case 'chase':
        this.duration = 999;
        s.expression = 'hunt';
        this.run.v = 0;
        break;
      case 'facepaw':
        this.duration = 1.8;
        s.expression = 'sad';
        if (!this.agentFacepaw) this.say('facepaw');
        this.sfx('annoyed');
        break;
      case 'cupPush':
        this.duration = 999;
        s.expression = 'smug';
        break;
      case 'fishing':
        this.duration = 999;
        s.expression = 'attentive';
        if (this.fishingTrip) {
          s.facing = this.fishingTrip.facing;
          s.fishing = this.fishingTrip.state;
        }
        break;
      case 'cardboardBox':
        this.bubble.hide();
        this.run.v = 0;
        this.run.skidding = false;
        this.duration = 999;
        s.expression = 'curious';
        break;
      case 'threatClose':
        this.duration = rand(7.5, 11.5);
        s.expression = 'smug';
        s.facing = 1;
        this.say('closeThreat', true);
        this.sfx('question');
        break;
      case 'prepLeap': {
        const p = this.leapPlan;
        const dy = this.world.petScreenY - (p?.target?.y ?? this.world.taskbarYAt(p?.x ?? this.world.petScreenX, this.world.petScreenY));
        this.duration = 0.34 + 0.20 * clamp(dy / 520, 0, 1);
        s.expression = 'hunt';
        const dx = (p?.x ?? this.world.petScreenX) - this.world.petScreenX;
        if (Math.abs(dx) > 8) s.facing = dx > 0 ? 1 : -1;
        break;
      }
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
    if (this.idleHibernate) {
      this.go('sleep');
      return;
    }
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
    const closeTarget = this.world.fg;
    const ignored = this.state.time - this.lastAttentionAt;
    const wantsAttention = ignored >= 45 && (this.userIdleSeconds >= 45 || ignored >= 180 || (night && this.userIdleSeconds >= 2));
    const canThreatenClose = wantsAttention && this.state.time >= this.nextCloseThreatAt && this.canReachCloseButton(closeTarget);
    const canCardboardBox = this.state.time >= this.nextCardboardBoxAt && roam && !onLedge &&
      this.world.onGround && n.energy > 30;

    const next = weightedPick<Activity | 'seek' | 'stay' | 'perch' | 'jumpDown' | 'peekEdge' | 'explore' | 'closeThreat'>({
      stay: onLedge ? 2.5 : 1.2,
      walk: roam ? 3.6 * (0.4 + p.curiosity) * (n.energy > 30 ? 1 : 0.3) * (onLedge ? 0.5 : 1) : 0,
      seek: roam && !onLedge && n.affection < 45 ? 2.5 * p.clinginess : 0,
      perch: perchTo ? 3 * (0.5 + p.curiosity) * (n.energy > 25 ? 1 : 0.3) : 0,
      closeThreat: canThreatenClose ? (night ? 1.8 : 1.1) * (n.affection < 55 ? 1.35 : 0.7) : 0,
      cardboardBox: canCardboardBox ? 0.34 * (0.6 + p.curiosity) : 0,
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
    if (next === 'cardboardBox') {
      if (!this.startCardboardBox()) this.go('idle');
    } else if (next === 'closeThreat') {
      if (this.startCloseThreat(closeTarget)) this.nextCloseThreatAt = this.state.time + CLOSE_THREAT_COOLDOWN;
      else this.go('idle');
    } else if (next === 'stay') {
      if (this.settings.roam && !this.gardenAnimating && this.state.time >= this.nextTrickAt &&
          this.world.onGround && n.energy > 35 && !cursorNear) {
        const free = (Object.keys(TRICKS) as TrickId[]).filter(id => id !== this.lastTrick && !ASKED_ONLY.has(id));
        const ground = free.filter(id => !LEDGE_TRICKS.has(id));
        const edge = onLedge && this.world.perchIsForeground ? free.filter(id => LEDGE_TRICKS.has(id)) : [];
        // 站在窗沿上时，一半的机会玩只有窗沿上才能玩的。
        if (edge.length && chance(0.5) && this.trickNow(pick(edge), false)) return;
        if (this.trickNow(pick(ground), false)) return;
      }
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
    } else if (next === 'groom' && this.world.onGround && ++this.groomTurns % 3 === 0) {
      // 不额外消耗随机数：每第三次舔毛换成举腿舔
      this.go('legLick');
    } else if (next === 'loaf' && this.world.onGround && !this.focusModeEnabled && !this.working && this.needs.affection >= 55 && ++this.loafTurns % 3 === 0) {
      // 不额外消耗随机数：高亲密时每第三次揣手趴卧翻过来露肚皮
      this.go('bellyUp');
    } else if (next === 'sleep') {
      this.dozeOff();
    } else if (next !== 'peekEdge' && next !== 'explore') {
      this.go(next);
    } else {
      this.go('idle');
    }
  }

  // ───────────────────────────── 桌面环境：跳窗口 / 探头 ─────────────────────────────

  private canReachCloseButton(w: WinInfo | null): w is WinInfo & { closeButton: Vec2 } {
    if (!this.settings.roam || !this.settings.perch || !this.world.perchable(w) || !w.closeButton) return false;
    const { x, y } = w.closeButton;
    const screen = this.world.monitorIndexAt(x, y);
    if (this.world.ledge?.hwnd === w.hwnd && this.world.mon !== screen) return false;
    const monitor = this.world.monitors[screen];
    return x - this.closePawGap >= monitor.x + 40 && x < monitor.x + monitor.w &&
      y > w.y && y < monitor.y + monitor.h;
  }

  private closeThreatWindow() {
    const w = this.world.fg;
    return this.canReachCloseButton(w) && w.hwnd === this.closeThreat?.hwnd ? w : null;
  }

  private get closePawGap() {
    return this.renderer.closePawGap ?? CLOSE_PAW_GAP;
  }

  private closeStanceX(w: WinInfo & { closeButton: Vec2 }) {
    const monitor = this.world.monitors[this.world.monitorIndexAt(w.closeButton.x, w.closeButton.y)];
    const [lo, hi] = this.world.visibleWalkSpan(w, monitor);
    return clamp(w.closeButton.x - this.closePawGap, lo, hi);
  }

  /** 从脚下绕到窗角。先跳上近处的窗沿，最后几步一定在标题栏上慢慢走。 */
  private startCloseThreat(w: WinInfo | null): boolean {
    if (!this.canReachCloseButton(w) || this.playing || !this.world.onGround || this.world.peekOut ||
        LOCKED.has(this.state.activity) || this.state.activity === 'sleep') return false;
    const x = this.closeStanceX(w);
    this.closeThreat = { hwnd: w.hwnd };
    this.workStroll = null;
    this.seeking = false;
    if (this.world.ledge?.hwnd === w.hwnd) {
      this.lineUpCloseThreat(x);
    } else if (Math.abs(x - this.world.petScreenX) > 420 && this.world.surface.kind === 'ground') {
      this.presetWalk = x;
      this.afterWalk = 'closeThreat';
      this.go('walk');
    } else if (Math.abs(x - this.world.petScreenX) <= 640) {
      this.leapPlan = { x: this.closeBoardingX(w), target: w, closeThreat: true };
      this.go('prepLeap');
    } else {
      this.closeThreat = null;
      return false;
    }
    return true;
  }

  private closeBoardingX(w: WinInfo & { closeButton: Vec2 }) {
    const stance = this.closeStanceX(w);
    const monitor = this.world.monitors[this.world.monitorIndexAt(w.closeButton.x, w.y)];
    return clamp(this.world.petScreenX, Math.max(w.x + 50, monitor.x + 40, stance - 145), Math.max(monitor.x + 40, stance - 64));
  }

  private lineUpCloseThreat(x: number) {
    if (Math.abs(x - this.world.petScreenX) < 8) this.go('threatClose');
    else {
      this.presetWalk = x;
      this.afterWalk = 'closeThreat';
      this.go('walk');
    }
  }

  private updateCardboardBox(dt: number) {
    const s = this.state, box = this.cardboardBox;
    if (!box || this.world.onLedge || !this.world.onGround) { this.go('idle'); return; }
    const prev = box.phaseTime;
    const t = box.phaseTime += dt;
    const enter = (phase: CardboardBoxState['phase']) => {
      box.phase = phase;
      box.phaseTime = 0;
    };
    s.moveSpeed = 0;
    s.boxSniff = undefined;
    switch (box.phase) {
      case 'drop':
        s.facing = box.screenX >= this.world.petScreenX ? 1 : -1;
        s.expression = 'surprised';
        if (prev < 0.46 && t >= 0.46) {
          this.sfx('land', { intensity: 0.24 });
          this.fx.burst('dust', box.screenX - this.world.x, GROUND_Y - 2, 4, 30);
        }
        if (t >= BOX_TIME.drop) enter('approach');
        break;
      case 'approach': {
        s.expression = 'curious';
        const beforeX = this.world.petScreenX;
        this.runToward(box.approachX, this.personality.walkSpeed * 0.95, dt);
        const stepDx = Math.abs(this.world.petScreenX - beforeX);
        this.distanceToStep -= stepDx;
        if (this.distanceToStep <= 0) {
          const gaitSpeed = Math.abs(s.moveSpeed);
          this.distanceToStep += this.pet.stridePixels('walk', gaitSpeed) / 2;
          if (gaitSpeed > 15) this.sfx('step', { intensity: clamp(gaitSpeed / 175, 0.15, 0.65) });
        }
        if (Math.abs(box.approachX - this.world.petScreenX) <= 6) {
          box.approachX = this.world.petScreenX;
          s.facing = box.screenX >= box.approachX ? 1 : -1;
          s.moveSpeed = this.run.v = 0;
          this.renderer.trigger('earTwitch');
          enter('sniff');
        } else if (t > 6) this.go('idle');
        break;
      }
      case 'sniff':
        s.boxSniff = sniffDip(t);
        if (t >= BOX_TIME.sniff) { enter('jump'); this.sfx('jump'); }
        break;
      case 'jump': {
        const u = clamp(t / BOX_TIME.jump, 0, 1);
        this.world.setPetX(lerp(box.approachX, box.screenX, ease(u)));
        s.airborne = 4 * 73 * u * (1 - u);
        if (prev < BOX_TIME.flapClose && t >= BOX_TIME.flapClose) this.sfx('boxRustle');
        if (u === 1) {
          enter('inside');
          this.needs.fun = clamp(this.needs.fun + 5, 0, 100);
          this.fx.burst('dust', box.screenX - this.world.x, GROUND_Y - 52, 5, 34);
        }
        break;
      }
      case 'inside':
        if (box.playingDead) {
          if (box.swatCount >= MAX_BOX_SWATS && t >= 2.6) {
            enter('exit');
            s.facing = box.approachX < box.screenX ? -1 : 1;
            this.sfx('jump', { intensity: 0.45 });
          } else if (box.swatCount < MAX_BOX_SWATS && t >= 2.2) {
            box.playingDead = false;
            box.phaseTime = 0;
          }
        } else if (t > (box.swatCount === 0 ? 12 : 9)) {
          enter('exit');
          s.facing = box.approachX < box.screenX ? -1 : 1;
          this.sfx('jump', { intensity: 0.45 });
        }
        break;
      case 'swat':
        if (prev < BOX_TIME.contact && t >= BOX_TIME.contact) this.sfx('swat');
        if (prev < BOX_TIME.slam && t >= BOX_TIME.slam) {
          this.sfx('boxRustle', { intensity: 0.25 });
          this.fx.burst('dust', box.screenX - this.world.x, GROUND_Y - 50, 3, 24);
        }
        if (t >= BOX_TIME.swat) {
          box.playingDead = true;
          enter('inside');
        }
        break;
      case 'exit': {
        const u = clamp(t / 0.65, 0, 1);
        this.world.setPetX(lerp(box.screenX, box.approachX, ease(u)));
        s.airborne = 4 * 56 * u * (1 - u);
        if (prev < 0.65 && t >= 0.65) this.sfx('land', { intensity: 0.24 });
        if (t >= BOX_TIME.exit) { this.go('idle'); this.flashExpr('smug', 1.4); }
        break;
      }
    }
  }

  private updateCloseThreat() {
    const w = this.closeThreatWindow();
    if (!w || !this.world.onLedge || this.world.ledge?.hwnd !== w.hwnd || !this.world.perchIsForeground) {
      this.go('idle');
      return;
    }
    // 转正坐好之前不计时，眼神、抬爪和收场都从坐定那一刻开始。
    if (this.renderer.facingFront === false) this.state.activityTime = 0;
    const button = w.closeButton;
    const stance = this.closeStanceX(w);
    const near = Math.hypot(this.cursorScreen.x - button.x, this.cursorScreen.y - button.y) < 72;
    if (((near || this.input.hover !== null) && this.input.cursorKnown && this.input.cursorIdle < 0.4) || this.state.activityTime > this.duration) {
      this.startleCooldown = Math.max(this.startleCooldown, 0.6);
      this.go('groom');
    } else if (Math.abs(stance - this.world.petScreenX) > 10) {
      // 改变窗口宽度会挪动右边框。重新走到位，避免把手臂硬拉长。
      this.lineUpCloseThreat(stance);
    }
  }

  private startCardboardBox(): boolean {
    const s = this.state;
    if (s.activity === 'sleep' || this.cardboardBox || this.hop || LOCKED.has(s.activity) ||
        this.playing || this.world.onLedge || !this.world.onGround || this.world.peekOut) return false;
    const [lo, hi] = this.world.localWalkSpan;
    if (hi - lo < 180) return false;
    const px = this.world.petScreenX;
    const side = px < (lo + hi) / 2 ? 1 : -1;
    // 满尺寸时也让整个箱子落在 300px 透明窗口内。
    const screenX = clamp(px + side * rand(84, 94), Math.max(lo + 16, px - 92), Math.min(hi - 16, px + 92));
    const approachX = clamp(screenX - side * 59, lo, hi);
    this.cardboardBox = {
      phase: 'drop', phaseTime: 0, screenX, approachX,
      tailSide: chance(0.5) ? 1 : -1, pawTargetScreen: null, poked: false,
      swatCount: 0, playingDead: false, wasPeeking: false,
    };
    this.nextCardboardBoxAt = s.time + rand(70, 115);
    this.go('cardboardBox');
    return true;
  }

  cardboardBoxNow(): boolean {
    if (this.focusModeEnabled) return false;
    const started = this.startCardboardBox();
    if (started) this.commanded = true;
    return started;
  }

  get cardboardBoxState(): CardboardBoxView | null {
    return this.cardboardBox && toCardboardBoxView(
      this.cardboardBox,
      this.world.x,
      this.world.y,
      this.state.activityTime,
      this.input.cursorKnown ? this.input.cursor : null,
    );
  }

  rescaleCardboard(ratio: number) {
    const box = this.cardboardBox;
    if (!box) return;
    box.screenX *= ratio;
    box.approachX *= ratio;
    if (box.pawTargetScreen) { box.pawTargetScreen.x *= ratio; box.pawTargetScreen.y *= ratio; }
  }

  cardboardBoxHitTest(x: number, y: number): boolean {
    const box = this.cardboardBoxState;
    return box !== null && hitTestCardboardBox(box, x, y);
  }

  /** 爪尖对准实际点击点，支持 Useless Box 多次盖死再拍（最多 MAX_BOX_SWATS 次）。 */
  cardboardBoxPoke(x: number, y: number): boolean {
    const box = this.cardboardBox;
    if (!box || box.phase !== 'inside' || box.swatCount >= MAX_BOX_SWATS) return false;
    if (box.playingDead && box.phaseTime < 0.22) return false;
    if (!this.cardboardBoxHitTest(x, y)) return false;
    const view = this.cardboardBoxState;
    box.wasPeeking = (view?.peek ?? 0) > 0.25;
    box.pawTargetScreen = { x: this.world.x + x, y: this.world.y + y };
    box.swatCount += 1;
    box.poked = true;
    box.playingDead = false;
    box.phase = 'swat';
    box.phaseTime = 0;
    this.lastAttentionAt = this.state.time;
    this.needs.fun = clamp(this.needs.fun + 3, 0, 100);
    return true;
  }

  /** 计划跳上某个窗口；太远就先走到它下面 */
  /** 窗沿钓鱼：节奏和结局由 FishingTrip 决定，这里配上表情、声音和台词。 */
  private updateFishing(dt: number) {
    const trip = this.fishingTrip, ledge = this.world.ledge;
    if (!trip || !ledge || !this.world.onLedge || ledge.hwnd !== trip.hwnd) {
      this.go('idle');
      return;
    }
    // 窗口退到后台：鱼线会垂到别的窗口上，先收竿。
    if (!this.world.perchIsForeground) trip.cancel();
    const beforeX = this.world.petScreenX;
    const s = this.state;
    // 侧身坐下还没转正时先不掏竿，浮漂不会挂在脚边。
    const turning = trip.state.phase === 'ready' && trip.state.progress >= SETTLE_END * 0.55 && this.renderer.facingFront === false;
    const event = turning ? undefined : trip.step(dt, this.world);
    const f = trip.state;
    s.fishing = f;
    s.facing = trip.facing;
    s.moveSpeed = trip.moveSpeed;
    // 走向窗口角的脚步声，和推水杯时一样按实际走过的距离落脚。
    const stepDx = Math.abs(this.world.petScreenX - beforeX);
    if (Math.abs(trip.moveSpeed) > 15 && stepDx > 0) {
      this.distanceToStep -= stepDx;
      if (this.distanceToStep <= 0) {
        const gaitSpeed = Math.abs(trip.moveSpeed);
        this.distanceToStep += this.pet.stridePixels('walk', gaitSpeed) / 2;
        this.sfx('step', { intensity: clamp(gaitSpeed / 175, 0.15, 0.55) });
      }
    } else {
      this.distanceToStep = 0;
    }
    const quiet = this.settings.muteChat;
    switch (event) {
      case 'seated':
        this.sfx('land', { intensity: 0.15 });
        break;
      case 'land':
        if (f.prize === 'fish') {
          // 钓上来的小鱼干直接用嘴接住。
          const m = this.renderer.anchors.mouth;
          this.fx.burst('sparkle', m.x, m.y, 5, 40);
          this.fx.burst('heart', m.x, m.y - 10, 3, 35);
          this.sfx('sparkle', { intensity: 0.7 });
          if (!quiet) this.say('fishCatch', true);
        } else {
          this.sfx('land', { intensity: 0.25 });
        }
        break;
      case 'cast':
        this.sfx('swat', { intensity: 0.32 });
        break;
      case 'plop':
        this.sfx('pop', { intensity: 0.45 });
        break;
      case 'nibble':
        this.sfx('tap', { intensity: 0.2 });
        this.flashExpr('hunt', 0.6);
        break;
      case 'bite':
        this.sfx('chatter', { intensity: 0.7 });
        break;
      case 'yank':
        this.sfx('swat', { intensity: 0.6 });
        if (f.prize === 'none') this.sfx('question', { intensity: 0.5 });
        break;
      case 'unhook':
        this.sfx('pop', { intensity: 0.3 });
        break;
      case 'sniff':
        if (f.prize === 'bug') {
          this.sfx('annoyed', { intensity: 0.4 });
          this.companion.recordBug();
          if (!quiet) this.say('fishJunk', true);
        } else {
          this.sfx('sparkle', { intensity: 0.75 });
          this.fx.burst('sparkle', this.renderer.anchors.headTop.x, this.renderer.anchors.headTop.y + 18, 7, 50);
          if (!quiet) this.say('fishTreasure', true);
        }
        break;
      case 'swat':
        this.sfx('swat', { intensity: 0.5 });
        break;
      case 'splash':
        this.sfx('pop', { intensity: 0.4 });
        break;
      case 'done':
        if (trip.wasCancelled && f.prize === 'none') {
          this.go('idle');
          return;
        }
        if (f.prize === 'fish' && !trip.wasCancelled) {
          // 鱼已经叼在嘴里，保持朝向直接开吃。
          this.caughtFish = true;
          s.facing = trip.side;
          this.needs.fun = clamp(this.needs.fun + 10, 0, 100);
          this.go('eat');
          return;
        }
        if (f.prize !== 'fish' && f.prize !== 'bug' && f.prize !== 'none') this.companion.recordTreasure(f.prize);
        this.needs.fun = clamp(this.needs.fun + (f.prize === 'bug' ? 6 : f.prize === 'none' ? 3 : 12), 0, 100);
        this.go('idle');
        this.flashExpr(f.poked ? 'angry' : 'smug', 1.6);
        return;
    }
    if (f.phase === 'stare' && f.poked && f.time >= 0.7 && f.time - dt < 0.7) {
      this.sfx('annoyed', { intensity: 0.5 });
      if (!quiet) this.say('fishMiss', true);
    }
    // 表情：等鱼时专注，咬钩吓一跳，钓上来开心；虫子嫌弃；被你捉弄则瞪你。
    s.expression =
      f.phase === 'bite' ? 'surprised'
      : f.phase === 'yank' ? (f.prize === 'none' ? 'surprised' : 'happy')
      : f.phase === 'fly' ? (f.prize === 'fish' ? 'happy' : 'curious')
      : f.phase === 'inspect' ? (f.time < 0.35 ? 'curious' : 'angry')
      : f.phase === 'toss' ? 'smug'
      : f.phase === 'stare' ? (f.poked && f.time >= 0.7 ? 'angry' : 'curious')
      : f.phase === 'reel' ? 'neutral'
      : f.phase === 'getup' ? (f.prize === 'fish' && !trip.wasCancelled ? 'happy' : 'neutral')
      : f.phase === 'walk' ? 'neutral'
      : 'attentive';
  }

  /** 窗沿恶作剧：水杯滑到边缘、坠落，猫再趴下去装无辜。 */
  private updateCupPush(dt: number) {
    const cup = this.cup, ledge = this.world.ledge;
    if (!cup || !ledge || !this.world.onLedge || ledge.hwnd !== cup.hwnd || (!cup.detached && !this.world.perchIsForeground)) {
      this.go('idle');
      return;
    }
    const beforeX = this.world.petScreenX;
    const event = cup.step(dt, this.world, ledge, this.personality.walkSpeed * 1.2);
    if (event === 'done' || event === 'cancel') {
      this.go('idle');
      if (event === 'done') {
        this.needs.fun = clamp(this.needs.fun + 9, 0, 100);
        this.companion.recordCupPush();
        this.flashExpr('smug', 1.8);
      }
      return;
    }
    const stepDx = Math.abs(this.world.petScreenX - beforeX);
    if (Math.abs(cup.moveSpeed) > 15 && stepDx > 0) {
      this.distanceToStep -= stepDx;
      if (this.distanceToStep <= 0) {
        const gaitSpeed = Math.abs(cup.moveSpeed);
        this.distanceToStep += this.pet.stridePixels('walk', gaitSpeed) / 2;
        this.sfx('step', { intensity: clamp(gaitSpeed / 175, 0.15, 0.55) });
      }
    } else {
      this.distanceToStep = 0;
    }
    const pose = cup.pose(this.world);
    this.state.ledgePrank = pose;
    this.state.moveSpeed = cup.moveSpeed;
    this.state.facing = cup.facing;
    this.state.expression = pose.phase === 'peek' || pose.phase === 'appear' || pose.phase === 'walk' ? 'curious' : 'smug';
    if (event === 'contact') {
      this.sfx('cupTap', { intensity: pose.phase === 'push3' ? 0.8 : 0.38 });
      if (pose.phase === 'push3') this.sfx('swat', { intensity: 0.45 });
    }
    if (event === 'break') {
      this.sfx('shatter', { intensity: 0.85 });
      if (!this.settings.muteChat) this.say('cupInnocent', true);
    }
  }

  private planPerch(w: WinInfo, force = false): boolean {
    const px = this.world.petScreenX;
    // 正对窗沿时也朝脸前留下一小步，四肢能舒展开再落在边沿。
    const reach = clamp((this.world.petScreenY - w.y) * 0.14, 24, 76);
    const preferredX = clamp(px + this.state.facing * reach, w.x + 70, w.x + w.w - 70);
    const x = this.world.visiblePerchX(w, preferredX);
    if (x === null) return false;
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
    if (this.idleHibernate || !this.world.onLedge || this.working || !this.settings.roam || this.playing || LOCKED.has(this.state.activity)) {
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

  /** 窝撑开、跳进去，左右踩几下，打个哈欠，蜷下去。时间点和画面共用 NEST。 */
  private updateNest(dt: number) {
    const s = this.state, n = s.nest;
    if (!n) { this.go('idle'); return; }
    const t = s.activityTime, at = (when: number) => t >= when && t - dt < when;
    if (at(NEST.land)) {
      this.sfx('land', { intensity: 0.12 });
      this.fx.burst('dust', PET_X, GROUND_Y - 4, 4, 60);
    }
    const [k0, k1] = NEST.knead;
    s.purring = t > k0 && t < NEST.curl[1];
    this.blushTarget = t > k0 ? 0.32 : 0;
    if (t > k0 && t < k1 && Math.floor((t - k0) / NEST.beat) >= this.nestBeat) {
      this.nestBeat++;
      this.sfx('step', { intensity: 0.35 });
    }
    if (at(k1 - 0.3)) this.fx.emit('heart', this.renderer.anchors.headTop.x + 22, this.renderer.anchors.headTop.y + 18);
    if (at(NEST.yawn[0] + 0.3)) this.sfx('yawn');
    s.expression = t >= NEST.shut ? 'asleep' : t >= NEST.yawn[0] ? 'sleepy' : t >= k0 ? 'blissful' : 'happy';
    if (t >= NEST.asleep) {
      const asked = this.nestAsked;
      this.go('sleep');
      this.manualSleep = asked;
    }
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

  private pauseOnWalk(dir: number) {
    const s = this.state;
    const x = this.world.petScreenX;
    const [lo, hi] = this.world.localWalkSpan;
    // Allow room for the last braking step, outstretched forepaws and the supporting hind paws.
    const room = dir > 0 ? x > lo + 55 && x < hi - 95 : x > lo + 95 && x < hi - 55;
    if (room && this.settings.roam && !this.commanded && !this.afterWalk && !this.world.peekOut &&
        this.world.onGround && Math.abs(s.moveSpeed) > 22 && s.time >= this.nextWalkStretchAt && chance(0.60)) {
      // 刹车时间随步速拉长：走得快的猫（如狸花）步子大，最后一对脚需要多一点时间落稳再开始伸展。
      s.walkStretch = -0.8 * Math.max(1, this.personality.walkSpeed / 62);
      this.walkPause = WALK_STRETCH_SECONDS - s.walkStretch;
      this.nextWalkStretchAt = s.time + rand(38, 65);
      this.walkPauseLook = null;
    } else {
      this.walkPause = rand(0.9, 2.2);
      this.walkPauseLook = chance(0.5) ? null : { x: PET_X + rand(-220, 220), y: GROUND_Y - rand(60, 220) };
      if (!this.afterWalk && !this.seeking && !this.working) {
        this.walkPauseLook ??= this.input.cursorKnown && this.cursorDistance() < 900
          ? { ...this.input.cursor } : { x: PET_X - dir * 140, y: GROUND_Y - 170 };
        this.renderer.trigger('listen');
      }
    }
    this.nextWalkPause = rand(3.5, 8);
  }

  // ───────────────────────────── 每种行为的逐帧逻辑 ─────────────────────────────

  private updateActivity(dt: number) {
    const s = this.state;
    if (s.follow && (s.activity === 'idle' || s.activity === 'chase')) {
      this.updateFollowMouse(dt, s.follow);
      if (this.exprOverride) s.expression = this.exprOverride.expr;
      return;
    }
    const t = s.activityTime;
    const head = this.renderer.anchors.headTop;

    switch (s.activity) {
      case 'trick':
        this.updateTrick(dt);
        break;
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
          const settled = t > 1.2 && !watching && !this.renderer.poseInMotion;
          const shift = settled && this.duration - t > 1.15 && s.time >= this.nextResettleAt;
          const shake = settled && this.duration - t > 0.8 && this.needs.energy > 30 && s.time >= this.nextShakeAt;
          const micro = weightedPick({ earTwitch: 3, tailFlick: 3, headTilt: 1.5, blep: 0.5,
            resettle: shift ? 5 : 0, shake: shake ? 1.4 : 0, meow: 0.4 } as const);
          this.renderer.trigger(micro);
          if (micro === 'meow') this.sfx('meow');
          else if (micro === 'resettle') this.nextResettleAt = s.time + rand(15, 32);
          else if (micro === 'shake') {
            this.nextShakeAt = s.time + rand(35, 70);
            this.sfx('jingle');
          }
        }
        if (t > this.duration) this.decide();
        break;
      }
      case 'walk': {
        if (this.workStroll) {
          this.stepWorkStroll(this.workStroll, dt);
          break;
        }
        if (s.walkStretch !== undefined && !this.settings.roam) {
          this.go('idle');
          break;
        }
        if (this.afterWalk === 'closeThreat') {
          const w = this.closeThreatWindow();
          if (!w) { this.go('idle'); break; }
          this.walkTarget = this.closeStanceX(w);
        }
        if (this.seeking) this.walkTarget = this.cursorScreenX();
        const ledgeSpan = this.world.onLedge ? this.world.localWalkSpan : null;
        const startX = this.world.petScreenX;
        if (ledgeSpan) {
          const [lo, hi] = ledgeSpan;
          if (lo > hi || (this.afterWalk && (this.walkTarget < lo || this.walkTarget > hi))) { this.go('idle'); break; }
          this.walkTarget = clamp(this.walkTarget, lo, hi);
        }
        const dir = Math.sign(this.walkTarget - this.world.petScreenX) || s.facing;
        const dist = Math.abs(this.walkTarget - this.world.petScreenX);
        // 走一段停一下、四处看看，再接着走（长距离散步时）
        if (this.walkPause > 0) {
          this.walkPause -= dt;
          this.duration += dt;
          if (s.walkStretch !== undefined) s.walkStretch = this.walkPause > 0 ? WALK_STRETCH_SECONDS - this.walkPause : undefined;
        } else if (!this.seeking && dist > (this.afterWalk || this.commanded ? 140 : 90)) {
          this.nextWalkPause -= dt;
          if (this.nextWalkPause <= 0) this.pauseOnWalk(dir);
        }
        if (this.walkPause <= 0) s.facing = dir > 0 ? 1 : -1;
        const cruise = this.personality.walkSpeed * (this.afterWalk === 'closeThreat' ? 0.80 : this.seeking ? 1.5 : 1) * (this.needs.energy < 30 ? 0.7 : 1);
        // 快到目的地时逐渐放慢，而不是一下子刹住
        const ease = this.seeking ? 1 : clamp(dist / 72, 0.14, 1);
        const speed = this.walkPause > 0 ? 0 : cruise * ease;
        // 刚从坐姿起步：先侧过身、站起来，再迈第一步。
        // 后腿快撑直时就顺势迈步，不用站定再重新起步。
        const rising = (this.renderer.sitting ?? 0) > 0.25;
        if (rising) this.duration += dt;
        const atRest = rising || (s.walkStretch !== undefined && s.walkStretch >= 0);
        const dampRate = this.walkPause > 0 ? 6 : (!this.seeking && dist < 48) ? 6.5 : 3.5;
        const requested = atRest ? 0 : damp(s.moveSpeed, dir * speed, dampRate, dt);
        const step = requested * dt;
        const moved = this.world.moveX(ledgeSpan
          ? clamp(step, Math.min(0, ledgeSpan[0] - startX), Math.max(0, ledgeSpan[1] - startX))
          : step);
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
          if (this.seeking && Math.abs(this.cursorScreenX() - this.world.petScreenX) < 70) {
            this.say('wantAttention', true);
            this.renderer.trigger('meow');
            this.sfx('meow');
            this.fx.emit('heart', head.x + 20, head.y);
          }
          this.seeking = false;
          const after = this.afterWalk;
          this.afterWalk = null;
          if (after === 'peek' && !this.world.onLedge && this.world.neighbor(this.peekSide) < 0 &&
              Math.abs(this.world.screenEdgeX(this.peekSide) - this.world.petScreenX) <= 54) {
            this.go('peek');
            break;
          }
          if (after === 'leap' && arrived) {
            const c = this.world.perchCandidate();
            if (c && this.planPerch(c, true)) break;
          }
          if (after === 'closeThreat' && arrived && this.startCloseThreat(this.closeThreatWindow())) break;
          if (after === 'cupPush' && arrived && this.cupPushNow()) break;
          if (after === 'garden' && arrived && this.gardenNow(this.afterWalkGarden) === 'ok') break;
          if (after === 'fishing' && arrived && this.fishingNow()) break;
          if (after === 'trick' && arrived && this.trickNow(this.afterWalkTrick)) break;
          if (after === 'nest' && (arrived || edge.blocked) && this.nestNow(this.nestAsked)) break;
          this.go('idle');
        }
        break;
      }
      case 'loaf':
        s.expression = this.working ? 'attentive' : 'smug';
        if (t > this.duration) {
          if (!this.keepAwake && this.needs.energy < 55 && chance(0.6)) this.dozeOff();
          else this.go('idle');
        }
        break;
      case 'nest':
        this.updateNest(dt);
        break;
      case 'sleep':
        if (s.nest) {
          // 在窝里被轻轻摸，不醒，只是呼噜起来。
          this.nestPurr = Math.max(0, this.nestPurr - dt);
          s.purring = this.nestPurr > 0 && !this.idleHibernate;
          this.blushTarget = s.purring ? 0.42 : 0.14;
        }
        if (!this.idleHibernate) {
          this.nextDream -= dt;
          if (this.nextDream <= 0 && !this.sleepStir && !this.input.pointerDown) {
            this.nextDream = rand(13, 29);
            // 窝里睡久了会翻个身，换一边搭下巴。
            if (s.nest && ++this.dreamTurns % 2 === 0) s.nest.side = s.nest.side > 0 ? -1 : 1;
            else this.renderer.trigger('dream');
          }
        }
        this.nextZ -= dt;
        if (this.nextZ <= 0 && !this.working) {
          this.nextZ = this.idleHibernate ? rand(4.5, 6.5) : rand(2.6, 3.9);
          this.fx.emit('zzz', head.x + 26, head.y + 16);
          if (!this.idleHibernate) this.sfx('snore');
        }
        // 盖着毯子睡得更久；静默休眠期间不自己醒来
        if (!this.keepAwake && !this.idleHibernate && this.needs.energy >= 98 && t > this.duration * (this.blanket?.tucked ? 1 : 0.3)) this.wakeUp();
        break;
      case 'legLick':
        this.updateLegLick(dt);
        break;
      case 'bellyUp':
        this.updateBellyUp(dt);
        break;
      case 'heist':
        this.updateHeist(dt);
        break;
      case 'garden':
        this.updateGardenJob(dt);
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
      case 'threatClose':
        this.updateCloseThreat();
        break;
      case 'fishing':
        this.updateFishing(dt);
        break;
      case 'cupPush':
        this.updateCupPush(dt);
        break;
      case 'cardboardBox':
        this.updateCardboardBox(dt);
        break;
      case 'petted': {
        const pet = s.headPet;
        if (pet) {
          s.expression = pet.settle < 0.44 ? 'attentive' : 'blissful';
          s.purring = pet.settle > 0.16;
          this.blushTarget = pet.settle * (0.46 + 0.30 * pet.rub);
        }
        if (this.crownAway === 0) this.nextHeart -= dt;
        if (this.nextHeart <= 0) {
          this.nextHeart = pet ? rand(2.5, 3.5) - 1.4 * pet.rub : rand(0.35, 0.7);
          this.fx.emit(chance(0.7) ? 'heart' : 'note', head.x + rand(-30, 30), head.y + 10);
        }
        const reward = pet ? pet.settle * (0.16 + 0.84 * pet.rub) : 1;
        this.needs.affection = clamp(this.needs.affection + 3 * reward * dt, 0, 100);
        this.needs.fun = clamp(this.needs.fun + reward * dt, 0, 100);
        // 连续用力撸太久才会翻脸，安静地把手搁在头上很舒服。
        if ((!pet || (pet.rub > 0.82 && this.crownEffort > 5)) && t > 7 && chance(this.personality.tsundere * 0.12 * dt)) {
          this.say('pettedLong', true);
          this.renderer.trigger('hop');
          this.sfx('swat');
          this.go('sulk');
          break;
        }
        if (pet && this.crownAway > 0.18 && pet.settle < 0.035) {
          this.go('idle');
        } else if (!pet && this.strokeAcc < 40) {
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
        if (t > this.duration) this.go(this.agentFacepaw ? 'idle' : 'typing');
        break;
      case 'chase':
        if (this.approachRaisedScreen(dt)) break;
        if (this.laser.on) this.updateLaserChase(dt);
        else if (this.fish) this.updateFishChase(dt);
        else if (this.yarn) this.updateYarnChase(dt);
        else if (!this.hop) this.go('idle');
        break;
      case 'hunt': {
        if (this.butterflyWatch) {
          // 盯着停在花上的小蝴蝶：压低身子、竖起耳朵，蝴蝶飞走了才坐起来
          const bf = this.garden.butterflyPos;
          if (!bf || t > 16) {
            this.butterflyWatch = false;
            this.go('idle');
            this.flashExpr('curious', 1.5);
            break;
          }
          s.facing = bf.x >= this.world.petScreenX ? 1 : -1;
          break;
        }
        if (this.yarnGame.pouncing) {
          const b = this.yarn;
          if (!b?.active) {
            this.yarnGame.pouncing = false;
            this.go('idle');
            break;
          }
          s.facing = b.x >= this.world.petScreenX ? 1 : -1;
          if (t > this.duration) {
            const from = this.world.petScreenX;
            const dx = clamp(b.x - s.facing * 16 - from, -300, 300);
            this.pounce = { from, to: from + dx, dur: 0.42 + Math.abs(dx) / 1400, height: 50 + Math.abs(dx) * 0.08 };
            this.go('pounce');
          }
          break;
        }
        s.facing = this.input.cursor.x > PET_X ? 1 : -1;
        const dist = this.cursorDistance();
        if (this.laserPounce && (!this.lastLaserStrike || !this.input.cursorKnown)) {
          this.go('chase');
        } else if (dist > 900 || (!this.laserPounce && this.input.cursorIdle > 5)) {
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
          this.renderer.trigger('land', 4 * p.height / p.dur);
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
          } else if (this.yarnGame.pouncing) {
            this.yarnGame.pouncing = false;
            this.landOnYarn();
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
      case 'ledgeHang': {
        if (!this.world.hanging) {
          this.go('idle');
          break;
        }
        const lh = this.world.ledgeHang!;
        if (lh.climb > 0) s.expression = 'happy';
        else if (lh.calm) s.expression = 'smug';
        else {
          s.expression = 'surprised';
          this.hangSweatT -= dt;
          if (lh.urgency > 0.3 && this.hangSweatT <= 0) {
            this.hangSweatT = 0.65;
            this.fx.emit('sweat', head.x - lh.side * 24, head.y + 18);
          }
        }
        break;
      }
      case 'prepLeap': {
        const plan = this.leapPlan;
        if (!plan) {
          this.go('idle');
          break;
        }
        if (plan.chaseScreen) {
          const crossing = this.chaseCrossing();
          if (!crossing || crossing.mon !== plan.groundMon) {
            this.go(this.playing ? 'chase' : 'idle');
            break;
          }
          plan.x = crossing.landingX;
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
          } else if (plan.closeThreat) {
            const w = this.closeThreatWindow();
            if (!w) { this.go('idle'); break; }
            plan.x = this.closeBoardingX(w);
          } else {
            const x = this.world.visiblePerchX(c, plan.x);
            if (x === null) { this.go('idle'); break; }
            plan.x = x;
          }
        }
        if (t > this.duration) {
          this.go('leap');
          this.world.leapTo(plan.x, plan.target, plan.groundMon, plan.workBoarding || plan.closeThreat);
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
        if (this.fx.hasMouthFish) {
          const m = this.renderer.anchors.mouth;
          this.fx.placeFish(
            m.x + s.facing * MOUTH_FISH.dx,
            m.y + MOUTH_FISH.dy,
            s.facing * MOUTH_FISH.rot + Math.sin(t * CHEW_SPEED) * 0.12,
          );
        }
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

  private onHangStart(side: 1 | -1) {
    if (this.state.activity === 'dragged') return;
    const calm = this.rescueStreak >= 3;
    this.world.setHangCalm(calm);
    this.go('ledgeHang');
    this.state.facing = side;
    this.hangSweatT = 0.45;
    if (calm) {
      this.state.expression = 'smug';
      this.sfx('mrrp');
    } else {
      this.state.expression = 'surprised';
      this.sfx('skid');
      if (!this.working) this.sfx('yowl');
      this.fx.emit('exclaim', this.renderer.anchors.headTop.x + side * 20, this.renderer.anchors.headTop.y);
    }
  }

  private onHangRescued(side: 1 | -1) {
    this.rescueStreak += 1;
    this.needs.affection = clamp(this.needs.affection + 8, 0, 100);
    this.needs.fun = clamp(this.needs.fun + 10, 0, 100);
    this.go('idle');
    this.state.facing = this.input.cursorKnown
      ? (this.cursorScreen.x >= this.world.petScreenX ? 1 : -1)
      : (-side as 1 | -1);
    this.renderer.trigger('slowBlink');
    this.flashExpr('happy', 1.6);
    this.sfx('mrrp');
    const head = this.renderer.anchors.headTop;
    this.fx.burst('heart', head.x, head.y + 8, this.rescueStreak >= 3 ? 4 : 2, 32);
  }

  private onKnocked(reason: KnockReason) {
    if (this.state.activity === 'dragged') return;
    if (reason === 'edge') this.rescueStreak = 0;
    const head = this.renderer.anchors.headTop;
    this.go('falling');
    this.perchCooldown = Math.max(this.perchCooldown, 40);
    this.knocked = { reason, quiet: this.idleHibernate || (reason === 'launch' ? false : this.working && reason !== 'shake') };
    if (this.knocked.quiet) return;
    if (reason === 'launch') {
      this.sfx('jump');
      if (!this.working) {
        this.sfx('yowl');
        this.say('knockedOff', true);
      }
      this.fx.emit('exclaim', head.x + 28, head.y);
    } else if (reason === 'shake') {
      this.say('knockedOff', true);
      this.sfx('yowl');
      this.fx.emit('exclaim', head.x + 28, head.y);
    } else if (reason === 'edge') {
      this.sfx('yowl');
      this.fx.emit('exclaim', head.x + 24, head.y);
    } else if (reason === 'gone') {
      this.say('windowGone', true);
      this.sfx('question');
      this.fx.emit('question', head.x + 28, head.y);
    }
  }

  private onLand(impact: number, ledge: boolean) {
    if (this.returningFromFollow) {
      const { done } = this.returningFromFollow;
      this.returningFromFollow = null;
      this.renderer.trigger('land', Math.min(impact, 950));
      this.go('idle');
      done?.(true);
      return;
    }
    if (this.idleHibernate) {
      this.leapPlan = null;
      this.closeThreat = null;
      this.renderer.trigger('land');
      this.go('idle');
      return;
    }
    if (this.state.activity === 'leap' && this.leapPlan?.closeThreat) {
      const target = this.closeThreatWindow();
      this.renderer.trigger('land');
      this.sfx('land', { intensity: 0.28 });
      this.fx.burst('dust', PET_X, GROUND_Y - 2, 4, 50);
      this.leapPlan = null;
      if (ledge && target && this.world.ledge?.hwnd === target.hwnd && this.world.perchIsForeground) {
        this.lineUpCloseThreat(this.closeStanceX(target));
      } else {
        this.closeThreat = null;
        this.go('idle');
      }
      return;
    }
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
    if (this.state.activity === 'leap' && this.leapPlan?.fishing) {
      this.renderer.trigger('land');
      this.sfx('land', { intensity: 0.3 });
      this.fx.burst('dust', PET_X, GROUND_Y - 2, 4, 50);
      this.leapPlan = null;
      this.go('idle');
      if (ledge) {
        this.perchCooldown = rand(60, 150);
        if (!this.fishingNow()) this.say('perchUp');
      }
      return;
    }
    if (this.state.activity === 'leap' && this.leapPlan?.garden) {
      const kind = this.leapPlan.garden;
      this.renderer.trigger('land');
      this.sfx('land', { intensity: 0.3 });
      this.fx.burst('dust', PET_X, GROUND_Y - 2, 4, 50);
      this.leapPlan = null;
      this.go('idle');
      if (ledge) {
        this.perchCooldown = rand(60, 150);
        if (this.gardenNow(kind) !== 'ok') this.say('perchUp');
      }
      return;
    }
    if (this.state.activity === 'leap' && this.leapPlan?.trick) {
      const id = this.leapPlan.trick;
      this.renderer.trigger('land');
      this.sfx('land', { intensity: 0.3 });
      this.fx.burst('dust', PET_X, GROUND_Y - 2, 4, 50);
      this.leapPlan = null;
      this.go('idle');
      if (ledge) {
        this.perchCooldown = rand(60, 150);
        if (!this.trickNow(id)) this.say('perchUp');
      }
      return;
    }
    if (this.state.activity === 'leap' && this.leapPlan?.cupPush) {
      this.renderer.trigger('land');
      this.sfx('land', { intensity: 0.3 });
      this.fx.burst('dust', PET_X, GROUND_Y - 2, 4, 50);
      this.leapPlan = null;
      this.go('idle');
      if (ledge) {
        this.perchCooldown = rand(60, 150);
        if (!this.cupPushNow()) this.say('perchUp');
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
        this.nextCupPrank = this.state.time + rand(12, 24);
        this.say('perchUp');
        this.flashExpr('happy', 1.5);
        this.perchCooldown = rand(60, 150);
      } else {
        this.perchCooldown = Math.max(this.perchCooldown, rand(40, 90));
      }
      return;
    }
    if (this.state.activity !== 'falling') return;
    const righted = this.lastRightingProgress >= 0.65 || this.knocked?.reason === 'launch';
    this.renderer.trigger('land', righted ? Math.min(impact, 1150) : impact);
    if (this.knocked?.reason === 'gone') {
      if (!this.knocked.quiet && !this.working) this.sfx('land', { intensity: 0.3 });
      this.go('idle');
      this.flashExpr('smug', 1.2);
      return;
    }
    if (this.knocked?.quiet) { this.go('idle'); return; }
    if (righted) {
      this.sfx('land', { intensity: clamp(impact / 2200, 0.3, 0.85) });
      this.fx.burst('dust', PET_X, GROUND_Y - 2, 7, 75);
      this.say('dropped', true);
      this.go('idle');
      this.flashExpr('smug', 1.8);
      this.renderer.trigger('shake');
      return;
    }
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
    if (!this.idleHibernate) {
      n.fun -= 0.03 * dt;
      n.affection -= 0.02 * dt;
    }
    n.energy = clamp(n.energy, 0, 100);
    n.fun = clamp(n.fun, 0, 100);
    n.affection = clamp(n.affection, 0, 100);
  }

  /** 额头按位置回应，背部沿用来回划动积累的抚摸。两种输入都只计算手的屏幕位移。 */
  private detectPetting(dt: number) {
    const s = this.state;
    const a = s.activity;
    const input = this.input;
    const c = this.cursorScreen;
    const dx = this.lastCursor ? c.x - this.lastCursor.x : 0;
    const dy = this.lastCursor ? c.y - this.lastCursor.y : 0;
    this.lastCursor = input.cursorKnown ? { ...c } : null;
    this.strokeAcc *= Math.exp(-1.6 * dt);
    if (a === 'sleep' && s.nest) {
      const stroke = Math.hypot(dx, dy);
      if (!input.pointerDown && input.cursorKnown && (input.hover === 'head' || input.hover === 'body') && stroke < 80) this.strokeAcc += stroke;
      if (this.strokeAcc > 130) {
        this.strokeAcc = 0;
        if (this.nestPurr <= 0) {
          this.renderer.trigger('earTwitch');
          this.fx.emit('heart', this.renderer.anchors.headTop.x + rand(-18, 18), this.renderer.anchors.headTop.y + 14);
        }
        this.nestPurr = 3.2;
        this.lastAttentionAt = s.time;
        this.needs.affection = clamp(this.needs.affection + 1.5, 0, 100);
      }
      return;
    }
    // 绕圈、挥手时会快速扫过额头，表演中也可能主动掠过光标。
    const teasing = s.follow && (this.cursorOrbit.watching || s.follow.play ||
      (!s.headPet && input.hover === 'head' && Math.abs(dx) > 260 * dt));
    if (input.pointerDown || teasing || this.playing || !this.world.onGround || (a === 'sleep' && this.blanket) ||
        LOCKED.has(a) || a === 'angry' || a === 'nuzzle' || (a === 'sulk' && s.activityTime < 2.5)) {
      this.crownDwell = 0;
      if (a !== 'petted') this.strokeAcc = 0;
      if (s.headPet) this.go('idle');
      return;
    }

    const crown = input.cursorKnown && input.hover === 'head' ? this.renderer.crownAt?.(input.cursor, !!s.headPet) ?? null : null;
    const calm = a === 'idle' || a === 'loaf' || a === 'groom' || a === 'typing' ||
      (a === 'walk' && !this.afterWalk && !this.workStroll) || a === 'petted';
    // 猫偶然走到一个早已停放的光标下面，不算有人伸手过来。
    const lifting = s.follow && -dy > Math.max(90 * dt, Math.abs(dx));
    if (!s.headPet && !lifting && crown !== null && calm && !this.exprOverride && !this.wakeChain.length && !this.world.peekOut &&
        input.cursorIdle < 0.7 && s.time - this.lastKeyAt > 0.3 && !input.keys) {
      this.crownDwell += dt;
      if (this.crownDwell >= 0.14) {
        s.headPet = { settle: 0, side: crown, sweep: 0, push: 0, rub: 0 };
        this.strokeAcc = 0;
        this.go('petted');
      }
    } else this.crownDwell = 0;

    const moved = Math.hypot(dx, dy);
    if (s.headPet) {
      this.lastAttentionAt = s.time;
      const touch = s.headPet;
      // 离开几帧又回来算同一次接触，不重播入场，也不把移入的那一大步当成挠动。
      const sliding = crown !== null && this.crownAway === 0 && s.activityTime > 0 && moved < 80 && dt > 0;
      this.crownAway = crown === null ? this.crownAway + dt : 0;
      touch.away = this.crownAway;
      const holding = this.crownAway <= 0.18;
      touch.settle = damp(touch.settle, holding ? 1 : 0, holding ? 2.8 + this.personality.clinginess : 5.5, dt);
      if (crown !== null) touch.side = damp(touch.side, crown, 15, dt);
      touch.sweep = damp(touch.sweep, sliding ? clamp(dx / (130 * dt), -1, 1) : 0, 15, dt);
      touch.push = damp(touch.push, sliding ? clamp(dy / (120 * dt), -1, 1) : 0, 12, dt);
      const effort = sliding ? clamp(moved / (155 * dt), 0, 1) : 0;
      touch.rub = damp(touch.rub, effort, effort > touch.rub ? 9 : 3.8, dt);
      if (crown !== null && touch.settle > 0.72) {
        const before = this.crownEffort;
        this.crownEffort += dt * touch.rub;
        if (before < 0.52 && this.crownEffort >= 0.52) this.renderer.trigger('blep');
      }
      return;
    }

    const zone = input.hover;
    if (input.cursorKnown && (zone === 'body' || zone === 'head') && moved < 80) this.strokeAcc += moved;
    if (this.strokeAcc > 260 && a !== 'petted') this.go('petted');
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

  private dayKey(at = new Date()) {
    return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  }

  private rollTypingDay() {
    const today = this.dayKey();
    if (today === this.typingDay) return;
    this.typingDay = today;
    this.typingToday = 0;
    this.typingRecent = '';
    this.typingLastInputAt = -Infinity;
  }

  private recordTyping(text: string, enter = 0, back = 0) {
    this.rollTypingDay();
    if (text) {
      const chars = Array.from(text);
      this.typingToday += chars.length;
      this.typingRecent = `${this.typingRecent}${text}`.slice(-36);
      this.typingLastInputAt = this.state.time;
    }
    if (this.state.peek !== 0) return;
    const originX = PET_X;
    const originY = GROUND_Y - 16;
    let emitted = 0;
    if (text) {
      for (const ch of Array.from(text)) {
        if (emitted >= 3) break;
        if (/\s/.test(ch)) continue;
        const isSymbol = !/[\p{L}\p{N}]/u.test(ch);
        this.fx.emitKeyGlyph(ch, originX, originY, isSymbol ? 'symbol' : 'char');
        emitted++;
      }
    }
    if (enter > 0 && emitted < 3) {
      this.fx.emitKeyGlyph('↵', originX, originY, 'enter');
      emitted++;
    }
    if (back > 0 && emitted < 3) {
      this.fx.emitKeyGlyph('⌫', originX, originY, 'back');
    }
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
    if (this.settings.quiet || s.follow) return;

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
    if (this.swatCd <= 0 && s.time - this.lastStampAt > 0.4 && s.doze < 0.3 && !this.pendingPop) {
      const reachX = PET_X + s.facing * 14;
      const reachY = GROUND_Y - 70;
      const f = this.fx.fireflies.find((ff) => ff.popping === 0 && Math.hypot(ff.x - reachX, ff.y - reachY) < 72);
      if (f) {
        this.swatCd = rand(0.8, 1.6);
        s.facing = f.x >= PET_X ? 1 : -1;
        this.renderer.swat(f.x, f.y, f);
        this.pendingPop = f;
      }
    }
  }

  /** 番茄钟：连续专注 25 分钟，提醒你起来伸个懒腰 */
  private updateFocus(dt: number) {
    this.state.focusReward = Math.max(0, (this.state.focusReward ?? 0) - dt / 3);
    if (this.focusModeEnabled) {
      this.focusT += dt;
      if (this.focusT >= FOCUS_BREAK) {
        this.focusModeEnabled = false;
        this.focusT = 0;
        this.commanded = false;
        this.state.wardrobe = this.companion.wardrobe(new Date(), false);
        this.companion.recordFocusRound();
        const bloomed = this.gardenFocusBloom();
        this.state.focusReward = 1;
        this.needs.fun = clamp(this.needs.fun + 10, 0, 100);
        this.sfx('jingle');
        this.fx.burst('sparkle', this.renderer.anchors.headTop.x, this.renderer.anchors.headTop.y + 20, 10, 68);
        this.bubble.say(bloomed
          ? '陪学 25 分钟完成啦！窗沿上又开了一朵花，起来伸个懒腰吧～'
          : '陪学 25 分钟完成啦！奖励金色小鱼干，起来伸个懒腰吧～', { priority: true, duration: 6 });
        this.go('stretch');
      }
      return;
    }
    if (this.userIdleSeconds < 60) this.focusT += dt;
    else if (this.userIdleSeconds > 300 && this.focusT < FOCUS_BREAK) this.focusT = 0;
    // 安静模式把提醒留到停手后，再趁猫坐定时伸个懒腰。
    const a = this.state.activity;
    if (this.focusT >= FOCUS_BREAK && !this.state.follow && !this.working && !this.playing && (a === 'idle' || a === 'loaf' || a === 'typing')) {
      this.focusT = 0;
      if (this.state.time >= this.nextCloseThreatAt && this.startCloseThreat(this.world.fg)) {
        this.nextCloseThreatAt = this.state.time + CLOSE_THREAT_COOLDOWN;
        return;
      }
      this.say('typingLong', true);
      this.sfx('sparkle');
      this.fx.burst('sparkle', this.renderer.anchors.headTop.x, this.renderer.anchors.headTop.y + 20, 6, 50);
      this.go('stretch');
    }
  }

  // ───────────────────────────── 跟随鼠标 ─────────────────────────────

  get canStartFollowing(): boolean {
    const a = this.state.activity;
    return !this.focusModeEnabled && this.world.onGround && !this.world.hanging && this.freeOfProps &&
      !this.pendingEat && (!this.commanded || a === 'sleep' || a === 'loaf');
  }

  setFollowMouse(on: boolean) {
    this.settings.followMouse = on;
    if (!on) this.releaseFollow();
    else if (this.state.activity === 'sleep' || this.state.activity === 'loaf') {
      this.commanded = false;
      this.wake();
    }
  }

  /** 只有切换到需要站稳的玩法才等待落地。其他开关立即返回，落地时不发起额外动作。 */
  async stopFollowingForAction(): Promise<boolean> {
    if (this.settings.followMouse) this.setFollowMouse(false);
    const landing = this.returningFromFollow;
    if (!landing) return true;
    if (landing.done) return false;
    return new Promise(resolve => {
      // 原生面板 2.5 秒后会超时。窗口不可见、无法推进物理时也要给出答复。
      const timer = setTimeout(() => {
        landing.done = undefined;
        resolve(false);
      }, 2100);
      landing.done = landed => {
        clearTimeout(timer);
        resolve(landed && !this.settings.followMouse);
      };
    });
  }

  private releaseFollow() {
    if (!this.state.follow) return;
    this.follow.stop();
    this.resetFollowPlay();
    this.state.follow = undefined;
    if (this.world.surface.kind !== 'desktop') return;
    this.world.leaveDesktop();
    this.returningFromFollow = {};
    this.go('falling');
  }

  private syncFollowMouse() {
    const s = this.state;
    if (!this.settings.followMouse || this.input.userIdle >= HIBERNATE_IDLE) {
      this.releaseFollow();
      return;
    }
    if (s.follow) {
      // 戳尾巴、摸头时先待在原地，回应完了再追。
      if (s.activity !== 'chase' && s.activity !== 'idle') {
        this.follow.stop();
        s.follow.vertical = 0;
      }
      return;
    }
    // 让已经开始的游戏、跳跃、拖放和手动表演自然结束。
    if (!this.input.cursorKnown || this.idleHibernate || !this.canStartFollowing ||
        s.activity === 'sleep' || s.activity === 'petted' || s.activity === 'nuzzle') return;
    this.world.enterDesktop();
    this.wakeChain.length = 0;
    this.go('idle');
    s.follow = { vertical: 0 };
    this.deskPlay.stop();
  }

  private readonly hitFollowBubble = (x: number, y: number) =>
    this.renderer.hitTest(PET_X + x, GROUND_Y + y) === 'gum';

  private updateFollowMouse(dt: number, follow: NonNullable<PetState['follow']>) {
    const s = this.state;
    const target = this.input.cursorKnown && !this.input.pointerDown ? this.cursorScreen : null;
    // 小范围躲闪时先让它落地。移远、按下鼠标或切到别的屏幕仍可随时接管。
    const previous = follow.play;
    const dizzy = previous?.kind === 'dizzy' && target &&
      Math.hypot(target.x - this.world.petScreenX, target.y - this.world.petScreenY + FOLLOW_CENTER) <= ORBIT_REACH &&
      this.world.monitorIndexAt(target.x, target.y) === this.world.mon;
    const landing = previous && (previous.kind === 'jump' || previous.kind === 'pounce') &&
      previous.time < PLAY_TIMING[previous.kind].hit + 0.34 && target &&
      Math.hypot(target.x - this.world.petScreenX, target.y - this.world.petScreenY) < 280 &&
      this.world.monitorIndexAt(target.x, target.y) === this.world.mon;
    const tracking = landing || dizzy || this.cursorOrbit.watching;
    const step = this.follow.step(this.world, tracking ? null : target, dt, s.facing);
    const activity = step.speed > 0 ? 'chase' : 'idle';
    if (s.activity !== activity) this.go(activity);
    s.facing = step.facing;
    s.moveSpeed = step.speed * s.facing;
    follow.vertical = step.vertical;
    follow.crouch = step.crouching;
    // 起步和刹车时脚下带起一点灰，留在原地往后散。
    this.run.dustT -= dt;
    if (this.run.dustT <= 0 && (step.braking || (activity === 'chase' && s.activityTime < 0.12 && step.speed > 60))) {
      this.run.dustT = 0.035;
      this.fx.emit('dust', PET_X - s.facing * (step.braking ? -14 : 26), GROUND_Y - 3,
        { vx: -s.facing * rand(30, 90), vy: rand(-34, -12) });
    }
    s.skid = step.braking ? 1 : 0;
    s.expression = step.speed > 0 || this.input.cursorIdle < 2 ? 'curious' : 'neutral';
    if (!target || step.speed || step.crouching || this.input.keys || s.time - this.lastKeyAt < 0.45 ||
        !this.renderer.facingFront || (this.renderer.sitting ?? 0) < 0.99) {
      this.followPlay.reset();
      follow.play = undefined;
      return;
    }
    const x = target.x - this.world.petScreenX, y = target.y - this.world.petScreenY;
    const before = previous?.time ?? 0;
    const { head, mouth } = this.renderer.anchors;
    const atMouth = Math.hypot(x - (mouth.x - PET_X), y - (mouth.y - GROUND_Y)) < 16;
    const play = this.followPlay.step(dt, {
      x, y, headY: head.y - GROUND_Y, headroom: this.world.petScreenY - this.world.area.y,
      through: !this.input.hover, atMouth, hitBubble: this.hitFollowBubble,
    }, this.cursorOrbit);
    follow.play = play;
    if (!play) return;
    if (isFollowTrick(play.kind)) {
      s.expression = TRICKS[play.kind].expression(play.time);
      return;
    }
    const hit = PLAY_TIMING[play.kind].hit;
    if (play.kind === 'rub') {
      s.facing = play.side;
      s.expression = play.time > 0.25 && play.time < 1.22 ? 'blissful' : 'curious';
    } else if (play.kind === 'pounce') {
      s.expression = play.time < hit ? 'hunt' : play.caught ? 'happy' : 'curious';
    } else if (play.kind === 'dizzy') {
      s.expression = play.time < 0.25 ? 'surprised' : play.time < hit ? 'curious' : 'attentive';
    } else s.expression = 'curious';
    if (before < hit && play.time >= hit) this.followContact(play);
  }

  private resetFollowPlay() {
    this.cursorOrbit.reset();
    this.followPlay.reset();
    if (this.state.follow) this.state.follow.play = undefined;
  }

  private followContact(play: FollowGesture) {
    const { x, y, side, kind } = play;
    if (kind === 'dizzy') {
      this.renderer.trigger('shake');
    } else if (kind === 'rub') {
      this.renderer.trigger('tailFlick');
      this.fx.emit('heart', PET_X + x + side * 12, GROUND_Y + y - 22, { size: 9, life: 1.05, vy: -46 });
    } else if (kind === 'pounce') {
      for (const d of [-1, 1]) {
        this.fx.emit('dust', PET_X + x + d * 16, GROUND_Y - 4, { size: 3.5, life: 0.32, vx: d * 60, vy: -14 });
      }
      if (play.caught) this.fx.emit('pawprint', PET_X + x, GROUND_Y + y - 7, { vy: -45, size: 10 });
      else {
        this.renderer.trigger('earTwitch');
        this.fx.emit('question', PET_X + side * 57, GROUND_Y - 132, { color: '#65baf0', size: 18, life: 0.85 });
      }
    } else {
      const py = kind === 'jump' ? Math.max(-play.headroom + 30, -196, y) : y;
      for (const d of [-1, 1]) {
        this.fx.emit('sparkle', PET_X + x + d * 9, GROUND_Y + py - 7,
          { color: '#ffc454', size: 9, vx: d * 27, vy: -36, life: 0.56 });
        this.fx.emit('sparkle', PET_X + x + d * 5, GROUND_Y + py + 5,
          { color: '#ffeeac', size: 6, vx: d * 32, vy: 11, life: 0.44 });
      }
    }
  }

  // ───────────────────────────── 玩耍：冲刺 / 扔小鱼干 / 激光笔 ─────────────────────────────

  /** 正在玩（激光笔开着，或者有鱼在飞 / 在地上） */
  get playing() {
    return this.laser.on || this.fish !== null || this.yarnPlaying;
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
    // 鼠标在桌面上真正移出爪子的范围，才开始下一次扑击。
    const strike = this.lastLaserStrike;
    if (strike && Math.hypot(c.x - strike.x, c.y - strike.y) >= 48) this.lastLaserStrike = null;
  }

  private chaseCrossing() {
    const w = this.world;
    if (!w.onGround || w.onLedge || this.hop || w.monitors.length < 2) return null;
    const target = this.laser.on ? (this.input.cursorKnown ? this.cursorScreen : null)
      : this.fish ?? (this.yarn?.active ? this.yarn : null);
    if (!target || (target.x >= w.area.x && target.x < w.area.x + w.area.w)) return null;
    const dir = target.x < w.area.x ? -1 : 1;
    const edge = w.screenEdgeX(dir);
    const distance = (edge - w.petScreenX) * dir;
    if (distance > 140) return null;
    const mon = w.neighbor(dir);
    const next = w.monitors[mon];
    if (!next || next.y + next.h >= w.supportY - 8) return null;
    const inset = Math.min(48, next.w / 2);
    const landingX = clamp(edge + dir * Math.min(120, Math.abs(target.x - edge)), next.x + inset, next.x + next.w - inset);
    return { target, edge, distance, landingX, mon };
  }

  /** 道具到了隔壁较高的任务栏上，先到接缝起跳，落地后继续追。 */
  private approachRaisedScreen(dt: number): boolean {
    const crossing = this.chaseCrossing();
    if (!crossing) return false;
    this.state.lookAt = this.world.toLocal(crossing.target.x, crossing.target.y);
    if (crossing.distance > 25) {
      this.runToward(crossing.edge, 320, dt);
    } else {
      this.leapPlan = { x: crossing.landingX, target: null, groundMon: crossing.mon, chaseScreen: true };
      this.go('prepLeap');
    }
    return true;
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
    if (Math.abs(want - moved) > 1e-6 && this.world.edge(Math.sign(want)).blocked) {
      r.v = 0;
      r.skidding = false;
    }
    // 腾空时不翻面；只差半步时往后挪一下，不为它掉头又转回来
    if (!r.skidding && !this.hop && Math.abs(r.v) > 15 && (Math.sign(r.v) === s.facing || Math.abs(dx) > 10)) s.facing = r.v > 0 ? 1 : -1;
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
      this.renderer.trigger('land', 4 * hp.h / hp.dur);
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
          const ledge = this.world.onLedge ? this.world.ledge : null;
          f.ledge = ledge && landY === ledge.y ? { hwnd: ledge.hwnd, offsetX: f.x - ledge.x } : null;
          f.vx = f.vy = 0;
          f.rot = 0;
          f.t = 0;
        }
      }
      return;
    }
    // 落地太久没人吃（比如猫被拎走了）就收起来
    if (f.t > 40) { this.fish = null; return; }
    if (!f.ledge) return;
    const ledge = this.world.ledge;
    if (ledge && f.ledge.hwnd === ledge.hwnd && f.ledge.offsetX < ledge.w - 10) {
      const x = ledge.x + f.ledge.offsetX;
      if (this.world.monitors.some(m => x >= m.x && x < m.x + m.w && ledge.y >= m.y && ledge.y < m.y + m.h)) {
        f.x = x;
        f.y = ledge.y;
        return;
      }
    }
    // 从最后看得见的位置滑下。越过原窗沿的碰撞容差，避免下一帧又吸回去。
    f.ledge = null;
    f.y += 3;
    f.phase = 'flying';
    f.vy = 0;
  }

  private updateFishChase(dt: number) {
    const s = this.state;
    const f = this.fish!;
    const px = this.world.petScreenX;
    s.lookAt = this.world.toLocal(f.x, f.y);

    if (f.phase === 'held') {
      // 鱼还在你手里：小跑到下面，仰头眼巴巴地看
      s.expression = 'love';
      if (f.t - dt < 0.42 && f.t >= 0.42) {
        this.renderer.trigger('meow');
        this.sfx('foodCall');
      }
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
        if (Math.abs(atMouth.x - px) > 2) s.facing = atMouth.x > px ? 1 : -1;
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
    if (this.world.onLedge && !f.ledge) {
      this.planJumpDown(f.x);
      return;
    }
    // 在鱼所在的落脚面选择站位，走到屏边或窗沿末端时可绕到另一侧。
    const area = this.world.monitors[this.world.monitorIndexAt(f.x, f.y - 1)];
    const ledge = f.ledge ? this.world.ledge : null;
    const [lo, hi] = ledge ? this.world.visibleWalkSpan(ledge, area) : [area.x + 40, area.x + area.w - 40];
    const offset = px < f.x ? -38 : 38;
    const preferred = f.x + offset;
    const target = clamp(preferred < lo || preferred > hi ? f.x - offset : preferred, lo, hi);
    this.runToward(target, 95, dt);
    if (Math.abs(target - this.world.petScreenX) < 8 && Math.abs(f.x - this.world.petScreenX) < 46 &&
        Math.abs(f.y - this.world.petScreenY) < 8) {
      s.facing = f.x < this.world.petScreenX ? -1 : 1;
      this.fish = null;
      this.go('eat');
    }
  }

  // ───────────────────────────── 窗沿小花圃 ─────────────────────────────

  /** 存档前先把到现在为止的真实时间折成生长：桌宠藏起来时不出帧，但定时存档照样在推进 savedAt，不结算就白白丢了这段 */
  get gardenSave(): GardenSave {
    this.creditGardenTime(GROW.natural, 0);
    return this.garden.save;
  }

  /**
   * 自然生长按真实时间算：主循环被系统节流、桌宠藏起来或电脑睡眠时，单帧 dt 会被截到 0.1 秒以内，
   * 按 dt 算的话花几乎停长。正常帧间隔（2 秒内）按 liveRate 算，超出的部分按「不在身边」的速度补上。
   */
  private creditGardenTime(liveRate: number, dt: number) {
    const now = Date.now();
    const wall = this.gardenClock ? clamp((now - this.gardenClock) / 1000, 0, 7 * 86400) : dt;
    this.gardenClock = now;
    const live = Math.min(wall, 2);
    this.feedGarden(liveRate * live + GROW.away * (wall - live));
  }

  get season(): Season {
    return this.garden.season;
  }

  /** 菜单里选季节：立刻换上 */
  setSeason(setting: SeasonSetting) {
    this.settings.season = setting;
    this.updateSeason();
  }

  /** 按日期或菜单里的选择换季。改了设置立刻换，平时每分钟看一次日期。 */
  private updateSeason() {
    const now = Date.now();
    const setting = this.settings.season;
    if (setting === this.seasonWas && now < this.seasonCheckAt) return;
    this.seasonWas = setting;
    this.seasonCheckAt = now + 60_000;
    const { season, festival } = resolveSeason(setting, new Date(now));
    this.garden.setSeason(season, festival);
  }

  /** awaySeconds：上次存档到现在过了多久。程序没开的这段时间，花也按「不在身边」的速度长着。 */
  restoreGarden(save?: Partial<GardenSave>, awaySeconds = 0) {
    this.updateSeason();
    this.garden.restore(save);
    if (awaySeconds > 0) this.feedGarden(GROW.away * Math.min(awaySeconds, 7 * 86400));
    // 已经长好的部分直接显示，不用打开时再慢慢补长一遍
    for (const p of this.garden.plants) p.shown = p.growth;
  }

  get gardenInfo() {
    return { plants: this.garden.plants.length, blooms: this.garden.blooms, visible: this.garden.visible };
  }

  /** 特效层上有游戏道具（激光、小鱼干、水杯、毛线球、假光标）。只有花圃时不算。 */
  get propsActive(): boolean {
    return this.laser.on || !!this.fish || !!this.cup || !!this.yarn || !!this.heistFake;
  }

  private get freeOfProps(): boolean {
    return !this.propsActive && !LOCKED.has(this.state.activity) && !this.gardenJob &&
      !this.afterWalk && !this.hop && !this.heist && !this.world.peekOut;
  }

  /** 对话提交可稍后自动应用，让已开始的小游戏和跳跃自然结束。 */
  get canApplyChatPet(): boolean {
    return this.freeOfProps;
  }

  /** 特效层是否需要这一帧的新画面：有飞行道具时逐帧发，花圃只在有变化时发 */
  overlayNeedsFrame(): boolean {
    const gardenChanged = this.garden.takeDirty();
    // 落地的小鱼只在落点变化或被吃掉时重画。窗沿拖动也会改变落点。
    const landed = this.fish?.phase === 'landed' ? this.fish : null;
    const fishMoved = landed?.x !== this.landedFishX || landed?.y !== this.landedFishY;
    this.landedFishX = landed?.x;
    this.landedFishY = landed?.y;
    // 激光位置由特效层直接接收。运动道具消失时再推送最后一帧，清掉旧图。
    const moving = !!((this.fish && !landed) || this.cup || this.yarn || this.heistFake);
    const changed = gardenChanged || fishMoved || moving || this.hadMovingOverlayProp;
    this.hadMovingOverlayProp = moving;
    return changed;
  }

  /** 特效层上有东西在快速运动，主循环需要满帧 */
  get overlayAnimating(): boolean {
    return this.laser.on || !!this.fish || !!this.cup || !!this.yarn || !!this.heistFake || this.garden.brisk;
  }

  /** 花圃在轻轻摇摆、飘花瓣或有蝴蝶：主循环至少保持平静帧率，特效层才跟得上 */
  get gardenAnimating(): boolean {
    return this.garden.animating;
  }

  private get flowerSpecies(): FlowerSpecies {
    return PET_FLOWER[this.pet.id] ?? 'lily';
  }

  private feedGarden(amount: number) {
    if (!this.garden.plants.length || amount <= 0) return;
    for (const species of this.garden.feed(amount)) this.companion.recordBloom(species);
  }

  /**
   * 菜单里的「种花 / 浇水 / 摘一朵」。猫不在花圃那扇窗上时先跳上去。
   * 返回 ok，或者做不了的原因（面板据此给出提示）。
   */
  gardenNow(kind: 'plant' | 'water' | 'pick'): 'ok' | 'busy' | 'noWindow' | 'cramped' | 'full' | 'empty' | 'noBloom' | 'noPick' | 'watered' {
    const a = this.state.activity;
    if (this.focusModeEnabled || this.playing || LOCKED.has(a) || a === 'sleep' || a === 'garden') return 'busy';
    const g = this.garden;
    if (kind !== 'plant' && !g.plants.length) return 'empty';
    if (kind === 'pick' && !g.blooms) return 'noBloom';
    if (kind === 'pick' && !g.plants.some((p) => g.canPick(p))) return 'noPick';
    if (kind === 'water' && Date.now() - g.wateredAt < GROW.waterCooldown) return 'watered';
    const w = this.world;
    const ledge = w.onLedge && w.ledge && w.perchable(w.ledge) ? w.ledge : null;
    // 种花：就种在脚下这扇窗上；浇水、摘花：要去花圃所在的那扇窗（刚重启尚未绑定时落到当前窗）
    const here = ledge && (kind === 'plant' || g.host === null || ledge.hwnd === g.host) ? ledge : null;
    if (here) return this.startGardenJob(kind, here);
    const target = kind === 'plant' || g.host === null
      ? (w.perchable(w.fg) ? w.fg : w.perchCandidate())
      : g.visible && g.rect && w.perchable(g.rect) ? g.rect : null;
    // 花圃看得见，但那扇窗离屏幕顶太近或太窄，猫跳不上去（花圃显示比猫落脚宽松）
    if (!target && kind !== 'plant' && g.visible) return 'cramped';
    if (!target || !w.perchable(target)) return 'noWindow';
    if (kind === 'plant' && g.host === target.hwnd && g.freeSlot(target, target.x + target.w / 2) === null) return 'full';
    if (w.peekOut) return 'busy';
    const px = w.petScreenX;
    const x = w.visiblePerchX(target, clamp(px, target.x + 60, target.x + target.w - 60));
    if (x === null) return 'cramped';
    if (w.onGround && Math.abs(x - px) > 420) {
      const area = w.area;
      const approach = clamp(x, area.x + 60, area.x + area.w - 60);
      if (Math.abs(approach - px) < 8) return 'noWindow';
      this.presetWalk = approach;
      this.afterWalk = 'garden';
      this.afterWalkGarden = kind;
      this.seeking = false;
      this.commanded = true;
      this.go('walk');
      return 'ok';
    }
    if (Math.abs(x - px) > 640) return 'noWindow';
    this.leapPlan = { x, target, garden: kind };
    this.commanded = true;
    this.go('prepLeap');
    return 'ok';
  }

  /**
   * 菜单里的「清扫」：秋冬先把积雪、落叶扫下窗沿（swept），种着的东西不动；
   * 窗沿上没有积着东西时，才把花化作花瓣雨收起。
   */
  gardenClear(): 'ok' | 'busy' | 'empty' | 'swept' {
    const a = this.state.activity;
    if (this.focusModeEnabled || this.playing || LOCKED.has(a) || a === 'sleep' || a === 'garden') return 'busy';
    if (this.garden.sweep(this.world.petScreenX)) {
      this.renderer.trigger('tailFlick');
      this.sweepFlicks = [0.32, 0.64];
      this.sfx('swat', { intensity: 0.4 });
      this.flashExpr('happy', 1.4);
      return 'swept';
    }
    if (!this.garden.clear()) return 'empty';
    this.renderer.trigger('tailFlick');
    this.sfx('swat', { intensity: 0.35 });
    this.flashExpr('happy', 1.2);
    return 'ok';
  }

  /** 扫雪时尾巴还要再甩几下（倒计时，秒） */
  private sweepFlicks: number[] = [];

  private startGardenJob(kind: 'plant' | 'water' | 'pick', win: WinInfo): 'ok' | 'full' | 'cramped' | 'noBloom' {
    const g = this.garden;
    if (g.host === null) g.bind(win.hwnd);
    const px = this.world.petScreenX;
    let u: number;
    let anchorId: number | undefined;
    let cloudEndId: number | undefined;
    const [lo, hi] = this.world.localWalkSpan;
    if (hi - lo < 8) return 'cramped';
    const area = this.world.area;
    const visible: [number, number] = [area.x + 8, area.x + area.w - 8];
    if (kind === 'plant') {
      const slot = g.freeSlot(win, px, visible);
      if (slot === null) return g.freeSlot(win, px) === null ? 'full' : 'cramped';
      g.bind(win.hwnd);
      u = slot;
    } else {
      const eligible = g.plants.filter(p => kind === 'water' || g.canPick(p));
      if (!eligible.length) return 'noBloom';
      const targets = eligible.filter(p => {
        const x = g.plantX(p, win);
        return g.isShown(p, win) && x >= visible[0] && x <= visible[1];
      }).sort((a, b) => g.plantX(a, win) - g.plantX(b, win));
      if (!targets.length) return 'cramped';
      const candidates = kind === 'water' ? [targets[0], targets[targets.length - 1]] : targets;
      const near = candidates.reduce((a, b) => Math.abs(g.plantX(a, win) - px) <= Math.abs(g.plantX(b, win) - px) ? a : b);
      u = near.u;
      anchorId = near.id;
      if (kind === 'water') cloudEndId = (near === candidates[0] ? candidates[1] : candidates[0]).id;
    }
    const anchorPlant = anchorId !== undefined ? g.plants.find((p) => p.id === anchorId) : undefined;
    const spot = anchorPlant ? g.plantX(anchorPlant, win) : win.x + u * win.w;
    const side: 1 | -1 = spot >= px ? 1 : -1;
    this.gardenJob = { kind, stage: 'walk', t: 0, u, side, anchorId, cloudEndId, beat: 0 };
    this.commanded = true;
    this.go('garden');
    return 'ok';
  }

  /** 种花 3 秒名场面：刨土 → 放种子拍拍 → 叼着小喷壶浇水 → 啵地冒出双叶嫩芽 */
  private updateGardenJob(dt: number) {
    const s = this.state;
    const J = this.gardenJob;
    const w = this.world;
    const win = w.ledge;
    const g = this.garden;
    if (!J || !w.onLedge || !win) {
      this.go('idle');
      return;
    }
    J.t += dt;
    // 浇水、摘花要走到植株「画出来」的位置：窗口变窄时植株会挤一挤，不一定在 u × 宽度上
    const anchor = J.anchorId !== undefined ? g.plants.find((p) => p.id === J.anchorId) : undefined;
    const spot = anchor ? g.plantX(anchor, win) : win.x + J.u * win.w;
    const local = w.toLocal(spot, win.y);
    const [lo, hi] = w.localWalkSpan;
    const area = w.area;
    const gap = J.kind === 'water' ? 62 : 54;
    if (win.hwnd !== g.host || !w.perchIsForeground || hi - lo < 8 || spot < area.x + 8 || spot > area.x + area.w - 8 ||
        (J.anchorId !== undefined && (!anchor || !g.isShown(anchor, win))) ||
        (J.stage !== 'walk' && Math.abs(spot - w.petScreenX) > gap + 12)) {
      this.go('idle');
      return;
    }
    const mouth = this.renderer.anchors.mouth;
    const mouthScreen = { x: w.x + mouth.x, y: w.y + mouth.y };
    const face = () => { s.facing = spot >= w.petScreenX ? 1 : -1; };
    const next = (stage: GardenJobStage) => { J.stage = stage; J.t = 0; J.beat = 0; };
    s.lookAt = { x: local.x, y: local.y - 8 };
    // 走到花边先转正坐好，再刨土、招云、摘花。
    if (J.stage !== 'walk' && !J.settled) {
      if (this.renderer.facingFront === false && (J.wait = (J.wait ?? 0) + dt) < 1.6) {
        s.moveSpeed = 0;
        face();
        J.t = 0;
        return;
      }
      J.settled = true;
    }
    switch (J.stage) {
      case 'walk': {
        s.expression = 'curious';
        // 站在坑/起点的一侧，让嫩芽与小雨云留在身体外侧、爪子刚好够得着的地方
        let stand = clamp(spot - J.side * gap, lo + 4, hi - 4);
        if (Math.abs(stand - spot) < gap * 0.7) stand = clamp(spot + J.side * gap, lo + 4, hi - 4);
        const stuck = this.heistStep(stand, 72, dt, 0.25);
        if (Math.abs(stand - w.petScreenX) < 3) {
          s.moveSpeed = 0;
          face();
          next(J.kind === 'plant' ? 'dig' : J.kind === 'water' ? 'water' : 'pick');
        } else if (stuck || J.t > (hi - lo) / 72 + 2) this.go('idle');
        return;
      }
      case 'dig': {
        // 小前爪刨两下，土粒溅起来
        s.expression = 'hunt';
        face();
        for (const at of [0.15, 0.6]) {
          if (J.t >= at && J.beat < (at === 0.15 ? 1 : 2)) {
            J.beat++;
            this.renderer.swat(local.x - s.facing * 4, GROUND_Y - 4);
            this.sfx('tap', { intensity: 0.4 });
            for (let i = 0; i < 4; i++) {
              this.fx.emit('dust', local.x + rand(-5, 5), GROUND_Y - 3, { color: g.season === 'winter' ? 'rgba(236,245,255,0.95)' : 'rgba(150,110,70,0.9)', vx: -s.facing * rand(20, 60), vy: -rand(40, 80), gravity: 260, size: 3 });
            }
          }
        }
        if (J.t > 1.1) next('seed');
        return;
      }
      case 'seed': {
        // 放进一颗小种子，再拍拍土
        s.expression = 'happy';
        if (J.beat === 0 && J.t > 0.1) {
          J.beat = 1;
          g.dropSeed(spot, mouthScreen.y);
          this.sfx('pop', { intensity: 0.2 });
        }
        for (const at of [0.45, 0.7]) {
          if (J.t >= at && J.beat < (at === 0.45 ? 2 : 3)) {
            J.beat++;
            this.renderer.trigger('tap');
            this.sfx('tap', { intensity: 0.3 });
          }
        }
        if (J.t > 0.95) next('water');
        return;
      }
      case 'water': {
        // 拍一朵小雨云飘过窗沿下阵细雨，猫坐定歪头看着花草淋雨长高
        s.moveSpeed = 0;
        const cloudY = win.y - 106;
        if (J.kind === 'plant') {
          const dur = 1.45;
          const cloudX = spot;
          const cy = cloudY + Math.sin(J.t * 5) * 1.8;
          const scale = (J.t < 0.25 ? J.t / 0.25 : J.t > dur - 0.28 ? Math.max(0, (dur - J.t) / 0.28) : 1) * 0.86;
          const cloudLocal = w.toLocal(cloudX, cy);
          s.lookAt = cloudLocal;
          face();
          if (J.beat === 0 && J.t >= 0.2) {
            J.beat = 1;
            this.renderer.swat(cloudLocal.x, Math.max(cloudLocal.y + 10, GROUND_Y - 140));
            this.sfx('swat', { intensity: 0.26 });
            this.sfx('pop', { intensity: 0.24 });
          }
          const squish = J.beat >= 1 ? Math.exp(-Math.max(0, J.t - 0.22) * 7.5) : 0;
          const rain = J.t >= 0.24 && J.t <= 1.12
            ? smoothstep(clamp((J.t - 0.24) / 0.16, 0, 1)) * (1 - smoothstep(clamp((J.t - 0.96) / 0.16, 0, 1)))
            : 0;
          s.expression = J.beat >= 1 ? 'happy' : 'curious';
          if (!g.plants.length && g.host !== null) g.alpha = 1;
          g.cloud = { x: cloudX, y: cy, scale, squish, rain, rainbow: 0 };
          if (rain > 0.35) {
            J.drip = (J.drip ?? 0) - dt;
            if (J.drip <= 0) {
              J.drip = 0.065;
              g.pour(cloudX, cy + 4, 9, 1);
            }
          }
          if (J.t > dur) {
            g.cloud = null;
            next('pop');
          }
          return;
        }
        const dur = 2.85;
        const rawFrom = spot;
        const fromX = Math.abs(rawFrom - w.petScreenX) < 58
          ? clamp(w.petScreenX + (rawFrom >= w.petScreenX ? 58 : -58), win.x + 28, win.x + win.w - 28)
          : rawFrom;
        const end = g.plants.find(p => p.id === J.cloudEndId);
        const toX = end ? clamp(g.plantX(end, win), area.x + 8, area.x + area.w - 8) : spot;
        const drift = smoothstep(clamp((J.t - 0.62) / 1.58, 0, 1));
        const cloudX = fromX + (toX - fromX) * drift;
        const cy = cloudY + Math.sin(J.t * 4.2) * 2.4;
        const cloudLocal = w.toLocal(cloudX, cy);
        s.lookAt = cloudLocal;
        s.facing = cloudX >= w.petScreenX ? 1 : -1;
        const scale = J.t < 0.28 ? J.t / 0.28 : J.t > dur - 0.35 ? Math.max(0, (dur - J.t) / 0.35) : 1;
        if (J.beat === 0 && J.t >= 0.24) {
          J.beat = 1;
          this.renderer.swat(cloudLocal.x, Math.max(cloudLocal.y + 10, GROUND_Y - 140));
          this.sfx('swat', { intensity: 0.28 });
          this.sfx('pop', { intensity: 0.25 });
        }
        if (J.beat === 1 && J.t >= 0.58) {
          J.beat = 2;
          this.renderer.swat(cloudLocal.x, Math.max(cloudLocal.y + 10, GROUND_Y - 140));
          this.sfx('tap', { intensity: 0.26 });
        }
        if (J.beat === 2 && J.t >= 1.25) {
          J.beat = 3;
          if (g.season === 'summer') {
            // 雷阵雨：云里亮一下，猫耳朵一抖，装作没被吓到
            g.lightning();
            this.renderer.trigger('earTwitch');
            this.flashExpr('surprised', 0.5);
            this.sfx('clatter', { intensity: 0.12 });
          } else this.renderer.trigger('headTilt');
        }
        if (J.beat === 3 && J.t >= 2.2) {
          J.beat = 4;
          for (const p of g.plants) g.sparkle(g.plantX(p), win.y - 10, 2);
          this.sfx('sparkle');
          this.renderer.trigger('tailFlick');
        }
        const squish = Math.max(
          J.t >= 0.24 ? Math.exp(-(J.t - 0.24) * 7.5) : 0,
          J.t >= 0.58 ? 0.85 * Math.exp(-(J.t - 0.58) * 7.5) : 0,
        );
        const rain = J.t >= 0.28 && J.t <= 2.22
          ? smoothstep(clamp((J.t - 0.28) / 0.18, 0, 1)) * (1 - smoothstep(clamp((J.t - 2.02) / 0.2, 0, 1)))
          : 0;
        const rainbow = J.t >= 2.05 && J.t <= 2.75
          ? Math.sin(clamp((J.t - 2.05) / 0.7, 0, 1) * Math.PI)
          : 0;
        s.expression = J.t >= 0.28 ? 'happy' : 'curious';
        g.cloud = { x: cloudX, y: cy, scale, squish, rain, rainbow };
        if (rain > 0.3) {
          J.drip = (J.drip ?? 0) - dt;
          if (J.drip <= 0) {
            J.drip = 0.055;
            g.pour(cloudX, cy + 4, 18, 2);
          }
          const targetFed = GROW.water * clamp((J.t - 0.28) / 1.92, 0, 1);
          const delta = targetFed - (J.watered ?? 0);
          if (delta > 0) {
            this.feedGarden(delta);
            J.watered = targetFed;
          }
        }
        if (J.t > dur) {
          const rem = GROW.water - (J.watered ?? 0);
          if (rem > 0.0001) this.feedGarden(rem);
          g.cloud = null;
          g.wateredAt = Date.now();
          this.flashExpr('happy', 2);
          this.gardenJob = null;
          this.go('idle');
        }
        return;
      }
      case 'pop': {
        // 啵：顶出一棵 Q 弹的双叶小嫩芽，猫满意地摇摇尾巴
        if (J.beat === 0) {
          J.beat = 1;
          g.addPlant(this.flowerSpecies, J.u, 0);
          g.sparkle(spot, win.y - 8, 4);
          this.sfx('pop');
          this.renderer.trigger('tailFlick');
        }
        s.expression = 'happy';
        if (J.t > 0.35 && J.beat === 1) {
          J.beat = 2;
          this.renderer.trigger('tailFlick');
          if (!this.settings.muteChat) this.say(g.season === 'winter' ? 'snowPlant' : g.season === 'autumn' ? 'autumnPlant' : 'gardenPlant', true);
        }
        if (J.t > 1.1) {
          this.gardenJob = null;
          this.go('idle');
          this.flashExpr('happy', 2);
        }
        return;
      }
      case 'pick': {
        // 伸爪摘下一朵，别在耳边
        s.expression = 'curious';
        face();
        const plant = anchor;
        if (!plant) {
          this.gardenJob = null;
          this.go('idle');
          return;
        }
        const bloom = g.headOf(plant, win);
        const head = w.toLocal(bloom.x, bloom.y);
        if (J.beat === 0 && J.t > 0.2) {
          J.beat = 1;
          this.renderer.swat(head.x, Math.max(head.y, GROUND_Y - 140));
          this.sfx('swat', { intensity: 0.3 });
        }
        if (J.beat === 1 && J.t > 0.45) {
          J.beat = 2;
          const species = g.pick(plant.id);
          if (species) {
            s.earFlower = species;
            this.earFlowerUntil = s.time + 30 * 60;
            this.fx.burst('heart', this.renderer.anchors.headTop.x, this.renderer.anchors.headTop.y + 14, 3, 40);
            this.sfx('happy');
          }
        }
        if (J.beat === 2 && J.t > 0.8) {
          J.beat = 3;
          this.renderer.trigger('headTilt');
          if (!this.settings.muteChat) this.say(g.season === 'winter' ? 'snowPick' : g.season === 'autumn' ? 'autumnPick' : 'gardenPick', true);
        }
        if (J.t > 1.6) {
          this.gardenJob = null;
          this.go('idle');
          this.flashExpr('happy', 2.5);
        }
        return;
      }
    }
  }

  /** 每完成一轮 25 分钟陪学，窗沿上多开出一朵完整的大花 */
  private gardenFocusBloom(): boolean {
    const g = this.garden;
    const w = this.world;
    const win = g.rect ?? (w.onLedge && w.ledge && w.perchable(w.ledge) ? w.ledge : w.perchable(w.fg) ? w.fg : null);
    let bloomed = false;
    if (win) {
      if (g.host === null || !g.rect) g.bind(win.hwnd);
      const u = g.freeSlot(win, win.x + win.w / 2);
      if (u !== null) {
        const planted = g.addPlant(this.flowerSpecies, u, 3);
        this.companion.recordBloom(g.nameOf(planted));
        g.sparkle(win.x + u * win.w, win.y - 20, 6);
        bloomed = true;
      }
    }
    this.feedGarden(0.8);
    return bloomed;
  }

  /** 花圃每帧：物理、生长、蝴蝶来访、凑过去闻一闻、耳边的小花到点摘下 */
  private updateGarden(dt: number) {
    const s = this.state;
    const g = this.garden;
    const w = this.world;
    const a = s.activity;
    const onHost = w.onLedge && !!w.ledge && w.ledge.hwnd === g.host;
    this.updateSeason();
    if (this.sweepFlicks.length) {
      this.sweepFlicks = this.sweepFlicks.map((t) => t - dt);
      if (this.sweepFlicks[0] <= 0) {
        this.sweepFlicks.shift();
        this.renderer.trigger('tailFlick');
        this.sfx('swat', { intensity: 0.3 });
      }
    }
    const ev = g.update(dt, {
      world: w,
      cat: { x: w.petScreenX, speed: s.moveSpeed, onHost, asleep: a === 'sleep', resting: a === 'idle' || a === 'loaf' || a === 'groom' || a === 'typing', hanging: w.hanging || (!!s.trick && dangling(s.trick)) },
      calm: this.idleHibernate || this.focusModeEnabled,
      cursor: this.input.cursorKnown ? this.cursorScreen : null,
      cursorVel: this.cursorVel,
    });
    for (const species of ev.bloomed) this.companion.recordBloom(species);
    if (ev.dandelionBurst && a !== 'sleep') {
      this.renderer.trigger('earTwitch');
      this.flashExpr('surprised', 0.8);
    }
    // 生长：打字、猫在窗沿上陪着、以及自然生长（按真实时间，见 creditGardenTime）
    if (this.input.keys > 0) this.feedGarden(this.input.keys * GROW.perKey);
    const resting = a === 'idle' || a === 'loaf' || a === 'sleep' || a === 'groom';
    this.creditGardenTime(onHost && resting ? GROW.company : GROW.natural, dt);
    if (s.earFlower && s.time > this.earFlowerUntil) s.earFlower = null;

    // 小蝴蝶来了：猫压低身子、竖起耳朵盯着看
    const bf = g.butterflyPos;
    if (bf && onHost && !this.butterflyWatch && (a === 'idle' || a === 'loaf' || a === 'groom') && !this.working &&
        Math.abs(bf.x - w.petScreenX) < 320) {
      this.butterflyWatch = true;
      this.go('hunt');
      this.duration = 999;
      this.butterflyWatch = true;
    }

    // 闲着站在花旁边，偶尔凑过去嗅两口；虎仔的猫薄荷会让它陶醉一下
    const sn = this.flowerSniff;
    if (sn) {
      if (a !== 'idle') {
        this.flowerSniff = null;
        s.boxSniff = undefined;
      } else {
        sn.t += dt;
        s.facing = sn.dir;
        s.boxSniff = sn.t < 1.4 ? Math.max(0, Math.sin((sn.t / 0.7) * Math.PI)) * 0.8 : 0;
        if (sn.t >= 1.4) {
          this.flowerSniff = null;
          s.boxSniff = undefined;
          if (sn.catnip) {
            this.flashExpr('blissful', 3.5);
            this.blushTarget = 0.5;
            this.fx.burst('heart', this.renderer.anchors.headTop.x, this.renderer.anchors.headTop.y + 16, 4, 46);
            this.sfx('happy');
          } else {
            this.flashExpr('happy', 1.6);
            if (chance(0.4)) this.renderer.trigger('slowBlink');
          }
        }
      }
    } else if (onHost && a === 'idle' && !this.working && s.time >= this.nextFlowerSniff && g.rect) {
      this.nextFlowerSniff = s.time + rand(45, 100);
      const near = g.plants.find((p) => p.growth >= BLOOM && Math.abs(g.plantX(p) - w.petScreenX) < 46);
      if (near) {
        const dir: 1 | -1 = g.plantX(near) >= w.petScreenX ? 1 : -1;
        this.flowerSniff = { t: 0, dir, catnip: g.nameOf(near) === 'foxtail' };
      }
    }
  }

  // ───────────────────────────── 偷光标（隐藏彩蛋） ─────────────────────────────

  /**
   * 立刻尝试偷一次光标（自检 / 控制台用）。光标得停在猫够得着的高度：
   * 任务栏上，或者猫头顶不太高的地方。真光标完全不动，猫叼走的是画在特效层上的替身。
   */
  heistNow(): boolean {
    const a = this.state.activity;
    if (this.heist || this.heistFake || this.focusModeEnabled || this.playing || LOCKED.has(a) || a === 'sleep') return false;
    if (!this.input.cursorKnown || !this.world.onGround) return false;
    const w = this.world;
    const c = { ...this.cursorScreen };
    const [lo, hi] = w.localWalkSpan;
    if (!this.canReachHeistCursor(c, lo, hi)) return false;
    const px = w.petScreenX;
    const side: 1 | -1 = c.x >= px ? 1 : -1;
    const standX = clamp(c.x - side * 34, lo + 10, hi - 10);
    // 叼到手后往身后那一侧的角落跑
    const cornerX = side > 0 ? lo + 36 : hi - 36;
    if (Math.abs(cornerX - standX) < 140) return false;
    this.heist = { stage: 'sneak', t: 0, cursor: c, side, dist0: Math.abs(standX - px), paused: false, pauseT: 0, acted: false };
    this.go('heist');
    return true;
  }

  private canReachHeistCursor(c: Vec2, lo: number, hi: number) {
    const surf = this.world.supportY;
    return this.world.onGround && hi - lo >= 20 && c.y >= surf - 230 && c.y <= surf + 60 && c.x >= lo - 20 && c.x <= hi + 20;
  }

  /** 每帧：鼠标停够了、猫闲着，偶尔起贼心 */
  private considerHeist() {
    if (this.idleHibernate) return;
    const s = this.state;
    if (s.time < this.nextHeistAt || this.heist || this.heistFake) return;
    const a = s.activity;
    if (!(a === 'idle' || a === 'groom' || a === 'loaf') || !this.settings.roam || this.focusModeEnabled || this.working ||
        this.playing || this.propsActive || !this.input.cursorKnown || this.input.cursorIdle < 6 || this.userIdleSeconds < 6) return;
    this.nextHeistAt = s.time + rand(240, 480);
    if (chance(0.55)) this.heistNow();
  }

  private heistStep(target: number, speed: number, dt: number, stepGain: number): boolean {
    const s = this.state;
    const dx = target - this.world.petScreenX;
    if (Math.abs(dx) < 3) {
      s.moveSpeed = 0;
      return true;
    }
    s.facing = dx > 0 ? 1 : -1;
    const want = Math.sign(dx) * Math.min(Math.abs(dx), speed * dt);
    const moved = this.world.moveX(want);
    s.moveSpeed = moved / Math.max(dt, 0.001);
    this.distanceToStep -= Math.abs(moved);
    if (this.distanceToStep <= 0) {
      this.distanceToStep += this.pet.stridePixels('walk', Math.abs(s.moveSpeed)) / 2;
      this.sfx('step', { intensity: stepGain });
    }
    return Math.abs(want) > 0.01 && Math.abs(moved) < 0.001;
  }

  private updateHeist(dt: number) {
    const s = this.state;
    const H = this.heist;
    const w = this.world;
    if (!H) {
      this.go('idle');
      return;
    }
    H.t += dt;
    const movedMouse = this.input.cursorKnown &&
      Math.hypot(this.cursorScreen.x - H.cursor.x, this.cursorScreen.y - H.cursor.y) > 4;
    if (movedMouse) {
      if (this.heistFake?.held) {
        this.heistCaught();
        return;
      }
      if (H.stage === 'sneak' || H.stage === 'grab') {
        // 还没得手就被发现：停下，若无其事地坐好
        this.heist = null;
        this.go('idle');
        s.facing = this.cursorScreen.x >= w.petScreenX ? 1 : -1;
        this.flashExpr('smug', 2);
        this.renderer.trigger('earTwitch');
        return;
      }
    }
    const look = w.toLocal(H.cursor.x, H.cursor.y);
    const [lo, hi] = w.localWalkSpan;
    if (!this.heistFake && !this.canReachHeistCursor(H.cursor, lo, hi)) {
      this.go('idle');
      return;
    }
    switch (H.stage) {
      case 'sneak': {
        s.expression = 'hunt';
        s.lookAt = look;
        const standX = clamp(H.cursor.x - H.side * 34, lo + 10, hi - 10);
        const left = Math.abs(standX - w.petScreenX);
        if (!H.paused && H.dist0 > 120 && left < H.dist0 * 0.55) {
          H.paused = true;
          H.pauseT = 1;
        }
        if (H.pauseT > 0) {
          // 半路停下，回头看看有没有人
          H.pauseT -= dt;
          s.moveSpeed = 0;
          s.lookAt = { x: PET_X - s.facing * 220, y: GROUND_Y - 110 };
          return;
        }
        const stuck = this.heistStep(standX, 44, dt, 0.12);
        if (Math.abs(standX - w.petScreenX) < 3) {
          H.stage = 'grab';
          H.t = 0;
          s.moveSpeed = 0;
          s.facing = H.cursor.x >= w.petScreenX ? 1 : -1;
          this.sfx('chatter');
        } else if (stuck || H.t > 25) {
          this.go('idle');
        }
        return;
      }
      case 'grab': {
        const reach = (H.cursor.x - w.petScreenX) * s.facing;
        if (!this.heistFake && (reach < -4 || reach > 64)) {
          this.go('idle');
          return;
        }
        s.expression = 'hunt';
        s.lookAt = look;
        s.moveSpeed = 0;
        const mouthY = w.y + this.renderer.anchors.mouth.y;
        const high = H.cursor.y < mouthY - 30;
        if (!H.acted && H.t > 0.25) {
          H.acted = true;
          if (high) this.startHop(clamp(mouthY - H.cursor.y, 30, 130));
          else this.renderer.swat(
            PET_X + s.facing * clamp(Math.abs(look.x - PET_X), 22, 64),
            clamp(look.y, GROUND_Y - 150, GROUND_Y - 6),
          );
          this.sfx('swat', { intensity: 0.45 });
        }
        const grabAt = 0.25 + (high ? (this.hop?.dur ?? 0.5) * 0.45 : 0.1);
        if (H.acted && !this.heistFake && H.t >= grabAt) {
          this.heistFake = { x: H.cursor.x, y: H.cursor.y, vx: 0, vy: 0, rot: 0, vr: 0, held: true, grabT: 0, alpha: 1, landed: false, t: 0 };
          this.fx.emit('sparkle', look.x, look.y);
        }
        if (this.heistFake && !this.hop && H.t > grabAt + 0.35) {
          H.stage = 'drag';
          H.t = 0;
        }
        return;
      }
      case 'drag': {
        s.expression = 'smug';
        s.lookAt = { x: PET_X + s.facing * 200, y: GROUND_Y - 100 };
        const inset = clamp((hi - lo) / 2, 0, 36);
        const cornerX = H.side > 0 ? lo + inset : hi - inset;
        if (hi > lo) this.heistStep(cornerX, 230, dt, 0.35);
        if (hi <= lo || Math.abs(cornerX - w.petScreenX) < 3) {
          H.stage = 'guard';
          H.t = 0;
          s.moveSpeed = 0;
          // 转身对着偷来的方向，得意地坐着
          s.facing = H.cursor.x >= w.petScreenX ? 1 : -1;
          if (!this.settings.muteChat) this.say('heistGuard', true);
          this.renderer.trigger('tailFlick');
        }
        return;
      }
      case 'guard': {
        s.expression = 'smug';
        s.moveSpeed = 0;
        s.lookAt = look;
        if (H.t > 30) {
          // 没人理：放下战利品，自己也没兴趣了
          const f = this.heistFake;
          if (f) {
            f.held = false;
            f.vx = s.facing * 30;
            f.vy = -60;
            f.vr = s.facing * 2;
          }
          this.heist = null;
          this.go('groom');
        }
        return;
      }
    }
  }

  /** 被抓包：吓一跳，呸地把假光标吐出去，原地舔毛装无辜 */
  private heistCaught() {
    const s = this.state;
    const f = this.heistFake;
    if (f) {
      f.held = false;
      f.vx = s.facing * rand(140, 220);
      f.vy = -rand(240, 320);
      f.vr = s.facing * rand(8, 12);
    }
    this.heist = null;
    const head = this.renderer.anchors.headTop;
    this.renderer.trigger('hop');
    this.fx.emit('exclaim', head.x + 26, head.y + 4);
    this.sfx('question');
    this.sfx('pop');
    this.go('groom');
    this.duration = rand(3.5, 5);
    if (!this.settings.muteChat) this.say('heistCaught', true);
  }

  /** 假光标：叼着时跟着嘴走；吐出去 / 放下后按抛物线落地、弹一下、淡出 */
  private updateHeistFake(dt: number) {
    const f = this.heistFake;
    if (!f) return;
    const s = this.state;
    const w = this.world;
    f.t += dt;
    if (f.held) {
      if (s.activity !== 'heist') {
        // 被打断（戳、拎起来……）：顺手掉在原地
        f.held = false;
        f.vy = -80;
        f.vx = 0;
        f.vr = s.facing * 3;
        return;
      }
      // 咬住光标的尾巴，箭头朝前下方伸出去；跑起来一晃一晃
      const m = this.renderer.anchors.mouth;
      const wobble = Math.abs(s.moveSpeed) > 20 ? Math.sin(s.time * 22) * 0.16 : Math.sin(s.time * 3) * 0.05;
      // 箭头从尖到尾的方向在原画里约为 1.18 弧度；让尾巴朝后上方、正好落在嘴里
      const back = (s.facing < 0 ? -0.85 : Math.PI + 0.85) + wobble;
      const rot = back - 1.18;
      const bite = 14;
      const tx = w.x + m.x + s.facing * 2 - Math.cos(back) * bite;
      const ty = w.y + m.y + 5 - Math.sin(back) * bite;
      f.grabT = Math.min(1, f.grabT + dt / 0.22);
      const k = f.grabT * f.grabT * (3 - 2 * f.grabT);
      f.x = lerp(f.x, tx, k);
      f.y = lerp(f.y, ty, k);
      f.rot = lerp(f.rot, rot, Math.max(k, 1 - Math.exp(-20 * dt)));
      return;
    }
    if (!f.landed) {
      const prevY = f.y;
      f.vy += 1800 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
      const ground = w.landingYAt(f.x, prevY) - 12;
      if (f.vy > 0 && f.y >= ground) {
        f.y = ground;
        if (f.vy > 260) {
          f.vy = -f.vy * 0.3;
          f.vx *= 0.5;
          f.vr *= 0.5;
        } else {
          f.landed = true;
          f.t = 0;
        }
      }
      return;
    }
    if (f.t > 0.7) f.alpha = Math.max(0, f.alpha - dt / 0.8);
    if (f.alpha <= 0) this.heistFake = null;
  }

  // ───────────────────────────── 跳跃姿态 ─────────────────────────────

  /** 空中动作随实际最高点分段，脚触地的第一帧开始缓冲。 */
  private updateLeapPose(dt: number) {
    const s = this.state;
    const a = s.activity;
    const wasAir = s.leap?.stage === 'air';
    if (a === 'dragged' || a === 'falling') {
      this.leapLandT = -1;
      s.leap = null;
      return;
    }
    if (a === 'prepLeap' && this.leapPlan) {
      this.leapLandT = -1;
      s.leap = { stage: 'crouch', t: clamp(s.activityTime / Math.max(0.1, this.duration), 0, 1), rise: 0 };
      return;
    }
    if (a === 'hunt' && !this.butterflyWatch && this.duration - s.activityTime < 0.4) {
      this.leapLandT = -1;
      s.leap = { stage: 'crouch', t: clamp(1 - (this.duration - s.activityTime) / 0.4, 0, 1), rise: 0 };
      return;
    }
    if (a === 'pounce' || (a === 'chase' && this.hop)) {
      const k = a === 'pounce' ? clamp(s.activityTime / this.pounce.dur, 0, 1) : clamp(this.hop!.t / this.hop!.dur, 0, 1);
      s.leap = { stage: 'air', t: k, rise: 1 - 2 * k };
      return;
    }
    if (a === 'leap' && this.world.inFlight) {
      const rise = this.world.leapRise;
      s.leap = { stage: 'air', t: (1 - rise) / 2, rise };
      return;
    }
    if (wasAir) this.leapLandT = 0;
    else if (this.leapLandT >= 0) this.leapLandT += dt / 0.26;
    if (this.leapLandT >= 0 && this.leapLandT < 1) {
      s.leap = { stage: 'land', t: this.leapLandT, rise: 0 };
      return;
    }
    this.leapLandT = -1;
    s.leap = null;
  }

  private canOfferPlay() {
    const a = this.state.activity;
    return !this.state.follow && (a === 'idle' || a === 'loaf' || a === 'groom' || a === 'petted') &&
      !this.focusModeEnabled && !this.idleHibernate && !this.propsActive && !this.playing &&
      this.world.onGround && !this.world.peekOut && !this.world.inFlight;
  }

  playAt(p: Vec2) {
    const h = this.deskPlay.hit(p);
    if (h === null) return false;
    if (typeof h === 'number') this.deskPlay.press(h);
    else {
      if (!this.canOfferPlay()) return false;
      this.go('trick');
      this.deskPlay.start(h);
      this.state.deskGesture = this.deskPlay.gesture();
      this.commanded = true;
    }
    this.lastAttentionAt = this.state.time;
    return true;
  }

  cancelDeskPlay() {
    if (this.deskPlay.game) this.go('idle');
    this.deskPlay.stop();
    this.state.deskGesture = null;
  }

  trickNow(id: TrickId, requested = true): boolean {
    const s = this.state;
    if (this.focusModeEnabled || this.playing || this.propsActive || this.idleHibernate ||
        LOCKED.has(s.activity) || s.activity === 'sleep' || s.activity === 'garden' ||
        this.world.peekOut || !(this.world.onGround || this.world.onLedge)) return false;
    if (LEDGE_TRICKS.has(id)) {
      const reach = this.reachLedge(id, requested);
      if (reach !== 'here') return reach === 'moving';
    }
    this.go('trick');
    this.commanded = requested;
    this.lastTrick = id;
    this.nextTrickAt = s.time + rand(80, 140);
    const { area, petScreenX, petScreenY } = this.world;
    if (id !== 'knead' && id !== 'groove') {
      if (petScreenX - area.x < 114) s.facing = 1;
      else if (area.x + area.w - petScreenX < 114) s.facing = -1;
    }
    // 桌面坐标已经按宠物大小换算过，和舞台像素是同一把尺子。
    const wall = Math.min(petScreenX - area.x, area.x + area.w - petScreenX);
    s.trick = { id, time: 0, headroom: petScreenY - area.y, wall };
    if (id === 'tableFlip') {
      // 桌子要落在脚下这块地方，窗沿不够宽时朝宽的一边掀。
      const [lo, hi] = this.world.localWalkSpan;
      const left = petScreenX - lo + 34, right = hi + 34 - petScreenX;
      if ((s.facing > 0 ? right : left) < 114) s.facing = right >= left ? 1 : -1;
      s.trick.room = s.facing > 0 ? right : left;
    }
    if (id === 'hairballFortune') s.trick.fortune = drawFortune();
    this.rope = id === 'tightrope' ? new Balance(!requested) : null;
    this.hangSwing = id === 'airDry' ? new Pendulum() : null;
    this.ledgeSeen = this.world.ledgeTravel;
    if (id === 'tightrope') {
      const [lo, hi] = this.world.localWalkSpan;
      s.facing = hi - petScreenX >= petScreenX - lo ? 1 : -1;
      Object.assign(s.trick, { sway: 0, step: 0, heading: s.facing });
    }
    return true;
  }

  /** 窗沿动作要整只猫都在窗沿和屏幕里，身子垂下去也不会伸到屏幕外。 */
  private ledgeSpot(w: WinInfo, preferred: number): number | null {
    const near = this.world.visiblePerchX(w, clamp(preferred, w.x + LEDGE_ROOM.side, w.x + w.w - LEDGE_ROOM.side));
    if (near === null || w.h < LEDGE_ROOM.below) return null;
    const area = this.world.monitors[this.world.monitorIndexAt(near, w.y)];
    if (area.y + area.h - w.y < LEDGE_ROOM.below) return null;
    const lo = Math.max(w.x, area.x) + LEDGE_ROOM.side, hi = Math.min(w.x + w.w, area.x + area.w) - LEDGE_ROOM.side;
    return lo <= hi ? clamp(near, lo, hi) : null;
  }

  /** 先到窗沿上合适的位置：已经站好了是 here，正在走过去或跳上去是 moving。 */
  private reachLedge(id: TrickId, requested: boolean): 'here' | 'moving' | 'no' {
    const w = this.world, px = w.petScreenX;
    const walkTo = (x: number): 'moving' => {
      this.presetWalk = x;
      this.afterWalk = 'trick';
      this.afterWalkTrick = id;
      this.seeking = false;
      this.commanded = true;
      this.go('walk');
      return 'moving';
    };
    if (w.onLedge && w.ledge) {
      const x = this.ledgeSpot(w.ledge, px);
      if (x === null) return 'no';
      if (Math.abs(x - px) < 16) return 'here';
      return requested ? walkTo(x) : 'no';
    }
    const target = w.perchCandidate();
    if (!requested || !target) return 'no';
    const x = this.ledgeSpot(target, px);
    if (x === null) return 'no';
    if (Math.abs(x - px) > 420) {
      const a = w.area, approach = clamp(x, a.x + 60, a.x + a.w - 60);
      return Math.abs(approach - px) < 8 ? 'no' : walkTo(approach);
    }
    this.leapPlan = { x, target, trick: id };
    this.commanded = true;
    this.go('prepLeap');
    return 'moving';
  }

  /** 窗口横移带动身体：晾着时荡起来，走钢丝时脚下跟着挪。 */
  private updateLedgeTrick(trick: NonNullable<PetState['trick']>, dt: number) {
    const moved = this.world.ledgeTravel - this.ledgeSeen;
    this.ledgeSeen = this.world.ledgeTravel;
    if (this.hangSwing) {
      this.hangSwing.shift(moved);
      this.hangSwing.step(dt);
      trick.sway = this.hangSwing.angle;
    }
    if (!this.rope || trick.time < ROPE_SPAN[0]) return;
    if (trick.time >= ROPE_SPAN[1]) {
      if (trick.fellAt === undefined) trick.sway = (trick.sway ?? 0) * Math.exp(-6 * dt);
      return;
    }
    this.rope.shift(moved);
    this.rope.step(dt);
    trick.sway = this.rope.angle;
    if (this.rope.toppled) {
      trick.fellAt = trick.time;
      trick.time = ROPE_SPAN[1];
      this.sfx('skid');
      this.sfx('yowl', { intensity: 0.4 });
      return;
    }
    // 歪得厉害时先顾着站稳，不迈步。走到头就换个方向。
    const [lo, hi] = this.world.localWalkSpan;
    const px = this.world.petScreenX, pad = LEDGE_ROOM.side - 34;
    if ((trick.heading === 1 && px >= hi - pad) || (trick.heading === -1 && px <= lo + pad)) trick.heading = trick.heading === 1 ? -1 : 1;
    const pace = 24 * clamp(1.5 - Math.abs(this.rope.angle) * 4, 0, 1) * clamp((ROPE_SPAN[1] - trick.time) * 3, 0, 1);
    const before = trick.step ?? 0;
    trick.step = before + Math.abs(this.world.moveX((trick.heading ?? 1) * pace * dt)) / ROPE_STRIDE;
    if (this.commanded && Math.floor(before * 2) !== Math.floor(trick.step * 2)) this.sfx('tap', { intensity: 0.12 });
  }

  private updateTrick(dt: number) {
    const s = this.state, trick = s.trick;
    const play = this.deskPlay;
    if (play.game) {
      if (this.input.keys || this.focusModeEnabled || this.propsActive || this.idleHibernate ||
          !play.step(dt, this.input.cursor, this.input.cursorKnown)) {
        this.cancelDeskPlay();
        return;
      }
      s.deskGesture = play.gesture();
      s.expression = s.deskGesture.eyes;
      if (play.phase === 'warn' && play.time === 0) this.renderer.trigger('earTwitch');
      if (play.sound !== null) {
        this.sfx((['tap', 'jingle', 'pop'] as const)[play.sound], { intensity: .41 });
        play.sound = null;
      }
      if (play.phase === 'result' && !play.reacted && play.time > .21) {
        play.reacted = true;
        this.sfx(play.win ? 'sparkle' : 'question', { intensity: .45 });
        if (play.win) this.fx.burst('heart', PET_X, GROUND_Y - 143, Math.min(3 + play.streak, 8), 32);
        else this.renderer.trigger('blep');
      }
      return;
    }
    if (!trick || (!this.commanded && this.working) || (LEDGE_TRICKS.has(trick.id) && !this.world.onLedge)) {
      this.go('idle');
      return;
    }
    // 让侧身收脚、洗脸放爪和菜单收起都先完成。
    if (!trick.time && (s.activityTime < 0.22 || (this.renderer.poseInMotion && s.activityTime < 1.4))) return;
    const routine = TRICKS[trick.id];
    const poked = trick.poppedAt === undefined ? 0 : POKED_TO[trick.id] ?? 0;
    // 被戳时跳过的那几声不补，从接上的那一刻开始响。
    const prev = Math.max(trick.time, poked - 1e-6);
    trick.time = Math.max(trick.time + dt, poked);
    if (LEDGE_TRICKS.has(trick.id)) this.updateLedgeTrick(trick, dt);
    if (trick.id === 'tightrope' && trick.fellAt === undefined && prev < ROPE_SPAN[1] && trick.time >= ROPE_SPAN[1] && this.commanded) {
      this.sfx('sparkle', { intensity: 0.5 });
      this.sfx('happy');
      this.needs.fun = clamp(this.needs.fun + 10, 0, 100);
    }
    s.expression = routine.expression(trick.time, trick);
    this.blushTarget = s.expression === 'happy' || s.expression === 'blissful' ? 0.6 : 0;
    if (this.commanded) {
      for (const [at, sound, intensity] of routine.sounds) {
        if (prev < at && trick.time >= at) this.sfx(sound, { intensity });
      }
    }
    if (trick.time >= routine.seconds) this.go('idle');
  }

  // ───────────────────────────── 举腿舔毛 ─────────────────────────────

  /** 立刻坐下举腿舔毛（菜单 / 自检用） */
  legLickNow(): boolean {
    const a = this.state.activity;
    if (this.focusModeEnabled || this.playing || LOCKED.has(a) || a === 'sleep' || !(this.world.onGround || this.world.onLedge)) return false;
    this.go('legLick');
    return true;
  }

  /** 立刻翻过来露肚皮（菜单 / 自检用） */
  bellyUpNow(): boolean {
    const a = this.state.activity;
    if (this.focusModeEnabled || this.playing || LOCKED.has(a) || a === 'sleep' || !(this.world.onGround || this.world.onLedge)) return false;
    this.go('bellyUp');
    return true;
  }

  private bellySnapThreshold(baiting: boolean): number {
    const ts = this.personality.tsundere;
    // 墨丸(0.7)->0.85s，花卷(0.62)->1.1s，虎仔(0.32)->2.04s，泡芙(0.08)->2.8s
    const base = lerp(2.8, 0.85, clamp((ts - 0.08) / 0.62, 0, 1));
    return baiting ? base * 0.82 : base;
  }

  private triggerBellyKick() {
    const s = this.state;
    const B = s.bellyTrap;
    if (!B) return;
    B.phase = 'kick';
    B.rub = 1;
    B.peekEye = 0;
    B.kickT = 0;
    this.bellyTrapsLanded += 1;
    this.bellyMeta.phaseT = 0;
    this.bellyMeta.nextBeat = 0.08;
    const cx = this.input.cursorKnown ? clamp(this.input.cursor.x, PET_X - 42, PET_X + 42) : PET_X;
    const cy = this.input.cursorKnown ? clamp(this.input.cursor.y, GROUND_Y - 76, GROUND_Y - 12) : GROUND_Y - 38;
    B.fakeCursor = { x: cx, y: cy, rot: -0.25 * B.side, alpha: 1 };
    s.expression = 'hunt';
    s.purring = false;
    this.sfx('preyChirp');
    this.sfx('swat');
    this.fx.emit('exclaim', this.renderer.anchors.headTop.x + 24 * B.side, this.renderer.anchors.headTop.y + 4);
  }

  private triggerBellyBusted() {
    const s = this.state;
    const B = s.bellyTrap;
    if (!B) return;
    B.phase = 'busted';
    B.peekEye = 0;
    B.rub = 0;
    this.bellyMeta.phaseT = 0;
    this.bellyMeta.busted = true;
    s.expression = 'curious';
    s.purring = false;
    this.needs.affection = clamp(this.needs.affection + 5, 0, 100);
    this.sfx('question');
    this.fx.emit('question', this.renderer.anchors.headTop.x + 24 * B.side, this.renderer.anchors.headTop.y + 4);
  }

  private updateBellyUp(dt: number) {
    const s = this.state;
    const B = s.bellyTrap;
    const M = this.bellyMeta;
    if (!B) {
      this.go('idle');
      return;
    }
    if (B.phase === 'out') {
      B.roll = Math.max(0, B.roll - dt / 0.48);
      s.purring = false;
      if (B.roll <= 0) {
        const busted = M.busted;
        this.nextNuzzle = Math.max(this.nextNuzzle, s.time + 2.5);
        this.go('idle');
        this.flashExpr(busted ? 'smug' : 'happy', 1.6);
        if (!busted) this.renderer.trigger('shake');
      }
      return;
    }
    if (B.phase === 'invite') {
      B.roll = Math.min(1, B.roll + dt / 0.55);
      s.expression = 'blissful';
      s.purring = !B.baiting;
      B.peekEye = B.baiting && B.roll > 0.65
        ? (this.input.cursorKnown ? (this.cursorScreen.x >= this.world.petScreenX ? 1 : -1) : B.side)
        : 0;
      if (B.roll >= 0.8) {
        if (this.input.cursorKnown && this.input.hover === 'belly') {
          B.phase = 'rub';
          M.awayT = 0;
          M.headT = 0;
          M.ignoreT = 0;
          return;
        }
        if (this.input.cursorKnown && this.input.hover === 'head') {
          M.headT += dt;
          if (M.headT >= 0.28) {
            this.triggerBellyBusted();
            return;
          }
        } else {
          M.headT = Math.max(0, M.headT - dt * 2);
        }
        if (
          B.baiting &&
          this.input.cursorKnown &&
          this.cursorDistance() < 420 &&
          this.input.hover !== 'belly' &&
          this.input.hover !== 'head' &&
          M.scoots < 2
        ) {
          M.ignoreT += dt;
          if (M.ignoreT >= 2.2) {
            M.ignoreT = 0;
            M.scoots += 1;
            const dir = (this.cursorScreen.x >= this.world.petScreenX ? 1 : -1) as 1 | -1;
            this.world.moveX(dir * 28);
            B.side = dir;
            B.roll = 0.62;
            this.sfx('mrrp');
            this.fx.emit('heart', this.renderer.anchors.headTop.x + dir * 16, this.renderer.anchors.headTop.y + 8);
          }
        }
      }
      if (s.activityTime > this.duration) B.phase = 'out';
      return;
    }
    if (B.phase === 'rub') {
      B.roll = 1;
      s.expression = 'blissful';
      s.purring = true;
      B.peekEye = B.baiting
        ? (this.input.cursorKnown ? (this.cursorScreen.x >= this.world.petScreenX ? 1 : -1) : B.side)
        : 0;
      const snapAt = this.bellySnapThreshold(B.baiting);
      if (this.input.cursorKnown && this.input.hover === 'belly') {
        M.awayT = 0;
        const rate = this.input.cursorSpeed > 20 ? 1.25 : 0.75;
        M.rubT += dt * rate;
        B.rub = clamp(M.rubT / snapAt, 0, 1);
        this.nextHeart -= dt;
        if (this.nextHeart <= 0 && B.rub < 0.55) {
          this.nextHeart = 0.55;
          const head = this.renderer.anchors.headTop;
          this.fx.emit('heart', head.x + rand(-12, 12), head.y + 6);
        }
        if (B.rub >= 1) this.triggerBellyKick();
      } else {
        M.awayT += dt;
        if (M.awayT > 0.35) {
          B.phase = 'invite';
          M.rubT = Math.max(0, M.rubT - dt * 0.6);
          B.rub = clamp(M.rubT / snapAt, 0, 1);
        }
      }
      return;
    }
    if (B.phase === 'kick') {
      M.phaseT += dt;
      B.kickT += dt;
      if (B.fakeCursor) {
        const k = 1 - Math.exp(-18 * dt);
        B.fakeCursor.x = lerp(B.fakeCursor.x, PET_X + B.side * 4, k);
        B.fakeCursor.y = lerp(B.fakeCursor.y, GROUND_Y - 36, k);
        B.fakeCursor.rot = -0.25 * B.side + Math.sin(B.kickT * 26) * 0.35;
      }
      if (M.phaseT >= M.nextBeat) {
        M.nextBeat += 0.22;
        this.sfx('tap', { intensity: 0.45 });
        this.fx.burst('dust', PET_X, GROUND_Y - 12, 2, 42);
      }
      if (M.phaseT >= 1.35) {
        B.phase = 'lick';
        M.phaseT = 0;
        M.lickCount = 0;
        B.kickT = 0;
        s.expression = 'blissful';
      }
      return;
    }
    if (B.phase === 'lick') {
      M.phaseT += dt;
      B.kickT += dt;
      if (B.fakeCursor) {
        B.fakeCursor.alpha = Math.max(0, 1 - M.phaseT / 0.38);
        if (B.fakeCursor.alpha <= 0) B.fakeCursor = null;
      }
      if (M.phaseT >= 0.22 && M.lickCount === 0) {
        M.lickCount = 1;
        this.sfx('lick');
      }
      if (M.phaseT >= 0.66 && M.lickCount === 1) {
        M.lickCount = 2;
        this.sfx('lick');
      }
      if (M.phaseT >= 1.05) {
        this.needs.fun = clamp(this.needs.fun + 14, 0, 100);
        this.needs.affection = clamp(this.needs.affection + 6, 0, 100);
        B.fakeCursor = null;
        B.phase = 'out';
      }
      return;
    }
    // 'busted'
    M.phaseT += dt;
    s.expression = M.phaseT < 0.6 ? 'curious' : 'smug';
    if (M.phaseT >= 1.05) B.phase = 'out';
  }

  /**
   * 坐下 → 把一条后腿举过头顶 → 埋头舔大腿内侧。光标凑近时整只猫僵住：
   * 舌头忘了收，抬眼直勾勾看着你；你一直不走，它就嘴硬一句、讪讪放下腿。
   */
  private updateLegLick(dt: number) {
    const s = this.state;
    const L = s.legLick;
    const M = this.legLick;
    if (!L) {
      this.go('idle');
      return;
    }
    const t = s.activityTime;
    if (M.ending >= 0) {
      const k = clamp((t - M.ending) / 0.6, 0, 1);
      L.lift = 1 - k;
      L.freeze = Math.max(0, L.freeze - dt * 3);
      if (k >= 1) {
        const caught = M.caught;
        this.go('idle');
        this.flashExpr(caught ? 'smug' : 'happy', 2);
        if (!caught) this.renderer.trigger('shake');
      }
      return;
    }
    L.lift = clamp(t / 0.75, 0, 1);
    const near = this.input.cursorKnown && this.input.cursorIdle < 0.8 &&
      (this.input.hover !== null || this.cursorDistance() < 200);
    if (near && L.lift > 0.8) {
      if (L.freeze < 0.05) {
        this.fx.emit('exclaim', this.renderer.anchors.headTop.x + 26 * L.side, this.renderer.anchors.headTop.y + 6);
      }
      L.freeze = Math.min(1, L.freeze + dt * 7);
      M.caught = true;
      M.caughtT += dt;
      M.awayT = 0;
    } else {
      M.awayT += dt;
      if (M.awayT > 0.7) L.freeze = Math.max(0, L.freeze - dt * 2.5);
    }
    if (L.freeze > 0.5) {
      // 僵住：先瞪大眼睛，再变成面无表情地盯着你
      s.expression = M.caughtT < 1.1 ? 'surprised' : 'neutral';
      if (M.caughtT > 2.4 && !M.said) {
        M.said = true;
        this.say('legLickCaught', true);
        this.blushTarget = 0.4;
      }
      if (M.caughtT > 5) {
        M.ending = t;
        s.expression = 'smug';
      }
      return;
    }
    s.expression = 'blissful';
    if (L.lift < 1) return;
    M.lickT += dt;
    L.lickTime = M.lickT;
    this.nextLick -= dt;
    if (this.nextLick <= 0) {
      this.nextLick += 2 * Math.PI / GROOM_SPEED;
      this.sfx('lick');
    }
    if (M.lickT > this.duration) M.ending = t;
  }

  // ───────────────────────────── 盖小毛毯 ─────────────────────────────

  /**
   * 睡着时，光标从猫身下轻轻往上拖，就把小毛毯拉上来。拉过七成会自己盖好；
   * 中途移开、停太久或者猛地一拽，毯子会滑回去。
   */
  private updateBlanket(dt: number) {
    const s = this.state;
    const input = this.input;
    this.updateSleepStir(dt);
    if (s.activity !== 'sleep' || !this.world.onGround && !this.world.onLedge) {
      this.blanket = null;
      s.blanket = null;
      this.blanketPrevY = null;
      return;
    }
    const reach = input.cursorKnown ? this.renderer.blanketReach?.(input.cursor) ?? null : null;
    const prevY = this.blanketPrevY;
    this.blanketPrevY = input.cursorKnown ? input.cursor.y : null;
    const rising = prevY !== null && input.cursorKnown && input.cursor.y < prevY - 0.3;
    const yank = input.cursorSpeed > 1900;
    let B = this.blanket;

    if (!B) {
      // 从脚边往上拖才算：光标得在身体下半截、正在往上走，而且不能太猛
      if (reach !== null && reach < 0.32 && rising && !yank) {
        B = this.blanket = { cover: 0.05, reach: Math.max(0.05, reach), color: Math.floor(rand(0, 4)), tucked: false, away: 0, still: 0, slipping: false };
        this.strokeAcc = 0;
      } else {
        s.blanket = null;
        return;
      }
    }

    if (!B.tucked) {
      if (yank && reach !== null) {
        // 太用力：毯子从手里滑走，猫耳朵抖一下
        B.slipping = true;
        this.renderer.trigger('earTwitch');
      } else if (reach !== null) {
        B.away = 0;
        if (reach > B.reach + 0.004) {
          B.reach = reach;
          B.still = 0;
          B.slipping = false;
        } else B.still += dt;
      } else B.away += dt;
      if (B.away > 0.35 || B.still > 2.2) B.slipping = true;
      if (B.slipping) B.reach = Math.max(0, B.reach - dt * 1.4);
      B.cover = damp(B.cover, B.reach, 12, dt);
      if (B.reach >= 0.72) this.tuckBlanket(B);
      else if (B.slipping && B.cover < 0.03) {
        this.blanket = null;
        s.blanket = null;
        return;
      }
    } else {
      B.cover = damp(B.cover, 1, 5, dt);
      // 盖好之后：脸颊微红，呼噜里带一点满足的轻颤（静默休眠期间保持安静）
      this.blushTarget = 0.32;
      s.purring = !this.idleHibernate;
    }
    s.blanket = { cover: B.cover, color: B.color, tucked: B.tucked };
  }

  private tuckBlanket(B: NonNullable<Brain['blanket']>) {
    B.tucked = true;
    B.reach = 1;
    B.slipping = false;
    const head = this.renderer.anchors.headTop;
    this.needs.affection = clamp(this.needs.affection + 8, 0, 100);
    this.lastAttentionAt = this.state.time;
    this.fx.emit('heart', head.x + 24, head.y + 18);
    this.nextZ = Math.min(this.nextZ, 0.6);
    // 睡梦里嘟囔一句，不发出叫声
    if (!this.settings.muteChat) this.say('blanketTuck', true);
  }

  /** 睡着时：鼠标在别处移动才算你回来干活。朝猫伸手、在它身边轻轻动不算。 */
  private updateSleepStir(dt: number) {
    const input = this.input;
    const c = this.cursorScreen;
    const prev = this.stirPrev;
    if (this.state.activity === 'sleep' && prev && input.cursorKnown) {
      const moved = Math.hypot(c.x - prev.x, c.y - prev.y);
      if (moved > 0.5) {
        const px = this.world.petScreenX;
        const py = this.world.supportY - 40;
        const before = Math.hypot(prev.x - px, prev.y - py);
        const after = Math.hypot(c.x - px, c.y - py);
        const near = Math.abs(c.x - px) < 200 && c.y > this.world.supportY - 230 && c.y < this.world.supportY + 90;
        // 只有朝猫靠近的那部分位移不算打扰；横着、往外或来回乱晃都会累计
        if (!near) this.sleepStir += Math.max(0, moved - (before - after) * 1.4);
      }
    }
    this.stirPrev = input.cursorKnown ? { x: c.x, y: c.y } : null;
    this.sleepStir = Math.max(0, this.sleepStir - 40 * dt);
  }

  /** 自然睡着的猫要不要被"你回来干活"叫醒：按键立刻醒；鼠标在别处挪一小段就醒。盖着毯子睡得更沉。 */
  private get sleeperDisturbed() {
    const s = this.state;
    if (this.focusModeEnabled || s.time - this.lastKeyAt < 2 || !this.input.cursorKnown) return true;
    return this.sleepStir > (this.blanket?.tucked ? 600 : 20);
  }

  // ───────────────────────────── 毛线球 ─────────────────────────────

  /** 毛线球的物理和生命周期：挂着 → 松手 → 滚 → 抱着休息 / 渐隐 */
  private updateYarn(dt: number) {
    const b = this.yarn;
    if (!b) return;
    const cursor = this.input.cursorKnown ? this.cursorScreen : null;
    const event = b.step(dt, this.world, b.phase === 'held' ? this.treatOrigin() : cursor, this.cursorVel, this.input.cursorIdle, this.state.time);
    if (event === 'released') this.sfx('jump');
    else if (event === 'bounce') this.sfx('land', { intensity: 0.1 });
    else if (event === 'kicked') {
      this.renderer.trigger('earTwitch');
      if (this.state.activity === 'chase' && !this.yarnGame.end) this.flashExpr('surprised', 0.5);
    }
    if (b.phase === 'loose') {
      this.yarnGame.time += dt;
      if (b.t > 120) b.fade(); // 兜底：滚到够不着的地方太久就收起来
    }
    if (b.phase === 'rest' && !this.yarnGame.end && (this.state.activity !== 'loaf' || b.t > 14)) b.fade();
    if (b.phase === 'fade' && b.alpha <= 0 && !this.yarnGame.end) this.yarn = null;
  }

  /** 头部离脚底的高度（舞台像素），用来判断爪子够不够得着 */
  private get headHeight() {
    return GROUND_Y - this.renderer.anchors.head.y;
  }

  private updateYarnChase(dt: number) {
    const s = this.state;
    const b = this.yarn!;
    const G = this.yarnGame;
    const w = this.world;
    G.swatCd -= dt;
    G.pounceCd -= dt;
    const px = w.petScreenX;
    const surf = w.supportY;
    // 球掉到窗沿下面去了：跳下去追
    if (w.onLedge && !this.hop && b.phase !== 'held' && b.y > surf && w.landingYAt(b.x, b.y) > surf + 4) {
      this.planJumpDown(b.x);
      return;
    }
    if (G.end) {
      this.updateYarnEnd(dt);
      return;
    }
    if (!b.active) {
      this.go('idle');
      return;
    }
    const dx = b.x - px;
    const adx = Math.abs(dx);
    // 球在哪一侧：越过脚下一小段才换边，否则球从肚子底下滚过时目标点会左右跳、猫原地抽搐
    if (adx > 14) G.side = dx >= 0 ? 1 : -1;
    const dir = G.side;
    const height = surf - b.bottom;
    const headH = this.headHeight;
    s.lookAt = w.toLocal(b.x, b.y);
    s.expression = 'hunt';
    this.needs.fun = clamp(this.needs.fun + 1.2 * dt, 0, 100);
    this.needs.energy = clamp(this.needs.energy - 0.12 * dt, 0, 100);
    G.line -= dt;
    if (G.line <= 0) {
      G.line = rand(9, 16);
      if (chance(0.55)) this.say('yarnPlay');
    }
    if (G.pendingSwat >= 0) {
      G.pendingSwat -= dt;
      if (G.pendingSwat < 0) this.yarnSwat(G.swatKind);
    }

    if (b.phase === 'held') {
      // 球还挂在你手里：跑到下面，够得着就拍，够不着就跳起来拍。
      // 跟的是摆动的平均位置，球来回荡时猫不会一步一停地小碎步。
      G.aimX = Number.isFinite(G.aimX) ? damp(G.aimX, b.x, 3.5, dt) : b.x;
      const aimSide: 1 | -1 = Math.abs(G.aimX - px) > 14 ? (G.aimX >= px ? 1 : -1) : dir;
      this.runToward(G.aimX - aimSide * 26, 340, dt);
      if (Math.abs(this.run.v) < 40) s.facing = dir;
      if (G.swatCd <= 0 && !this.hop && adx < 80) {
        if (height < headH * 0.85) {
          this.yarnSwat('side');
          G.swatCd = rand(0.5, 0.85);
        } else if (height < headH + 120) {
          this.yarnHopSwat(height - headH * 0.5, 'up');
        }
      }
      return;
    }

    // 玩够了：等球停稳再收尾
    const enough = G.bats >= G.goal || G.time > 45 || this.needs.energy < 15;
    if (enough && b.grounded && b.speed < 160 && !this.hop && G.pendingSwat < 0) {
      G.end = { kind: this.needs.energy < 25 || chance(0.5) ? 'hug' : 'tangle', stage: 0, t: 0, flip: 0 };
      b.vx *= 0.3;
      return;
    }

    G.aimX = NaN;
    const canBat = !enough && G.swatCd <= 0 && !this.hop;
    // 冲刺上限随球速连续变化：球慢下来时不会一下从 560 掉到 420，步态也不会突然换挡
    const top = 400 + clamp(b.speed - 60, 0, 300) * 0.55;
    const inward = b.inwardAtWall(w);
    if (inward) {
      // 快球先让它从爪前滚过；从桌面内侧接近慢球，贴墙也留得出收爪的空间。
      const [left, right] = w.desktopSpan;
      const wall = inward > 0 ? left : right;
      const slow = b.grounded && Math.abs(b.vx) < YARN_HOOK_SPEED;
      const waitDistance = clamp((px - wall) * inward, 98, 148);
      let target = slow ? b.x + inward * 40 : wall + inward * waitDistance;
      if (w.onLedge) {
        const [lo, hi] = w.localWalkSpan;
        target = clamp(target, lo, hi);
      }
      this.runToward(target, top, dt);
      if (Math.abs(this.run.v) < 60) s.facing = dir;
      if (slow && canBat && height >= -12 && height < headH &&
          adx < 66 && Math.abs(this.run.v) < 180) {
        this.yarnSwat('side');
        G.swatCd = rand(0.6, 1.0);
      }
      return;
    }
    if (!b.grounded) {
      // 球在空中：盯着落点跑；落到脸前时跳起来再拍一下
      const land = b.landingX(w, surf);
      const landSide: 1 | -1 = Math.abs(land - px) > 14 ? (land >= px ? 1 : -1) : dir;
      this.runToward(land - landSide * 34, Math.max(top, 520), dt);
      if (canBat && adx < 75 && b.vy > -150 && height > headH * 0.7 && height < headH + 120) {
        this.yarnHopSwat(height - headH * 0.5, 'up');
      }
      return;
    }
    // 球停在不远处：压低身子、扭屁股，扑上去
    if (canBat && G.pounceCd <= 0 && b.speed < 40 && adx > 95 && adx < 230) {
      G.pounceCd = rand(3, 5);
      if (chance(0.55)) {
        G.pouncing = true;
        s.facing = dir;
        this.go('hunt');
        this.duration = rand(0.6, 1.1);
        return;
      }
    }
    // 始终朝球身后一小段跟过去，由 runToward 按距离平滑减速，球慢慢滚时就跟着小跑，
    // 不再在「冲刺」和「原地急停」之间来回切换（那样一跑一停，看起来像卡顿）。
    // 只在球往远处滚时提前量：球朝猫滚回来（比如撞墙弹回）时目标点不会落到猫身后，猫就不会背对着球倒退
    const lead = Math.max(0, b.vx * dir) * dir * 0.25;
    this.runToward(b.x - dir * 36 + lead, top, dt);
    if (adx > 70) return;
    // 到了球旁边：单爪拍出去，或者小跳一下挑飞。近处让位时也一直盯着球
    if (Math.abs(this.run.v) < 60 || Math.sign(this.run.v) !== dir) s.facing = dir;
    if (canBat && Math.abs(this.run.v) < 260) {
      if (chance(0.28)) this.yarnHopSwat(40, 'up');
      else {
        this.yarnSwat('side');
        G.swatCd = rand(0.6, 1.0);
      }
    }
  }

  private yarnHopSwat(h: number, kind: 'side' | 'up') {
    this.startHop(clamp(h, 30, 120));
    const G = this.yarnGame;
    G.pendingSwat = this.hop!.dur * 0.45;
    G.swatKind = kind;
    G.swatCd = rand(0.9, 1.3);
  }

  /** 伸爪拍球。够得着才算拍中，否则只是空挥一下。 */
  private yarnSwat(kind: 'side' | 'up') {
    const b = this.yarn;
    if (!b?.active) return;
    const s = this.state;
    const w = this.world;
    const px = w.petScreenX;
    const dir: 1 | -1 = b.x >= px ? 1 : -1;
    const inward = b.inwardAtWall(w);
    // 蓄力时安排的小跳可能正碰上反弹。球已经往场内滚，就让它过去。
    if (inward && inward * b.vx >= YARN_HOOK_SPEED) return;
    s.facing = dir;
    const local = w.toLocal(b.x, b.y);
    this.renderer.swat(
      PET_X + dir * clamp(Math.abs(local.x - PET_X), 22, 64),
      clamp(local.y + s.airborne, GROUND_Y - 150, GROUND_Y - 6),
    );
    this.sfx('swat', { intensity: 0.5 });
    const height = w.supportY - s.airborne - b.bottom;
    if (Math.abs(b.x - px) > 86 || height < -12 || height > this.headHeight + 40) return;
    const hitSide = inward || dir;
    if (kind === 'up') b.hit(hitSide * rand(120, 300), -rand(480, 680));
    else b.hit(hitSide * rand(300, 560), -rand(60, 200));
    if (b.phase === 'loose') this.yarnGame.bats++;
    this.fx.emit('sparkle', local.x, local.y);
  }

  /** 扑住了！……毛线球从爪子底下溜了出去 */
  private landOnYarn() {
    const b = this.yarn;
    this.go('idle');
    if (b?.active && Math.abs(b.x - this.world.petScreenX) < 70) {
      const side = b.inwardAtWall(this.world) || (chance(0.5) ? 1 : -1);
      b.hit(side * rand(260, 460), -rand(180, 320));
      this.yarnGame.bats++;
      this.yarnGame.swatCd = 0.5;
      this.renderer.trigger('tap');
      this.sfx('swat', { intensity: 0.4 });
      this.flashExpr('surprised', 0.8);
      if (chance(0.5)) this.say('yarnPlay', true);
    } else {
      this.flashExpr('curious', 1);
    }
  }

  private setYarnWrap(amount: number, drop: number, alpha: number) {
    const headH = this.headHeight;
    this.fx.yarnWrap = {
      color: this.yarn?.color ?? 0,
      cx: PET_X,
      cy: GROUND_Y - headH * 0.4 - this.state.airborne,
      rx: headH * 0.5,
      ry: headH * 0.46,
      amount,
      drop,
      alpha,
    };
  }

  private finishYarn() {
    this.yarnGame.end = null;
    this.companion.recordYarn();
    this.needs.fun = clamp(this.needs.fun + 20, 0, 100);
    this.needs.affection = clamp(this.needs.affection + 5, 0, 100);
  }

  /** 收尾演出：抱着球趴下，或者原地转圈把自己缠住、愣住、抖毛甩掉 */
  private updateYarnEnd(dt: number) {
    const s = this.state;
    const b = this.yarn!;
    const E = this.yarnGame.end!;
    const w = this.world;
    E.t += dt;
    const px = w.petScreenX;
    const dir: 1 | -1 = b.x >= px ? 1 : -1;
    const headH = this.headHeight;

    if (E.kind === 'hug') {
      s.expression = 'happy';
      s.lookAt = w.toLocal(b.x, b.y);
      const target = b.x - dir * 38;
      this.runToward(target, 150, dt);
      if ((Math.abs(target - w.petScreenX) < 7 && Math.abs(this.run.v) < 50) || E.t > 6) {
        b.rest(w.petScreenX + dir * 38, w.supportY);
        this.finishYarn();
        this.go('loaf');
        s.facing = dir;
        this.duration = rand(10, 16);
        this.flashExpr('blissful', 5);
        this.blushTarget = 0.35;
        this.say('yarnHug', true);
        this.fx.burst('heart', PET_X + dir * 20, GROUND_Y - headH - 10, 4, 40);
        this.sfx('happy');
      }
      return;
    }

    if (E.stage === 0) {
      // 冲向球……
      s.expression = 'hunt';
      s.lookAt = w.toLocal(b.x, b.y);
      const target = b.x - dir * 22;
      this.runToward(target, 420, dt);
      if (Math.abs(target - w.petScreenX) < 10 || E.t > 3) {
        E.stage = 1;
        E.t = 0;
        b.phase = 'rest';
        this.sfx('chatter');
      }
      return;
    }
    if (E.stage === 1) {
      // ……追着线头原地转圈，线越缠越多
      s.spin = true;
      s.expression = 'hunt';
      this.run.v *= Math.exp(-8 * dt);
      s.moveSpeed = this.run.v;
      E.flip -= dt;
      if (E.flip <= 0) {
        E.flip = 0.16;
        s.facing = s.facing > 0 ? -1 : 1;
        this.fx.emit('dust', PET_X + rand(-20, 20), GROUND_Y - 2);
      }
      b.reel({ x: px, y: w.supportY - headH * 0.45 }, 1 - Math.exp(-3.2 * dt));
      b.alpha = clamp(1 - E.t / 1.8, 0, 1);
      this.setYarnWrap(clamp(E.t / 1.8, 0, 1), 0, 1);
      if (E.t > 1.9) {
        E.stage = 2;
        E.t = 0;
        s.spin = false;
        b.fade();
        b.alpha = 0;
        this.say('yarnTangle', true);
        this.sfx('question');
        this.fx.emit('question', PET_X + 28, GROUND_Y - headH - 24);
      }
      return;
    }
    if (E.stage === 2) {
      // 愣住：这是什么情况
      s.spin = false;
      s.expression = 'surprised';
      s.lookAt = this.input.cursorKnown ? this.input.cursor : null;
      this.blushTarget = 0.4;
      this.setYarnWrap(1, 0, 1);
      if (E.t > 1.7) {
        E.stage = 3;
        E.t = 0;
        this.renderer.trigger('shake');
        this.sfx('jingle');
      }
      return;
    }
    // 抖一抖，线圈滑落
    const k = clamp(E.t / 0.9, 0, 1);
    s.expression = 'smug';
    this.setYarnWrap(1, k * k * 30, 1 - k);
    if (k >= 1) {
      this.fx.yarnWrap = null;
      this.finishYarn();
      this.yarn = null;
      this.go('idle');
      this.flashExpr('smug', 2.5);
    }
  }

  private updateLaserSession(dt: number) {
    const L = this.laser;
    L.t += dt;
    L.jumpCd -= dt;
    L.pounceCd -= dt;
    L.leapCd -= dt;
    if (L.t <= LASER_MAX && this.needs.energy >= 12) return;
    // 接缝前也能收住；已经起飞则先安全落地。
    const a = this.state.activity;
    if (!this.world.onGround || this.hop || (a !== 'chase' && a !== 'prepLeap' && a !== 'hunt')) return;
    this.setLaser(false);
    this.go('loaf');
    this.renderer.trigger('blep');
    this.say('laserTired', true);
  }

  private updateLaserChase(dt: number) {
    const s = this.state;
    const L = this.laser;
    const dot = this.cursorScreen;
    const px = this.world.petScreenX;
    if (!this.input.cursorKnown) {
      this.runToward(px, 560, dt);
      return;
    }
    const surf = this.world.supportY;
    const dx = dot.x - px;
    const height = surf - dot.y;
    const dotSpeed = Math.hypot(this.cursorVel.x, this.cursorVel.y);
    L.still = dotSpeed < 60 ? L.still + dt : 0;
    // 红点悬在够不到的地方：盯稳了才咔咔，停在原处只回应一次。
    const watchingHigh = this.input.cursorKnown && height >= 330 && Math.abs(dx) < 90 && dotSpeed < 60;
    const previousWatch = L.highWatch;
    L.highWatch = watchingHigh ? previousWatch + dt : 0;
    if (previousWatch < 1.1 && L.highWatch >= 1.1) this.sfx('chatter');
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
    if (!this.lastLaserStrike && L.still > 0.35 && height < 90 && height > -40 && Math.abs(dx) < 180 && L.pounceCd <= 0 && Math.abs(this.run.v) < 140 && !this.hop) {
      L.pounceCd = 2.5;
      this.laserPounce = true;
      this.lastLaserStrike = dot;
      this.go('hunt');
      this.duration = 0.45;
      return;
    }
    // 红点在头顶上方够得着的地方 → 原地跳起来拍
    if (!this.lastLaserStrike && height > 130 && height < 330 && Math.abs(dx) < 70 && L.jumpCd <= 0 && !this.hop && Math.abs(this.run.v) < 200) {
      L.jumpCd = 1.4;
      this.lastLaserStrike = dot;
      this.startHop(Math.min(110, height - 90));
    }
    this.runToward(dot.x, 560, dt);
  }

  /** 鼠标在身边猛甩会把它吓一跳 */
  private detectStartle() {
    const a = this.state.activity;
    if (this.idleHibernate || this.working || this.startleCooldown > 0) return;
    if (!(a === 'idle' || a === 'loaf' || a === 'groom' || a === 'walk')) return;
    if (this.input.cursorSpeed > 3200 && this.cursorDistance() < 160) this.go('startled');
  }

  private updateLook() {
    const s = this.state;
    const a = s.activity;
    s.workGaze = null;
    if (s.follow && (a === 'chase' || a === 'idle')) {
      s.lookAt = this.input.cursorKnown ? this.world.toLocal(this.cursorScreen.x, this.cursorScreen.y) : null;
      return;
    }
    if (this.cardboardBox) {
      s.lookAt = { x: this.cardboardBox.screenX - this.world.x, y: GROUND_Y - 53 };
      return;
    }
    if (a === 'sleep' || a === 'trick') {
      s.lookAt = null;
      return;
    }
    if (a === 'ledgeHang') {
      s.lookAt = this.input.cursorKnown ? this.world.toLocal(this.cursorScreen.x, this.cursorScreen.y) : null;
      return;
    }
    if (a === 'bellyUp') {
      s.lookAt = this.input.cursorKnown ? this.world.toLocal(this.cursorScreen.x, this.cursorScreen.y) : null;
      return;
    }
    if (a === 'threatClose') {
      const w = this.closeThreatWindow();
      if (!w) { s.closeThreatTip = undefined; s.lookAt = null; return; }
      const button = this.world.toLocal(w.closeButton.x, w.closeButton.y);
      // 爪尖停在标题栏上缘与图标之间；这个间隙随着窗口而非桌宠大小缩放。
      s.closeThreatTip = { x: button.x, y: button.y - (w.closeButton.y - w.y) * 0.56 };
      const glance = ease((s.activityTime - 0.85) / 0.42);
      const head = this.renderer.anchors.head;
      s.lookAt = { x: lerp(button.x, PET_X - 22, glance), y: lerp(button.y, head.y - 35, glance) };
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
      if (this.walkPause > 0 && s.walkStretch === undefined) {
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
    if ((a === 'prepLeap' || a === 'leap') && this.leapPlan) {
      // 盯准落点
      const p = this.leapPlan;
      const ty = p.target ? p.target.y : this.world.monitors[p.groundMon ?? this.world.mon].y + this.world.monitors[p.groundMon ?? this.world.mon].h;
      s.lookAt = this.world.toLocal(p.x, ty - 20);
      return;
    }
    if (a === 'fishing' && this.fishingTrip) {
      s.lookAt = this.fishingTrip.lookAt(this.input.cursorKnown ? this.world.toLocal(this.cursorScreen.x, this.cursorScreen.y) : null);
      return;
    }
    if (a === 'cupPush' && this.cup) {
      s.lookAt = this.cup.lookAt(this.world, this.input.cursorKnown ? this.world.toLocal(this.cursorScreen.x, this.cursorScreen.y) : null);
      return;
    }
    if (a === 'peek') {
      s.lookAt = this.peekPhase === 'watch' || this.peekPhase === 'in' ? this.input.cursor : null;
      return;
    }
    if (s.headPet) {
      if (this.crownAway === 0) s.lookAt = this.input.cursor;
      return; // 收手后，先在最后摸到的位置留一拍。
    }
    if (a === 'hunt' && this.butterflyWatch) {
      const bf = this.garden.butterflyPos;
      if (bf) s.lookAt = this.world.toLocal(bf.x, bf.y);
      return;
    }
    if ((a === 'hunt' || a === 'pounce') && this.yarnGame.pouncing && this.yarn) {
      s.lookAt = this.world.toLocal(this.yarn.x, this.yarn.y);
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
    if (this.idleHibernate) return;
    if (!priority && this.working) return;
    if (!priority && this.state.time - this.lastSpeakAt < 6) return;
    if (this.settings.muteChat && !priority) return;
    const pool = this.pet.lines[key];
    if (!pool?.length) return;
    let line = pick(pool);
    if (pool.length > 1 && line === this.lastLine) line = pick(pool);
    this.lastLine = line;
    this.lastSpeakAt = this.state.time;
    // 袋响之后有专门的催饭叫，叼住鱼时嘴里已经有东西。
    this.bubble.say(line, { priority, replySound: key !== 'treatSpot' && key !== 'treatCatch' });
  }

  private sfx(key: SoundKey, opts?: PlayOptions) {
    if (this.settings.sound && !this.idleHibernate) this.voice.play(key, opts);
  }

  /** 电脑长时间未操作时，是否处于静默休眠状态 */
  get hibernating() {
    return this.idleHibernate;
  }

  /** 电脑超过 1 小时未动则进入静默休眠：不走动、不出声、不自己醒来；有输入后恢复 */
  private updateHibernation() {
    const s = this.state;
    const shouldHibernate = this.input.userIdle >= HIBERNATE_IDLE;
    if (!shouldHibernate) {
      if (!this.idleHibernate) return;
      this.idleHibernate = false;
      if (s.activity === 'sleep' && !this.manualSleep) {
        this.wakeChain.length = 0;
        if (this.working) this.go('loaf');
        else this.wakeUp();
      }
      return;
    }
    this.idleHibernate = true;
    if (s.activity === 'sleep') return;
    if (this.world.peekOut > 0 && !this.insideScreen()) {
      if (s.activity === 'peek') this.leavePeek();
      return;
    }
    if (s.activity === 'falling' || s.activity === 'leap' || s.activity === 'pounce' ||
        s.activity === 'dragged' || s.activity === 'ledgeHang' || s.airborne > 0 ||
        (!this.world.onGround && !this.world.onLedge)) return;
    this.fish = null;
    this.dropYarn();
    this.laser.on = false;
    this.laserPounce = false;
    this.lastLaserStrike = null;
    this.heistFake = null;
    this.agentFishHold = false;
    this.agentTypeT = 0;
    this.pendingEat = false;
    this.doubleJoy = false;
    this.hop = null;
    this.wakeChain.length = 0;
    this.bubble.hide();
    this.voice.setLoop('purr', 0);
    this.go('sleep');
  }

  /** 你正在工作（且开启了"工作时安静"） */
  get working() {
    return this.focusModeEnabled || (this.settings.quiet && !this.playing && this.userIdleSeconds < this.settings.idleBeforeRoam);
  }

  private get keepAwake() {
    return this.focusModeEnabled || this.working || (!this.playing && this.userIdleSeconds < 2);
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
    // 窗口右上角动作本身就是工作期间的提醒，不能被安静模式立刻收回。
    if (this.closeThreat && this.settings.roam && this.settings.perch) return;
    // 打字时获准的短途由 updateWorkCompany 逐帧检查目标和输入。
    if (this.workStroll || (a === 'prepLeap' && this.leapPlan?.workBoarding)) return;
    if (a === 'typing' || a === 'facepaw') {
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
