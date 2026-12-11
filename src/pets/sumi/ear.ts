import { clamp, lerp } from '../../core/math';

export const HEAD_RX = 50;
export const HEAD_RY = 42;

export interface EarOpts {
  scale?: number;
  width?: number;
  round?: number;
  spread?: number;
  lynxTuft?: boolean;
  crooked?: number;
  headAspect?: number;
}

/** 耳根沿头骨转动，两个底角始终埋在头顶内。耳尖可以绕耳根摆动。 */
export function makeEar(side: -1 | 1, flat: number, yaw: number, opts: EarOpts = {}) {
  const scale = opts.scale ?? 1;
  const width = opts.width ?? 0.48;
  const round = opts.round ?? 0;
  const spread = opts.spread ?? 0.59;
  const crooked = opts.crooked ?? 0;
  const aspect = opts.headAspect ?? 1;

  const angle = side * spread + yaw * 0.80;
  const onSkull = (a: number) => ({
    x: HEAD_RX * 0.93 * aspect * Math.sin(a),
    y: (-HEAD_RY * 0.83 / Math.sqrt(aspect)) * Math.cos(a),
  });
  const root = onSkull(angle);
  const left = onSkull(angle - width);
  const right = onSkull(angle + width);

  // 抖耳与飞机耳可以叠加，接近活动极限时逐渐卸力。
  const earFlat = flat + (crooked ? (side > 0 ? crooked : -crooked * 0.25) : 0);
  const limit = earFlat < 0 ? 0.44 : 1.12;
  const bend = limit * Math.tanh(earFlat / limit);
  const rake = 0.18 + 0.96 * bend;
  const length = (34.5 + 6 * (1 - Math.cos(angle))) * (1 - 0.10 * Math.max(0, bend)) * scale;
  const tip = { x: root.x + side * length * Math.sin(rake), y: root.y - length * Math.cos(rake) };

  const tipSpread = lerp(0.15, 0.30, round);
  const midBulge = lerp(2.0, 4.0, round);
  const midPos = lerp(0.52, 0.56, round);
  const tipLift = lerp(1.1, 3.4, round);

  // 两只耳朵均从画面左侧的底角起笔，和脸的轮廓保持相同绕向。
  const shell = new Path2D();
  shell.moveTo(left.x, left.y);
  shell.quadraticCurveTo(lerp(left.x, tip.x, midPos) - midBulge * (side < 0 ? 1.6 : 0.35), lerp(left.y, tip.y, midPos) - midBulge,
    lerp(tip.x, left.x, tipSpread), lerp(tip.y, left.y, tipSpread));
  shell.quadraticCurveTo(tip.x, tip.y - tipLift, lerp(tip.x, right.x, tipSpread), lerp(tip.y, right.y, tipSpread));
  shell.quadraticCurveTo(lerp(right.x, tip.x, midPos) + midBulge * (side > 0 ? 1.6 : 0.35), lerp(right.y, tip.y, midPos) - midBulge, right.x, right.y);
  shell.closePath();

  // 耳廓、内耳共用形变，转成侧面时粉色部分随透视收窄。
  const perspective = 0.64 + 0.36 * Math.cos(angle);
  const innerWidth = 0.69 * perspective;
  const innerHeight = 0.72;
  const inner = new Path2D();
  inner.addPath(shell, new DOMMatrix([innerWidth, 0, 0, innerHeight, root.x * (1 - innerWidth), root.y * (1 - innerHeight)]));

  // 耳窝内侧向外翻起一条弯折。局部 y 轴从耳根指向耳尖，x 轴始终朝外。
  const dx = (tip.x - root.x) / length, dy = (tip.y - root.y) / length;
  const pocket = new Path2D();
  pocket.moveTo(-5.8, length * 0.16);
  pocket.bezierCurveTo(-4, length * 0.32, 1, length * 0.41, 2.5, length * 0.60);
  pocket.bezierCurveTo(4.2, length * 0.43, 5, length * 0.29, 5.5, length * 0.19);
  pocket.closePath();
  const cavity = new Path2D();
  cavity.addPath(pocket, new DOMMatrix([-dy * side * perspective, dx * side * perspective, dx, dy, root.x, root.y]));

  let tuft: Path2D | undefined;
  if (opts.lynxTuft) {
    const dx = tip.x - root.x, dy = tip.y - root.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
    tuft = new Path2D();
    // 主纤长微弯聪明毛
    tuft.moveTo(tip.x - nx * 1.4 - ux * 2.4, tip.y - ny * 1.4 - uy * 2.4);
    tuft.quadraticCurveTo(tip.x + ux * 3.0 + side * 0.3, tip.y + uy * 3.0 - 0.5, tip.x + ux * 6.8 + side * 0.9, tip.y + uy * 6.8);
    tuft.quadraticCurveTo(tip.x + ux * 2.6 - nx * 0.2, tip.y + uy * 2.6, tip.x + nx * 1.2 - ux * 2.2, tip.y + ny * 1.2 - uy * 2.2);
    tuft.closePath();
    // 外侧伴随的一撮短细绒毛尖
    const sx0 = tip.x + side * nx * 0.5 - ux * 2.0, sy0 = tip.y + side * ny * 0.5 - uy * 2.0;
    tuft.moveTo(sx0 - nx * 0.8, sy0 - ny * 0.8);
    tuft.quadraticCurveTo(tip.x + ux * 2.2 + side * 1.6, tip.y + uy * 2.2, tip.x + ux * 4.4 + side * 2.4, tip.y + uy * 4.4);
    tuft.quadraticCurveTo(tip.x + ux * 1.4 + side * 0.8, tip.y + uy * 1.4, sx0 + nx * 0.8, sy0 + ny * 0.8);
    tuft.closePath();
  }
  // 夹子穿在耳朵下三分之一处，和耳廓用同一条从耳根到耳尖的轴线。
  const pin = {
    x: lerp(root.x, tip.x, 0.30) - side * 0.9,
    y: lerp(root.y, tip.y, 0.30),
    tilt: Math.atan2(dx, -dy),
    fore: clamp(Math.cos(angle), 0.50, 1),
  };
  return { shell, inner, cavity, root, tip, tuft, pin };
}

export type CatEars = readonly [ReturnType<typeof makeEar>, ReturnType<typeof makeEar>];

/** 转到远侧的耳饰逐渐被额头挡住，轮廓外的部分始终保持不透明。 */
export function clipEarAccessory(ctx: CanvasRenderingContext2D, skull: Path2D, side: -1 | 1, yaw: number) {
  const turn = clamp((side * yaw - 0.10) / 0.34, 0, 1);
  if (turn <= 0) return;
  const offset = 26 * (1 - turn * turn * (3 - 2 * turn));
  const mask = new Path2D();
  mask.rect(-180, -180, 360, 360);
  mask.addPath(skull, new DOMMatrix().translate(0, offset));
  ctx.clip(mask, 'evenodd');
}
