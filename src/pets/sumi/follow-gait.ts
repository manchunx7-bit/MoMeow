import { clamp, lerp, TAU } from '../../core/math';
import type { ProfileLeg } from './gait';
import { SUMI_SCALE } from './gait';
import { footAt, type FootKey } from './gallop';
import { FOLLOW_SHAPE } from './follow-style';

export const followPawRadius = (fore: boolean) => (fore ? 9.8 : 9.4) + 1.2 * FOLLOW_SHAPE.chub;

// 短腿的步子小、步频高：慢的时候对角小碎步，快起来前后脚成对地蹦。
const TROT = 80;
const BOUND = 150;
const CADENCE = 4;
export const followRun = (speed: number) => clamp((Math.abs(speed) - 230) / 260, 0, 1);
export const followStride = (speed: number) =>
  Math.max(lerp(TROT, BOUND, followRun(speed)), Math.abs(speed) / (SUMI_SCALE * CADENCE));

const wave = (phase: number, peak: number) => Math.cos(TAU * (phase - peak));
const bump = (phase: number, peak: number, width: number) => {
  const d = Math.abs(((phase - peak + 1.5) % 1) - 0.5);
  return d >= width ? 0 : Math.cos(d / width * Math.PI / 2) ** 2;
};

/** 0.95 是腾空舒展的最高点，0.27 前爪接地，0.45 团身，0.6 后爪蹬地。头和尾巴都比身体慢一拍。 */
export function followPose(phase: number, run: number, moving: number, brake: number, slope: number, stride: number) {
  const gait = moving * (1 - brake);
  const fast = gait * run, slow = gait * (1 - run);
  const step = Math.cos(2 * TAU * (phase - 0.17));
  return {
    phase, run, gait, slope, brake, stride,
    // 后脚还在蹬时身体先升，前爪着地后再往下沉，起落之间没有折角。
    lift: fast * (18 * bump(phase, 0.94, 0.37) + 3 * bump(phase, 0.44, 0.22)) + slow * 2.6 * (1 + step),
    back: 9 + 5 * FOLLOW_SHAPE.chub + fast * 2.6 * Math.cos(2 * TAU * (phase - 0.29)) + 5 * brake,
    arch: fast * 5 * Math.max(0, wave(phase, 0.46)) ** 2,
    pitch: 0.02 + fast * 0.13 * wave(phase, 0.8) - 0.17 * brake,
    stretch: 0.85 + fast * 0.1 * wave(phase, 0.96) - 0.03 * brake,
    headX: 30 + fast * 3.5 * wave(phase, 0.06) + 5 * brake,
    headY: -95 + 5 * FOLLOW_SHAPE.chub + fast * 4.2 * wave(phase, 0.68) - slow * 1.5 * Math.cos(2 * TAU * (phase - 0.05)) + 5 * brake,
    nod: fast * 0.055 * wave(phase, 0.22) + slow * 0.035 * Math.sin(TAU * phase) + 0.07 * brake,
    ear: fast * 0.26 * wave(phase, 0.76) + slow * 0.05 * step,
  };
}
type Pose = ReturnType<typeof followPose>;

function boundTrack(fore: boolean, stride: number): FootKey[] {
  const d = clamp(44 / stride, 0.1, 0.2);
  return fore
    ? [[0, 50, 17], [0.12, 50, 8], [0.2, 42, 0, -stride], [0.2 + d, 42 - stride * d, 0, -stride],
      [0.5, 12, 13], [0.67, 24, 18], [0.86, 45, 18]]
    : [[0, -67, 16], [0.09, -61, 16], [0.27, -45, 14], [0.42, -23, 8], [0.52, -18, 0, -stride],
      [0.52 + d, -18 - stride * d, 0, -stride], [0.8, -68, 8], [0.92, -69, 13]];
}

export function followLeg(fore: boolean, near: boolean, pose: Pose): ProfileLeg {
  const { phase, run, gait, stride, brake } = pose;
  const lane = near ? -4 : fore ? 8 + 6 * run : 8;
  const bound = footAt(boundTrack(fore, stride), phase - (near ? 0 : 0.04));
  // 小碎步：对角的两只脚同时着地，各占半圈。
  const p = (phase + (fore === near ? 0 : 0.5) + (fore ? 0 : 0.04)) % 1;
  const swing = p < 0.5 ? 0 : (p - 0.5) * 2;
  const reach = stride / 4;
  const trotX = p < 0.5 ? reach - stride * p : -reach * Math.cos(Math.PI * swing);
  const trotLift = 11 * Math.sin(Math.PI * swing);
  const center = fore ? 22 : -37;
  const x = lerp(center, lerp(center + trotX, bound.x, run), gait) + lane + brake * (fore ? 13 : 9);
  const lift = gait * lerp(trotLift, bound.y, run);
  // 着地的脚掌留在地面，离地后才跟着身体腾起来。
  const grounded = clamp(1 - lift / 7, 0, 1);
  const foot = { x, y: (near ? 4 : 0) + pose.lift * grounded - lift };
  const along = (fore ? 33 : -29) * pose.stretch;
  const root = { x: along - 8 + (near ? 0 : 4), y: (fore ? -54 : -57) + pose.back - along * pose.pitch };
  const dx = foot.x - root.x, dy = foot.y - followPawRadius(fore) - root.y;
  const jointAt = (t: number, bend: number) =>
    ({ x: root.x + t * dx + bend * dy, y: root.y + t * dy - bend * dx });
  const fold = clamp(lift / 18, 0, 1);
  const knee = jointAt(0.4, fore ? -0.05 - 0.05 * fold : 0.07 + 0.05 * fold);
  const joint = jointAt(0.76, fore ? -0.03 - 0.03 * fold : 0.02);
  return { walking: false, fore, near, root, knee, joint, foot, pawAngle: 0, gallop: 1,
    bean: fore && !near ? gait * run * clamp((x - 44) / 8, 0, 1) * clamp((lift - 6) / 8, 0, 1) : 0 };
}

/** 小跑时尾巴竖成问号，蹦起来时整条往后甩，尾尖最后才到。 */
export function followTail(k: number, pose: Pose, flick: number) {
  const { phase, run, gait, brake } = pose;
  const sway = Math.sin(TAU * phase - 1.9 * k) * gait;
  const whip = -wave(phase - 0.13 * k, 0.86) * gait * run;
  const root = 32 * pose.stretch;
  const t = 1 - k;
  const arc = (a: number, b: number, c: number, d: number) =>
    t ** 3 * a + 3 * t * t * k * b + 3 * t * k * k * c + k ** 3 * d;
  return {
    x: arc(8 + root, 85, 104, 71) + k * k * (5 * sway * (1 - run) + 7 * flick - 12 * brake),
    y: arc(-72 + pose.back + root * pose.pitch, -81, -140, -137)
      + k * k * (9 * whip - 9 * flick - 8 * brake),
  };
}
