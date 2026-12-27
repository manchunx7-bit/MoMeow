import { clamp, lerp, TAU } from '../../core/math';
import type { Activity, Vec2 } from '../types';
import { mixColor, mixPoint } from './turn';
import { SUMI_COAT, type Coat } from './coat';
import { drawHeartPatch, drawSparkle } from './signature';
import { drawInk, FOLLOW_SHAPE } from './follow-style';
import { followPawRadius } from './follow-gait';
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
  const load = Math.cos(beat - 1.36);
  const reach = Math.cos(beat - 0.86);
  const side = Math.sin(stride - 0.5);
  return {
    heave: amount * (1.68 * load - 0.4),
    forward: amount * (1.1 + 3.6 * reach + 0.65 * side),
    down: amount * (1.6 + 2.48 * Math.cos(beat - 1.63) + 0.55 * side),
    pitch: amount * (-0.031 + 0.06 * Math.sin(beat + 0.26) + 0.015 * side),
    turn: amount * (0.11 * side + 0.024 * reach),
    shoulderY: amount * (1.85 * load + 0.68),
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
  walkBlend?: number;
  fore: boolean;
  near: boolean;
  root: Vec2;
  knee: Vec2; // elbow on a foreleg, stifle on a hind leg
  joint: Vec2; // carpus or hock
  foot: Vec2; // centre of the sole, including while it is lifted
  pawAngle: number;
  toeSpread?: number;
  gallop?: number; // Blend into a rounded running paw as the stride opens.
  bean?: number; // 跟随小跑腾空时，远侧前爪露出的粉肉垫。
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
export function actionLeg(fore: boolean, near: boolean, socket: Vec2, foot: Vec2, pawAngle: number, distalTilt: number): ProfileLeg {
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
export function placeWalkSole(leg: ProfileLeg, foot: Vec2, angle: number, planted: boolean, striding: boolean) {
  const { root } = leg;
  // A shoulder or hip can travel a little under the coat on the last part of
  // a wide step. Keep the sole on the ground while the opposite paw takes over.
  const reach = Math.hypot(foot.x - root.x, foot.y - root.y);
  const excess = striding ? Math.max(0, reach - 81) : 0;
  const yieldAmount = excess > 0 ? Math.min(10, excess * excess / (excess + 4)) / reach : 0;
  const shiftX = (foot.x - root.x) * yieldAmount, shiftY = (foot.y - root.y) * yieldAmount;
  leg.root = { x: root.x + shiftX, y: root.y + shiftY };
  const axisX = leg.foot.x - root.x, axisY = leg.foot.y - PAD_DEPTH - root.y;
  const dx = foot.x - leg.foot.x - shiftX, dy = foot.y - leg.foot.y - shiftY;
  const spanSq = axisX * axisX + axisY * axisY;
  if (spanSq > 1e-6) {
    const along = (axisX * dx + axisY * dy) / spanSq;
    const across = (axisX * dy - axisY * dx) / spanSq;
    const fit = (point: Vec2) => {
      const x = point.x - root.x, y = point.y - root.y;
      return { x: point.x + shiftX + along * x - across * y, y: point.y + shiftY + across * x + along * y };
    };
    leg.knee = fit(leg.knee);
    leg.joint = fit(leg.joint);
  }
  leg.foot = foot;
  leg.pawAngle = angle;
  leg.planted = planted;
}

/** Interpolating cubics let a broad thigh, a narrow wrist and the toe box share one continuous edge. */
function closedContour(knots: Vec2[]): Path2D {
  const path = new Path2D();
  path.moveTo(knots[0].x, knots[0].y);
  const n = knots.length;
  // Limit each handle to its own span. A long shin must not pull a tiny toe curve into a loop.
  const edges = knots.map((point, i) => {
    const next = knots[(i + 1) % n];
    const dx = next.x - point.x, dy = next.y - point.y;
    const span = Math.hypot(dx, dy);
    return { x: dx / (span || 1), y: dy / (span || 1), span };
  });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = knots[i], b = knots[j];
    const prev = edges[(i + n - 1) % n], edge = edges[i], next = edges[j];
    path.bezierCurveTo(
      a.x + (prev.x + edge.x) / 6 * edge.span, a.y + (prev.y + edge.y) / 6 * edge.span,
      b.x - (edge.x + next.x) / 6 * edge.span, b.y - (edge.y + next.y) / 6 * edge.span,
      b.x, b.y,
    );
  }
  path.closePath();
  return path;
}

/** Open contour segment for exposed lower limb silhouette (never outlines internal joint crest). */
function openLimbEdge(knots: Vec2[], start: number, end: number): Path2D {
  const path = new Path2D();
  const n = knots.length;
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
  path.moveTo(knots[start].x, knots[start].y);
  for (let i = start; i < end; i++) {
    const a = knots[i], b = knots[i + 1];
    const span = Math.hypot(b.x - a.x, b.y - a.y);
    path.bezierCurveTo(a.x + tangents[i].x * span, a.y + tangents[i].y * span,
      b.x - tangents[i + 1].x * span, b.y - tangents[i + 1].y * span, b.x, b.y);
  }
  return path;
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

export function drawProfileLeg(ctx: CanvasRenderingContext2D, leg: ProfileLeg, coat: Coat = SUMI_COAT, edgeFade = 1, stub = 0) {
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
  const wb = leg.walkBlend ?? (leg.walking ? 1 : 0);
  const walkCrest = [atRoot(-8, -9), atRoot(0, -13), atRoot(7, -11), atRoot(12, -4)];
  const actCrest = [shoulder(-8, -8), shoulder(0, -12), shoulder(9, -8), shoulder(11, 0)];
  const crest = !fore ? [atRoot(-17, -4), atRoot(-14, -15), atRoot(-4, -20), atRoot(8, -18), atRoot(15, -10)]
    : actCrest.map((pt, i) => mixPoint(pt, walkCrest[i], wb));
  const shoulderBack = mixPoint(shoulder(-10.5, 0), atRoot(-11, 3), wb);
  // At full extension the rear pastern flows into the toes along one diagonal.
  // The folded forepaw instead hangs below the wrist, with a round heel and visible toe box.
  const heel = fore ? [] : [edge(ankle, joint, foot, -4.8)];
  const fan = leg.toeSpread ?? 0;
  const toes = [pad(fore ? 4.2 + fan : lerp(3.1, 7.2, trail), -4.3 - 2 * fan), pad(8.3 + 2 * fan, -2.7 - fan), pad(9.8 + 2 * fan, 1.0),
    pad(7.3 + 2 * fan, 4.0), pad(1, PAD_DEPTH), pad(-4.1 - fan, 4.3), pad(-6.6, 1.4)];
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
  const legKnots = [...crest, frontKnee, ...bend.front, ...toes, ...heel, ...bend.back, backKnee,
    fore ? shoulderBack : atRoot(-16, 6)];
  if (stub > 0) {
    // 用腕到脚掌的方向画一道连续圆弧，收脚时也不露尖锐的腕骨。
    const r = followPawRadius(fore), fat = 1.5 * FOLLOW_SHAPE.chub;
    const ball = { x: foot.x, y: foot.y - r };
    const axis = { x: ball.x - knee.x, y: ball.y - knee.y };
    const angle = Math.atan2(-axis.x, axis.y);
    // 蹲下时跗关节会折到脚后。让轮廓沿着膝盖和脚掌收拢，避免出现尖角。
    const wrist = mixPoint(knee, ball, 0.55);
    wrist.x += clamp(joint.x - wrist.x, -3.8, 2.5);
    const round = [
      edge(knee, root, wrist, (fore ? 9.2 : 11.6) + fat),
      edge(wrist, knee, ball, (fore ? 8.8 : 8.2) + fat),
    ];
    const n = legKnots.length - crest.length - 5;
    for (let i = 0; i < n; i++) {
      const a = angle + Math.PI * i / (n - 1);
      round.push({ x: ball.x + Math.cos(a) * r, y: ball.y + Math.sin(a) * r });
    }
    if (fore) {
      round.push(edge(wrist, knee, ball, -8.6 - fat), edge(knee, root, wrist, -9.4 - fat));
    } else {
      const hip = [atRoot(-11, -6), atRoot(-7, -11), atRoot(-2, -13), atRoot(7, -11), atRoot(11, -6)];
      for (let i = 0; i < hip.length; i++) legKnots[i] = mixPoint(legKnots[i], hip[i], stub);
      // 从脚跟沿爪弧的切线接回臀部，后腿弯曲和伸展时共用一条连续的外缘。
      const heel = round[round.length - 1], rump = hip[0];
      const span = Math.hypot(rump.x - heel.x, rump.y - heel.y);
      const hock = { x: heel.x + 0.4 * span * Math.sin(angle), y: heel.y - 0.4 * span * Math.cos(angle) };
      const thigh = { x: rump.x - 0.16 * span, y: rump.y + 0.39 * span };
      const rear = (t: number) => {
        const u = 1 - t;
        const at = (key: 'x' | 'y') => u ** 3 * heel[key] + 3 * u * u * t * hock[key]
          + 3 * u * t * t * thigh[key] + t ** 3 * rump[key];
        return { x: at('x'), y: at('y') };
      };
      round.push(rear(0.25), rear(0.5), rear(0.75));
    }
    for (let i = 0; i < round.length; i++) {
      const index = i + crest.length;
      legKnots[index] = mixPoint(legKnots[index], round[i], stub);
    }
  }
  const legPath = closedContour(legKnots);
  const fur = ctx.createLinearGradient(root.x, root.y - 18, root.x + 7, foot.y);
  const tone = near ? (fore ? coat.legs.foreNear : coat.legs.hindNear) : coat.legs.far;
  fur.addColorStop(0, tone[0]);
  fur.addColorStop(0.48, tone[1]);
  fur.addColorStop(1, tone[2]);
  ctx.fillStyle = fur;
  ctx.fill(legPath);

  const haunch = !fore && near ? coat.markings?.haunch : undefined;
  const heart = !fore && near ? coat.markings?.charms?.heart : undefined;
  if (haunch || heart) {
    ctx.save();
    ctx.clip(legPath);
    if (haunch) {
      // 三花的臀块：从背脊顺着大腿外侧盖下来
      const patch = ctx.createLinearGradient(root.x, root.y - 18, root.x, root.y + 14);
      patch.addColorStop(0, haunch[0]);
      patch.addColorStop(1, haunch[1]);
      ctx.fillStyle = patch;
      ctx.beginPath();
      ctx.moveTo(root.x - 26, root.y - 26);
      ctx.lineTo(root.x + 9, root.y - 26);
      ctx.bezierCurveTo(root.x + 12, root.y - 10, root.x + 5, root.y + 1, root.x - 2, root.y + 5);
      ctx.bezierCurveTo(root.x - 8, root.y + 9, root.x - 13, root.y + 14, root.x - 24, root.y + 9);
      ctx.fill();
    }
    if (heart) drawHeartPatch(ctx, root.x - 1, root.y - 3, 8.2, heart[0], heart[1], 0.12);
    ctx.restore();
  }
  const legMark = coat.markings?.legs;
  if (legMark) {
    ctx.save();
    ctx.clip(legPath);
    if (legMark.kind === 'bands') {
      ctx.globalAlpha *= near ? 0.50 : 0.34;
      ctx.lineCap = 'round';
      const segs: [Vec2, Vec2, number][] = [
        [lerpPt(knee, joint, 0.14), lerpPt(knee, joint, 0.42), 2.8],
        [lerpPt(knee, joint, 0.50), lerpPt(knee, joint, 0.78), 2.4],
      ];
      for (const [a, b, lw] of segs) {
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const p0 = { x: mid.x - nx * 13, y: mid.y - ny * 13 };
        const p1 = { x: mid.x + nx * 13, y: mid.y + ny * 13 };
        const bandGrad = ctx.createLinearGradient(p0.x, p0.y, p1.x, p1.y);
        bandGrad.addColorStop(0, legMark.color.slice(0, 7) + '00');
        bandGrad.addColorStop(0.28, legMark.color);
        bandGrad.addColorStop(0.72, legMark.color);
        bandGrad.addColorStop(1, legMark.color.slice(0, 7) + '00');
        ctx.strokeStyle = bandGrad;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.quadraticCurveTo(mid.x + dx * 0.16, mid.y + dy * 0.16, p1.x, p1.y);
        ctx.stroke();
      }
      if (!fore && near) {
        // 大腿外侧两三道弧纹，和躯干的肋纹连成一片
        ctx.strokeStyle = legMark.color;
        for (const [y, w, a] of [[-7, 2.7, 0.95], [2, 2.5, 0.85], [11, 2.1, 0.7]]) {
          ctx.save();
          ctx.globalAlpha = Math.min(1, ctx.globalAlpha * a * 1.75);
          const arc = ctx.createLinearGradient(root.x - 17, 0, root.x + 8, 0);
          arc.addColorStop(0, legMark.color);
          arc.addColorStop(1, legMark.color.slice(0, 7) + '00');
          ctx.strokeStyle = arc;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.moveTo(root.x - 19, root.y + y - 2);
          ctx.quadraticCurveTo(root.x - 6, root.y + y + 3.5, root.x + 7, root.y + y - 3);
          ctx.stroke();
          ctx.restore();
        }
      }
    } else if (legMark.kind === 'socks') {
      const h = legMark.height ?? 0.34;
      const top = lerpPt(joint, foot, clamp(1 - h * 1.45, 0.15, 0.65));
      const sock = ctx.createLinearGradient(top.x, top.y, foot.x, foot.y);
      sock.addColorStop(0, 'rgba(255,255,255,0)');
      sock.addColorStop(0.22, legMark.color);
      sock.addColorStop(1, legMark.color);
      ctx.fillStyle = sock;
      if (!near) ctx.globalAlpha *= 0.9;
      ctx.fill(legPath);
    }
    ctx.restore();
  }
  if (near) {
    ctx.save();
    ctx.clip(legPath);
    ctx.globalAlpha *= 1 - stub;
    const bodyMid = coat.body.front[1];
    const isLight = ((bodyMid >> 16 & 255) + (bodyMid >> 8 & 255) + (bodyMid & 255)) / 3 > 128;
    const rimGrad = ctx.createLinearGradient(knee.x + 12, knee.y, knee.x - 10, foot.y);
    rimGrad.addColorStop(0, isLight ? 'rgba(255,255,255,0.22)' : 'rgba(210,215,245,0.09)');
    rimGrad.addColorStop(0.55, 'rgba(255,255,255,0)');
    ctx.fillStyle = rimGrad;
    ctx.fill(legPath);
    ctx.restore();
  }
  if (coat.edgeShade > 0 && edgeFade > 0.01) {
    ctx.save();
    ctx.strokeStyle = `rgba(70,48,36,${coat.edgeShade * edgeFade * (near ? 0.72 : 0.45)})`;
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(openLimbEdge(legKnots, crest.length, legKnots.length - 2));
    ctx.restore();
  }
  if (stub > 0) {
    // 近侧腿只描外露的边，和身体相接处不留线，读起来是一整块。
    drawInk(ctx, near ? openLimbEdge(legKnots, crest.length, legKnots.length - 2) : legPath, coat, stub * edgeFade, near ? 1.15 : 1.4);
    ctx.save();
    ctx.clip(legPath);
    const radius = followPawRadius(fore);
    ctx.translate(foot.x, foot.y - radius);
    ctx.rotate(Math.atan2(knee.x - foot.x, foot.y - radius - knee.y));
    ctx.globalAlpha *= stub * (1 - (leg.bean ?? 0));
    ctx.strokeStyle = near ? coat.toeLine.near : coat.toeLine.far;
    ctx.lineWidth = 1.15;
    ctx.lineCap = 'round';
    for (const x of [-3.5, 3.5]) {
      ctx.beginPath();
      ctx.moveTo(x, radius);
      ctx.quadraticCurveTo(x + 1, radius - 2.1, x + 0.6, radius - 3.8);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (leg.bean && leg.bean > 0.01) {
    ctx.save();
    ctx.clip(legPath);
    ctx.translate(foot.x, foot.y - followPawRadius(fore));
    ctx.rotate(0.38);
    ctx.globalAlpha *= leg.bean * stub;
    ctx.fillStyle = coat.bean;
    ctx.beginPath();
    ctx.ellipse(0, 2, 4.5, 3.3, 0, 0, TAU);
    ctx.fill();
    for (const x of [-5, 0, 5]) {
      ctx.beginPath();
      ctx.arc(x, x === 0 ? -4.6 : -3, 2.1, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
  if (gallop === 1) return;
  ctx.save();
  ctx.globalAlpha *= 1 - gallop;
  ctx.translate(foot.x, foot.y - PAD_DEPTH);
  ctx.rotate(pawAngle);
  ctx.strokeStyle = near ? coat.toeLine.near : coat.toeLine.far;
  ctx.lineWidth = 0.85;
  ctx.lineCap = 'round';
  for (const toe of [3.0, 6.4]) {
    ctx.beginPath();
    const x = toe + (toe - 4) * fan;
    ctx.moveTo(x, 4.05);
    ctx.quadraticCurveTo(x + 1.2, 2.5, toe + 0.8, 0.35 - fan);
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
/** 羽毛大尾上的毛尖位置（0 = 尾根，1 = 尾尖），两侧错开，不会读成锯齿。 */
const PLUME_LEFT = [0.24, 0.42, 0.60, 0.77, 0.92];
const PLUME_RIGHT = [0.17, 0.34, 0.52, 0.69, 0.86];

/** 羽毛大尾的外轮廓：大体是一条饱满的叶形，边缘上几缕毛尖顺着尾尖方向轻轻挑出来。 */
function plumeContour(left: Vec2[], right: Vec2[], points: Vec2[]): Path2D {
  const last = points.length - 1;
  const path = new Path2D();
  // 尾杆上任意位置、任意离心比例的点
  const at = (side: Vec2[], u: number, k: number): Vec2 => {
    const f = clamp(u, 0, 1) * last, i = Math.min(last - 1, Math.floor(f));
    return mixPoint(mixPoint(points[i], side[i], k), mixPoint(points[i + 1], side[i + 1], k), f - i);
  };
  const end = points[last], before = points[last - 1];
  const dx = end.x - before.x, dy = end.y - before.y, len = Math.hypot(dx, dy) || 1;
  const r = Math.hypot(left[last].x - end.x, left[last].y - end.y);
  const tip = { x: end.x + dx / len * r * 1.5, y: end.y + dy / len * r * 1.5 };
  const forward: [Vec2, Vec2, Vec2, Vec2, Vec2][] = [];
  const backward: [Vec2, Vec2, Vec2, Vec2, Vec2][] = [];
  for (const [side, tips, list] of [[left, PLUME_LEFT, forward], [right, PLUME_RIGHT, backward]] as const) {
    let u0 = 0;
    for (const u1 of tips) {
      const step = u1 - u0;
      // 毛根 → 外沿控制点 ×2 → 毛尖 → 收回到毛尖稍后方的浅凹口
      list.push([at(side, u0, u0 ? 0.98 : 1), at(side, u0 + step * 0.35, 1.10), at(side, u0 + step * 0.8, 1.14), at(side, u1 + 0.035, 1.11), at(side, u1, 0.98)]);
      u0 = u1;
    }
  }
  path.moveTo(left[0].x, left[0].y);
  for (const [, c1, c2, hair, notch] of forward) {
    path.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, hair.x, hair.y);
    path.lineTo(notch.x, notch.y);
  }
  path.quadraticCurveTo(left[last].x, left[last].y, tip.x, tip.y);
  const lastRight = backward[backward.length - 1];
  path.quadraticCurveTo(right[last].x, right[last].y, lastRight[4].x, lastRight[4].y);
  for (let i = backward.length - 1; i >= 0; i--) {
    const [root, c1, c2, hair] = backward[i];
    path.lineTo(hair.x, hair.y);
    path.bezierCurveTo(c2.x, c2.y, c1.x, c1.y, root.x, root.y);
  }
  path.closePath();
  return path;
}

export function drawProfileTail(ctx: CanvasRenderingContext2D, points: Vec2[], run: number, puff: number, profile: number, coat: Coat = SUMI_COAT, time = 0, stub = 0) {
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  const cap: Vec2[] = [];
  const last = points.length - 1;
  const style = coat.build?.tailStyle ?? 'normal';
  for (let i = 0; i <= last; i++) {
    const at = points[i];
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(last, i + 1)];
    const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    const tx = (after.x - before.x) / length, ty = (after.y - before.y) / length;
    const k = i / last;
    const seated = style === 'thick' ? lerp(6.4, 5.1, k) : lerp(5.5, 3.75, k);
    const walking = lerp(4.8 + 3.4 * Math.sin(k * Math.PI * 0.52), 5.6, run);
    let r = lerp(seated, walking, lerp(profile, 1, stub)) * puff * (coat.build?.tailWidth ?? 1) * (1 + (0.18 + 0.1 * FOLLOW_SHAPE.chub) * stub);
    if (style === 'thick') r *= 1.18;
    else if (style === 'sleek') r *= 0.84;
    else if (style === 'plume') {
      // 尾根细、中段最蓬、往尾尖收
      r *= lerp(0.72, 1, Math.min(1, k * 3)) * (1 + 0.42 * Math.sin(k * Math.PI * 0.9)) * lerp(1, 0.44, (Math.max(0, k - 0.55) / 0.45) ** 1.4);
    }
    left.push({ x: at.x - ty * r, y: at.y + tx * r });
    right.push({ x: at.x + ty * r, y: at.y - tx * r });
    if (i === last) {
      const capR = style === 'plume' ? r * 0.85 : r;
      for (const angle of [Math.PI / 4, Math.PI / 2, Math.PI * 3 / 4]) {
        cap.push({ x: at.x + capR * (tx * Math.sin(angle) - ty * Math.cos(angle)),
          y: at.y + capR * (ty * Math.sin(angle) + tx * Math.cos(angle)) });
      }
    }
  }
  const tailPath = style === 'plume' && last >= 4 ? plumeContour(left, right, points) : closedContour([...left, ...cap, ...right.reverse()]);
  const { seated, side } = coat.tail;
  const root = coat.tail.seatedRoot;
  if (!profile && root === undefined) {
    ctx.fillStyle = mixColor(seated, seated, 0);
    ctx.fill(tailPath);
  } else {
    // 坐姿尾巴沿尾杆渐变（尖 → 根），侧身则按上下方向
    const fur = profile ? ctx.createLinearGradient(0, points[last].y, 0, points[0].y)
      : ctx.createLinearGradient(points[last].x, points[last].y, points[0].x, points[0].y);
    const base = root ?? seated;
    fur.addColorStop(0, mixColor(seated, side[0], profile));
    fur.addColorStop(0.62, mixColor(mixColor2(seated, base, 0.45), side[1], profile));
    fur.addColorStop(1, mixColor(base, side[2], profile));
    ctx.fillStyle = fur;
    ctx.fill(tailPath);
  }

  if (last >= 2) {
    ctx.save();
    ctx.clip(tailPath);
    const isLight = coat.edgeShade > 0;
    const rim = ctx.createLinearGradient(points[0].x, points[0].y - 16, points[last].x, points[last].y + 12);
    if (style === 'plume') {
      rim.addColorStop(0, 'rgba(255,254,250,0.34)');
      rim.addColorStop(0.5, 'rgba(255,250,244,0.12)');
      rim.addColorStop(1, 'rgba(255,255,255,0)');
    } else {
      rim.addColorStop(0, isLight ? 'rgba(255,255,255,0.18)' : 'rgba(205,210,245,0.12)');
      rim.addColorStop(0.55, 'rgba(255,255,255,0)');
    }
    ctx.fillStyle = rim;
    ctx.fill(tailPath);
    if (style === 'plume') {
      // 尾杆向两侧斜梳的长毛：深浅交错，毛尖都朝尾尖
      ctx.lineCap = 'round';
      for (let i = 1; i < last - 1; i++) {
        const p = points[i], mid = points[i + 1], q = points[Math.min(last, i + 3)];
        for (const [side, k0, k1, light] of [[left, 0.06, 0.52, i % 2], [right, 0.10, 0.60, (i + 1) % 2]] as const) {
          // right 在 closedContour 分支里会被倒序，这里走的是羽毛分支，下标仍与 points 对应
          const a = mixPoint(p, side[i], k0), c = mixPoint(mid, side[i + 1], (k0 + k1) * 0.36), b = mixPoint(q, side[Math.min(last, i + 3)], k1);
          ctx.strokeStyle = light ? 'rgba(255,246,234,0.26)' : 'rgba(70,46,34,0.13)';
          ctx.lineWidth = light ? 1.7 : 2.2;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  if (coat.markings?.charms?.stardust && last >= 4) {
    // 尾尖融进夜色：靛蓝渐变里几颗星
    ctx.save();
    ctx.clip(tailPath);
    const a = points[Math.floor(last * 0.45)], b = points[last];
    const night = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    night.addColorStop(0, 'rgba(78,74,168,0)');
    night.addColorStop(1, 'rgba(104,98,206,0.72)');
    ctx.fillStyle = night;
    ctx.beginPath();
    ctx.rect(-400, -500, 800, 800);
    ctx.fill();
    for (const [u, side, r, phase] of [[0.42, 0.3, 0.7, 1.1], [0.56, -0.35, 1.0, 2.6], [0.70, 0.4, 0.75, 0.3], [0.82, -0.25, 1.15, 4.1], [0.95, 0.25, 0.9, 3.0]]) {
      const i = Math.round(u * last);
      const at = mixPoint(points[i], side > 0 ? left[i] : right[last - i], Math.abs(side));
      drawSparkle(ctx, at.x, at.y, r, phase, time);
    }
    ctx.restore();
  }
  const tailMark = coat.markings?.tail;
  if (tailMark && last >= 2) {
    ctx.save();
    ctx.clip(tailPath);
    const widthScale = coat.build?.tailWidth ?? 1;
    const drawTailBand = (u: number, halfLen: number, color: string, alpha = 1, feathered = false) => {
      const f = clamp(u, 0, 1) * last;
      const idx = Math.min(last - 1, Math.floor(f));
      const frac = f - idx;
      const p = mixPoint(points[idx], points[idx + 1], frac);
      const prev = points[Math.max(0, idx - 1)];
      const next = points[Math.min(last, idx + 2)];
      const dx = next.x - prev.x, dy = next.y - prev.y, len = Math.hypot(dx, dy) || 1;
      const tx = dx / len, ty = dy / len;
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.atan2(ty, tx));
      if (feathered) {
        const bg = ctx.createLinearGradient(-halfLen * 1.4, 0, halfLen * 1.4, 0);
        bg.addColorStop(0, 'rgba(0,0,0,0)');
        bg.addColorStop(0.28, color);
        bg.addColorStop(0.72, color);
        bg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.ellipse(0, 0, halfLen * 1.4, 15 * widthScale, 0, 0, TAU);
        ctx.fill();
      } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 0, halfLen, 14 * widthScale, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    };
    if (tailMark.kind === 'rings') {
      const stops = tailMark.tipColor ? [0.18, 0.34, 0.50, 0.66] : [0.22, 0.37, 0.52, 0.67, 0.81];
      for (const u of stops) {
        drawTailBand(u, 4.4, tailMark.color, 0.78, true);
      }
      if (tailMark.tipColor) {
        const tipStart = points[Math.max(0, last - 3)];
        const tipEnd = points[last];
        const grad = ctx.createLinearGradient(tipStart.x, tipStart.y, tipEnd.x, tipEnd.y);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.45, tailMark.tipColor);
        grad.addColorStop(1, tailMark.tipColor);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(tipEnd.x, tipEnd.y, 20 * widthScale, 0, TAU);
        ctx.fill();
      }
    } else if (tailMark.kind === 'tip') {
      const tipStart = points[Math.max(0, last - 2)];
      const tipEnd = points[last];
      const grad = ctx.createLinearGradient(tipStart.x, tipStart.y, tipEnd.x, tipEnd.y);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.35, tailMark.color);
      grad.addColorStop(1, tailMark.color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(tipEnd.x, tipEnd.y, 20 * widthScale, 0, TAU);
      ctx.fill();
    } else if (tailMark.kind === 'calico') {
      drawTailBand(0.24, 9.5, tailMark.orange, 0.94, true);
      drawTailBand(0.54, 10.5, tailMark.dark, 0.94, true);
      drawTailBand(0.84, 11.5, tailMark.orange, 0.94, true);
      // 尾尖橘色块里补一点柔和虎斑暗纹
      drawTailBand(0.86, 2.2, 'rgba(192,90,22,0.45)', 0.9, true);
    }
    ctx.restore();
  }
  if (coat.rimLight || coat.edgeShade > 0) {
    ctx.save();
    ctx.strokeStyle = coat.rimLight ?? `rgba(70,48,36,${coat.edgeShade * 0.85})`;
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';
    ctx.stroke(tailPath);
    ctx.restore();
  }
  drawInk(ctx, tailPath, coat, stub, 1.7);
}

function lerpPt(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function mixColor2(a: number, b: number, t: number) {
  const channel = (shift: number) => Math.round(lerp((a >> shift) & 255, (b >> shift) & 255, t)) << shift;
  return channel(16) | channel(8) | channel(0);
}
