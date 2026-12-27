import { clamp, damp, lerp } from '../../core/math';
import type { Vec2 } from '../types';

/** A turn takes time even when the brain changes direction between consecutive ticks. */
export function turnToward(value: number, target: number, dt: number, rate: number) {
  const step = clamp(damp(value, target, 10, dt) - value, -rate * dt, rate * dt);
  return Math.abs(target - value - step) < 0.0005 ? target : value + step;
}

export function mixPoint(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

/** 坐姿和跑姿的尾尖勾向相反。逐节混合角度，尾巴会绕过去，直接混合坐标则会缩成一个结。 */
export function bendTail(seat: Vec2[], side: Vec2[], t: number) {
  const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  let from = 0, to = 0, last = seat[0];
  let x = lerp(seat[0].x, side[0].x, t), y = lerp(seat[0].y, side[0].y, t);
  seat[0] = { x, y };
  for (let i = 1; i < seat.length; i++) {
    const at = seat[i], a = side[i - 1], b = side[i];
    const seatAngle = Math.atan2(at.y - last.y, at.x - last.x), sideAngle = Math.atan2(b.y - a.y, b.x - a.x);
    from = i === 1 ? seatAngle : from + wrap(seatAngle - from);
    to = i === 1 ? from + wrap(sideAngle - from) : to + wrap(sideAngle - to);
    const angle = lerp(from, to, t);
    const length = lerp(Math.hypot(at.x - last.x, at.y - last.y), Math.hypot(b.x - a.x, b.y - a.y), t);
    x += Math.cos(angle) * length;
    y += Math.sin(angle) * length;
    last = at;
    seat[i] = { x, y };
  }
}

export function mixColor(a: number, b: number, t: number) {
  const channel = (shift: number) => Math.round(lerp((a >> shift) & 255, (b >> shift) & 255, t));
  return `rgb(${channel(16)},${channel(8)},${channel(0)})`;
}

// Cubic segments follow the nape, withers, haunch, belly and chest, in that order.
export type Cubic = [number, number, number, number, number, number];
export function torsoProfile(nape: Vec2, withers: Vec2, hip: number, shoulder: number, neck: Vec2, walk: number): Cubic[] {
  return [
    [nape.x - lerp(13, 1, walk), nape.y + 10, withers.x + 10, withers.y, withers.x, withers.y],
    [withers.x - 12, withers.y, -23, -87 - hip, -39, -87 - hip],
    [-55, -87 - hip, -66, -77, -66, -64],
    [-66, -51, -54, -45, -43, -46],
    [-30, -47, -25, -52, -14, -49],
    [-1, -46, 8, -37 + 0.42 * shoulder, 23, -36 + 0.68 * shoulder],
    [43, -34 + shoulder, 54 + neck.x * 0.5, -54 + neck.y * 0.5, 54 + neck.x, -73 + neck.y],
    [54 + neck.x, -85 + neck.y, nape.x + 14, nape.y - 5, nape.x, nape.y],
  ];
}

export function onProfile(curves: Cubic[], u: number): Vec2 {
  const t = u - Math.floor(u), v = 1 - t;
  const i = (Math.floor(u) + 8) % 8;
  const start = curves[(i + 7) % 8], end = curves[i];
  const cubic = (axis: 0 | 1) => v ** 3 * start[4 + axis] + 3 * v * v * t * end[axis]
    + 3 * v * t * t * end[2 + axis] + t ** 3 * end[4 + axis];
  return { x: cubic(0), y: cubic(1) };
}

// These weights describe the fixed spacing of the samples, independent of the pose or breed.
const TORSO_RINGS = Array.from({ length: 15 }, (_, i) => {
  const t = i / 14;
  return {
    blend: Math.sin(t * Math.PI / 2) ** 0.75,
    round: t > 0.86 ? Math.sqrt(1 - ((t - 0.86) / 0.14) ** 2 * 0.3) : 1,
  };
});
const BELLY_Y = Array.from({ length: 8 }, (_, i) => 2 + 1.5 * Math.sin(i * Math.PI / 8));

/** Pair landmarks on the seated outline with the same anatomy on the walking outline. */
export function torsoOutline(height: number, top: number, base: number, puff: number, curves: Cubic[] | null,
  project: (seat: Vec2, side?: Vec2) => Vec2, plump = 0) {
  const points: Vec2[] = [];
  const add = (x: number, y: number, u: number) => points.push(project({ x, y }, curves ? onProfile(curves, u) : undefined));
  const width = (i: number) => {
    const ring = TORSO_RINGS[i];
    const w = lerp(top, base, ring.blend) * ring.round + puff * (i % 2 ? 7 : 1.5);
    if (!plump) return w;
    // 溜肩、鼓肚子、圆屁股，没有一处是直边。
    const t = i / 14, shoulder = clamp((0.24 - t) / 0.24, 0, 1), rump = clamp((t - 0.72) / 0.28, 0, 1);
    return lerp(w, (w / ring.round + 3.4 * Math.sin(Math.PI * t)) * (1 - 0.20 * shoulder ** 2) * Math.sqrt(1 - 0.44 * rump ** 2.4), plump);
  };
  const floor = lerp(0.9, 0.66, plump) * base;
  for (let i = 0; i <= 14; i++) add(width(i), -height * (1 - i / 14), 7 - i / 14);
  for (let i = 1; i < 8; i++) add(lerp(floor, -floor, i / 8), BELLY_Y[i], 6 - i / 4);
  for (let i = 14; i >= 0; i--) add(-width(i), -height * (1 - i / 14), 2 + i / 7);
  // The back emerges from the seated shoulders as the hips rotate out to the side.
  if (curves) {
    const shoulderWidth = width(0);
    for (let i = 1; i < 18; i++) add(lerp(-shoulderWidth, shoulderWidth, i / 18), -height, 2 - i / 6);
  }
  return points;
}
