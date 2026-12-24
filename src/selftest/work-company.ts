import { Brain, HIBERNATE_IDLE } from '../core/brain';
import { Bubble } from '../core/bubble';
import { Fx } from '../core/fx';
import { AWAY, frameRate } from '../core/pace';
import { STAGE_H, STAGE_W } from '../core/stage';
import { World } from '../core/world';
import { getPet } from '../pets/registry';
import type { Activity, PetTrigger, Vec2 } from '../pets/types';
import type { CaretPoint, DesktopWindows, WinInfo } from '../platform';

type Input = 'typing' | 'mouse' | 'sparse' | 'idle';
type Check = (name: string, ok: boolean, details?: string) => void;
const dt = 1 / 30;

/** 真正的世界、决策与动画。用可推进的时钟和两扇模拟窗口代替操作系统。 */
function desktop() {
  const area = { x: 0, y: 0, w: 1440, h: 900 };
  const win: WinInfo = { hwnd: 1, x: 350, y: 310, w: 620, h: 320, maximized: false };
  const other = { ...win, hwnd: 2, y: 360 };
  const open = [win, other];
  let fg: WinInfo | null = win, perch: number | null = null;
  let receive: (e: DesktopWindows) => void;
  const notify = () => receive({ fg: fg && { ...fg }, perch: open.find(w => w.hwnd === perch) ?? null, perchTarget: perch });
  let clock = 0;
  const world = new World({
    onDesktopWindows: cb => { receive = cb; },
    setPerchTarget: id => { perch = id; notify(); }, setWindowPos() {},
    getWindowPos: async () => ({ x: 0, y: 0 }), getMonitors: async () => [area],
  }, () => clock);
  world.monitors = [area];
  world.setPetX(win.x + win.w / 2);
  world.update(0);
  notify();
  const pet = getPet('sumi'), renderer = pet.createRenderer();
  const gestures: { kind: PetTrigger; pose: Activity; time: number }[] = [];
  const noise: string[] = [];
  const audio: string[] = [];
  const bubbles: number[] = [];
  const bubble = new Bubble(), fx = new Fx();
  bubble.say = () => { noise.push('bubble'); bubbles.push(brain.state.time); };
  fx.emit = kind => { noise.push(kind); };
  fx.spawnFirefly = () => { noise.push('firefly'); };
  const brain = new Brain(pet, renderer, world, fx, bubble, {
    vocalizing: false,
    play: key => { noise.push(key); audio.push(key); },
    setLoop: (k, level) => { if (level) { noise.push(k); audio.push(`${k}:${level.toFixed(2)}`); } },
  }, { quiet: true, roam: true, perch: true, sound: true, babble: true, muteChat: false, hideInScreenshots: false, volume: 1, idleBeforeRoam: 30, season: 'spring' });
  const trigger = renderer.trigger.bind(renderer);
  renderer.trigger = kind => { gestures.push({ kind, pose: brain.state.activity, time: brain.state.time }); trigger(kind); };
  let frame = 0, idle = 0, cursorIdle = 90;
  const input = { cursor: undefined as Vec2 | undefined, cursorKnown: true, caret: null as CaretPoint | null };
  const advance = (seconds: number, mode: Input, observe?: () => boolean | void) => {
    for (let i = 0; i < Math.ceil(seconds / dt); i++, frame++) {
      const keys = Number((mode === 'typing' && frame % 9 === 0) || (mode === 'sparse' && frame % 180 === 0));
      const mouse = mode === 'mouse' || mode === 'sparse';
      idle = keys || mouse ? 0 : idle + dt;
      cursorIdle = mouse ? 0 : cursorIdle + dt;
      clock += dt;
      world.update(dt);
      const x = world.petScreenX;
      const cursor = input.cursor ?? { x: 80 + (mouse ? frame % 100 : 0), y: 800 };
      brain.update(dt, { cursor: world.toLocal(cursor.x, cursor.y), cursorKnown: input.cursorKnown, caret: keys ? input.caret : null,
        cursorIdle, cursorSpeed: mouse ? 30 : 0,
        userIdle: idle, keys, enter: 0, back: 0, space: 0, text: '', pointerDown: false, hover: null });
      renderer.update(dt, brain.state, world.petScreenX - x);
      if (observe?.()) { frame++; return true; }
    }
    return false;
  };
  return { brain, world, win, other, advance, gestures, noise, audio, bubbles, renderer, input,
    setIdle(seconds: number) { idle = seconds; },
    focus(w: WinInfo | null) { fg = w; notify(); },
    close(w: WinInfo, deliver = true) {
      open.splice(open.indexOf(w), 1);
      if (fg === w) fg = null;
      if (deliver) notify();
    },
    get resting() { return brain.state.activity === 'idle' || brain.state.activity === 'loaf'; },
  };
}

