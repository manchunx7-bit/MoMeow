import type { FishingPhase, FishingPrize, FishingState, TreasureId, Vec2 } from '../pets/types';
import { clamp, easeInOut, lerp, rand } from './math';
import { GROUND_Y, PET_X } from './stage';
import type { World } from './world';

/**
 * 窗沿钓鱼：猫走到窗口上沿的角上，圆滚滚地坐稳，微侧身朝外，
 * 用两只小前爪稳稳捧住鱼竿伸出窗外，尾巴在身后自然卷起轻摇——像坐在码头边钓鱼。
 *
 * 鱼竿、鱼线、浮漂和钓上来的东西全部画在猫自己的透明窗口里，和爪子在同一帧完成，
 * 竿尖与线头永远对得上。这里只管节奏和事件，几何都用舞台坐标；猫坐着不动时，
 * 舞台坐标不随窗口移动而变。
 */
export const FISHING = {
  /** 坐下时身体中心离窗口角多远：正好是窗沿上能走到的最远处，身体外缘贴着窗角。 */
  seatInset: 35,
  /** 浮漂离猫身体中心的水平距离（朝窗外），在竿尖正下方，落在窗口外侧的水面上。 */
  floatDX: 106,
  /** 水面在窗沿下方多深。 */
  waterDY: 70,
  /** 小鱼干从头顶甩过去，落在身后的窗沿上；转身吃的时候正好是「吃」动作里小鱼干的位置。 */
  landDX: 38,
  /** 虫子落在窗角前侧、靠近猫外侧前爪的窗沿上（离身体中心多远、比窗沿高多少）。 */
  lapDX: 32,
  lapDY: 0,
  /** 虫子被拨回窗外水里的位置。 */
  splashDX: 120,
  /** 窗口角外面至少要留的空地，浮漂和溅起的水花都得在屏幕上。 */
  room: 150,
} as const;

export const FISHING_SECONDS = {
  ready: 0.95, windup: 0.42, cast: 0.8, bite: 0.5, yank: 0.45, fly: 0.85,
  inspect: 1.3, toss: 0.9, stare: 1.5, reel: 0.6, getup: 0.55,
} as const satisfies Record<Exclude<FishingPhase, 'wait' | 'walk'>, number>;

/** 竿子甩出去、浮漂离开竿尖的时刻（抛竿阶段的进度）。 */
export const CAST_RELEASE = 0.3;
/** 拍虫子时爪子碰到它的时刻（甩虫阶段的进度）。 */
export const TOSS_CONTACT = 0.26;
/** 掏竿阶段：先坐下把腿垂下去，再把竿子伸出来。 */
export const SETTLE_END = 0.5;

const ramp = (t: number, from: number, to: number) => easeInOut(clamp((t - from) / (to - from), 0, 1));

export const TREASURE_PRIZES: readonly TreasureId[] = ['wetSlipper', 'driftBottle', 'glowStar', 'octopus', 'otherCatTail'];

export function isTreasurePrize(prize: FishingPrize): prize is TreasureId {
  return TREASURE_PRIZES.includes(prize as TreasureId);
}

function rollPrize(): FishingPrize {
  const roll = Math.random();
  if (roll < 0.68) return 'fish';
  if (roll < 0.88) return 'bug';
  // 彩蛋合计约 3%，保留偶遇感，也让图鉴有机会慢慢集齐。
  if (roll < 0.888) return 'wetSlipper';
  if (roll < 0.895) return 'driftBottle';
  if (roll < 0.902) return 'glowStar';
  if (roll < 0.907) return 'octopus';
  if (roll < 0.91) return 'otherCatTail';
  return 'none';
}

export type FishingEvent =
  | 'seated' | 'cast' | 'plop' | 'nibble' | 'bite' | 'yank' | 'unhook' | 'land' | 'sniff' | 'swat' | 'splash' | 'done';

export class FishingTrip {
  private phase: FishingPhase = 'walk';
  private time = 0;
  private wait = rand(3.6, 6.6);
  private nibbles: number[] = [];
  private poked = false;
  private cancelled = false;
  /** AI 陪写代码：任务没干完之前不咬钩 */
  private held = false;
  private walkVel = 0;
  private walkFacing: 1 | -1;
  moveSpeed = 0;

