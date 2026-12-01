import { clamp, lerp, TAU } from '../../core/math';
import type { Activity, Vec2 } from '../types';
import { mixColor, mixPoint } from './turn';
import { SUMI_COAT, type Coat } from './coat';
import { blendLeg, gallopLeg, RUN_STRIDE, type GallopCarriage } from './gallop';
export { RUN_STRIDE } from './gallop';

// Geometry is in cat-local units, facing right. Speed and contact sounds use logical screen pixels.
export const SUMI_SCALE = 0.92;
export const STRIDE = 122;
export const runAmount = (speed: number) => clamp((Math.abs(speed) - 150) / 220, 0, 1);
export const stridePixels = (activity: Activity, speed: number) =>
  SUMI_SCALE * lerp(STRIDE, RUN_STRIDE, activity === 'chase' ? runAmount(speed) : 0);
const STANCE = 0.60;
const REACH = STRIDE * STANCE / 2;

// A hind paw lands just before the forepaw on the same side. Opposite sides are half a cycle apart.
export const GAIT_OFFSET = { hindL: 0.72, foreL: 0.5, hindR: 0.22, foreR: 0 };

/** 两只前爪分别在 0 和半圈落地。肩头先接住重量，颈部稍后把鼻尖送出去。 */
export function walkingCarriage(phase: number, amount: number) {
  const stride = phase * TAU;
  const beat = stride * 2;
  // Weight rolls from one shoulder to the other, peaking just after touchdown.
  const load = 0.5 + 0.5 * Math.cos(beat - 1.65);
  const reach = Math.cos(beat - 0.86);
  const side = Math.sin(stride - 0.5);
  return {
    forward: amount * (1.1 + 3.0 * reach + 0.65 * side),
    down: amount * (1.6 + 1.85 * Math.sin(beat - 0.24) + 0.55 * side),
    pitch: amount * (-0.031 + 0.055 * Math.sin(beat + 0.26) + 0.015 * side),
    turn: amount * (0.11 * side + 0.024 * reach),
    shoulderY: amount * (3.5 * load - 1.0),
  };
}

export function legPose(phase: number, offset: number) {
  const p = (phase + offset) % 1;
  if (p < STANCE) return { dx: REACH - STRIDE * p, lift: 0, curl: 0, stance: p / STANCE, swing: -1 };
  const u = (p - STANCE) / (1 - STANCE);
  const liftTime = u - 0.38 * u * (1 - u);
  const arc = Math.sin(Math.PI * liftTime) ** 2;
  // Integrate a broad, single-peaked swing velocity. It leaves and meets the floor at rest,
  // with zero acceleration at both contacts and a nearly uniform speed through the passing pose.
  const angle = TAU * u;
  const travel = u - (0.8 * Math.sin(angle) + 0.1 * Math.sin(2 * angle)) / TAU;
  // The planted paw stays still in world space. Match that velocity at both ends of the airborne arc.
  const dx = -REACH - STRIDE * (1 - STANCE) * u + STRIDE * travel;
  // 手腕先折起，爪掌经过最高点时已开始舒展，触地前自然放平。
  const foldTime = u + 0.12 * u * (1 - u);
  const curl = Math.sin(Math.PI * foldTime) ** 2;
  return { dx, lift: arc, curl, stance: -1, swing: u };
}

export function legLoad(pose: ReturnType<typeof legPose>): number {
  return pose.swing < 0 ? Math.sin(Math.PI * pose.stance) ** 2 : -0.5 * pose.lift;
}

interface LegMotion {
  walking: boolean;
  phase: number;
  amount: number;
  run: number;
  skid: number;
  air: number;
  bob: number;
  pitch: number;
  shoulderY?: number;
}

