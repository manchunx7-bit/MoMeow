import { clamp } from '../../core/math';
import { WALK_STRETCH_SECONDS } from '../../core/rhythm';

function rise(t: number, from: number, to: number) {
  const u = clamp((t - from) / (to - from), 0, 1);
  return u * u * u * (10 + u * (6 * u - 15));
}

/** The chest follows the reaching paws. The yawn closes before the paws gather. */
export function stretchPose(t: number, weight = 1) {
  const beat = (a: number, b: number, c: number, d: number) => weight * rise(t, a, b) * (1 - rise(t, c, d));
  return {
    gather: beat(0, 0.25, 0.33, 0.80),
    bow: beat(0.42, 1.45, 2.10, 3.22),
    yawn: beat(1.12, 1.82, 2.03, 2.69),
    squint: beat(0.24, 0.96, 2.50, 3.30),
    toes: beat(1.02, 1.60, 2.16, 2.54),
    tail: beat(0.57, 1.58, 2.20, 3.15),
    release: beat(2.26, 2.82, 2.92, WALK_STRETCH_SECONDS),
  };
}

/** Each forepaw gets one new landing mark at a time. The other paws keep their purchase. */
export function stretchPawMark(near: boolean, t: number): number | undefined {
  const reach = near ? 0.62 : 0.28;
  if (t < reach) return undefined;
  // The far toes peek out past the near foot even at desktop-icon scale.
  if (t < (near ? 2.94 : 2.59)) return near ? 80 : 102;
  return near ? 31 : 44;
}