  private constructor(readonly hwnd: number, readonly side: 1 | -1, private prize: FishingPrize) {
    this.walkFacing = side;
    // 等鱼期间穿插 0~2 次试探性的轻啄，最后一次离真正咬钩至少 0.9 秒。
    const count = Math.random() < 0.25 ? 0 : Math.random() < 0.6 ? 1 : 2;
    for (let i = 0; i < count; i++) this.nibbles.push(rand(1.1, this.wait - 0.9));
    this.nibbles.sort((a, b) => a - b);
  }

  /** 挑一个窗口角：外面有空地、走得过去，优先离猫近的那个。 */
  static start(world: World, prize?: FishingPrize): FishingTrip | null {
    const ledge = world.ledge;
    if (!ledge || !world.onLedge || !world.perchIsForeground || world.fg?.hwnd !== ledge.hwnd) return null;
    const px = world.petScreenX;
    const sides: (1 | -1)[] = px > ledge.x + ledge.w / 2 ? [1, -1] : [-1, 1];
    const side = sides.find((d) => FishingTrip.fits(world, d));
    if (!side) return null;
    return new FishingTrip(ledge.hwnd, side, prize ?? rollPrize());
  }

  private static seatOf(world: World, side: 1 | -1): number | null {
    const ledge = world.ledge;
    if (!ledge) return null;
    const corner = side > 0 ? ledge.x + ledge.w : ledge.x;
    return corner - side * FISHING.seatInset;
  }

  private static fits(world: World, side: 1 | -1) {
    const ledge = world.ledge;
    const seat = FishingTrip.seatOf(world, side);
    if (!ledge || seat === null) return false;
    const [lo, hi] = world.localWalkSpan;
    const area = world.area;
    const far = seat + side * FISHING.room;
    return seat >= lo - 1 && seat <= hi + 1 && Math.abs(seat - world.petScreenX) < 460 &&
      far > area.x + 4 && far < area.x + area.w - 4 && ledge.y + FISHING.waterDY + 30 < area.y + area.h;
  }

  get current(): FishingPhase {
    return this.phase;
  }

  get facing(): 1 | -1 {
    if (this.phase === 'walk') return this.walkFacing;
    return this.side;
  }

  /** 浮漂在水面上的位置（舞台坐标）。 */
  get float(): Vec2 {
    return { x: PET_X + this.side * FISHING.floatDX, y: GROUND_Y + FISHING.waterDY };
  }

  /** 光标或点击是否落在浮漂上，只在它浮在水面时可以点。 */
  hitFloat(p: Vec2): boolean {
    if (this.phase !== 'wait') return false;
    const f = this.float;
    return Math.abs(p.x - f.x) < 11 && p.y > f.y - 13 && p.y < f.y + 7;
  }

  /** 你扮成鱼拽了一下浮漂：猫以为咬钩，猛地扬竿，结果是空钩。 */
  poke(): boolean {
    if (this.phase !== 'wait') return false;
    this.poked = true;
    this.held = false;
    this.prize = 'none';
    // 直接进入咬钩的后半段：浮漂已经被拽下去，猫 0.2 秒后反应过来。
    this.enter('bite');
    this.time = FISHING_SECONDS.bite - 0.2;
    return true;
  }

  /** AI 陪写代码：先别咬钩，等外面的任务干完再说。 */
  hold() {
    if (this.cancelled || !['walk', 'ready', 'windup', 'cast', 'wait'].includes(this.phase)) return false;
    this.held = true;
    return true;
  }

  get holding() {
    return this.held && !this.cancelled;
  }

  /** 外面的任务干完了：钓上来的东西由它定，片刻后咬钩。 */
  release(prize: FishingPrize): boolean {
    if (!this.holding) return false;
    this.held = false;
    this.prize = prize;
    this.wait = this.phase === 'wait' ? Math.min(this.wait, this.time + rand(0.6, 1.3)) : Math.min(this.wait, 1.2);
    return true;
  }

