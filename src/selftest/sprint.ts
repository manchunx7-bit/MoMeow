import type { ProfileLeg } from '../pets/sumi/gait';
import type { Vec2 } from '../pets/types';

type Check = (label: string, ok: boolean, detail?: string) => void;
function bend(a: Vec2, b: Vec2, c: Vec2) {
  const ax = b.x - a.x, ay = b.y - a.y, bx = c.x - b.x, by = c.y - b.y;
  return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * 180 / Math.PI;
}

/** Sample the final limbs during the real laser chase, including the shoulder and hock. */
export function sprintProbe(renderer: unknown) {
  const r = renderer as { profile: number; runAmt: number; g: { legs: ProfileLeg[] } };
  let sampled = 0, flight = 0, peakBend = 0, narrow = Infinity, wide = 0;
  const sample = () => {
    if (r.runAmt < 0.96 || r.profile < 0.99 || r.g.legs.length !== 4) return;
    sampled++;
    const paws = r.g.legs.map(leg => leg.foot);
    if (paws.every(point => point.y < -3)) flight++;
    const x = paws.map(point => point.x);
    const span = Math.max(...x) - Math.min(...x);
    narrow = Math.min(narrow, span);
    wide = Math.max(wide, span);
    for (const { root, knee, joint, foot } of r.g.legs) {
      const ball = { x: foot.x, y: foot.y - 5.6 };
      peakBend = Math.max(peakBend, bend(root, knee, joint), bend(knee, joint, ball));
    }
  };
  const verify = (check: Check) => {
    check('冲刺有腾空、收拢和舒展', sampled > 8 && flight > 0 && narrow < 66 && wide > 163,
      `腾空 ${flight} 帧，爪距 ${narrow.toFixed(0)}～${wide.toFixed(0)}`);
    check('跑动时肘和飞节都沿弧线弯曲', sampled > 8 && peakBend < 85, `最大转角 ${peakBend.toFixed(0)}°`);
  };
  return { sample, verify };
}
