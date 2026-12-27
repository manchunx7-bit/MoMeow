import type { Vec2 } from '../pets/types';
import { clamp, damp, TAU } from './math';
import { POP_AT, TRICKS } from './tricks';

/** 从坐稳后的一次主动逗弄开始计时，触点和动画共用同一个时刻。 */
export const PLAY_TIMING = {
  highFive: { hit: 0.34, end: 0.92 },
  rub: { hit: 0.54, end: 1.56 },
  pounce: { hit: 0.76, end: 1.36 },
  jump: { hit: 0.46, end: 1.05 },
  dizzy: { hit: 1.82, end: 2.62 },
  groove: { end: TRICKS.groove.seconds },
  knead: { end: TRICKS.knead.seconds },
  bubblegum: { end: TRICKS.bubblegum.seconds },
};

/** 光标目标相对于两脚中点，单位为舞台像素，向上为负。 */
export interface FollowGesture extends Vec2 {
  kind: keyof typeof PLAY_TIMING;
  time: number;
  side: 1 | -1;
  headroom: number;
  through: boolean;
  /** 双爪合拢时光标是否还在爪间。 */
  caught?: boolean;
  /** 吹泡泡时被光标碰到的时刻，保留当时的大小再炸开。 */
  poppedAt?: number;
}

export function isFollowTrick(k: FollowGesture['kind']): k is 'groove' | 'knead' | 'bubblegum' {
  return k === 'groove' || k === 'knead' || k === 'bubblegum';
}

interface FollowTarget extends Vec2 {
  headY: number;
  headroom: number;
  through: boolean;
  atMouth: boolean;
  hitBubble(x: number, y: number): boolean;
}

export const ORBIT_REACH = 300;

/** 一次绕圈使用固定的屏幕圆心。只计算鼠标的弧线，不把猫的追赶算进去。 */
export class CursorOrbit {
  private center?: Vec2;
  private start!: Vec2;
  private last!: Vec2;
  private elapsed = 0;
  private pause = 0;
  private length = 0;
  private angle = 0;
  private consumed = false;
  watching = false;

  reset() {
    this.center = undefined;
    this.elapsed = this.pause = this.length = this.angle = 0;
    this.consumed = this.watching = false;
  }

  private begin(cursor: Vec2, cx: number, cy: number) {
    this.reset();
    this.center = { x: cx, y: cy };
    this.start = this.last = cursor;
  }

  observe(dt: number, cursor: Vec2, cx: number, cy: number) {
    if (this.center && Math.hypot(cx - this.center.x, cy - this.center.y) > 60) this.reset();
    const x = cursor.x - (this.center?.x ?? cx), y = cursor.y - (this.center?.y ?? cy);
    const radius = Math.hypot(x, y);
    if (radius < 14 || radius > ORBIT_REACH || dt <= 0) return this.reset();
    if (!this.center) return this.begin(cursor, cx, cy);
    const step = Math.hypot(cursor.x - this.last.x, cursor.y - this.last.y);
    if (step < 1.5) {
      this.pause += dt;
      // 半圈之前一停手就让给上提、击掌等动作。绕起来以后容许短暂的停顿。
      const tolerance = Math.abs(this.angle) < Math.PI ? 0.09 : 0.22;
      if (this.pause > tolerance && this.length > 0) this.reset();
      return;
    }
    const dx = this.last.x - this.center.x, dy = this.last.y - this.center.y;
    // 叉积和点积保留方向，也能平滑经过 ±π。穿过圆心的折返不能算半圈。
    const delta = Math.atan2(dx * y - dy * x, dx * x + dy * y);
    if (Math.abs(delta) > 2.25) return this.begin(cursor, cx, cy);
    this.elapsed += dt + (this.length > 0 ? this.pause : 0);
    this.pause = 0;
    // 同向累计，折返时就从拐点重新计弧。来回扫过四爪不会越扫越像绕圈。
    if ((!this.consumed && this.elapsed > 2) || (this.angle * delta < 0 && Math.abs(delta) > 0.035)) {
      this.start = this.last;
      this.angle = this.length = 0;
      this.elapsed = dt;
      this.consumed = false;
    }
    this.angle += delta;
    this.length += step;
    this.last = cursor;
    const chord = Math.hypot(cursor.x - this.start.x, cursor.y - this.start.y);
    const swept = Math.abs(this.angle);
    // 先确认走的是弧线，再停下来盯着鼠标。竖直上提即使转角很大也仍可起跳。
    this.watching = swept > 0.68 && this.length > chord * 1.014 &&
      (this.consumed || swept > this.elapsed * 3.4);
  }

  takeTurn(): 1 | -1 | undefined {
    const swept = Math.abs(this.angle);
    // 偏心椭圆近端可以擦过鼻子，但整段不能只在一个很小的范围里打转。
    if (!this.watching || this.consumed || swept < 1.55 * TAU || this.length < 32 * swept) return;
    this.consumed = true;
    return this.angle > 0 ? 1 : -1;
  }
}

/** 只在猫停稳时观察手势。走路、拖动或切换屏幕时，猫自己的位移不计入手势。 */
export class FollowPlay {
  private origin?: Vec2;
  private invited = false;
  private still?: Vec2;
  private lastBubblePoint?: Vec2;
  private dwell = 0;
  private cooldown = 0;
  private low = 0;
  private rising = 0;
  private edge?: number;
  private lane?: 'groove' | 'pounce';
  private strokes = 0;
  private sweep = 0;
  private active?: FollowGesture;