function longSession(check: Check) {
  const { brain, world, win, advance, gestures, noise } = desktop();
  const walks: { start: number; end: number; pixels: number; dir: number }[] = [];
  let prev = brain.state.activity, lastX = world.petScreenX, boards = 0, inBounds = true, oneWay = true, tracked = true;
  advance(480, 'typing', () => {
    const { activity, time } = brain.state;
    if (activity === 'prepLeap' && prev !== activity) boards++;
    if (activity === 'walk') {
      const look = brain.state.lookAt;
      tracked &&= !!look && Math.abs(look.x + world.x - 80) < 0.001 && Math.abs(look.y + world.y - 800) < 0.001;
    }
    if (activity === 'walk' && prev !== activity) walks.push({ start: time, end: 0, pixels: 0, dir: brain.state.facing });
    if (activity === 'walk' || prev === 'walk') {
      const walk = walks[walks.length - 1], dx = world.petScreenX - lastX;
      walk.pixels += Math.abs(dx);
      if (activity !== 'walk') walk.end = time;
      oneWay &&= dx * walk.dir >= -0.001;
      const [lo, hi] = world.localWalkSpan;
      inBounds &&= world.onLedge && world.ledge?.hwnd === win.hwnd && world.perchIsForeground &&
        world.petScreenX >= lo - 0.01 && world.petScreenX <= hi + 0.01 && Math.abs(world.petScreenY - win.y) < 0.01;
    }
    prev = activity; lastX = world.petScreenX;
  });
  const starts = walks.map(w => w.start);
  const complete = walks.filter(w => w.end);
  const gaps = starts.slice(1).map((t, i) => t - starts[i]);
  check('任务栏就近上窗，首次打字散步约在 35～57 秒之间', boards === 1 && starts[0] >= 35 && starts[0] <= 58);
  check('八分钟有 3～4 次散步，间隔受限', starts.length >= 3 && starts.length <= 4 && gaps.every(g => g >= 135 && g < 211),
    '起步 ' + starts.map(n => n.toFixed(1)).join(' / ') + ' 秒，间隔 ' + gaps.map(n => n.toFixed(1)).join(' / ') + ' 秒');
  check('每次单向慢走 3～5 秒，全部落脚在当前窗口可见的顶边', inBounds && oneWay && complete.length >= 3 &&
    complete.every(w => w.end - w.start >= 2.96 && w.end - w.start < 5.04 && w.pixels >= 63.9 && w.pixels <= 156),
    complete.map(w => (w.end - w.start).toFixed(1) + ' 秒 / ' + w.pixels.toFixed(0) + ' px').join('、'));
  check('散步每一步都按新位置看向停着的鼠标', walks.length > 0 && tracked);
  const micro = gestures.filter(g => g.kind !== 'land');
  check('坐着和揣手时都有安静的小动作，并且不会连续重复', new Set(micro.map(g => g.kind)).size === 4 &&
    micro.some(g => g.pose === 'idle') && micro.some(g => g.pose === 'loaf') &&
    micro.every((g, i) => !i || (g.kind !== micro[i - 1].kind && g.time - micro[i - 1].time >= 7.99)));
  check('打字陪伴全程静音，气泡、萤火虫和粒子均未触发', noise.length === 0 && brain.overlayMode === 'off', noise.slice(0, 5).join(' '));
}