export interface ProfileLeg {
  walking: boolean;
  fore: boolean;
  near: boolean;
  root: Vec2;
  knee: Vec2; // elbow on a foreleg, stifle on a hind leg
  joint: Vec2; // carpus or hock
  foot: Vec2; // centre of the sole, including while it is lifted
  pawAngle: number;
  gallop?: number; // Blend into a rounded running paw as the stride opens.
  planted?: boolean; // Set by the ground contact solver during ordinary walking.
}

export function profileLeg(fore: boolean, near: boolean, m: LegMotion): ProfileLeg {
  const key = fore ? (near ? 'foreR' : 'foreL') : (near ? 'hindR' : 'hindL');
  const walk = legPose(m.phase, GAIT_OFFSET[key]);
  // The wrist folds as the paw leaves the ground. The paw peaks under the chest, before full reach.
  const swing = Math.max(0, walk.swing);
  const foreArc = Math.sin(Math.PI * (swing + 0.24 * swing * (1 - swing))) ** 2;
  const wristFold = Math.sin(Math.PI * (swing + 0.48 * swing * (1 - swing))) ** 2;
  // Separate the ground tracks in this three-quarter view while both roots stay inside the torso.
  const lane = near ? 0 : fore ? 1.5 : -6.5;
  const rootLane = near ? 0 : -2;
  const shoulderTravel = m.walking ? 0.135 : 0.28;
  const shift = walk.dx * (fore ? shoulderTravel : 0.083) * m.amount * (1 - m.run);
  const shoulderX = lerp(m.walking ? 34 : 40, 25, m.run);
  const shoulderY = lerp(m.walking ? -60 : -69, -60, m.run) + (m.shoulderY ?? 0);
  const rootX = (fore ? shoulderX : lerp(-44, -39, m.run)) + rootLane + shift;
  const roll = legLoad(walk) * m.amount * (1 - m.run);
  const root = {
    x: rootX,
    y: (fore ? shoulderY : -65) + m.bob - m.pitch * (rootX + 8) - roll * (fore ? 1.2 : 1.5),
  };

  const restX = fore ? 35 : -45;
  const trackX = fore ? 47 : -49;
  const runX = fore ? 31 : -44;
  const walkX = walk.dx - (fore ? 5.5 * foreArc : 0);
  let x = lerp(restX, trackX, m.amount) + walkX * m.amount;
  let lift = (fore ? 19.8 * foreArc : 17 * walk.lift) * m.amount;
  x = lerp(x, runX + (fore ? 28 : 9), m.skid);
  x = lerp(x, runX + (fore ? 24 : -22), m.air);
  lift = lerp(lift * (1 - m.skid), fore ? 26 : 10, m.air);
  const foot = { x: x + lane, y: (near ? 4 : 2.5) - lift };
  const swinging = m.amount * (1 - m.skid) * (1 - m.air);
  const curl = (fore ? wristFold : walk.curl) * swinging;
  // The toes follow the wrist a little later, then open out into the landing.
  const pawAngle = fore
    ? 0.78 * Math.sin(Math.PI * swing) ** 2 * swinging
    : 0.61 * curl;
  const reachFraction = clamp((walk.dx + REACH) / (2 * REACH), 0, 1);
  const walkHock = lerp(-0.79, 0.72, reachFraction) + 0.32 * walk.lift;
  let hindTilt = lerp(0.38, walkHock, m.amount);
  hindTilt = lerp(lerp(hindTilt, 0.55, m.skid), -0.6, m.air);
  if (m.walking) {
    // The drawn forearm stays long as the wrist picks up the toes. The hind hock follows the push-off.
    const ballY = foot.y - PAD_DEPTH;
    const joint = fore
      ? { x: foot.x + lerp(-3 + (root.x - foot.x) * 0.14, 4.3, curl), y: ballY - lerp(9.8, 8.8, curl) }
      : { x: foot.x - 2 - Math.sin(hindTilt) * PASTERN, y: ballY - Math.cos(hindTilt) * PASTERN };
    const knee = fore
      ? { x: lerp(root.x, joint.x, 0.45) - 2.7 - 2 * curl, y: lerp(root.y, joint.y, 0.49) - 3.4 * curl }
      : { x: lerp(root.x, joint.x, 0.43) + lerp(3, 12, reachFraction) + 2.8 * curl, y: lerp(root.y, joint.y, 0.52) + 2.8 };
    return { walking: true, fore, near, root, knee, joint, foot, pawAngle };
  }
  const wristTilt = lerp(Math.atan2(foot.x - root.x, foot.y - root.y) + 0.04, -0.52, curl);
  return actionLeg(fore, near, root, foot, pawAngle, fore ? wristTilt : hindTilt);
}