  reset() {
    this.origin = this.still = this.lastBubblePoint = undefined;
    this.invited = false;
    this.active = undefined;
    this.edge = undefined;
    this.dwell = this.cooldown = this.rising = this.strokes = this.sweep = 0;
  }

  /** 记住每次折返前的最远点。跨过一段距离才算一次，和鼠标的采样率无关。 */
  private wiggle(dt: number, x: number, y: number) {
    this.sweep -= dt;
    const lane = y >= -58 && y <= 26 ? 'pounce' : y >= -141 && y <= -72 ? 'groove' : undefined;
    if (Math.abs(x) > 119 || !lane) {
      this.edge = undefined;
      return;
    }
    if (this.edge === undefined || this.lane !== lane || (this.strokes !== 0 && this.sweep <= 0)) {
      this.lane = lane;
      this.edge = x;
      this.strokes = 0;
    }
    const dx = x - this.edge;
    if (this.strokes * dx > 0) this.edge = x;
    else if (lane === 'pounce' ? Math.abs(dx) >= 40 : Math.abs(dx) >= 82 && x * this.edge < 0) {
      if (!this.strokes) this.sweep = lane === 'pounce' ? 1.15 : 1.4;
      this.strokes = Math.sign(dx) * (Math.abs(this.strokes) + 1);
      this.edge = x;
    }
    if (Math.abs(this.strokes) >= 3) return lane;
  }

  /** 只认主动移动。低采样率下两帧可能从泡泡的一侧直接跳到另一侧。 */
  private crossedBubble(point: FollowTarget, from: Vec2) {
    const last = this.lastBubblePoint ?? from;
    this.lastBubblePoint = point;
    const dx = point.x - last.x, dy = point.y - last.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.5) return false;
    const samples = Math.ceil(distance / 5);
    for (let i = 1; i <= samples; i++) {
      const u = i / samples;
      const x = last.x + dx * u, y = last.y + dy * u;
      if (Math.hypot(x - from.x, y - from.y) > 10 && point.hitBubble(x, y)) return true;
    }
    return false;
  }

  step(dt: number, point: FollowTarget, orbit: CursorOrbit): FollowGesture | undefined {
    const { x, y, headY, headroom, through, atMouth } = point;
    const start = (kind: FollowGesture['kind'], side: 1 | -1 = x < 0 ? -1 : 1) => {
      this.active = { kind, x, y, time: 0, side, headroom, through };
      return this.active;
    };
    const dir = orbit.takeTurn();
    if (dir && this.active?.kind !== 'dizzy') return start('dizzy', dir);
    const play = this.active;
    if (play) {
      play.time += dt * (play.kind === 'knead' || play.kind === 'groove' ? 1.25 : 1);
      const moved = Math.hypot(x - play.x, y - play.y);
      const withdrew = (play.kind === 'rub' && moved > 21) || (play.kind === 'highFive' && moved > 35);
      if (withdrew || play.time >= PLAY_TIMING[play.kind].end) {
        this.reset();
        this.cooldown = 0.28;
        this.origin = point;
        return;
      }
      if (play.kind === 'bubblegum' && play.time < POP_AT && this.crossedBubble(point, play)) {
        play.poppedAt = play.time;
        play.time = POP_AT;
      } else if (play.kind === 'pounce') {
        // 蓄力时还在瞄准，一旦起跳就扑向刚才的位置，允许玩家躲开。
        if (play.time < 0.46) {
          play.x = clamp(damp(play.x, x, 16, dt), -47, 47);
          play.y = clamp(damp(play.y, y, 16, dt), -38, -10);
        } else if (play.time >= PLAY_TIMING.pounce.hit && play.caught === undefined) {
          play.caught = Math.abs(x - play.x) < 26 && Math.abs(y - play.y) < 19;
        }
      } else if (play.kind === 'jump' && play.time < 0.2) {
        play.x = damp(play.x, clamp(x, -83, 83), 18, dt);
        play.y = damp(play.y, y, 18, dt);
      }
      return play;
    }

    this.origin ??= point;
    this.invited ||= Math.hypot(x - this.origin.x, y - this.origin.y) >= 14;
    if (this.cooldown > 0) {
      this.cooldown -= dt;
      return;
    }
    const wave = this.wiggle(dt, x, y);
    if (wave) return start(wave);
    this.rising -= dt;
    if (orbit.watching) {
      // 短弧可能只是一次斜向上提，等光标停下再判断，保留原来的起跳时限。
      this.dwell = 0;
      return;
    }

    // 从身边向上提，越过耳尖才蹦。直接把光标停在头顶不触发。
    if (Math.abs(x) <= 105 && y >= -127 && y <= 15) {
      this.low = y;
      this.rising = 0.48;
    }
    if (this.rising > 0 && Math.abs(x) <= 83 && y < -165 && this.low - y > 54) return start('jump');

    // 猫自己追上一个静止光标、或原地轻颤，都不算新邀请。
    if (!this.still || Math.hypot(x - this.still.x, y - this.still.y) > 5) {
      this.still = point;
      this.dwell = 0;
    }
    this.dwell += dt;
    if (!this.invited) return;
    const side = Math.abs(x);
    if (this.dwell >= 0.28 && side >= 32 && side <= 84 && y >= -63 && y <= -9) return start('highFive');
    if (this.dwell >= 0.46 && side >= 37 && side <= 77 && y < -63 && Math.abs(y - headY - 10) < 23) return start('rub');
    if (this.dwell >= 0.62 && atMouth) return start('bubblegum');
    if (this.dwell >= 0.68 && side <= 23 && y >= -34 && y <= -3) return start('knead');
    return;
  }
}
