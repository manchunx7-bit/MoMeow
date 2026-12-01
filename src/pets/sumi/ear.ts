import { lerp } from '../../core/math';

export const HEAD_RX = 50;
export const HEAD_RY = 42;

/** 耳根沿头骨转动，两个底角始终埋在头顶内。耳尖可以绕耳根摆动。 */
export function makeEar(side: -1 | 1, flat: number, yaw: number) {
  const angle = side * 0.59 + yaw * 0.80;
  const onSkull = (a: number) => ({ x: HEAD_RX * 0.93 * Math.sin(a), y: -HEAD_RY * 0.83 * Math.cos(a) });
  const root = onSkull(angle);
  const left = onSkull(angle - 0.48);
  const right = onSkull(angle + 0.48);

  // 抖耳与飞机耳可以叠加，接近活动极限时逐渐卸力。
  const limit = flat < 0 ? 0.44 : 1.12;
  const bend = limit * Math.tanh(flat / limit);
  const rake = 0.18 + 0.96 * bend;
  const length = (34.5 + 6 * (1 - Math.cos(angle))) * (1 - 0.10 * Math.max(0, bend));
  const tip = { x: root.x + side * length * Math.sin(rake), y: root.y - length * Math.cos(rake) };

  // 两只耳朵均从画面左侧的底角起笔，和脸的轮廓保持相同绕向。
  const shell = new Path2D();
  shell.moveTo(left.x, left.y);
  shell.quadraticCurveTo(lerp(left.x, tip.x, 0.52) - 1.1, lerp(left.y, tip.y, 0.52) - 1.2,
    lerp(tip.x, left.x, 0.09), lerp(tip.y, left.y, 0.09));
  shell.quadraticCurveTo(tip.x, tip.y - 1.1, lerp(tip.x, right.x, 0.09), lerp(tip.y, right.y, 0.09));
  shell.quadraticCurveTo(lerp(right.x, tip.x, 0.52) + 1.1, lerp(right.y, tip.y, 0.52) - 1.2, right.x, right.y);
  shell.closePath();

  // 耳廓、内耳共用形变，转成侧面时粉色部分随透视收窄。
  const innerWidth = 0.58 * (0.64 + 0.36 * Math.cos(angle));
  const innerHeight = 0.58;
  const inner = new Path2D();
  inner.addPath(shell, new DOMMatrix([innerWidth, 0, 0, innerHeight, root.x * (1 - innerWidth), root.y * (1 - innerHeight)]));
  return { shell, inner, root, tip };
}
