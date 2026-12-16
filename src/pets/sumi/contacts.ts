import { clamp, lerp } from '../../core/math';
import type { Vec2 } from '../types';

interface Sole extends Vec2 { angle: number }
export interface FootGoal {
  seat: Vec2;
  stride: Sole;
  place: Vec2;
  socketX: number;
  hold?: boolean; // Keep the existing mark while another paw reaches.
  swing: number; // -1 while bearing weight, otherwise 0..1 from toe-off to touchdown
}
type Flight = { kind: 'stride'; start: number; offset: Sole }
  | { kind: 'place'; t: number; duration: number; lift: number; from: Sole; to: Vec2 };
interface Track extends Sole { flight?: Flight }

function ease(t: number) {
  t = clamp(t, 0, 1);
  return t * t * t * (10 + t * (6 * t - 15));
}

/** A sole stays on its mark on the support surface until its own toe-off.
 * Goals are projected into screen axes before locking, including the turn from sitting to walking. */
export class WalkContacts {
  private origin = 0;
  private feet: Track[] = [];
  get active() { return this.feet.length > 0; }
  /** 四只脚都踩在地上，没有正在迈的步子 */
  get grounded() { return this.feet.every(f => !f.flight); }
  clear() { this.feet = []; this.origin = 0; }

  update(dt: number, dx: number, goals: FootGoal[], mode: 'cruise' | 'pivot' | 'gather', tolerance: number, joinStride = false) {
    const cruising = mode === 'cruise', pivoting = mode === 'pivot';
    if (!this.active) {
      this.feet = goals.map(g => {
        if (!joinStride) return { ...g.seat, angle: 0 };
        const foot: Track = { ...g.stride, x: g.stride.x + dx };
        if (g.swing >= 0) foot.flight = { kind: 'stride', start: 0, offset: { x: 0, y: 0, angle: 0 } };
        return foot;
      });
    }
    this.origin += dx;
    const mark = (p: Vec2) => ({ x: this.origin + p.x, y: p.y });
    const place = (i: number, catchUp = false) => {
      const f = this.feet[i], to = mark(goals[i].place);
      const distance = Math.abs(to.x - f.x);
      const alreadyLifted = Math.max(0, to.y - f.y);
      // 原地掉头时先收拢一对对角爪，另一对才来得及在正面之前离地。
      const duration = pivoting && Math.abs(dx) < 3 * dt ? clamp(0.114 + distance * 0.00065, 0.12, 0.16)
        : catchUp || pivoting ? clamp(0.16 + distance * 0.0008, 0.16, 0.23) : clamp(0.17 + distance * 0.0016, 0.17, 0.31);
      f.flight = { kind: 'place', t: 0, duration,
        lift: Math.max(0, clamp(distance * 0.21, 2.5, 13) - alreadyLifted), from: { x: f.x, y: f.y, angle: f.angle }, to };
    };

    // Finish existing steps before offering a grounded paw a new one.
    this.feet.forEach((f, i) => {
      if (f.flight?.kind !== 'stride') return;
      if (!cruising) { place(i); return; } // Enough momentum to set down even when the body stops completely.
      if (goals[i].swing < 0) {
        Object.assign(f, mark(goals[i].stride), { angle: 0, flight: undefined });
      }
    });
    let inAir = this.feet.filter(f => f.flight).length;
    if (cruising) {
      // A print left over from a pivot may miss its normal toe-off. Take a short
      // recovery step before that print can stretch the leg past its usual stride.
      const trailing = goals.map((g, i) => {
        const x = this.feet[i].x - this.origin;
        return g.swing < 0 && Math.abs(x - g.stride.x) > 17 ? Math.abs(x - g.socketX) : 0;
      });
      for (const i of [0, 1, 2, 3].sort((a, b) => trailing[b] - trailing[a])) {
        if (inAir >= 2) break;
        if (!this.feet[i].flight && trailing[i] > 27) { place(i, true); inAir++; }
      }
      goals.forEach((g, i) => {
        const f = this.feet[i];
        if (inAir >= 2 || f.flight || g.swing < 0 || g.swing > 0.7) return;
        const target = mark(g.stride);
        f.flight = { kind: 'stride', start: g.swing,
          offset: { x: f.x - target.x, y: f.y - target.y, angle: f.angle - g.stride.angle } };
        inAir++;
      });
    } else if (!inAir || (pivoting && inAir < 2)) {
      // For a pivot or a last gathering step the other diagonal supports the torso throughout.
      const errors = goals.map((g, i) => g.hold || this.feet[i].flight ? 0 : Math.hypot(this.origin + g.place.x - this.feet[i].x, g.place.y - this.feet[i].y));
      const furthest = errors.indexOf(Math.max(...errors));
      for (const i of [furthest, 3 - furthest]) {
        if (errors[i] > tolerance && inAir < 2) { place(i); inAir++; }
      }
    }

    return this.feet.map((f, i) => {
      const g = goals[i], step = f.flight;
      if (step?.kind === 'stride') {
        const blend = 1 - ease((g.swing - step.start) / (1 - step.start));
        f.x = this.origin + g.stride.x + blend * step.offset.x;
        f.y = g.stride.y + blend * step.offset.y;
        f.angle = g.stride.angle + blend * step.offset.angle;
      } else if (step?.kind === 'place') {
        const prev = step.t;
        step.t = Math.min(1, step.t + dt / step.duration);
        if (prev < 0.65) {
          // The intended landing mark can switch sides in one tick when a pivot
          // becomes a stride. Steer the airborne paw, then commit to touchdown.
          const target = mark(g.place);
          const dx = target.x - step.to.x, dy = target.y - step.to.y;
          const distance = Math.hypot(dx, dy);
          const follow = distance > 0 ? Math.min(1, 210 * dt / distance) : 0;
          step.to.x += dx * follow;
          step.to.y += dy * follow;
        }
        const t = step.t, w = ease(t), lift = Math.sin(Math.PI * t) ** 2;
        f.x = lerp(step.from.x, step.to.x, ease((t - 0.08) / 0.84));
        f.y = lerp(step.from.y, step.to.y, w) - step.lift * lift;
        f.angle = step.from.angle * (1 - w) + 0.033 * step.lift * lift;
        if (t === 1) f.flight = undefined;
      }
      return { x: f.x - this.origin, y: f.y, angle: f.angle, planted: !f.flight };
    });
  }
}