function interruptions(check: Check) {
  const isWalk = (d: ReturnType<typeof desktop>) => d.brain.state.activity === 'walk';
  const station = desktop();
  check('只用鼠标或间歇敲一个键都不会出门', !station.advance(240, 'mouse', () => !station.resting) &&
    !station.advance(130, 'sparse', () => !station.resting));
  station.advance(18, 'typing'); station.focus(station.other);
  check('切窗后从头判断持续打字', !station.advance(30, 'typing', () => !station.resting));
  const board = station.advance(28, 'typing', () => station.brain.state.activity === 'prepLeap');
  station.focus(station.win); station.advance(2, 'typing');
  check('起跳前切窗，留在任务栏并保留冷却', board && station.resting && !station.world.onLedge &&
    !station.advance(110, 'typing', () => !station.resting));

  const flight = desktop();
  const lifted = flight.advance(60, 'typing', () => flight.world.inFlight);
  flight.close(flight.win); flight.focus(flight.other); flight.advance(3, 'typing');
  check('半空中原窗口关闭，沿原抛物线安静地落回任务栏', lifted && !flight.world.onLedge && flight.world.onGround && flight.resting && !flight.noise.length);

  const perched = desktop();
  const began = perched.advance(65, 'typing', () => isWalk(perched));
  perched.advance(0.8, 'typing');
  const stoppedAt = perched.world.petScreenX;
  perched.focus(perched.other); perched.advance(10, 'typing');
  check('散步时切窗，就地停下，留在原窗沿', began && perched.world.onLedge && perched.resting && perched.world.petScreenX === stoppedAt);
  perched.focus(perched.win);
  const tooEarly = perched.advance(110, 'typing', () => isWalk(perched));
  const later = perched.advance(100, 'typing', () => isWalk(perched));
  perched.advance(1.5, 'mouse');
  check('切回原窗仍有间隔，改用鼠标会收步', !tooEarly && later && perched.resting && perched.world.onLedge);
  perched.close(perched.win); perched.advance(3, 'mouse');
  check('脚下窗口关闭时安静落地', perched.world.onGround && !perched.world.onLedge && perched.resting && !perched.noise.length);

  for (const flag of ['roam', 'perch'] as const) {
    const d = desktop(); d.brain.settings[flag] = false;
    const noTrip = !d.advance(90, 'typing', () => !d.resting);
    d.brain.settings[flag] = true;
    const active = d.advance(65, 'typing', () => isWalk(d));
    d.brain.settings[flag] = false; d.advance(1, 'typing');
    check(flag + ' 关闭时不会出门，中途关闭会停步', noTrip && active && d.resting && d.world.onLedge);
  }
  // 两扇窗的顶边完全重合。原先的碰撞检测会在掉落第一帧重新坐上替代窗口。
  for (const deliver of [true, false]) {
    const d = desktop();
    d.other.y = d.win.y;
    d.brain.perchNow();
    const boarded = d.advance(5, 'mouse', () => d.world.onLedge);
    d.focus(d.other);
    d.advance(0.2, 'mouse');
    const held = d.world.ledge?.hwnd === d.win.hwnd;
    d.noise.length = 0;
    d.close(d.win, deliver);
    let continuous = true, airborneFrames = 0, previousY = d.world.petScreenY, maxSlip = 0;
    d.advance(3, 'mouse', () => {
      const y = d.world.petScreenY;
      continuous &&= y >= previousY && d.world.ledge?.hwnd !== d.other.hwnd;
      if (d.brain.state.windowSlip !== null && y > previousY) {
        airborneFrames++;
        maxSlip = Math.max(maxSlip, d.brain.state.windowSlip);
      }
      previousY = y;
    });
    check(deliver ? '关闭窗沿时穿过同高的替代窗口，扑腾后落到任务栏' : '漏掉关闭通知也会重新确认、踩空并落稳',
      boarded && held && continuous && airborneFrames >= 8 && maxSlip > 0.8 && d.resting && !d.noise.length &&
      d.brain.state.windowSlip === null && d.world.onGround && !d.world.onLedge && d.world.petScreenY === d.world.area.y + d.world.area.h);
  }
  const far = desktop(); far.world.setPetX(50);
  const stayed = !far.advance(75, 'typing', () => !far.resting);
  far.win.maximized = true; far.focus(far.win); far.world.setPetX(610);
  check('远处或最大化的窗口留给原地陪伴', stayed && !far.advance(75, 'typing', () => !far.resting));
  const free = desktop(); free.advance(5, 'typing');
  check('停手 30 秒后恢复自由活动', free.advance(32, 'idle', () => !free.resting) && free.brain.userIdleSeconds >= 30 && !free.brain.working);
}

type Desk = ReturnType<typeof desktop>;

