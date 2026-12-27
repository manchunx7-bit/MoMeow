import { lerp } from '../../core/math';
import type { Vec2 } from '../types';
import type { ProfileLeg } from './gait';
import { mixPoint } from './turn';

// One bound, in cat-local units. During contact the sole travels exactly this far per cycle.
export const RUN_STRIDE = 224;

// Suspended, reaching, forefeet loaded, gathered, hindfeet pushing off.
// Periodic cubics keep the velocity continuous through the loop.
function cycle(phase: number, keys: readonly number[]) {
  const n = keys.length;
  const at = ((phase % 1 + 1) % 1) * n;
  const i = Math.floor(at), u = at - i;
  const a = keys[(i + n - 1) % n], b = keys[i % n], c = keys[(i + 1) % n], d = keys[(i + 2) % n];
  return b + 0.5 * u * ((c - a) + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
}

const height = [3, 12, 20, 39, 13];
const length = [1.07, 1.18, 0.99, 0.73, 0.93];
const pitch = [0.08, -0.035, -0.24, 0.02, 0.27];
const arch = [1, -3, 8, 16, 7];
const headX = [11, 19, 11, -3, 5];
const headY = [5, 19, 35, 47, 10];
const tailLift = [0.06, 0.19, 0.85, 1, 0.13];

export function gallopCarriage(phase: number) {
  return {
    height: cycle(phase, height), length: cycle(phase, length), pitch: cycle(phase, pitch),
    arch: cycle(phase, arch), headX: cycle(phase, headX), headY: cycle(phase, headY),
  };
}
export type GallopCarriage = ReturnType<typeof gallopCarriage>;

function onSpine(x: number, y: number, pose: GallopCarriage): Vec2 {
  const along = (x + 8) * pose.length;
  return { x: along - 8, y: y + pose.height - along * pose.pitch };
}

// Sole positions are authored relative to the moving cat. Each pair lands a little apart.
// The two keys bounding a stance have the same velocity as the ground in this space.
export type FootKey = readonly [phase: number, x: number, clearance: number, xVelocity?: number];
const foreTrack: FootKey[] = [
  [0, 64, 28], [0.16, 97, 11], [0.25, 88, 0, -RUN_STRIDE],
  [0.52, 88 - 0.27 * RUN_STRIDE, 0, -RUN_STRIDE], [0.65, 9, 14], [0.79, 15, 35], [0.88, 29, 37],
];
const hindTrack: FootKey[] = [
  [0, -101, 22], [0.18, -107, 24], [0.34, -84, 32], [0.45, -37, 23], [0.525, -5, 3],
  [0.56, -7, 0, -RUN_STRIDE], [0.89, -7 - 0.33 * RUN_STRIDE, 0, -RUN_STRIDE], [0.95, -94, 10],
];

export function footAt(keys: FootKey[], phase: number): Vec2 {
  const p = (phase + 1) % 1;
  const next = keys.findIndex(key => key[0] > p);
  const j = next < 0 ? 0 : next, n = keys.length, i = (j + n - 1) % n;
  const a = keys[i], b = keys[j];
  const span = (b[0] - a[0] + 1) % 1, u = (p - a[0]) / span;
  const tangent = (k: number, axis: 1 | 2) => {
    const key = keys[k];
    if (axis === 1 && key[3] !== undefined) return key[3];
    const previous = keys[(k + n - 1) % n], following = keys[(k + 1) % n];
    const incoming = (key[axis] - previous[axis]) / ((key[0] - previous[0] + 1) % 1);
    const outgoing = (following[axis] - key[axis]) / ((following[0] - key[0] + 1) % 1);
    // A level contact and a lifted apex both leave the foot horizontal for an instant.
    return incoming * outgoing <= 0 ? 0 : 2 * incoming * outgoing / (incoming + outgoing);
  };
  const sample = (axis: 1 | 2) => lerp(a[axis], b[axis], u * u * (3 - 2 * u))
    + span * u * (1 - u) * ((1 - u) * tangent(i, axis) - u * tangent(j, axis));
  return { x: sample(1), y: sample(2) };
}

export function gallopLeg(phase: number, fore: boolean, near: boolean, pose: GallopCarriage): ProfileLeg {
  const lead = near ? 0 : fore ? 0.068 : 0.054;
  const step = footAt(fore ? foreTrack : hindTrack, phase + lead);
  const root = fore ? onSpine(33, -57, pose) : onSpine(-43, -62 - pose.arch * 0.45, pose);
  if (!near) root.x -= 3;
  const foot = { x: step.x + (near ? 0 : fore ? -9 : 7), y: (near ? 4 : 2) - step.y };
  const ball = { x: foot.x, y: foot.y - 5.6 };
  const dx = ball.x - root.x, dy = ball.y - root.y;
  // Bend about the shoulder-to-pad axis. On recovery the whole limb sweeps under the ribcage.
  // Bounding the bend by the current span keeps the hock round on a tightly gathered frame.
  const lift = Math.min(1, step.y / 32);
  const landmark = (t: number, bend: number) => ({ x: root.x + t * dx + bend * dy, y: root.y + t * dy - bend * dx });
  const knee = landmark(0.44, fore ? -0.05 - 0.055 * lift : 0.15 + 0.045 * lift);
  const joint = landmark(0.79, fore ? -0.045 : -0.018);
  return { walking: false, fore, near, root, knee, joint, foot, pawAngle: 0.29 * lift, gallop: 1 };
}

export function blendLeg(a: ProfileLeg, b: ProfileLeg, weight: number): ProfileLeg {
  return { ...a, root: mixPoint(a.root, b.root, weight), knee: mixPoint(a.knee, b.knee, weight),
    joint: mixPoint(a.joint, b.joint, weight), foot: mixPoint(a.foot, b.foot, weight),
    pawAngle: lerp(a.pawAngle, b.pawAngle, weight), gallop: lerp(a.gallop ?? 0, b.gallop ?? 0, weight) };
}

/** The tail follows the pelvis. Its tip reaches the top of the arc after the rump. */
export function gallopTail(k: number, phase: number, pose: GallopCarriage, flick: number): Vec2 {
  const base = onSpine(-52, -73 - pose.arch * 0.52, pose);
  const up = cycle(phase - 0.065 * k, tailLift);
  const midX = lerp(52, 41, up), midY = lerp(10, -23, up);
  const bendX = lerp(15, 9, up), bendY = lerp(0, -16, up);
  const upper = k > 0.55, u = upper ? (k - 0.55) / 0.45 : k / 0.55, v = 1 - u;
  const bezier = (a: number, b: number, c: number, d: number) => v ** 3 * a + 3 * v * v * u * b + 3 * v * u * u * c + u ** 3 * d;
  const x = upper ? bezier(midX, midX + bendX, lerp(83, 57, up), lerp(94, 78, up)) : bezier(0, 15, midX - bendX, midX);
  const y = upper ? bezier(midY, midY + bendY, lerp(-8, -87, up), lerp(-3, -64, up)) : bezier(0, lerp(8, 2, up), midY - bendY, midY);
  return { x: -base.x + x, y: base.y + y - 7 * flick * k ** 3 };
}