/** Ground chases ease from walking into a bound. A skid or a leap takes over from the current pose. */
export function strideLeg(fore: boolean, near: boolean, motion: LegMotion, groundChase: number, gallop: number, carriage: GallopCarriage) {
  if (gallop > 0.9999) return gallopLeg(motion.phase, fore, near, carriage);
  let leg: ProfileLeg;
  if (groundChase > 0) {
    const slow = profileLeg(fore, near, { ...motion, walking: true, run: 0, skid: 0, air: 0 });
    leg = groundChase > 0.9999 ? slow : blendLeg(profileLeg(fore, near, motion), slow, groundChase);
  } else {
    leg = profileLeg(fore, near, motion);
  }
  return gallop > 0 ? blendLeg(leg, gallopLeg(motion.phase, fore, near, carriage), gallop) : leg;
}

const PAD_DEPTH = 4.9;
const PALM = 12.5;
const PASTERN = 23.5;

/** The remaining action poses use fixed segment lengths for the deeper crouch. */
function actionLeg(fore: boolean, near: boolean, socket: Vec2, foot: Vec2, pawAngle: number, distalTilt: number): ProfileLeg {
  const distal = fore ? PALM : PASTERN;
  const joint = { x: foot.x - 2 - distal * Math.sin(distalTilt), y: foot.y - PAD_DEPTH - distal * Math.cos(distalTilt) };
  const upper = fore ? 27 : 30.5;
  const lower = fore ? 38.5 : 28;
  const dx = joint.x - socket.x, dy = joint.y - socket.y;
  const span = Math.hypot(dx, dy);
  const nx = span > 0.0001 ? dx / span : 0, ny = span > 0.0001 ? dy / span : 1;
  const reach = clamp(span, Math.abs(upper - lower) + 0.05, upper + lower - 0.05);
  // On an unusually wide first or last step the shoulder/hip yields inside the fur.
  const root = { x: joint.x - nx * reach, y: joint.y - ny * reach };
  const along = (reach * reach + upper * upper - lower * lower) / (2 * reach);
  const bend = (fore ? -1 : 1) * Math.sqrt(Math.max(0, upper * upper - along * along));
  const knee = { x: root.x + along * nx + bend * ny, y: root.y + along * ny - bend * nx };
  return { walking: false, fore, near, root, knee, joint, foot, pawAngle };
}

/** Fit the entire drawn leg between its socket and the ball of the planted (or lifted) paw.
 * A single rotation and uniform scale preserve the elbow and hock angles, even on a gathering step. */
export function placeWalkSole(leg: ProfileLeg, foot: Vec2, angle: number, planted: boolean) {
  const { root } = leg;
  const axisX = leg.foot.x - root.x, axisY = leg.foot.y - PAD_DEPTH - root.y;
  const dx = foot.x - leg.foot.x, dy = foot.y - leg.foot.y;
  const spanSq = axisX * axisX + axisY * axisY;
  if (spanSq > 1e-6) {
    const along = (axisX * dx + axisY * dy) / spanSq;
    const across = (axisX * dy - axisY * dx) / spanSq;
    const fit = (point: Vec2) => {
      const x = point.x - root.x, y = point.y - root.y;
      return { x: point.x + along * x - across * y, y: point.y + across * x + along * y };
    };
    leg.knee = fit(leg.knee);
    leg.joint = fit(leg.joint);
  }
  leg.foot = foot;
  leg.pawAngle = angle;
  leg.planted = planted;
}