/** 在最终画布上测两个黑色瞳孔相对各自琥珀色眼框的位置，排除整张脸的位移。 */
function paintedEyes(d: Desk) {
  const canvas = document.createElement('canvas');
  canvas.width = STAGE_W;
  canvas.height = STAGE_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  d.renderer.draw(ctx);
  const head = d.renderer.anchors.head;
  const x0 = Math.round(head.x) - 45, y0 = Math.round(head.y) - 24;
  const { data } = ctx.getImageData(x0, y0, 90, 48);
  return [-1, 1].map(side => {
    const xStart = side < 0 ? 0 : 45, xEnd = side < 0 ? 45 : 90;
    let left = 90, right = 0, top = 48, bottom = 0, px = 0, py = 0, count = 0;
    for (let y = 0; y < 48; y++) for (let x = xStart; x < xEnd; x++) {
      const i = (y * 90 + x) * 4;
      const pupil = data[i] === 10 && data[i + 1] === 10 && data[i + 2] === 13;
      const amber = data[i] > 115 && data[i + 1] > 75 && data[i + 2] < 145 && data[i + 1] > data[i + 2] + 20 && data[i] - data[i + 1] < 75;
      if (data[i + 3] < 235 || (!pupil && !amber)) continue;
      left = Math.min(x, left); right = Math.max(x, right);
      top = Math.min(y, top); bottom = Math.max(y, bottom);
    }
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
      const i = (y * 90 + x) * 4;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (data[i + 3] < 235 || r >= 82 || g >= 82 || b >= 82 || b - r > 5 || Math.abs(r - g) > 5) continue;
      count++; px += x; py += y;
    }
    return { x: px / count - (left + right) / 2, y: py / count - (top + bottom) / 2, count };
  });
}

function workAttention(check: Check) {
  const d = desktop();
  const { brain, world, input, advance } = d;
  brain.settings.roam = false;
  brain.needs.energy = 5;
  const at = (p: Vec2) => {
    const target = brain.state.lookAt;
    return !!target && Math.hypot(target.x + world.x - p.x, target.y + world.y - p.y) < 0.01;
  };
  input.cursorKnown = false;
  advance(1, 'typing');
  check('尚无鼠标位置，坐定听键声', brain.state.lookAt === null && brain.state.expression === 'attentive');
  const caret = { hwnd: d.win.hwnd, x: 811, y: 535 };
  input.caret = caret;
  advance(1, 'typing');
  check('鼠标静止或尚未出现，眼神跟随编辑器插入点', at(caret));
  const first = desktop();
  first.brain.update(dt, { cursor: { x: 50, y: 150 }, cursorKnown: true, cursorIdle: 0, cursorSpeed: 0,
    userIdle: 0, keys: 1, caret, pointerDown: false, hover: null, enter: 0, back: 0, space: 0, text: '' });
  check('第一下键同时带来鼠标坐标，也优先看实际插入点', first.brain.state.lookAt?.x === first.world.toLocal(caret.x, caret.y).x);
  input.cursorKnown = true;
  const parked = { x: -2200, y: 280 };
  input.cursor = parked;
  advance(1, 'mouse');
  check('移动鼠标立即接手，也能看向左侧另一块屏幕', at(input.cursor));
  input.caret = { ...caret, x: 920 };
  advance(2, 'typing');
  check('重新打字后看向新的插入点', at(input.caret));
  d.focus(d.other);
  advance(0.5, 'typing');
  check('切窗时丢弃旧插入点', at(input.cursor));
  input.caret = null;
  let awake = true;
  advance(180, 'typing', () => { awake &&= d.resting && brain.state.expression === 'attentive' && at(parked); });
  const energyAfterTyping = brain.needs.energy;
  advance(90, 'mouse', () => { awake &&= d.resting && brain.state.expression === 'attentive' && at(parked); });
  check('低精力连续打字和用鼠标时，睁眼陪伴并靠揣手恢复精力', awake && energyAfterTyping > 12 && !d.noise.length,
    '精力 5 → ' + energyAfterTyping.toFixed(1) + ' → ' + brain.needs.energy.toFixed(1));
  let peak = 0;
  advance(3, 'idle', () => { peak = Math.max(peak, brain.state.workGaze ?? 0); });
  check('单纯停鼠标，不触发停笔抬眼', peak === 0);
  advance(7, 'typing');
  advance(2.2, 'idle', () => { peak = Math.max(peak, brain.state.workGaze ?? 0); });
  advance(0.35, 'typing');
  check('一句打完轻抬眼，继续打字即收回，两次抬眼有间隔', peak > 0.9 && brain.state.workGaze === 0 &&
    !advance(3, 'idle', () => (brain.state.workGaze ?? 0) > 0));

  for (const mode of ['typing', 'mouse'] as const) {
    const nap = desktop();
    nap.brain.needs.energy = 3;
    nap.brain.settings.roam = false;
    const asleep = nap.advance(180, 'idle', () => nap.brain.state.activity === 'sleep');
    nap.advance(2, 'idle'); nap.noise.length = 0;
    if (mode === 'mouse') {
      // 在远处上下挪鼠标（不是朝猫伸手）：算回来干活。朝猫伸手不会吵醒它，见 ?scenario=blanket。
      for (let i = 0; i < 24; i++) {
        nap.input.cursor = { x: 80, y: 800 - i * 3 };
        nap.advance(1 / 60, mode);
      }
      nap.input.cursor = undefined;
    } else nap.advance(0.4, mode);
    check('自然打盹后' + (mode === 'typing' ? '敲键' : '移动鼠标') + '会安静睁眼', asleep && nap.resting &&
      nap.brain.state.expression === 'attentive' && !!nap.brain.state.lookAt && !nap.noise.length);
  }
  d.brain.forceSleep();
  d.brain.needs.energy = 100;
  const stayedAsleep = !advance(40, 'typing', () => brain.state.activity !== 'sleep' || brain.state.lookAt !== null) &&
    !advance(40, 'mouse', () => brain.state.activity !== 'sleep');
  brain.wake(); advance(6.5, 'typing');
  check('主动哄睡后可以继续工作，点叫醒后重新跟随', stayedAsleep && d.resting && at(input.cursor));

  const gaze = desktop();
  gaze.brain.perchNow();
  const boarded = gaze.advance(6, 'mouse', () => gaze.world.onLedge);
  gaze.advance(1.3, 'mouse');
  function trace(dx: number, dy: number) {
    const head = gaze.renderer.anchors.head;
    gaze.input.cursor = { x: gaze.world.x + head.x + dx, y: gaze.world.y + head.y + dy };
    gaze.advance(0.55, 'mouse');
    // 采到一次自然眨眼时，取接下来睁开的那帧。
    let eyes = paintedEyes(gaze);
    for (let i = 0; i < 24 && eyes.some(e => e.count < 80); i++) { gaze.advance(dt, 'mouse'); eyes = paintedEyes(gaze); }
    return eyes;
  }
  const left = trace(-460, 0), right = trace(460, 0), up = trace(0, -450), down = trace(0, 450);
  check('画布上两只瞳孔都能独立向左、右、上、下跟随', boarded && left.every((e, i) => right[i].x - e.x > 4 && down[i].y - up[i].y > 3),
    '水平 ' + right.map((e,i) => (e.x - left[i].x).toFixed(1)).join('/') + ' px，垂直 ' + down.map((e,i) => (e.y - up[i].y).toFixed(1)).join('/') + ' px');
  const high = trace(1400, -1100), low = trace(1500, -220);
  check('同侧远处两点仍有不同的眼神方向', high.every((e,i) => low[i].y - e.y > 1));
}