  /** 不能再钓了：把浮漂收回来、竿子收起来、腿收上来再结束，不会凭空消失。 */
  cancel() {
    if (this.cancelled) return;
    this.cancelled = true;
    // 钓上来的东西已经离开水面，就让它照常演完。
    if (this.phase === 'fly' || this.phase === 'inspect' || this.phase === 'toss' || this.phase === 'stare' ||
        this.phase === 'reel' || this.phase === 'getup') return;
    this.prize = 'none';
    if (this.phase === 'walk') { this.enter('getup'); this.time = FISHING_SECONDS.getup; return; }
    this.enter('reel');
  }

  get wasPoked() {
    return this.poked;
  }

  get wasCancelled() {
    return this.cancelled;
  }

  private enter(phase: FishingPhase) {
    this.phase = phase;
    this.time = 0;
  }

  /** 浮漂下沉量：试探性轻啄只沉一点，真咬钩会整个被拽进水里。 */
  private dip() {
    if (this.phase === 'bite') return ramp(this.time, 0, 0.14);
    if (this.phase !== 'wait') return 0;
    let d = 0;
    for (const n of this.nibbles) {
      const u = (this.time - n) / 0.34;
      if (u > 0 && u < 1) d = Math.max(d, 0.38 * Math.sin(Math.PI * u));
    }
    return d;
  }

  get state(): FishingState {
    const phase = this.phase;
    const total = phase === 'wait' ? this.wait : phase === 'walk' ? 1 : FISHING_SECONDS[phase];
    return {
      phase,
      time: this.time,
      progress: phase === 'walk' ? 0 : clamp(this.time / total, 0, 1),
      side: this.side,
      prize: this.prize,
      poked: this.poked,
      dip: this.dip(),
      float: this.float,
      land: this.prize === 'bug'
        ? { x: PET_X + this.side * FISHING.lapDX, y: GROUND_Y - FISHING.lapDY }
        : this.prize === 'fish'
          ? { x: PET_X + this.side * 14, y: GROUND_Y - 50 }
          : { x: PET_X + this.side * 26, y: GROUND_Y - 42 },
      splash: { x: PET_X + this.side * FISHING.splashDX, y: GROUND_Y + FISHING.waterDY },
    };
  }

  /** 猫在看哪里（舞台坐标）。 */
  lookAt(cursor: Vec2 | null): Vec2 {
    const f = this.float;
    const lap = { x: PET_X + this.side * FISHING.lapDX, y: GROUND_Y - FISHING.lapDY };
    switch (this.phase) {
      case 'walk':
        return { x: PET_X + this.walkFacing * 120, y: GROUND_Y - 40 };
      case 'ready':
      case 'windup':
        return { x: f.x, y: GROUND_Y - 10 };
      case 'fly': {
        const e = easeInOut(clamp(this.time / FISHING_SECONDS.fly, 0, 1));
        // 虫子或彩蛋渔获落到腿上：低头看着它落下来。
        if (this.prize !== 'fish') {
          const target = this.prize === 'bug' ? lap : { x: PET_X + this.side * 26, y: GROUND_Y - 42 };
          return { x: lerp(f.x, target.x, e), y: lerp(GROUND_Y - 40, target.y, e) };
        }
        // 小鱼干：目光追着它迎面飞进嘴里。
        return { x: lerp(f.x - this.side * 10, PET_X + this.side * 14, e), y: lerp(GROUND_Y - 40, GROUND_Y - 52, e) - 85 * Math.sin(Math.PI * e) };
      }
      case 'inspect':
        return lap;
      case 'toss':
        return this.time < 0.35 ? lap : { x: PET_X + this.side * FISHING.splashDX, y: f.y };
      case 'stare':
        // 先盯着空钩发愣；如果是被你捉弄的，转头瞪你。
        return this.time > 0.7 && this.poked && cursor ? cursor : { x: f.x, y: GROUND_Y - 30 };
      case 'getup':
        return this.prize === 'fish' && !this.cancelled
          ? { x: PET_X + this.side * 45, y: GROUND_Y - 42 }
          : this.prize === 'none'
            ? { x: f.x, y: GROUND_Y - 30 }
            : { x: PET_X + this.side * 26, y: GROUND_Y - 42 };
      default:
        return f;
    }
  }