/** Interpolating cubics let a broad thigh, a narrow wrist and the toe box share one continuous edge. */
function closedContour(ctx: CanvasRenderingContext2D, knots: Vec2[]) {
  ctx.beginPath();
  ctx.moveTo(knots[0].x, knots[0].y);
  const n = knots.length;
  // Limit each handle to its own span. A long shin must not pull a tiny toe curve into a loop.
  const tangents = knots.map((point, i) => {
    const previous = knots[(i + n - 1) % n];
    const next = knots[(i + 1) % n];
    const before = Math.hypot(point.x - previous.x, point.y - previous.y) || 1;
    const after = Math.hypot(next.x - point.x, next.y - point.y) || 1;
    return {
      x: ((point.x - previous.x) / before + (next.x - point.x) / after) / 6,
      y: ((point.y - previous.y) / before + (next.y - point.y) / after) / 6,
    };
  });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = knots[i], b = knots[j];
    const span = Math.hypot(b.x - a.x, b.y - a.y);
    ctx.bezierCurveTo(a.x + tangents[i].x * span, a.y + tangents[i].y * span,
      b.x - tangents[j].x * span, b.y - tangents[j].y * span, b.x, b.y);
  }
  ctx.closePath();
}

/** Offset a silhouette landmark perpendicular to the limb, including on a sloping shin. */
function edge(at: Vec2, from: Vec2, to: Vec2, width: number): Vec2 {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  return { x: at.x + width * dy / d, y: at.y - width * dx / d };
}

/** Round the carpus along the forearm and palm. Both edges use the same curved centre line. */
function wristEdges(elbow: Vec2, wrist: Vec2, palm: Vec2) {
  const entry = { x: lerp(wrist.x, elbow.x, 0.38), y: lerp(wrist.y, elbow.y, 0.38) };
  const exit = { x: lerp(wrist.x, palm.x, 0.62), y: lerp(wrist.y, palm.y, 0.62) };
  const middle = { x: (entry.x + 2 * wrist.x + exit.x) / 4, y: (entry.y + 2 * wrist.y + exit.y) / 4 };
  // The top of the toe box itself finishes the outside curve. A third knot there would double back on toe-off.
  return {
    front: [edge(entry, elbow, wrist, 6.1), edge(middle, entry, exit, 5.25)],
    back: [edge(middle, entry, exit, -5.25), edge(entry, elbow, wrist, -6.1)],
  };
}

function hockEdges(knee: Vec2, joint: Vec2, ankle: Vec2) {
  const before = Math.hypot(joint.x - knee.x, joint.y - knee.y) || 1;
  const after = Math.hypot(ankle.x - joint.x, ankle.y - joint.y) || 1;
  const direction = {
    x: joint.x + (joint.x - knee.x) / before + (ankle.x - joint.x) / after,
    y: joint.y + (joint.y - knee.y) / before + (ankle.y - joint.y) / after,
  };
  return { front: [edge(joint, joint, direction, 6.1)], back: [edge(joint, joint, direction, -6.0)] };
}

