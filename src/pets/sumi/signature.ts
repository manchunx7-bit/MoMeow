import type { Vec2 } from '../types';
import { clamp, lerp, TAU } from '../../core/math';

/**
 * 每个形象的招牌细节：颈饰、额饰、毛里的星光、脸上的小东西。
 * 全部是纯绘制函数，坐标与摆动量由 SumiRenderer 传入。
 */

/** 项圈曲线的几何：两端按画面从左到右排列，hook 是吊坠的挂点。 */
export interface NeckLine {
  left: Vec2;
  mid: Vec2;
  right: Vec2;
  hook: Vec2;
  /** 挂点在曲线上的位置 0~1 */
  u: number;
  /** 朝向与侧身程度 */
  d: number;
  p: number;
}

type Trim = readonly [string, string, string, string];

/** 阴影参数不受变换影响，按当前缩放换算成设备像素。 */
function shadow(ctx: CanvasRenderingContext2D, blur: number, alpha: number, dy: number) {
  const k = ctx.getTransform().d;
  ctx.shadowColor = `rgba(0,0,0,${alpha})`;
  ctx.shadowBlur = blur * k;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = dy * k;
}
const noShadow = (ctx: CanvasRenderingContext2D) => { ctx.shadowColor = 'rgba(0,0,0,0)'; };

const along = (n: NeckLine, u: number): Vec2 => {
  const m = 1 - u;
  return { x: m * m * n.left.x + 2 * m * u * n.mid.x + u * u * n.right.x, y: m * m * n.left.y + 2 * m * u * n.mid.y + u * u * n.right.y };
};

function heartPath(ctx: CanvasRenderingContext2D | Path2D, x: number, y: number, r: number) {
  ctx.moveTo(x, y + r);
  ctx.bezierCurveTo(x - r * 1.9, y - r * 0.25, x - r * 0.95, y - r * 1.45, x, y - r * 0.45);
  ctx.bezierCurveTo(x + r * 0.95, y - r * 1.45, x + r * 1.9, y - r * 0.25, x, y + r);
}

// ───── 墨丸：毛里的星光 ─────

/** [脸上的经度, 高度, 大小, 闪烁相位]。避开眼睛和口鼻，集中在头顶一侧和两颊外缘。 */
const HEAD_STARS = [
  [-0.62, -26, 1.5, 0.2], [-0.36, -34, 0.9, 1.7], [-0.86, -14, 0.8, 3.1], [-0.14, -30, 0.7, 4.4],
  [0.30, -36, 1.0, 2.3], [0.58, -28, 0.7, 5.2], [0.88, -8, 0.9, 0.9], [-0.98, 12, 0.7, 2.9], [0.92, 16, 0.6, 4.0],
] as const;
/** 躯干上的星点，x 以半身宽为单位，y 以身高为单位。 */
export const BODY_STARS = [
  [-0.70, 0.22, 1.2, 0.4], [-0.46, 0.44, 0.7, 2.2], [0.62, 0.32, 1.0, 1.3], [0.80, 0.14, 0.7, 3.6], [-0.86, 0.10, 0.7, 5.0], [0.44, 0.58, 0.6, 4.3],
] as const;
export const SIDE_STARS = [
  [-52, -70, 1.3, 0.4], [-40, -80, 0.8, 2.2], [-30, -66, 0.7, 4.3], [-14, -76, 1.1, 1.3], [2, -68, 0.7, 3.6], [16, -78, 0.9, 5.0], [-46, -58, 0.7, 2.8],
] as const;