  /** 推进时间，返回这一帧发生的事件。 */
  step(dt: number, world: World): FishingEvent | undefined {
    this.moveSpeed = 0;
    const before = this.time;
    this.time += dt;
    const crossed = (at: number) => before < at && this.time >= at;
    const phase = this.phase;
    const seat = FishingTrip.seatOf(world, this.side);
    // 窗口变了、坐不住了：收竿、收腿。
    if (!this.cancelled && phase !== 'getup' && (seat === null || !FishingTrip.fits(world, this.side) ||
        (phase !== 'walk' && Math.abs(seat - world.petScreenX) > 3))) {
      this.cancel();
      return undefined;
    }
    switch (phase) {
      case 'walk': {
        if (seat === null) return undefined;
        // 从静止起步，按猫自己的步速走，最后几步放慢，像推水杯时一样自然。
        const dx = seat - world.petScreenX;
        if (Math.abs(dx) > 2) this.walkFacing = dx >= 0 ? 1 : -1;
        const want = Math.sign(dx) * Math.min(70, 16 + Math.abs(dx) * 1.8);
        const dv = want - this.walkVel;
        this.walkVel += Math.sign(dv) * Math.min(Math.abs(dv), 240 * dt);
        const moved = world.moveX(clamp(this.walkVel * dt, -Math.abs(dx), Math.abs(dx)));
        this.moveSpeed = moved / Math.max(dt, 0.001);
        if (Math.abs(seat - world.petScreenX) <= 2) {
          this.walkVel = 0;
          this.moveSpeed = 0;
          this.enter('ready');
          return 'seated';
        }
        if (this.time > 9) this.cancel();
        return undefined;
      }
      case 'ready':
        if (this.time >= FISHING_SECONDS.ready) this.enter('windup');
        return undefined;
      case 'windup':
        if (this.time >= FISHING_SECONDS.windup) this.enter('cast');
        return undefined;
      case 'cast':
        if (crossed(FISHING_SECONDS.cast * CAST_RELEASE)) return 'cast';
        if (this.time >= FISHING_SECONDS.cast) {
          this.enter('wait');
          return 'plop';
        }
        return undefined;
      case 'wait':
        if (this.nibbles.some((n) => crossed(n))) return 'nibble';
        if (this.time >= this.wait && this.held) {
          // AI 还没干完：浮漂隔一阵轻轻点一下，接着等。
          this.wait = this.time + rand(9, 16);
          this.nibbles = this.nibbles.filter((n) => n > this.time);
          this.nibbles.push(this.time + rand(2.5, 7));
          return undefined;
        }
        if (this.time >= this.wait) {
          this.enter('bite');
          return 'bite';
        }
        return undefined;
      case 'bite':
        if (this.time >= FISHING_SECONDS.bite) {
          this.enter('yank');
          return 'yank';
        }
        return undefined;
      case 'yank':
        if (this.time >= FISHING_SECONDS.yank) {
          this.enter(this.prize === 'none' ? 'stare' : 'fly');
          return this.prize === 'none' ? undefined : 'unhook';
        }
        return undefined;
      case 'fly':
        if (this.time >= FISHING_SECONDS.fly) {
          this.enter(this.prize === 'bug' || isTreasurePrize(this.prize) ? 'inspect' : 'getup');
          return 'land';
        }
        return undefined;
      case 'inspect':
        if (crossed(0.35)) return 'sniff';
        if (this.time >= FISHING_SECONDS.inspect) this.enter(isTreasurePrize(this.prize) ? 'getup' : 'toss');
        return undefined;
      case 'toss':
        if (crossed(FISHING_SECONDS.toss * TOSS_CONTACT)) return 'swat';
        if (crossed(FISHING_SECONDS.toss * 0.9)) return 'splash';
        if (this.time >= FISHING_SECONDS.toss) this.enter('getup');
        return undefined;
      case 'stare':
        if (this.time >= FISHING_SECONDS.stare) this.enter('reel');
        return undefined;
      case 'reel':
        if (this.time >= FISHING_SECONDS.reel) this.enter('getup');
        return undefined;
      case 'getup':
        return this.time >= FISHING_SECONDS.getup ? 'done' : undefined;
    }
  }
}