export function drawProfileLeg(ctx: CanvasRenderingContext2D, leg: ProfileLeg, coat: Coat = SUMI_COAT) {
  const { fore, near, root, knee, joint, foot, pawAngle } = leg;
  const c = Math.cos(pawAngle), s = Math.sin(pawAngle);
  const pad = (x: number, y: number) => ({ x: foot.x + x * c - y * s, y: foot.y - PAD_DEPTH + x * s + y * c });
  const atRoot = (x: number, y: number) => ({ x: root.x + x, y: root.y + y });
  const trail = fore ? 0 : clamp((root.x - foot.x - 3) / 36, 0, 1);
  const ankle = pad(-2.7, -5.3);
  if (!fore) ankle.x = lerp(ankle.x, lerp(foot.x, joint.x, 0.38), trail);
  const frontKnee = edge(knee, root, joint, fore ? 8.8 : 12);
  const backKnee = edge(knee, root, joint, fore ? -8.4 : -13);
  const bend = fore ? wristEdges(knee, joint, pad(-1.0, -0.5)) : hockEdges(knee, joint, ankle);
  // Rotate the shoulder cap with the humerus, including when it folds back under the chest.
  const upperSpan = Math.hypot(knee.x - root.x, knee.y - root.y) || 1;
  const ux = (knee.x - root.x) / upperSpan, uy = (knee.y - root.y) / upperSpan;
  const shoulder = (side: number, along: number) => atRoot(side * uy + along * ux, -side * ux + along * uy);
  const crest = !fore ? [atRoot(-17, -4), atRoot(-14, -15), atRoot(-4, -20), atRoot(8, -18), atRoot(15, -10)]
    : leg.walking ? [atRoot(-8, -9), atRoot(4, -13), atRoot(12, -5)]
    : [shoulder(-8, -8), shoulder(0, -12), shoulder(9, -8), shoulder(11, 0)];
  const shoulderBack = leg.walking ? atRoot(-11, 3) : shoulder(-10.5, 0);
  // At full extension the rear pastern flows into the toes along one diagonal.
  // The folded forepaw instead hangs below the wrist, with a round heel and visible toe box.
  const heel = fore ? [] : [edge(ankle, joint, foot, -4.8)];
  const toes = [pad(fore ? 4.2 : lerp(3.1, 7.2, trail), -4.3), pad(8.3, -2.7), pad(9.8, 1.0),
    pad(7.3, 4.0), pad(1, PAD_DEPTH), pad(-4.1, 4.3), pad(-6.6, 1.4)];
  const gallop = leg.gallop ?? 0;
  if (gallop > 0) {
    // Round the running paw along its direction of travel. The heel and toes share one arc.
    const radius = fore ? 6 : 6.6;
    const ball = { x: foot.x, y: foot.y - radius };
    const length = Math.hypot(ball.x - joint.x, ball.y - joint.y) || 1;
    const tx = (ball.x - joint.x) / length, ty = (ball.y - joint.y) / length;
    for (let i = 0; i < toes.length; i++) {
      const angle = i / (toes.length - 1) * Math.PI;
      const side = radius * Math.cos(angle), along = radius * Math.sin(angle);
      toes[i] = mixPoint(toes[i], { x: ball.x + ty * side + tx * along, y: ball.y - tx * side + ty * along }, gallop);
    }
    if (!fore) heel[0] = mixPoint(heel[0], edge(mixPoint(joint, ball, 0.54), joint, ball, -5.6), gallop);
  }
  closedContour(ctx, [...crest, frontKnee, ...bend.front, ...toes, ...heel, ...bend.back, backKnee,
    fore ? shoulderBack : atRoot(-16, 6)]);
  const fur = ctx.createLinearGradient(root.x, root.y - 18, root.x + 7, foot.y);
  const tone = near ? (fore ? coat.legs.foreNear : coat.legs.hindNear) : coat.legs.far;
  fur.addColorStop(0, tone[0]);
  fur.addColorStop(0.48, tone[1]);
  fur.addColorStop(1, tone[2]);
  ctx.fillStyle = fur;
  ctx.fill();

  ctx.save();
  ctx.globalAlpha *= 1 - gallop;
  ctx.translate(foot.x, foot.y - PAD_DEPTH);
  ctx.rotate(pawAngle);
  ctx.strokeStyle = near ? coat.toeLine.near : coat.toeLine.far;
  ctx.lineWidth = 0.85;
  ctx.lineCap = 'round';
  for (const toe of [3.0, 6.4]) {
    ctx.beginPath();
    ctx.moveTo(toe, 4.05);
    ctx.quadraticCurveTo(toe + 1.2, 2.5, toe + 0.8, 0.35);
    ctx.stroke();
  }
  ctx.restore();
}

