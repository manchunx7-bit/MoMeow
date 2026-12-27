import type { Vec2 } from '../pets/types';
import type { Rect } from '../platform';
import { clamp } from './math';
import type { World } from './world';

// 坐姿中心相对脚底的高度；让光标停在毛尖外，向猫伸手时它也不会躲开。
export const FOLLOW_CENTER = 84;
const REACH = 130;
const RESTART = 22;
const ACCEL = 2600;
// 再快就看不清腿了，猫会像被鼠标拖着飘。宁可晚到一会儿。
const MAX_SPEED = 1500;
/** 起跑前先压低身子攒一下劲 */
const CROUCH = 0.1;

/** 目标是光标身边最近的落脚点。边界只约束目的地，不能把正在跨屏的猫吸到另一边。 */
function destination(x: number, y: number, cursor: Vec2, area: Rect) {
  const dx = cursor.x - x, dy = cursor.y + FOLLOW_CENTER - y;
  const distance = Math.hypot(dx, dy);
  // 光标从脸前穿过时只刹车。距离不足时不往反方向外推，否则猫会被鼠标推着跑。
  const travel = distance > REACH ? 1 - REACH / distance : 0;
  const side = Math.min(120, area.w / 2);
  const bottom = area.y + area.h - 6;
  return {
    x: clamp(x + dx * travel, area.x + side, area.x + area.w - side),
    y: clamp(y + dy * travel, Math.min(area.y + 192, bottom), bottom),
  };
}

/** 两屏错位时，先对准共用的那段边。沿用同一套速度积分通过接缝，不把坐标投到最近的屏边。 */
function viaSeam(x: number, y: number, from: Rect, to: Rect, goal: Vec2): Vec2 {
  if (from === to) return goal;
  const left = Math.max(from.x, to.x), right = Math.min(from.x + from.w, to.x + to.w);
  const top = Math.max(from.y, to.y), bottom = Math.min(from.y + from.h, to.y + to.h);
  if (left >= right && bottom > top) {
    const center = (top + bottom) / 2;
    const lane = clamp(goal.y, Math.min(top + 200, center), Math.max(bottom - 50, center));
    const aligned = (y > top + 150 && y < bottom - 15) || Math.abs(y - lane) < 32;
    return { x: aligned ? goal.x : from.x < to.x ? from.x + from.w - 110 : from.x + 110, y: lane };
  }
  if (top >= bottom && right > left) {
    const pad = Math.min(120, (right - left) / 2);
    const lane = clamp(goal.x, left + pad, right - pad);
    const aligned = (x > left + 80 && x < right - 80) || Math.abs(x - lane) < 32;
    return { x: lane, y: aligned ? goal.y : from.y < to.y ? from.y + from.h - 30 : from.y + 190 };
  }
  return goal;
}

/** 桌面坐标中的二维追随。保留速度向量，掉头先卸力，微小手抖不会反复起坐。 */
export class MouseFollow {
  private vx = 0;
  private vy = 0;
  private crouch = 0;

  stop() {
    this.vx = this.vy = this.crouch = 0;
  }

  rescale(ratio: number) {
    const scale = Math.min(ratio, MAX_SPEED / Math.max(1, Math.hypot(this.vx, this.vy)));
    this.vx *= scale;
    this.vy *= scale;
  }

  step(world: World, cursor: Vec2 | null, dt: number, facing: 1 | -1) {
    const x = world.petScreenX, y = world.petScreenY;
    if (!cursor || dt <= 0) {
      this.stop();
      return { facing, speed: 0, vertical: 0, braking: false, crouching: false };
    }
    const area = world.monitors[world.monitorIndexAt(cursor.x, cursor.y)];
    const goal = destination(x, y, cursor, area);
    const target = viaSeam(x, y, world.area, area, goal);
    if (this.vx === 0 && this.vy === 0 && this.crouch < CROUCH) {
      const far = Math.hypot(target.x - x, target.y - y) > RESTART;
      this.crouch = far ? this.crouch + dt : 0;
      return { facing, speed: 0, vertical: 0, braking: false, crouching: far };
    }
    let px = x, py = y;
    let braking = false;
    // 低帧率恢复时也按小步积分。每步先看刹停距离，快到时换小步走完。
    for (let remaining = dt; remaining > 0; remaining -= 1 / 120) {
      const h = Math.min(remaining, 1 / 120);
      const dx = target.x - px, dy = target.y - py;
      const distance = Math.hypot(dx, dy);
      const speed = Math.hypot(this.vx, this.vy);
      if ((speed === 0 && distance <= RESTART) || (distance <= 1 && speed < 60)) {
        this.stop();
        break;
      }
      const approach = (this.vx * dx + this.vy * dy) / Math.max(1, distance);
      // 大屏远距离时拉开步幅，越接近越慢。高速折返也要在一小段距离里刹住。
      const boost = Math.max(0, distance - 240);
      const desired = Math.min(MAX_SPEED, 560 + boost * 1.3, Math.sqrt(2 * (ACCEL + boost * 2) * distance), 8 * distance);
      const gain = distance <= 1 ? 0 : desired / distance;
      const ax = gain * dx - this.vx, ay = gain * dy - this.vy;
      const limit = approach < 0 || speed > desired ? 4800 + speed * 5 : ACCEL + boost * 5;
      const k = Math.min(1, limit * h / Math.max(1, Math.hypot(ax, ay)));
      this.vx += ax * k;
      this.vy += ay * k;
      braking ||= approach < -240;
      px += this.vx * h;
      py += this.vy * h;
    }
    // 猛转向的惯性不能冲出屏幕外墙；相邻屏的接缝保留通行空间。
    const from = world.area;
    const inset = Math.min(94, from.w / 2, area.w / 2);
    const left = Math.min(from.x, area.x), right = Math.max(from.x + from.w, area.x + area.w);
    const top = Math.min(from.y, area.y), bottom = Math.max(from.y + from.h, area.y + area.h);
    px = clamp(px, Math.min(x, left + inset), Math.max(x, right - inset));
    py = clamp(py, Math.min(y, top + 178), Math.max(y, bottom - 2));
    world.moveOnDesktop(px, py);
    const dx = px - x, dy = py - y;
    const travel = Math.hypot(dx, dy);
    // 接近竖直的轨迹保持原朝向，避免轻微左右偏移就反复翻面。
    if (Math.abs(dx) > Math.max(12 * dt, travel * 0.32)) facing = dx > 0 ? 1 : -1;
    return { facing, speed: travel / dt, vertical: travel > 0 ? dy / travel : 0, braking, crouching: false };
  }
}
