import type { LedgePrankPhase, LedgePrankState, Vec2 } from '../pets/types';
import type { CupOverlayState, WinInfo } from '../platform/types';
import { clamp, easeInOut, lerp } from './math';
import type { World } from './world';

const BASE = 15; // 杯底相对旋转中心的距离，与 overlay 中的陶杯原画对应。
const SEAT = 82;
const seconds = { appear: 0.44, stare: 0.95, push1: 1.05, pause: 0.55, push2: 0.85, push3: 0.38, shatter: 2.1 };
type Phase = Exclude<LedgePrankPhase, 'peek'> | 'fall' | 'shatter';
type Push = 'push1' | 'push2' | 'push3';
const pushes = {
  push1: { from: -26, to: -6, tilt: 0.06, depth: 3, next: 'pause' },
  push2: { from: -6, to: 3, tilt: 0.32, depth: 8, next: 'push3' },
  push3: { from: 3, to: 18, tilt: 0.84, depth: 14, next: 'fall' },
} as const;
const isPush = (phase: Phase): phase is Push => phase === 'push1' || phase === 'push2' || phase === 'push3';
const ramp = (t: number, from: number, to: number) => easeInOut(clamp((t - from) / (to - from), 0, 1));

/** The cup and paw share one clock. Only the middle of each stroke carries the cup. */
export function cupStroke(t: number, final: boolean) {
  const release = final ? 1 : 1 - ramp(t, 0.77, 1);
  return {
    lift: ramp(t, 0, 0.23) * release,
    reach: ramp(t, 0.12, 0.40) * release,
    slide: ramp(t, 0.40, final ? 1 : 0.77),
  };
}

/** While supported, all distances are relative to the moving ledge. After release the cup is in screen space. */
export class LedgeCup {
  private phase: Phase = 'appear';
  private time = 0;
  private offset = -26;
  private depth = 0;
  private rot = 0;
  private x = 0;
  private y = 0;
  private vy = 0;
  private floor = 0;
  private walkFacing: 1 | -1;
  private walkVel = 0;
  private resumeStroke: { phase: Phase; time: number } | null = null;
  moveSpeed = 0;

  private constructor(readonly hwnd: number, readonly side: 1 | -1, private frontFraction: number | null) {
    this.walkFacing = side;
  }

  static place(world: World, facing: 1 | -1): LedgeCup | null {
    const ledge = world.ledge;
    if (!ledge || !world.onLedge || !world.perchIsForeground || world.fg?.hwnd !== ledge.hwnd) return null;
    const [lo, hi] = world.localWalkSpan;
    const px = world.petScreenX;
    const area = world.area;
    if (hi - lo < 100 || px < lo - 10 || px > hi + 10) return null;
    const sides: (1 | -1)[] = px < ledge.x + ledge.w / 2 ? [1, -1] : [-1, 1];
    // Pick a nearby corner with space for the falling cup and its fragments. On a wide or
    // clipped window, push over the front lip beside the cat instead of hiking off screen.
    for (const side of sides) {
      const edge = side > 0 ? ledge.x + ledge.w : ledge.x;
      const seat = edge - side * SEAT;
      const room = side > 0 ? area.x + area.w - edge : edge - area.x;
      if (room < 75 || seat < lo || seat > hi || Math.abs(seat - px) > 340) continue;
      const cup = new LedgeCup(ledge.hwnd, side, null);
      cup.sync(ledge);
      return cup;
    }
    const room = (side: number) => side > 0 ? hi - px : px - lo;
    const side = room(facing) >= 125 ? facing : room(1) >= room(-1) ? 1 : -1;
    const edge = clamp(px + side * 130, lo, hi);
    const seat = edge - side * SEAT;
    if (seat < lo || seat > hi) return null;
    const cup = new LedgeCup(ledge.hwnd, side, (edge - ledge.x) / ledge.w);
    cup.sync(ledge);
    return cup;
  }

  private lip(ledge: WinInfo) {
    return ledge.x + ledge.w * (this.frontFraction ?? (this.side > 0 ? 1 : 0));
  }

  private sync(ledge: WinInfo) {
    this.x = this.lip(ledge) + this.side * this.offset;
    this.y = ledge.y - BASE + (this.frontFraction === null ? 0 : this.depth);
  }

  private enter(phase: Phase) { this.phase = phase; this.time = 0; }

  get facing(): 1 | -1 {
    return this.phase === 'walk' ? this.walkFacing : this.side;
  }

  get detached(): boolean {
    return this.phase === 'fall' || this.phase === 'shatter';
  }

  get overlay(): CupOverlayState {
    const phase = this.phase;
    return {
      x: this.x, y: this.y, rot: this.rot, side: this.side,
      phase: phase === 'appear' || phase === 'fall' || phase === 'shatter' ? phase : 'slide',
      progress: phase === 'appear' || phase === 'shatter' ? clamp(this.time / seconds[phase], 0, 1) : 1,
    };
  }

  pose(world: World): LedgePrankState {
    const phase = this.phase;
    const lookingDown = phase === 'fall' || phase === 'shatter';
    return {
      phase: lookingDown ? 'peek' : phase,
      progress: phase in seconds ? clamp(this.time / seconds[phase as keyof typeof seconds], 0, 1) : 0,
      paw: this.side,
      tip: isPush(phase) ? world.toLocal(this.x - this.side * 15, this.y) : null,
      peek: phase === 'shatter'
        ? 1 - ramp(this.time, seconds.shatter - 0.25, seconds.shatter)
        : lookingDown ? ramp(this.time, 0, 0.26) : 0,
    };
  }