/** Upright walking tail, in coordinates pointing back from the haunch. The tip follows the step with a delay. */
export function walkingTail(k: number, rootY: number, phase: number, amount: number, flick: number): Vec2 {
  const base = { x: 53, y: -76 };
  const bend = { x: 94, y: -151 };
  const upper = k > 0.62;
  const u = upper ? (k - 0.62) / 0.38 : k / 0.62;
  const v = 1 - u;
  const cubic = (a: number, b: number, c: number, d: number) => v ** 3 * a + 3 * v * v * u * b + 3 * v * u * u * c + u ** 3 * d;
  const x = upper ? cubic(bend.x, 94, 88, 76) : cubic(base.x, 70, 94, bend.x);
  const y = upper ? cubic(bend.y, -170, -184, -188) : cubic(base.y, -92, -124, bend.y);
  const sway = amount * Math.sin(phase * TAU - k * 1.5);
  // 尾根随胯移动，卷起的末梢在尾杆转向后再舒展。
  const tipWeight = Math.max(0, (k - 0.62) / 0.38) ** 2;
  const uncurl = tipWeight * (amount * Math.sin(phase * TAU - 2.25) * 2.4 + flick * 12);
  return {
    x: x + k * (1.4 + 2.6 * k) * sway + uncurl,
    y: y + rootY * (1 - k) + k * k * sway - uncurl * 0.72,
  };
}

/** Smooth both edges and round the tip, including when the tail is mirrored. */
export function drawProfileTail(ctx: CanvasRenderingContext2D, points: Vec2[], run: number, puff: number, profile: number, coat: Coat = SUMI_COAT) {
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  const cap: Vec2[] = [];
  const last = points.length - 1;
  for (let i = 0; i <= last; i++) {
    const at = points[i];
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(last, i + 1)];
    const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    const tx = (after.x - before.x) / length, ty = (after.y - before.y) / length;
    const k = i / last;
    const seated = lerp(5.5, 3.75, k);
    const walking = lerp(4.8 + 3.4 * Math.sin(k * Math.PI * 0.52), 5.6, run);
    const r = lerp(seated, walking, profile) * puff;
    left.push({ x: at.x - ty * r, y: at.y + tx * r });
    right.push({ x: at.x + ty * r, y: at.y - tx * r });
    if (i === last) {
      for (const angle of [Math.PI / 4, Math.PI / 2, Math.PI * 3 / 4]) {
        cap.push({ x: at.x + r * (tx * Math.sin(angle) - ty * Math.cos(angle)),
          y: at.y + r * (ty * Math.sin(angle) + tx * Math.cos(angle)) });
      }
    }
  }
  closedContour(ctx, [...left, ...cap, ...right.reverse()]);
  const { seated, side } = coat.tail;
  const root = coat.tail.seatedRoot;
  if (!profile && root === undefined) { ctx.fillStyle = mixColor(seated, seated, 0); ctx.fill(); return; }
  // 坐姿尾巴沿尾杆渐变（尖 → 根），侧身则按上下方向
  const fur = profile ? ctx.createLinearGradient(0, points[last].y, 0, points[0].y)
    : ctx.createLinearGradient(points[last].x, points[last].y, points[0].x, points[0].y);
  const base = root ?? seated;
  fur.addColorStop(0, mixColor(seated, side[0], profile));
  fur.addColorStop(0.62, mixColor(mixColor2(seated, base, 0.45), side[1], profile));
  fur.addColorStop(1, mixColor(base, side[2], profile));
  ctx.fillStyle = fur;
  ctx.fill();
}

function mixColor2(a: number, b: number, t: number) {
  const channel = (shift: number) => Math.round(lerp((a >> shift) & 255, (b >> shift) & 255, t)) << shift;
  return channel(16) | channel(8) | channel(0);
}
