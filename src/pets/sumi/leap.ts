import { clamp, lerp } from '../../core/math';
import type { PetState } from '../types';
import { actionLeg, type ProfileLeg } from './gait';

type Leap = NonNullable<PetState['leap']>;

// Fold into the haunches, lift the chest off the forefeet, then drive through the hind toes.
// Zero is toe-off, 0.5 is the apex and 1 is the first forepaw contact.
const beats = [-1, -0.34, 0, 0.16, 0.5, 0.78, 1, 1.30, 1.62, 2] as const;
type Track = readonly number[] & { readonly length: typeof beats.length };
function curve(phase: number) {
  let i = 0;
  while (i < beats.length - 2 && phase > beats[i + 1]) i++;
  const j = i + 1, span = beats[j] - beats[i];
  const t = clamp((phase - beats[i]) / span, 0, 1);
  // A flat interval pins a supporting paw. Elsewhere the shared tangent carries the
  // same velocity through a key, including across takeoff and touchdown.
  return (track: Track) => {
    const slope = (k: number) => {
      if (k === 0 || k === beats.length - 1) return 0;
      const before = (track[k] - track[k - 1]) / (beats[k] - beats[k - 1]);
      const after = (track[k + 1] - track[k]) / (beats[k + 1] - beats[k]);
      return before * after > 0 ? 2 * before * after / (before + after) : 0;
    };
    return lerp(track[i], track[j], t * t * (3 - 2 * t)) +
      span * t * (1 - t) * ((1 - t) * slope(i) - t * slope(j));
  };
}

// The soles stay in stage space. The shoulder and hip follow the moving spine.
const height = [0, 22, -13, -8, 0, 1, 2, 18, 12, 0] as const;
const pitch = [0, 0.10, 0.36, 0.27, 0.07, -0.10, -0.16, -0.10, 0.02, 0] as const;
const length = [1, 0.85, 1.03, 1.10, 0.93, 1.02, 1.03, 0.91, 0.94, 1] as const;
const arch = [0, 6, 2, 0, 8, 3, 1, 6, 4, 0] as const;
const headX = [0, -5, 6, 12, 8, 14, 11, 9, 3, 0] as const;
const headY = [0, 17, -22, -16, -1, 6, 12, 22, 10, 0] as const;
const tail = [-29, -9, 5, 15, -3, -21, -32, -37, -32, -26] as const;

const foreX = [38, 38, 51, 56, 35, 64, 48, 48, 48, 48] as const;
const foreLift = [0, 0, 26, 37, 36, 20, 0, 0, 0, 0] as const;
const foreStagger = [0, 0, 2, 4, 0, 2, 5, 0, 0, 0] as const;
const foreWrist = [0.04, 0.1, 0.46, 0.50, -0.42, 0.48, 0.11, 0.13, 0.08, 0.04] as const;
const hindX = [-43, -43, -43, -72, -22, -21, -33, -40, -43, -43] as const;
const hindLift = [0, 0, 0, 13, 36, 30, 17, 7, 0, 0] as const;
const hindStagger = [0, 0, 4, 4, 1, 0, 2, 4, 0, 0] as const;
const hindHock = [0.38, 1.02, -0.14, -0.76, 0.87, 1.04, 0.86, 0.89, 0.68, 0.38] as const;

export function leapCarriage(leap: Leap) {
  const phase = leap.stage === 'crouch' ? leap.t - 1 : leap.stage === 'land' ? 1 + leap.t : leap.t;
  const sample = curve(phase);
  // A steeper arc raises the shoulder a touch. Fade the correction at each
  // ground contact so changing from normalized flight velocity to rest is seamless.
  const slope = leap.stage === 'air' ? leap.rise * Math.sin(Math.PI * leap.t) : 0;
  return {
    height: sample(height), pitch: sample(pitch) + 0.09 * slope, length: sample(length),
    arch: sample(arch), headX: sample(headX), headY: sample(headY) - 4 * slope,
    tail: sample(tail), foreX: sample(foreX), foreLift: sample(foreLift), foreWrist: sample(foreWrist),
    hindX: sample(hindX), hindLift: sample(hindLift), hindHock: sample(hindHock),
    foreStagger: sample(foreStagger), hindStagger: sample(hindStagger),
  };
}
type Carriage = ReturnType<typeof leapCarriage>;

export function leapLeg(fore: boolean, near: boolean, leap: Leap, pose: Carriage): ProfileLeg {
  const along = ((fore ? 34 : -43) + 8) * pose.length;
  const root = {
    x: along - 8 - (near ? 0 : 2),
    y: (fore ? -59 : -62 - pose.arch * 0.45) + pose.height - along * pose.pitch,
  };
  const lift = fore ? pose.foreLift : pose.hindLift;
  const far = near ? 0 : 1;
  const airborne = leap.stage === 'air' ? Math.sin(Math.PI * leap.t) : 0;
  const foot = {
    x: (fore ? pose.foreX : pose.hindX) + far * (fore ? -6 - 5 * airborne : 6 + 3 * airborne),
    y: (near ? 4 : 2.5) - lift * (1 - 0.13 * far) - far * (fore ? pose.foreStagger : pose.hindStagger),
  };
  const pawAngle = (fore ? 0.52 : 0.35) * clamp(lift / 30, 0, 1);
  const leg = actionLeg(fore, near, root, foot, pawAngle, fore ? pose.foreWrist : pose.hindHock);
  leg.gallop = 0.42 * clamp(lift / 20, 0, 1);
  return leg;
}

/** Tail points use positive x behind the cat, as in the walking and running silhouettes. */
export function leapTail(k: number, pose: Carriage, flick = 0) {
  const along = -44 * pose.length;
  const baseX = 8 - along;
  const baseY = -73 - 0.5 * pose.arch + pose.height - along * pose.pitch;
  const sweep = 88 - Math.abs(pose.tail) * 0.32;
  return {
    x: baseX + k * sweep,
    y: baseY + pose.tail * k * k * (3 - 2 * k) + 10 * Math.sin(Math.PI * k) - 7 * flick * k ** 3,
  };
}