  lookAt(world: World, cursor: Vec2 | null): Vec2 {
    if (this.phase === 'appear' || this.phase === 'walk' || this.phase === 'fall')
      return world.toLocal(this.x, this.y);
    if (this.phase === 'shatter') {
      if (this.time < 1.15) return world.toLocal(this.x, this.floor);
      return cursor ?? world.toLocal(world.petScreenX, world.supportY - 120);
    }
    return cursor ?? world.toLocal(world.petScreenX, world.supportY - 120);
  }

  /** A size change changes the units of the virtual desktop, even mid-flight. */
  rescale(ratio: number) {
    this.x *= ratio;
    this.y *= ratio;
    this.floor *= ratio;
    this.vy *= ratio;
  }

  /** cruise: walking pace toward the cup (logical px/s), normally a little brisker than a stroll. */
  step(dt: number, world: World, ledge: WinInfo, cruise = 75): 'contact' | 'break' | 'done' | 'cancel' | undefined {
    this.moveSpeed = 0;
    const previous = this.time;
    this.time += dt;
    const phase = this.phase;
    if (phase === 'shatter') return this.time >= seconds.shatter ? 'done' : undefined;
    if (phase === 'fall') {
      this.x += this.side * 54 * Math.exp(-this.time * 1.7) * dt;
      this.vy += 1650 * dt;
      this.y += this.vy * dt;
      this.rot += this.side * 4.7 * dt;
      if (this.y + BASE * 0.4 >= this.floor && this.vy >= 0) {
        this.y = this.floor - 3;
        this.enter('shatter');
        return 'break';
      }
      return;
    }
    const seat = this.lip(ledge) - this.side * SEAT;
    const [lo, hi] = world.localWalkSpan;
    if (seat < lo - 1 || seat > hi + 1) return 'cancel';
    this.sync(ledge);
    if (phase !== 'appear' && phase !== 'walk' && Math.abs(seat - world.petScreenX) > 12) {
      // A resize can move the cup beyond the paw. Hold it at the last contact point while the cat walks over.
      this.resumeStroke = { phase, time: previous };
      this.walkFacing = seat >= world.petScreenX ? 1 : -1;
      this.enter('walk');
      return;
    }
    if (phase === 'walk') {
      // Start from a standstill, cruise at the cat's own pace and slow down for the last few steps,
      // so the stride reads as a deliberate walk instead of a glide that starts and stops in one frame.
      const dx = seat - world.petScreenX;
      if (Math.abs(dx) > 2) this.walkFacing = dx >= 0 ? 1 : -1;
      const want = Math.sign(dx) * Math.min(cruise, 16 + Math.abs(dx) * 1.8);
      const dv = want - this.walkVel;
      this.walkVel += Math.sign(dv) * Math.min(Math.abs(dv), 240 * dt);
      const moved = world.moveX(clamp(this.walkVel * dt, -Math.abs(dx), Math.abs(dx)));
      this.moveSpeed = moved / Math.max(dt, 0.001);
      if (Math.abs(seat - world.petScreenX) <= 2) {
        this.walkVel = 0;
        this.enter(this.resumeStroke?.phase ?? 'stare');
        this.time = this.resumeStroke?.time ?? 0;
        this.resumeStroke = null;
      } else if (this.time > 12) return 'cancel';
      return;
    }
    if (phase !== 'appear' && Math.abs(seat - world.petScreenX) > 1) {
      // The window moved under a seated cat: shuffle back beside the cup.
      const dx = seat - world.petScreenX;
      const moved = world.moveX(clamp(dx, -104 * dt, 104 * dt));
      this.moveSpeed = moved / Math.max(dt, 0.001);
    }
    if (isPush(phase)) {
      const beat = pushes[phase];
      const t = clamp(this.time / seconds[phase], 0, 1);
      const slide = cupStroke(t, phase === 'push3').slide;
      this.offset = lerp(beat.from, beat.to, slide);
      this.rot = this.side * (lerp(phase === 'push1' ? 0 : phase === 'push2' ? pushes.push1.tilt : pushes.push2.tilt, beat.tilt, slide)
        + 0.10 * Math.sin(Math.PI * slide));
      this.depth = lerp(phase === 'push1' ? 0 : phase === 'push2' ? pushes.push1.depth : pushes.push2.depth, beat.depth, slide);
      this.sync(ledge);
      if (t >= 1) {
        if (phase === 'push3') {
          this.vy = -32;
          this.floor = world.taskbarYAt(this.x, ledge.y);
        }
        this.enter(beat.next);
      }
      return previous < seconds[phase] * 0.4 && this.time >= seconds[phase] * 0.4 ? 'contact' : undefined;
    }
    if (phase === 'pause') {
      this.rot = this.side * (pushes.push1.tilt + 0.14 * Math.sin(this.time * 24) * (1 - clamp(this.time / seconds.pause, 0, 1)) ** 2);
    }
    if (this.time >= seconds[phase]) this.enter(phase === 'appear' ? 'walk' : phase === 'stare' ? 'push1' : 'push2');
  }
}