function hibernation(check: Check) {
  // 1) 正在散步的猫在空闲满 1 小时后立刻静默休眠，不移动、不出声、不自醒、不掉心情/亲密、不串门、不响应窗口切换和 AI 通知
  const h = desktop();
  h.brain.settings.quiet = true;
  h.advance(40, 'idle', () => h.brain.state.activity === 'walk');
  h.brain.needs.fun = 60;
  h.brain.needs.affection = 55;
  h.brain.needs.energy = 90;
  h.setIdle(HIBERNATE_IDLE);
  h.audio.length = 0;
  h.bubbles.length = 0;
  h.advance(dt, 'idle');
  const sleepX = h.world.petScreenX;
  const enteredSleep = h.brain.hibernating && h.brain.state.activity === 'sleep';
  const funBefore = h.brain.needs.fun;
  const affectionBefore = h.brain.needs.affection;
  h.brain.agentReact({ kind: 'waiting', key: 'w1', client: 'claude', level: 1 });
  h.advance(300, 'idle');
  check('空闲满 1 小时进入静默休眠且零声音、零气泡、不移动、不自醒',
    enteredSleep &&
    h.brain.hibernating &&
    h.brain.state.activity === 'sleep' &&
    h.brain.needs.energy === 100 &&
    Math.abs(h.world.petScreenX - sleepX) < 0.001 &&
    h.audio.length === 0 &&
    h.bubbles.length === 0 &&
    !h.brain.canStartVisit() &&
    !h.brain.canStartHelperVisit() &&
    h.brain.needs.fun === funBefore &&
    h.brain.needs.affection === affectionBefore,
    `activity=${h.brain.state.activity}, energy=${h.brain.needs.energy}, audio=${h.audio.join(',')}, bubbles=${h.bubbles.length}`);
  check('休眠期间帧率降为极低档',
    frameRate(h.brain.state, false, HIBERNATE_IDLE) === AWAY.hibernate,
    `fps=${frameRate(h.brain.state, false, HIBERNATE_IDLE)}`);

  // 2) 站在窗沿上切走前台窗口也不跳下、不出声
  const perched = desktop();
  perched.brain.perchNow();
  const onLedge = perched.advance(6, 'mouse', () => perched.world.onLedge);
  perched.setIdle(HIBERNATE_IDLE);
  perched.audio.length = 0;
  perched.bubbles.length = 0;
  perched.advance(1, 'idle');
  perched.focus(perched.other);
  perched.advance(10, 'idle');
  check('窗沿休眠时忽略前台窗口切换并保持静默',
    onLedge && perched.world.onLedge && perched.brain.hibernating &&
    perched.brain.state.activity === 'sleep' &&
    perched.audio.length === 0 && perched.bubbles.length === 0);

  // 3) 盖着毛毯睡觉时进入休眠，呼噜声立刻静音
  const tucked = desktop();
  const inner = tucked.brain as unknown as {
    go: (a: string) => void;
    blanket: { cover: number; reach: number; color: number; tucked: boolean; away: number; still: number; slipping: boolean } | null;
  };
  inner.go('sleep');
  tucked.advance(0.5, 'idle');
  inner.blanket = { cover: 1, reach: 1, color: 0, tucked: true, away: 0, still: 0, slipping: false };
  tucked.advance(0.5, 'idle');
  const purredBefore = tucked.audio.some(a => a.startsWith('purr:'));
  tucked.audio.length = 0;
  tucked.setIdle(HIBERNATE_IDLE);
  tucked.advance(10, 'idle');
  check('盖毯睡觉进入休眠后呼噜声静音',
    purredBefore && tucked.brain.hibernating && !tucked.brain.state.purring && tucked.audio.length === 0,
    `purredBefore=${purredBefore}, purring=${tucked.brain.state.purring}, audio=${tucked.audio.join(',')}`);

  // 4) 用户恢复操作：quiet=true 安静醒来进入 loaf；quiet=false 醒来打哈欠；手动哄睡仍保持睡觉
  h.audio.length = 0;
  h.bubbles.length = 0;
  h.advance(0.4, 'typing');
  check('安静模式下恢复操作后静默醒来进入 loaf',
    !h.brain.hibernating && h.brain.state.activity === 'loaf' &&
    h.brain.state.expression === 'attentive' && h.audio.length === 0 && h.bubbles.length === 0,
    `activity=${h.brain.state.activity}, expr=${h.brain.state.expression}, audio=${h.audio.join(',')}`);

  const loud = desktop();
  loud.brain.settings.quiet = false;
  loud.setIdle(HIBERNATE_IDLE);
  loud.advance(5, 'idle');
  loud.advance(dt * 2, 'mouse');
  check('非安静模式下恢复操作后经打哈欠醒来',
    !loud.brain.hibernating && loud.brain.state.activity === 'yawn',
    `activity=${loud.brain.state.activity}`);

  const manual = desktop();
  manual.brain.forceSleep();
  manual.setIdle(HIBERNATE_IDLE);
  manual.audio.length = 0;
  manual.bubbles.length = 0;
  manual.advance(30, 'idle');
  const silentManual = manual.brain.hibernating && manual.audio.length === 0 && manual.bubbles.length === 0;
  manual.advance(2, 'typing');
  check('手动哄睡经历 1 小时休眠期间静音，恢复操作后继续睡觉',
    silentManual && !manual.brain.hibernating && manual.brain.state.activity === 'sleep',
    `silent=${silentManual}, activity=${manual.brain.state.activity}`);
}

export function checkWorkCompany(scenario: 'work-company' | 'work-edges' | 'work-gaze', check: Check) {
  // 固定种子可复现每一次姿态选择，时长和间距仍按真实路径逐帧测量。
  const random = Math.random;
  let seed = 14761;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  try {
    if (scenario === 'work-company') longSession(check);
    else if (scenario === 'work-gaze') { workAttention(check); hibernation(check); }
    else interruptions(check);
  }
  finally { Math.random = random; }
}