export function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, phase: number, t: number) {
  const glint = 0.5 + 0.5 * Math.sin(t * 1.35 + phase * 2.1);
  ctx.save();
  ctx.globalAlpha *= 0.42 + 0.58 * glint;
  ctx.translate(x, y);
  if (r > 0.85) {
    const s = r * (2.1 + 0.9 * glint);
    ctx.fillStyle = '#ffe9ad';
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.quadraticCurveTo(0, 0, s * 0.72, 0);
    ctx.quadraticCurveTo(0, 0, 0, s);
    ctx.quadraticCurveTo(0, 0, -s * 0.72, 0);
    ctx.quadraticCurveTo(0, 0, 0, -s);
    ctx.fill();
  }
  ctx.fillStyle = '#fff8e2';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export function drawHeadStars(ctx: CanvasRenderingContext2D, psi: number, t: number) {
  for (const [a, y, r, phase] of HEAD_STARS) {
    const facing = Math.cos(psi + a);
    if (facing < 0.12) continue;
    ctx.save();
    ctx.globalAlpha *= clamp(facing * 2.4, 0, 1);
    drawSparkle(ctx, Math.sin(psi + a) * 50, y, r, phase, t);
    ctx.restore();
  }
}

/** 胸前的一弯月牙白毛 */
export function drawMoonMark(ctx: CanvasRenderingContext2D, at: Vec2, size: number) {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(0.72);
  shadow(ctx, 5, 0, 0);
  ctx.shadowColor = 'rgba(255,226,150,0.55)';
  const fill = ctx.createLinearGradient(-size, -size, size, size);
  fill.addColorStop(0, '#fffdf2');
  fill.addColorStop(1, '#ffe3a0');
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(0, 0, size, 0.32, Math.PI - 0.32);
  ctx.quadraticCurveTo(0, size * 0.98, size * Math.cos(0.32), size * Math.sin(0.32));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ───── 脸上的小东西 ─────

/** 大橘嘴角的一粒米 */
export function drawRiceGrain(ctx: CanvasRenderingContext2D, psi: number) {
  const a = psi - 0.34;
  if (Math.cos(a) < 0.25) return;
  ctx.save();
  ctx.translate(Math.sin(a) * 46, 20.5);
  ctx.rotate(-0.62);
  ctx.scale(clamp(Math.cos(a), 0.5, 1), 1);
  shadow(ctx, 1.4, 0.34, 0.7);
  const rice = ctx.createLinearGradient(0, -1.8, 0, 1.8);
  rice.addColorStop(0, '#ffffff');
  rice.addColorStop(1, '#ece4d2');
  ctx.fillStyle = rice;
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.1, 1.75, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 虎仔颧骨上的创可贴：巡逻勋章 */
export function drawBandAid(ctx: CanvasRenderingContext2D, psi: number, y: number) {
  const a = psi + 0.70;
  const fore = Math.cos(a);
  if (fore < 0.2) return;
  ctx.save();
  ctx.translate(Math.sin(a) * 49, y);
  ctx.rotate(-0.42);
  ctx.scale(clamp(fore * 1.15, 0.4, 1), 1);
  shadow(ctx, 1.6, 0.30, 0.8);
  const strip = ctx.createLinearGradient(0, -3.2, 0, 3.2);
  strip.addColorStop(0, '#ffe3c4');
  strip.addColorStop(1, '#eeb98e');
  ctx.fillStyle = strip;
  ctx.beginPath();
  ctx.roundRect(-8.2, -3, 16.4, 6, 3);
  ctx.fill();
  noShadow(ctx);
  ctx.fillStyle = 'rgba(255,250,240,0.92)';
  ctx.beginPath();
  ctx.roundRect(-3, -2.5, 6, 5, 1);
  ctx.fill();
  ctx.fillStyle = 'rgba(168,104,66,0.55)';
  for (const x of [-6.1, -4.5, 4.5, 6.1]) for (const dy of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x, dy, 0.42, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** 泡芙的珍珠额饰：细链沿眉弓绕到耳后，蓝宝石正好垂在白色 V 字的尖上。 */
export function drawBrowGem(ctx: CanvasRenderingContext2D, psi: number, trim: Trim, sway: number) {
  const px = (a: number) => Math.sin(psi + a) * 50;
  const chain = (u: number): Vec2 => ({ x: px(u * 1.05), y: -29.5 - 5.5 * u * u + 2.4 * (1 - Math.abs(u)) });
  ctx.save();
  ctx.strokeStyle = 'rgba(236,226,250,0.88)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let i = -8; i <= 8; i++) {
    const at = chain(i / 8);
    if (i === -8) ctx.moveTo(at.x, at.y);
    else ctx.lineTo(at.x, at.y);
  }
  ctx.stroke();
  for (const u of [-0.78, -0.58, -0.38, -0.19, 0.19, 0.38, 0.58, 0.78]) {
    if (Math.cos(psi + u * 1.05) < 0.15) continue;
    const at = chain(u), r = Math.abs(u) < 0.25 ? 1.9 : 1.5;
    const pearl = ctx.createRadialGradient(at.x - 0.5, at.y - 0.6, 0.1, at.x, at.y, r);
    pearl.addColorStop(0, '#ffffff');
    pearl.addColorStop(0.6, '#f7efff');
    pearl.addColorStop(1, '#b9a9d4');
    ctx.fillStyle = pearl;
    ctx.beginPath();
    ctx.arc(at.x, at.y, r, 0, TAU);
    ctx.fill();
  }
  const top = chain(0);
  ctx.translate(top.x, top.y);
  ctx.rotate(sway * 0.5);
  ctx.scale(clamp(Math.cos(psi), 0.55, 1), 1);
  shadow(ctx, 2, 0.28, 0.8);
  ctx.fillStyle = '#efe8fb';
  ctx.beginPath();
  ctx.ellipse(0, 4.4, 4.2, 5.4, 0, 0, TAU);
  ctx.fill();
  noShadow(ctx);
  const gem = ctx.createRadialGradient(-1, 2.8, 0.3, 0, 4.6, 4.6);
  gem.addColorStop(0, trim[0]);
  gem.addColorStop(0.42, trim[1]);
  gem.addColorStop(1, trim[2]);
  ctx.fillStyle = gem;
  ctx.beginPath();
  ctx.ellipse(0, 4.4, 3.1, 4.2, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.ellipse(-1, 2.7, 0.9, 1.3, 0.4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 花卷的簪子：主花下垂着两串花瓣，跟着头晃。坐标原点在主花中心。 */
export function drawHairpinStrands(ctx: CanvasRenderingContext2D, sway: number, t: number) {
  for (const [x0, n, phase] of [[2.4, 3, 0], [7.2, 4, 0.9]] as const) {
    ctx.save();
    ctx.translate(x0, 4.5);
    ctx.strokeStyle = 'rgba(255,214,120,0.95)';
    ctx.lineWidth = 0.75;
    let bend = sway * 0.7 + Math.sin(t * 1.6 + phase) * 0.05;
    for (let i = 0; i < n; i++) {
      ctx.rotate(bend);
      bend *= 0.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 5.4);
      ctx.stroke();
      ctx.translate(0, 5.4);
      const r = 2.7 - i * 0.22;
      const petal = ctx.createLinearGradient(0, -r, 0, r * 1.5);
      petal.addColorStop(0, '#fff3f6');
      petal.addColorStop(1, i === n - 1 ? '#ff6f98' : '#ffa7bf');
      ctx.fillStyle = petal;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.8);
      ctx.bezierCurveTo(r * 1.4, -r * 0.5, r * 1.1, r, 0, r * 1.45);
      ctx.bezierCurveTo(-r * 1.1, r, -r * 1.4, -r * 0.5, 0, -r * 0.8);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ───── 颈饰 ─────

/** 大橘的饭兜：奶白棉布 + 橘色滚边 + 小鱼刺绣。系带由项圈那一段画。 */
export function drawRiceBib(ctx: CanvasRenderingContext2D, n: NeckLine, trim: Trim, sway: number, squash: number) {
  const { hook, p, d } = n;
  const w = lerp(25, 16, p), h = lerp(29, 23, p) * squash;
  ctx.save();
  ctx.translate(hook.x + d * p * 1.5, hook.y - 1.5);
  ctx.rotate(sway * 0.18 - d * p * 0.10);
  const cloth = (g: number) => {
    const c = new Path2D(), x = w - g, y = h - g;
    c.moveTo(-x * 0.86, g * 0.6);
    c.quadraticCurveTo(0, 6 + g * 0.5, x * 0.86, g * 0.6);
    c.bezierCurveTo(x * 1.18, y * 0.42, x * 0.92, y, 0, y);
    c.bezierCurveTo(-x * 0.92, y, -x * 1.18, y * 0.42, -x * 0.86, g * 0.6);
    c.closePath();
    return c;
  };
  shadow(ctx, 3.6, 0.24, 1.5);
  ctx.fillStyle = trim[1];
  ctx.fill(cloth(0));
  noShadow(ctx);
  const inner = cloth(2.3);
  const linen = ctx.createLinearGradient(-w * 0.5, 0, w * 0.5, h);
  linen.addColorStop(0, '#fffefa');
  linen.addColorStop(0.7, '#fff6e6');
  linen.addColorStop(1, '#f3dfc2');
  ctx.fillStyle = linen;
  ctx.fill(inner);
  ctx.strokeStyle = trim[2];
  ctx.globalAlpha *= 0.55;
  ctx.lineWidth = 0.75;
  ctx.setLineDash([1.8, 1.7]);
  ctx.stroke(cloth(3.9));
  ctx.setLineDash([]);
  ctx.globalAlpha /= 0.55;
  // 小鱼刺绣
  const s = lerp(1, 0.76, p);
  ctx.translate(0, h * 0.60);
  ctx.scale(s, s * squash);
  ctx.fillStyle = trim[0];
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.quadraticCurveTo(-2.4, -7, 4.6, 0);
  ctx.lineTo(9.4, -4.4);
  ctx.quadraticCurveTo(7.6, 0, 9.4, 4.4);
  ctx.lineTo(4.6, 0);
  ctx.quadraticCurveTo(-2.4, 7, -9, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 0.9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-4.6, 0, 2.8, -0.75, 0.75);
  ctx.moveTo(0.4, -1.6);
  ctx.quadraticCurveTo(1.3, 0, 0.4, 1.6);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-5.6, -0.9, 0.8, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * 虎仔的长巾尾：坐着时垂在身前一侧，侧身时从后颈向后飘，跑得越快拉得越直。
 * 画在躯干后面，转身换边的那一段正好被身体挡住。
 */
export function drawScarfTails(ctx: CanvasRenderingContext2D, n: NeckLine, trim: Trim, t: number, wind: number, sway: number, droop: number, tailSide: number) {
  const { d, p } = n;
  const back = d > 0 ? n.left : n.right;
  const turn = p * p * (3 - 2 * p);
  // 坐着时垂在猫尾巴的另一侧，两样东西不打架；tailSide 换边时从身体后面扫过去
  const lean0 = clamp(tailSide, -1, 1), centre = (n.left.x + n.right.x) / 2;
  const seatX = centre + (n.right.x - n.left.x) * 0.41 * lean0;
  const from = { x: lerp(seatX, back.x + d * 3, turn), y: lerp((n.left.y + n.right.y) / 2 + 3, back.y + 1, turn) };
  const way = lerp(lean0, -d, turn);
  const reach = lerp(1, 0.35, 1 - Math.abs(way)) * (1 + 0.34 * clamp(wind, 0, 1));
  for (const [len, w, lean, phase, light] of [[43, 5.4, 0.18, 1.3, false], [50, 6.2, -0.08, 0, true]] as const) {
    const N = 9, step = (len * reach) / N;
    const fly = clamp(wind, 0, 1);
    let x = from.x, y = from.y;
    const L: Vec2[] = [], R: Vec2[] = [];
    for (let i = 0; i <= N; i++) {
      const k = i / N;
      // 0 = 水平向外，π/2 = 垂直向下
      const rest = lerp(lerp(0.34, 1.12, k), lerp(-0.62, 0.42, k), turn) + lean + droop * 0.4;
      const blown = lerp(-0.66, -0.12, k) + lean * 0.8;
      const wave = Math.sin(t * lerp(1.9, 11, fly) - k * lerp(3.0, 5.4, fly) + phase) * lerp(0.17, 0.34, fly) * (0.25 + k);
      const angle = lerp(rest, blown, fly) + wave + sway * 0.35 * k;
      const dx = Math.cos(angle) * Math.sign(way || 1), dy = Math.sin(angle);
      const r = w * lerp(0.55, 1, Math.min(1, k * 1.8)) * (1 + 0.10 * Math.sin(k * 7 + phase));
      L.push({ x: x - dy * r, y: y + dx * r });
      R.push({ x: x + dy * r, y: y - dx * r });
      x += dx * step;
      y += dy * step;
    }
    const cloth = new Path2D();
    cloth.moveTo(L[0].x, L[0].y);
    for (let i = 1; i < N; i++) cloth.quadraticCurveTo(L[i].x, L[i].y, (L[i].x + L[i + 1].x) / 2, (L[i].y + L[i + 1].y) / 2);
    cloth.lineTo(L[N].x, L[N].y);
    // 燕尾剪口
    cloth.lineTo(lerp((L[N].x + R[N].x) / 2, (L[N - 2].x + R[N - 2].x) / 2, 0.62), lerp((L[N].y + R[N].y) / 2, (L[N - 2].y + R[N - 2].y) / 2, 0.62));
    cloth.lineTo(R[N].x, R[N].y);
    for (let i = N - 1; i > 0; i--) cloth.quadraticCurveTo(R[i].x, R[i].y, (R[i].x + R[i - 1].x) / 2, (R[i].y + R[i - 1].y) / 2);
    cloth.lineTo(R[0].x, R[0].y);
    cloth.closePath();
    ctx.save();
    shadow(ctx, 2.6, 0.18, 1.2);
    const dye = ctx.createLinearGradient(from.x, from.y, x, y);
    dye.addColorStop(0, trim[3]);
    dye.addColorStop(0.35, light ? trim[1] : trim[2]);
    dye.addColorStop(1, light ? trim[0] : trim[1]);
    ctx.fillStyle = dye;
    ctx.fill(cloth);
    noShadow(ctx);
    ctx.clip(cloth);
    // 顺着布料走的褶子和金线镶边
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(88,14,10,0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const at = { x: lerp(L[i].x, R[i].x, 0.42), y: lerp(L[i].y, R[i].y, 0.42) };
      if (i) ctx.lineTo(at.x, at.y);
      else ctx.moveTo(at.x, at.y);
    }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,226,150,0.85)';
    ctx.lineWidth = 1.1;
    for (const edge of [0.12, 0.88]) {
      ctx.beginPath();
      for (let i = 1; i <= N; i++) {
        const ex = lerp(L[i].x, R[i].x, edge), ey = lerp(L[i].y, R[i].y, edge);
        if (i > 1) ctx.lineTo(ex, ey);
        else ctx.moveTo(ex, ey);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}

/** 奶团子的真丝大蝴蝶结：饱满双环、两条长飘带、珍珠扣。 */
export function drawSilkBow(ctx: CanvasRenderingContext2D, n: NeckLine, trim: Trim, sway: number, t: number, lie: number) {
  const { hook, p, d } = n;
  const [hi, mid, dark, deep] = trim;
  const k = lerp(1.1, 0.88, p);
  ctx.save();
  ctx.translate(hook.x + d * p * 2, hook.y + lerp(6.5, 3, p));
  ctx.rotate(sway * 0.35);
  ctx.scale(k, k);
  const drop = 26 * (1 - 0.45 * lie);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(-side * (0.30 + 0.05 * Math.sin(t * 1.5 + side)) + sway * 0.25);
    const wave = Math.sin(t * 1.8 + side * 1.2) * 1.4;
    const tail = new Path2D();
    tail.moveTo(-2.4, 1);
    tail.bezierCurveTo(-4.6 + wave, drop * 0.36, -2.4 - wave, drop * 0.66, -4.8 + wave, drop);
    tail.lineTo(wave * 0.8, drop - 3.8);
    tail.lineTo(4.4 + wave, drop + 0.6);
    tail.bezierCurveTo(5.4 - wave, drop * 0.62, 3.2 + wave, drop * 0.34, 2.4, 1);
    tail.closePath();
    shadow(ctx, 2.2, 0.20, 1);
    const g = ctx.createLinearGradient(-3, 0, 4, drop);
    g.addColorStop(0, deep);
    g.addColorStop(0.32, mid);
    g.addColorStop(0.62, hi);
    g.addColorStop(1, mid);
    ctx.fillStyle = g;
    ctx.fill(tail);
    ctx.restore();
  }
  for (const side of [-1, 1]) {
    const loop = new Path2D();
    loop.moveTo(0, 0);
    loop.bezierCurveTo(side * 6, -12.5, side * 19, -13, side * 19.5, -3.2);
    loop.bezierCurveTo(side * 20, 5.6, side * 9, 9.6, 0, 0);
    shadow(ctx, 3, 0.22, 1.3);
    const g = ctx.createLinearGradient(side * 2, -9, side * 17, 7);
    g.addColorStop(0, dark);
    g.addColorStop(0.28, mid);
    g.addColorStop(0.55, hi);
    g.addColorStop(1, mid);
    ctx.fillStyle = g;
    ctx.fill(loop);
    noShadow(ctx);
    // 环内侧露出的深色里子和几道收向结心的褶
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(side * 3, -0.9);
    ctx.bezierCurveTo(side * 8, -6.2, side * 14.6, -6.6, side * 15.4, -2.8);
    ctx.bezierCurveTo(side * 14.4, 0.4, side * 8, 1.8, side * 3, -0.9);
    ctx.globalAlpha *= 0.50;
    ctx.fill();
    ctx.globalAlpha /= 0.50;
    ctx.strokeStyle = 'rgba(255,255,255,0.62)';
    ctx.lineWidth = 0.95;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * 5, -6.6);
    ctx.quadraticCurveTo(side * 11, -11, side * 16, -8.4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(16,40,92,0.30)';
    ctx.beginPath();
    ctx.moveTo(side * 3.4, 1.6);
    ctx.quadraticCurveTo(side * 8, 4.6, side * 12.5, 4.4);
    ctx.stroke();
  }
  shadow(ctx, 1.8, 0.24, 0.8);
  const knot = ctx.createLinearGradient(0, -5, 0, 5);
  knot.addColorStop(0, hi);
  knot.addColorStop(1, dark);
  ctx.fillStyle = knot;
  ctx.beginPath();
  ctx.roundRect(-4.3, -5, 8.6, 10, 3.6);
  ctx.fill();
  noShadow(ctx);
  const pearl = ctx.createRadialGradient(-0.9, -1, 0.2, 0, 0, 3);
  pearl.addColorStop(0, '#ffffff');
  pearl.addColorStop(0.62, '#f8f3ff');
  pearl.addColorStop(1, '#b8c2e2');
  ctx.fillStyle = pearl;
  ctx.beginPath();
  ctx.arc(0, 0, 2.8, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 花卷的红白拧绳 */
export function strokeTwistedCord(ctx: CanvasRenderingContext2D, n: NeckLine, color: string, shade: string) {
  const line = new Path2D();
  line.moveTo(n.left.x, n.left.y);
  line.quadraticCurveTo(n.mid.x, n.mid.y, n.right.x, n.right.y);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = shade;
  ctx.lineWidth = 8.2;
  ctx.stroke(line);
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.stroke(line);
  ctx.strokeStyle = 'rgba(255,247,238,0.96)';
  ctx.lineWidth = 2.3;
  for (let i = 0; i < 11; i++) {
    const at = along(n, (i + 0.5) / 11);
    ctx.beginPath();
    ctx.moveTo(at.x - 2.2, at.y + 2.6);
    ctx.quadraticCurveTo(at.x - 0.6, at.y - 0.2, at.x + 2.2, at.y - 2.6);
    ctx.stroke();
  }
  ctx.restore();
}

/** 挂在金币两侧的一对红流苏 */
export function drawTassels(ctx: CanvasRenderingContext2D, n: NeckLine, u: number, color: string, shade: string, sway: number, t: number) {
  for (const side of [-1, 1]) {
    const at = along(n, clamp(u + side * lerp(0.25, 0.17, n.p), 0.06, 0.94));
    ctx.save();
    ctx.translate(at.x, at.y + 2.4);
    ctx.rotate(sway * 0.6 + Math.sin(t * 1.7 + side) * 0.04);
    shadow(ctx, 1.6, 0.22, 0.8);
    const silk = ctx.createLinearGradient(0, 0, 0, 13);
    silk.addColorStop(0, color);
    silk.addColorStop(1, shade);
    ctx.fillStyle = silk;
    ctx.beginPath();
    ctx.moveTo(-1.5, 4);
    ctx.quadraticCurveTo(-3.4, 8, -3, 13);
    ctx.lineTo(-1.5, 12.3);
    ctx.lineTo(0, 13.4);
    ctx.lineTo(1.5, 12.3);
    ctx.lineTo(3, 13);
    ctx.quadraticCurveTo(3.4, 8, 1.5, 4);
    ctx.closePath();
    ctx.fill();
    noShadow(ctx);
    ctx.fillStyle = '#f6c94e';
    ctx.beginPath();
    ctx.arc(0, 2.6, 2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff3bd';
    ctx.beginPath();
    ctx.arc(-0.6, 2, 0.65, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

/** 银豆围巾上的铜质小鱼骨校徽 */
export function drawScarfBadge(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  shadow(ctx, 1.6, 0.30, 0.8);
  const brass = ctx.createRadialGradient(-1.6, -1.8, 0.3, 0, 0, 5);
  brass.addColorStop(0, '#fff6cf');
  brass.addColorStop(0.5, '#ecc061');
  brass.addColorStop(1, '#a06d1c');
  ctx.fillStyle = brass;
  ctx.beginPath();
  ctx.arc(0, 0, 4.7, 0, TAU);
  ctx.fill();
  noShadow(ctx);
  ctx.fillStyle = '#7a2436';
  ctx.beginPath();
  ctx.arc(0, 0, 3.4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffe9ae';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 1.05 : 2.5;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ───── 花色 ─────

/** 焦糖帽沿：沿原来的帽边再往下淌出几滴，滴头圆、滴身细。points 从左到右。 */
export function caramelDrips(path: Path2D, drips: readonly (readonly [x: number, y: number, w: number, len: number])[]) {
  for (const [x, y, w, len] of drips) {
    path.moveTo(x - w * 2, y - 3);
    path.bezierCurveTo(x - w * 1.1, y - 1, x - w, y + len * 0.3, x - w * 0.92, y + len * 0.72);
    path.bezierCurveTo(x - w * 1.05, y + len * 1.14, x + w * 1.05, y + len * 1.14, x + w * 0.92, y + len * 0.72);
    path.bezierCurveTo(x + w, y + len * 0.3, x + w * 1.1, y - 1, x + w * 2, y - 3);
    path.closePath();
  }
}

export function drawHeartPatch(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, shade: string, tilt = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r * 1.6);
  g.addColorStop(0, color);
  g.addColorStop(1, shade);
  ctx.fillStyle = g;
  ctx.beginPath();
  heartPath(ctx, 0, 0, r);
  ctx.fill();
  ctx.restore();
}

/** 美短侧腹的大理石旋纹：一笔由粗到细、向外打开的椭圆螺旋，心里是一团实色。 */
export function drawMarbleSwirl(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  const N = 34, L: Vec2[] = [], R: Vec2[] = [];
  for (let i = 0; i <= N; i++) {
    const k = i / N, a = -0.5 + k * TAU * 1.42, r = lerp(3.2, 17, k ** 0.86);
    const cx = Math.cos(a) * r * 1.3, cy = Math.sin(a) * r * 0.72;
    const w = lerp(2.7, 2.1, k) * Math.min(1, (1 - k) * 5) + 0.15;
    const nx = Math.cos(a), ny = Math.sin(a);
    L.push({ x: x + cx + nx * w, y: y + cy + ny * w });
    R.push({ x: x + cx - nx * w, y: y + cy - ny * w });
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(L[0].x, L[0].y);
  for (const q of L) ctx.lineTo(q.x, q.y);
  for (const q of R.reverse()) ctx.lineTo(q.x, q.y);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x + 0.6, y - 0.4, 4.6, 2.7, 0.1, 0, TAU);
  ctx.fill();
}

/**
 * 一圈长毛：沿下半圆铺开的毛束，每束根宽尖细、朝外下方垂。
 * 几层不同半径、错开相位叠起来就是蓬松的围脖。
 */
export function furRuff(cx: number, cy: number, rx: number, ry: number, locks: number, depth: number, phase: number, breath: number): Path2D {
  const path = new Path2D();
  const at = (u: number, k: number): Vec2 => {
    const a = u * Math.PI;
    return { x: cx - Math.cos(a) * rx * k, y: cy + Math.sin(a) * ry * k };
  };
  const a0 = at(0, 1);
  path.moveTo(a0.x, a0.y - 4);
  path.lineTo(a0.x, a0.y);
  for (let i = 0; i < locks; i++) {
    const u0 = i / locks, u1 = (i + 1) / locks, um = (u0 + u1) / 2;
    const long = depth * (1 + 0.28 * Math.sin(i * 2.4 + phase) + 0.03 * Math.sin(breath + i));
    // 毛尖偏向外侧下垂，左右两边对称地往外梳
    // 毛尖受重力往下坠，两侧的毛束因此朝外下方斜
    const lean = (0.5 - um) * 0.16;
    const tip = at(um + lean, 1 + long);
    const valley = at(u1, 1), belly0 = at(lerp(u0, um, 0.30), 1 + long * 0.62), belly1 = at(lerp(um, u1, 0.62), 1 + long * 0.50);
    path.quadraticCurveTo(belly0.x, belly0.y, tip.x, tip.y);
    path.quadraticCurveTo(belly1.x, belly1.y, valley.x, valley.y);
  }
  const a1 = at(1, 1);
  path.lineTo(a1.x, a1.y - 4);
  path.quadraticCurveTo(cx, cy - ry * 0.9, a0.x, a0.y - 4);
  path.closePath();
  return path;
}

export { heartPath };
