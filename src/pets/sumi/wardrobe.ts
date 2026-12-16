import { clamp, lerp, TAU } from '../../core/math';
import type { AccessoryId } from '../types';
import { clipEarAccessory, type CatEars } from './ear';

/**
 * 衣橱配饰绘制
 * ------------------------------------------------------------
 * 全部在「头部坐标系」里画（已随头部平移/旋转/缩放），帽子贴着头顶、眼镜贴着真实眼睛位置：
 *  · 镜片大小、间距跟随每个品种的眼睛参数（大眼布偶不会被小镜片框住一半）
 *  · 转头时镜片随眼睛在球面上移动、近大远小，镜腿只画到脸侧
 *  · 帽子随转头在头顶滑动，尖端的毛球有一点惯性摆动
 */

export type WardrobeItem = AccessoryId | 'focusGlasses';

export interface WardrobeEye {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** 透视收窄系数（正对 1，转向远侧变小） */
  fore: number;
}

export interface WardrobeGeo {
  psi: number;
  /** 头顶在当前坐标系中的 y */
  top: number;
  /** 头骨半宽 */
  headRx: number;
  crown: { x: number; y: number };
  ears: CatEars;
  earFlowers: readonly [boolean, boolean];
  /** [左眼, 右眼]，已换算到当前坐标系 */
  eyes: [WardrobeEye, WardrobeEye];
  time: number;
  /** 头部摆动量（弧度），驱动毛球/帽尖的惯性 */
  sway: number;
  /** 头骨轮廓（与当前坐标系一致），用来把发箍、耳机、链子裁在头上，绕到脑后的部分不穿帮 */
  skull: Path2D;
}

const HATS: ReadonlySet<WardrobeItem> = new Set<WardrobeItem>([
  'strawHat', 'sleepCap', 'christmasHat', 'crown', 'beret', 'witchHat', 'flowerCrown',
  'knitBeanie', 'topHat', 'partyHat', 'rubberDuck', 'reindeerAntlers', 'headphones', 'hardHat',
]);

/** 会盖住头顶小道具（大橘的小橘子）的配饰 */
export const coversHeadTop = (item: WardrobeItem | null | undefined) => !!item && HATS.has(item);

/** 软帽帽口压住耳根，耳尖自然从两侧露出。 */
export const wearsSoftCap = (item: WardrobeItem | null | undefined) =>
  item === 'christmasHat' || item === 'sleepCap' || item === 'knitBeanie' || item === 'beret';

export function drawWardrobe(ctx: CanvasRenderingContext2D, item: WardrobeItem | null, geo: WardrobeGeo) {
  if (!item) return;
  switch (item) {
    case 'sunglasses': return drawSunglasses(ctx, geo);
    case 'roundGlasses': return drawRoundGlasses(ctx, geo, '#2b211c', 2.3, 'rgba(214,232,255,0.16)');
    case 'focusGlasses': return drawRoundGlasses(ctx, geo, '#b4883f', 1.7, 'rgba(255,244,214,0.18)');
    case 'heartGlasses': return drawHeartGlasses(ctx, geo);
    case 'starCharm': return; // 挂在项圈上，由渲染器在颈部绘制
    case 'workBadge': return; // 同上：工牌挂在项圈下
    case 'festivalBow': return drawFestivalBow(ctx, geo);
    case 'monocle': return drawMonocle(ctx, geo);
    case 'halo': return drawHalo(ctx, geo);
    case 'reindeerAntlers': return drawAntlers(ctx, geo);
    case 'headphones': return drawHeadphones(ctx, geo);
    case 'flowerCrown': return drawFlowerCrown(ctx, geo);
  }
  ctx.save();
  // 帽子跟着头顶在球面上滑动：转头时偏向朝向一侧并略微收窄
  ctx.translate(geo.crown.x, geo.crown.y + 2.3);
  ctx.scale(geo.headRx / 50 * (1 - Math.abs(Math.sin(geo.psi)) * 0.12), 1);
  const wobble = Math.sin(geo.time * 1.9) * 0.6 + clamp(geo.sway, -0.5, 0.5) * 14;
  switch (item) {
    case 'christmasHat': drawChristmasHat(ctx, wobble); break;
    case 'sleepCap': drawSleepCap(ctx, wobble); break;
    case 'strawHat': drawStrawHat(ctx); break;
    case 'crown': drawCrown(ctx); break;
    case 'beret': drawBeret(ctx); break;
    case 'witchHat': drawWitchHat(ctx, wobble); break;
    case 'knitBeanie': drawKnitBeanie(ctx, wobble); break;
    case 'topHat': drawTopHat(ctx); break;
    case 'partyHat': drawPartyHat(ctx, wobble); break;
    case 'rubberDuck': drawRubberDuck(ctx, geo); break;
    case 'hardHat': drawHardHat(ctx); break;
  }
  ctx.restore();
}

/* ─────────────── 通用小部件 ─────────────── */

/** 落在头上的柔和接触阴影 */
function contactShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a = 0.22) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(30,18,24,${a})`);
  g.addColorStop(0.6, `rgba(30,18,24,${a * 0.45})`);
  g.addColorStop(1, 'rgba(30,18,24,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 毛绒帽边：胶囊形主体 + 上下两排小绒团，同一渐变填充，叠加处不露缝 */
function furBand(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, h: number, tint = '#f4efe8') {
  const r = h / 2;
  const g = ctx.createLinearGradient(0, y - r - 2, 0, y + r + 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.45, tint);
  g.addColorStop(1, '#cfc6bb');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x0 + r, y - r);
  ctx.lineTo(x1 - r, y - r);
  ctx.arc(x1 - r, y, r, -Math.PI / 2, Math.PI / 2);
  ctx.lineTo(x0 + r, y + r);
  ctx.arc(x0 + r, y, r, Math.PI / 2, Math.PI * 1.5);
  const n = Math.max(3, Math.round((x1 - x0) / 5.2));
  for (let i = 0; i <= n; i++) {
    const x = lerp(x0 + r * 0.7, x1 - r * 0.7, i / n);
    const jitter = (i % 2 ? 0.5 : -0.3);
    ctx.moveTo(x + r * 0.46, y - r * 0.62 + jitter);
    ctx.arc(x, y - r * 0.62 + jitter, r * 0.46, 0, TAU);
    ctx.moveTo(x + r * 0.42, y + r * 0.7 - jitter);
    ctx.arc(x, y + r * 0.7 - jitter, r * 0.42, 0, TAU);
  }
  ctx.fill();
  // 几缕绒毛纹理
  ctx.strokeStyle = 'rgba(160,148,136,0.35)';
  ctx.lineWidth = 0.7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 1; i < n; i += 2) {
    const x = lerp(x0 + r, x1 - r, i / n);
    ctx.moveTo(x - 1, y + 1.5);
    ctx.lineTo(x + 0.8, y - 0.8);
  }
  ctx.stroke();
}

/** 绒毛小球 */
function pompom(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, base = '#f6f1ea') {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.15);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.55, base);
  g.addColorStop(1, '#bdb3a8');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.86, 0, TAU);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.3;
    const bx = x + Math.cos(a) * r * 0.62, by = y + Math.sin(a) * r * 0.62;
    ctx.moveTo(bx + r * 0.38, by);
    ctx.arc(bx, by, r * 0.38, 0, TAU);
  }
  ctx.fill();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, inner = 0.45) {
  ctx.moveTo(x, y - r);
  for (let i = 1; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * inner : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}

/* ─────────────── 帽子 ─────────────── */

function drawChristmasHat(ctx: CanvasRenderingContext2D, wobble: number) {
  ctx.rotate(-0.1);
  contactShadow(ctx, 0, 6, 28, 7);
  const tipX = 31 + wobble * 0.6, tipY = -12 + Math.abs(wobble) * 0.2;
  // 红色帽身：从帽檐向上鼓起，越过头顶后软软地垂向右侧
  const body = new Path2D();
  body.moveTo(-21, 1);
  body.bezierCurveTo(-21, -19, -10, -35, 6, -35);
  body.bezierCurveTo(19, -35, tipX - 4, tipY - 14, tipX, tipY - 1);
  body.lineTo(tipX - 4.5, tipY + 1);
  body.bezierCurveTo(tipX - 8, tipY - 7, 17, -22, 12, -16);
  body.bezierCurveTo(16, -10, 19, -4, 21, 1);
  body.closePath();
  const red = ctx.createLinearGradient(-20, -32, 22, 2);
  red.addColorStop(0, '#ff6f6c');
  red.addColorStop(0.45, '#e2343f');
  red.addColorStop(1, '#a51b2b');
  ctx.fillStyle = red;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  const hi = ctx.createRadialGradient(-7, -24, 1, -7, -22, 17);
  hi.addColorStop(0, 'rgba(255,255,255,0.34)');
  hi.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hi;
  ctx.fillRect(-30, -45, 60, 50);
  // 折痕阴影
  ctx.strokeStyle = 'rgba(110,10,25,0.4)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(10, -14);
  ctx.quadraticCurveTo(17, -24, tipX - 3, tipY - 2);
  ctx.stroke();
  ctx.restore();
  furBand(ctx, -25, 25, 1.5, 10);
  pompom(ctx, tipX + 0.5, tipY + 2, 6.4);
}

function drawSleepCap(ctx: CanvasRenderingContext2D, wobble: number) {
  ctx.rotate(0.08);
  contactShadow(ctx, 0, 6, 27, 7);
  const tipX = -36 + wobble * 0.5, tipY = 2 + Math.abs(wobble) * 0.3;
  // 软塌塌的睡帽：越过头顶后整个垂到左耳边
  const body = new Path2D();
  body.moveTo(21, 1);
  body.bezierCurveTo(21, -20, 9, -33, -7, -33);
  body.bezierCurveTo(-24, -33, tipX - 2, -18, tipX, tipY);
  body.lineTo(tipX + 5, tipY + 0.5);
  body.bezierCurveTo(tipX + 6, -10, -22, -20, -14, -15);
  body.bezierCurveTo(-17, -9, -20, -4, -21, 1);
  body.closePath();
  const blue = ctx.createLinearGradient(18, -30, -30, 4);
  blue.addColorStop(0, '#a9b4ff');
  blue.addColorStop(0.5, '#6f7ce0');
  blue.addColorStop(1, '#4552aa');
  ctx.fillStyle = blue;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  const hi = ctx.createRadialGradient(6, -24, 1, 6, -22, 16);
  hi.addColorStop(0, 'rgba(255,255,255,0.32)');
  hi.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hi;
  ctx.fillRect(-40, -45, 70, 50);
  // 小星星和圆点花纹
  ctx.fillStyle = 'rgba(255,240,170,0.92)';
  ctx.beginPath();
  star(ctx, 8, -22, 3.2);
  star(ctx, -12, -26, 2.4);
  star(ctx, -28, -10, 2.2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  for (const [x, y] of [[-2, -14], [14, -10], [-20, -20], [-4, -28], [-31, -2]]) {
    ctx.moveTo(x + 1.1, y);
    ctx.arc(x, y, 1.1, 0, TAU);
  }
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,30,90,0.35)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-12, -13);
  ctx.quadraticCurveTo(-24, -18, tipX + 3, tipY - 4);
  ctx.stroke();
  ctx.restore();
  // 罗纹帽边
  const band = ctx.createLinearGradient(0, -4, 0, 7);
  band.addColorStop(0, '#eef0ff');
  band.addColorStop(1, '#b8bfeb');
  ctx.fillStyle = band;
  ctx.beginPath();
  ctx.roundRect(-24, -3.5, 48, 9, 4.5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,120,200,0.45)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let x = -20; x <= 20; x += 4) {
    ctx.moveTo(x, -1.5);
    ctx.lineTo(x, 3.5);
  }
  ctx.stroke();
  pompom(ctx, tipX + 1.5, tipY + 3, 5.6, '#f3eeff');
}

function drawStrawHat(ctx: CanvasRenderingContext2D) {
  ctx.rotate(-0.08);
  contactShadow(ctx, 0, 7, 34, 8, 0.26);
  // 宽帽檐
  const brimY = 2;
  const brim = ctx.createRadialGradient(0, brimY - 2, 8, 0, brimY, 40);
  brim.addColorStop(0, '#c79443');
  brim.addColorStop(0.35, '#eec46e');
  brim.addColorStop(0.85, '#f7d88f');
  brim.addColorStop(1, '#d9a650');
  ctx.fillStyle = brim;
  ctx.beginPath();
  ctx.ellipse(0, brimY, 38, 9.5, 0, 0, TAU);
  ctx.fill();
  // 编织纹：一圈圈细线
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, brimY, 38, 9.5, 0, 0, TAU);
  ctx.clip();
  ctx.strokeStyle = 'rgba(165,112,40,0.32)';
  ctx.lineWidth = 0.7;
  for (let k = 0.62; k < 1; k += 0.1) {
    ctx.beginPath();
    ctx.ellipse(0, brimY, 38 * k, 9.5 * k, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(170,115,40,0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, brimY, 38, 9.5, 0, 0.05, Math.PI - 0.05);
  ctx.stroke();
  // 帽冠
  const crown = new Path2D();
  crown.moveTo(-19, 1);
  crown.bezierCurveTo(-20, -12, -13, -19, 0, -19);
  crown.bezierCurveTo(13, -19, 20, -12, 19, 1);
  crown.ellipse(0, 1, 19, 4.2, 0, 0, Math.PI);
  crown.closePath();
  const cg = ctx.createLinearGradient(-18, -18, 16, 4);
  cg.addColorStop(0, '#fbe3a2');
  cg.addColorStop(0.55, '#eabd63');
  cg.addColorStop(1, '#c6913f');
  ctx.fillStyle = cg;
  ctx.fill(crown);
  ctx.save();
  ctx.clip(crown);
  ctx.strokeStyle = 'rgba(160,105,35,0.28)';
  ctx.lineWidth = 0.7;
  for (let y = -15; y < 2; y += 3) {
    ctx.beginPath();
    ctx.moveTo(-22, y);
    ctx.quadraticCurveTo(0, y - 2.5, 22, y);
    ctx.stroke();
  }
  // 丝带
  const rib = ctx.createLinearGradient(0, -6, 0, 2);
  rib.addColorStop(0, '#f2725c');
  rib.addColorStop(1, '#c2402f');
  ctx.fillStyle = rib;
  ctx.beginPath();
  ctx.moveTo(-22, -5.5);
  ctx.quadraticCurveTo(0, -8, 22, -5.5);
  ctx.lineTo(22, 1.5);
  ctx.quadraticCurveTo(0, 5, -22, 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // 丝带小结 + 两条飘带
  ctx.fillStyle = '#d9503c';
  ctx.beginPath();
  ctx.moveTo(14, -1);
  ctx.quadraticCurveTo(19, 4, 17, 9);
  ctx.lineTo(14.5, 7.5);
  ctx.lineTo(12.5, 9.5);
  ctx.quadraticCurveTo(13, 4, 12, -1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ef6a55';
  ctx.beginPath();
  ctx.ellipse(13.5, -2, 3, 2.6, 0, 0, TAU);
  ctx.fill();
  // 冠顶高光
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.ellipse(-7, -13, 6, 2.6, -0.35, 0, TAU);
  ctx.fill();
}

function drawCrown(ctx: CanvasRenderingContext2D) {
  ctx.translate(5, 3);
  ctx.rotate(0.16);
  contactShadow(ctx, 0, 2, 18, 5);
  const body = new Path2D();
  body.moveTo(-15, 0);
  body.lineTo(-16.5, -19);
  body.lineTo(-8, -9.5);
  body.lineTo(0, -22);
  body.lineTo(8, -9.5);
  body.lineTo(16.5, -19);
  body.lineTo(15, 0);
  body.quadraticCurveTo(0, 3, -15, 0);
  body.closePath();
  const gold = ctx.createLinearGradient(-14, -20, 14, 2);
  gold.addColorStop(0, '#fff3b0');
  gold.addColorStop(0.45, '#f6c93f');
  gold.addColorStop(1, '#c48a1a');
  ctx.fillStyle = gold;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = 'rgba(150,95,10,0.28)';
  ctx.beginPath();
  ctx.moveTo(-16, -5.5);
  ctx.quadraticCurveTo(0, -3, 16, -5.5);
  ctx.lineTo(16, 4);
  ctx.lineTo(-16, 4);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#a87318';
  ctx.lineWidth = 1;
  ctx.lineJoin = 'round';
  ctx.stroke(body);
  // 尖顶小珠
  for (const [x, y] of [[-16.5, -19], [0, -22], [16.5, -19]] as const) {
    const b = ctx.createRadialGradient(x - 0.8, y - 0.8, 0.2, x, y, 2.6);
    b.addColorStop(0, '#ffffff');
    b.addColorStop(1, '#f2c84a');
    ctx.fillStyle = b;
    ctx.beginPath();
    ctx.arc(x, y, 2.4, 0, TAU);
    ctx.fill();
  }
  // 宝石
  const gem = (x: number, y: number, r: number, c0: string, c1: string) => {
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 0.2, x, y, r);
    g.addColorStop(0, c0);
    g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 1.1, 0, 0, TAU);
    ctx.fill();
  };
  gem(0, -3.2, 2.9, '#ff9aa8', '#c8243e');
  gem(-9, -2.6, 2, '#a8dcff', '#2f78c9');
  gem(9, -2.6, 2, '#b8ffcf', '#249a5a');
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-6, -12, 1.4, 4, 0.5, 0, TAU);
  ctx.fill();
}

function drawBeret(ctx: CanvasRenderingContext2D) {
  ctx.translate(3, 4);
  ctx.rotate(0.2);
  contactShadow(ctx, 0, 3, 26, 6);
  // 帽口
  ctx.fillStyle = '#7d1f2a';
  ctx.beginPath();
  ctx.ellipse(0, 0, 21, 4.5, 0, 0, TAU);
  ctx.fill();
  // 软塌的帽身，向右侧耷拉
  const body = new Path2D();
  body.moveTo(-21, -1);
  body.bezierCurveTo(-28, -8, -22, -19, -3, -19);
  body.bezierCurveTo(18, -19, 33, -11, 29, -3);
  body.bezierCurveTo(26, 2, 14, 0, 6, -1.5);
  body.quadraticCurveTo(-8, -3, -21, -1);
  body.closePath();
  const g = ctx.createRadialGradient(-6, -15, 2, 2, -8, 32);
  g.addColorStop(0, '#f06a72');
  g.addColorStop(0.55, '#cc3a48');
  g.addColorStop(1, '#8e2231');
  ctx.fillStyle = g;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  ctx.strokeStyle = 'rgba(90,10,25,0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-18, -3);
  ctx.quadraticCurveTo(8, -6, 27, -3);
  ctx.stroke();
  ctx.restore();
  // 小帽梗
  ctx.strokeStyle = '#8e2231';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-2, -18.5);
  ctx.quadraticCurveTo(-1, -22, 1.5, -23);
  ctx.stroke();
}

function drawWitchHat(ctx: CanvasRenderingContext2D, wobble: number) {
  ctx.rotate(-0.08);
  contactShadow(ctx, 0, 5, 28, 5.4, 0.26);

  // 双层毡檐，左边微卷，贴额头的一边能看见一条莓紫色包边。
  const brim = new Path2D();
  brim.moveTo(-33, -1.7);
  brim.bezierCurveTo(-26, -4.8, -13, -5.3, 1, -4.5);
  brim.bezierCurveTo(17, -4.4, 30, -1.6, 33, -3);
  brim.bezierCurveTo(32, 4, 16, 8.1, 0, 8.2);
  brim.bezierCurveTo(-17, 8.6, -31, 4.1, -33, -1.7);
  const felt = ctx.createLinearGradient(-17, -6, 11, 9);
  felt.addColorStop(0, '#9a80bd');
  felt.addColorStop(0.48, '#685387');
  felt.addColorStop(1, '#423052');
  ctx.save();
  ctx.translate(0, 1.3);
  ctx.fillStyle = '#57364f';
  ctx.fill(brim);
  ctx.restore();
  ctx.fillStyle = felt;
  ctx.fill(brim);

  const tipX = 14 + wobble * 0.66, tipY = -39 + Math.abs(wobble) * 0.15;
  const cone = new Path2D();
  cone.moveTo(-19, 0.5);
  cone.bezierCurveTo(-14, -10, -14, -20, -6, -28);
  cone.quadraticCurveTo(2, -37.5, tipX, tipY);
  cone.bezierCurveTo(11, -34, 4, -29, 7, -23);
  cone.bezierCurveTo(8, -16, 16, -7, 18.5, 0.3);
  cone.quadraticCurveTo(1, 6.9, -19, 0.5);
  cone.closePath();
  const fabric = ctx.createLinearGradient(-17, -25, 16, -4);
  fabric.addColorStop(0, '#ae94cd');
  fabric.addColorStop(0.42, '#785d9c');
  fabric.addColorStop(0.78, '#52406f');
  fabric.addColorStop(1, '#382c50');
  ctx.fillStyle = fabric;
  ctx.fill(cone);
  ctx.save();
  ctx.clip(cone);
  ctx.fillStyle = 'rgba(51,31,72,0.22)';
  ctx.beginPath();
  ctx.moveTo(-10, -24);
  ctx.quadraticCurveTo(-1, -27, 7, -24);
  ctx.quadraticCurveTo(2, -25, -10, -21);
  ctx.fill();
  const ribbon = ctx.createLinearGradient(0, -8, 1, 3);
  ribbon.addColorStop(0, '#ad677c');
  ribbon.addColorStop(0.5, '#94516b');
  ribbon.addColorStop(1, '#643c56');
  ctx.fillStyle = ribbon;
  ctx.beginPath();
  ctx.moveTo(-21, -7.8);
  ctx.quadraticCurveTo(-1, -3.0, 19, -8.2);
  ctx.lineTo(20, -0.6);
  ctx.quadraticCurveTo(0, 4.3, -21, -1.3);
  ctx.fill();
  ctx.fillStyle = '#ffe3a1';
  ctx.beginPath();
  sparkle(ctx, -4.2, -16, 2.35);
  sparkle(ctx, 1.3, -27.2, 1.35);
  ctx.fill();
  ctx.restore();

  // 弯月扣焊在帽带上，内弧直接露出丝带。
  const clasp = ctx.createLinearGradient(-5, -6, 2, 2);
  clasp.addColorStop(0, '#fff1bd');
  clasp.addColorStop(0.6, '#eac47b');
  clasp.addColorStop(1, '#c78b54');
  ctx.fillStyle = clasp;
  ctx.beginPath();
  ctx.moveTo(0.3, -6.5);
  ctx.bezierCurveTo(-6.6, -7.4, -7.2, 2.9, -0.4, 2.7);
  ctx.quadraticCurveTo(2.0, 2.5, 3.2, 0.1);
  ctx.bezierCurveTo(-1.7, 2.0, -4.0, -3.0, 0.3, -6.5);
  ctx.fill();
  ctx.strokeStyle = 'rgba(243,215,225,0.52)';
  ctx.lineWidth = 0.72;
  ctx.lineCap = 'round';
  ctx.setLineDash([1.6, 2.9]);
  ctx.beginPath();
  ctx.moveTo(-27, 1.7);
  ctx.bezierCurveTo(-15, 8.0, 12, 9.3, 27.2, 2.5);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawFlowerCrown(ctx: CanvasRenderingContext2D, geo: WardrobeGeo) {
  ctx.save();
  const colors = ['#ed99a9', '#f2c470', '#fff5db', '#ba9ed6', '#ee92a7', '#efbf68', '#fff4df'];
  const n = colors.length;
  const at = (a: number) => ({
    x: geo.headRx * Math.sin(a) + Math.sin(geo.psi) * 1.5,
    y: geo.top * 0.91 * Math.cos(a) + 0.6,
  });
  // 整圈藤蔓贴着额角绕向脑后，转头只改变哪些花朵朝向镜头。
  ctx.save();
  ctx.clip(geo.skull);
  ctx.strokeStyle = '#759465';
  ctx.lineWidth = 1.65;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const p = at(lerp(-1.65, 1.65, i / 20));
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.fillStyle = '#8eaf76';
  for (let i = 0; i < n - 1; i++) {
    const a = lerp(-0.95, 0.95, (i + 0.5) / (n - 1)) + geo.psi * 0.8;
    const p = at(a);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 1.6, 3.6, 1.7, a - 0.6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  for (let i = 0; i < n; i++) {
    const a = lerp(-0.95, 0.95, i / (n - 1)) + geo.psi * 0.8;
    const p = at(a);
    let size = i === (n >> 1) ? 5.6 : 4.4;
    for (let ear = 0; ear < geo.ears.length; ear++) {
      if (!geo.earFlowers[ear]) continue;
      const pin = geo.ears[ear].pin;
      const room = Math.hypot(p.x - pin.x, p.y - pin.y);
      size *= clamp((room - 4) / 7, 0.25, 1);
    }
    const facing = clamp(Math.cos(a), 0.20, 1);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(facing, 1);
    ctx.fillStyle = colors[i];
    ctx.strokeStyle = 'rgba(150,80,100,0.25)';
    ctx.lineWidth = 0.6;
    for (let k = 0; k < 5; k++) {
      ctx.save();
      ctx.rotate((k / 5) * TAU + i);
      ctx.beginPath();
      ctx.ellipse(0, -size * 0.55, size * 0.42, size * 0.58, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = i % 3 === 1 ? '#ad7549' : '#f2c773';
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.3, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** 别在右耳根的节日蝴蝶结 */
function drawFestivalBow(ctx: CanvasRenderingContext2D, geo: WardrobeGeo) {
  const pin = geo.ears[1].pin;
  ctx.save();
  clipEarAccessory(ctx, geo.skull, 1, geo.psi);
  ctx.translate(pin.x, pin.y);
  ctx.rotate(-0.26 + pin.tilt * 0.63);
  ctx.scale(pin.fore, 1);
  const loop = (side: -1 | 1) => {
    const p = new Path2D();
    p.moveTo(0, 0);
    p.bezierCurveTo(side * 4, -9, side * 15, -10, side * 14.5, -1.5);
    p.bezierCurveTo(side * 14, 6, side * 5, 6, 0, 0);
    p.closePath();
    return p;
  };
  // 两条飘带
  ctx.fillStyle = '#c93d5c';
  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(side * 1, 1);
    ctx.quadraticCurveTo(side * 5, 7, side * 6.5, 13);
    ctx.lineTo(side * 3.6, 11.4);
    ctx.lineTo(side * 2.2, 13.6);
    ctx.quadraticCurveTo(side * 1.6, 7, -side * 1, 1.5);
    ctx.closePath();
    ctx.fill();
  }
  for (const side of [-1, 1] as const) {
    const p = loop(side);
    const g = ctx.createLinearGradient(0, -9, side * 4, 6);
    g.addColorStop(0, '#ff9ab0');
    g.addColorStop(0.55, '#f0587a');
    g.addColorStop(1, '#c83a5a');
    ctx.fillStyle = g;
    ctx.fill(p);
    // 褶皱
    ctx.strokeStyle = 'rgba(150,25,60,0.35)';
    ctx.lineWidth = 0.9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * 3, -0.5);
    ctx.quadraticCurveTo(side * 8, -3, side * 11, -2);
    ctx.moveTo(side * 3, 1);
    ctx.quadraticCurveTo(side * 7, 2.5, side * 10, 2.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(side * 8, -4.6, 3, 1.2, side * -0.2, 0, TAU);
    ctx.fill();
  }
  // 中间的结，点缀金色小珠
  const k = ctx.createRadialGradient(-0.8, -0.8, 0.2, 0, 0, 4);
  k.addColorStop(0, '#ffb3c4');
  k.addColorStop(1, '#d2446a');
  ctx.fillStyle = k;
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.6, 4.2, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.arc(0, 0, 1.5, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/* ─────────────── 眼镜 ─────────────── */

interface Lens { x: number; y: number; rx: number; ry: number; side: -1 | 1; fore: number }

/** 按真实眼睛计算镜片：比眼睛大一圈，两片之间留出鼻梁 */
function lenses(geo: WardrobeGeo, padX: number, padY: number, round: boolean): [Lens, Lens] {
  const [l, r] = geo.eyes;
  const make = (e: WardrobeEye, side: -1 | 1): Lens => {
    const baseRx = e.rx / Math.max(e.fore, 0.01);
    let rx = baseRx + padX, ry = e.ry + padY;
    if (round) rx = ry = Math.max(rx, ry);
    rx *= e.fore;
    return { x: e.x, y: e.y, rx, ry, side, fore: e.fore };
  };
  const pair: [Lens, Lens] = [make(l, -1), make(r, 1)];
  const fit = Math.min(1, (r.x - l.x - 2.4) / (pair[0].rx + pair[1].rx));
  for (const lens of pair) lens.rx *= fit;
  return pair;
}

function glare(ctx: CanvasRenderingContext2D, L: Lens, alpha: number) {
  ctx.save();
  ctx.translate(L.x, L.y);
  ctx.scale(L.rx, L.ry);
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.beginPath();
  ctx.moveTo(-0.94, -0.26);
  ctx.bezierCurveTo(-0.78, -0.76, -0.41, -1.00, -0.04, -0.94);
  ctx.bezierCurveTo(-0.28, -0.83, -0.64, -0.50, -0.94, -0.26);
  ctx.fill();
  ctx.fillStyle = `rgba(255,255,255,${alpha * 0.70})`;
  ctx.beginPath();
  ctx.ellipse(0.64, 0.57, 0.17, 0.042, -0.62, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 镜腿：从镜框外沿伸向脸侧，远侧转到脸后时淡出 */
function temples(ctx: CanvasRenderingContext2D, geo: WardrobeGeo, pair: [Lens, Lens], color: string, width: number, lift: number) {
  ctx.save();
  ctx.clip(geo.skull);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  for (const L of pair) {
    const x0 = L.x + L.side * L.rx * Math.sqrt(1 - (lift / L.ry) ** 2);
    const root = geo.ears[L.side < 0 ? 0 : 1].root;
    const edge = L.side * geo.headRx * 1.12;
    const y0 = L.y - lift;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(lerp(x0, edge, 0.47), y0 - 3.4, edge, lerp(y0, root.y, 0.48));
    ctx.stroke();
  }
  ctx.restore();
}

function drawRoundGlasses(ctx: CanvasRenderingContext2D, geo: WardrobeGeo, frame: string, width: number, tint: string) {
  const pair = lenses(geo, 3.4, 2.4, true);
  ctx.save();
  temples(ctx, geo, pair, frame, width * 0.85, pair[0].ry * 0.35);
  for (const L of pair) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(L.x, L.y, L.rx, L.ry, 0, 0, TAU);
    ctx.fillStyle = tint;
    ctx.fill();
    ctx.clip();
    glare(ctx, L, 0.34);
    ctx.restore();
    // 镜框：外圈深、内侧一线高光，显得有厚度
    ctx.strokeStyle = frame;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.ellipse(L.x, L.y, L.rx, L.ry, 0, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.ellipse(L.x, L.y, L.rx - width * 0.55, L.ry - width * 0.55, 0, Math.PI * 1.1, Math.PI * 1.6);
    ctx.stroke();
  }
  // 鼻梁：微微拱起的小桥
  const [l, r] = pair;
  const y = (l.y + r.y) / 2 - l.ry * 0.25;
  ctx.strokeStyle = frame;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(l.x + l.rx * 0.97, y + 1);
  ctx.quadraticCurveTo((l.x + r.x) / 2, y - 4, r.x - r.rx * 0.97, y + 1);
  ctx.stroke();
  ctx.restore();
}

function drawSunglasses(ctx: CanvasRenderingContext2D, geo: WardrobeGeo) {
  const pair = lenses(geo, 3.2, 2.5, false);
  const shape = (L: Lens) => {
    const p = new Path2D();
    const t = L.y - L.ry, b = L.y + L.ry;
    const l = L.x - L.rx, r = L.x + L.rx;
    // 平直上沿 + 圆润下沿；外侧上角略微上挑更「酷」
    const lo = L.side < 0 ? 1.5 : 0, ro = L.side > 0 ? 1.5 : 0;
    p.moveTo(l + 3, t - lo);
    p.lineTo(r - 3, t - ro);
    p.quadraticCurveTo(r + 0.5, t - ro, r, t + 3);
    p.bezierCurveTo(r, b - (b - t) * 0.12, L.x + L.rx * 0.55, b, L.x, b);
    p.bezierCurveTo(L.x - L.rx * 0.55, b, l, b - (b - t) * 0.12, l, t + 3);
    p.quadraticCurveTo(l - 0.5, t - lo, l + 3, t - lo);
    p.closePath();
    return p;
  };
  ctx.save();
  temples(ctx, geo, pair, '#15171d', 2.2, pair[0].ry * 0.7);
  for (const L of pair) {
    const p = shape(L);
    const g = ctx.createLinearGradient(0, L.y - L.ry, 0, L.y + L.ry);
    g.addColorStop(0, 'rgba(58,66,88,0.94)');
    g.addColorStop(0.6, 'rgba(22,26,36,0.94)');
    g.addColorStop(1, 'rgba(70,52,92,0.92)');
    ctx.fillStyle = g;
    ctx.fill(p);
    ctx.save();
    ctx.clip(p);
    glare(ctx, L, 0.22);
    ctx.restore();
    ctx.strokeStyle = '#111318';
    ctx.lineWidth = 1.6;
    ctx.stroke(p);
  }
  // 粗横梁连起两片镜片的上沿
  const [l, r] = pair;
  const t = (l.y + r.y) / 2 - l.ry;
  ctx.strokeStyle = '#111318';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(l.x + l.rx - 3, t);
  ctx.quadraticCurveTo((l.x + r.x) / 2, t - 1.2, r.x - r.rx + 3, t);
  ctx.stroke();
  ctx.restore();
}

function heartPath(cx: number, cy: number, w: number, h: number) {
  const p = new Path2D();
  p.moveTo(cx, cy + h);
  p.bezierCurveTo(cx - w * 0.4, cy + h * 0.62, cx - w, cy + h * 0.18, cx - w, cy - h * 0.32);
  p.bezierCurveTo(cx - w, cy - h * 1.03, cx - w * 0.27, cy - h * 1.13, cx, cy - h * 0.62);
  p.bezierCurveTo(cx + w * 0.27, cy - h * 1.13, cx + w, cy - h * 1.03, cx + w, cy - h * 0.32);
  p.bezierCurveTo(cx + w, cy + h * 0.18, cx + w * 0.4, cy + h * 0.62, cx, cy + h);
  p.closePath();
  return p;
}

function drawHeartGlasses(ctx: CanvasRenderingContext2D, geo: WardrobeGeo) {
  const pair = lenses(geo, 3, 2.2, false);
  for (const lens of pair) lens.y -= 0.6;
  ctx.save();
  const frame = '#bc4c6a';
  temples(ctx, geo, pair, frame, 1.5, pair[0].ry * 0.32);
  const [l, r] = pair;
  const y = (l.y + r.y) / 2 - l.ry * 0.32;
  ctx.strokeStyle = '#b77b50';
  ctx.lineWidth = 1.65;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(l.x + l.rx, y);
  ctx.quadraticCurveTo((l.x + r.x) / 2, y - 3.1, r.x - r.rx, y);
  ctx.stroke();
  for (const L of pair) {
    const p = heartPath(L.x, L.y, L.rx, L.ry);
    const g = ctx.createLinearGradient(0, L.y - L.ry, 0, L.y + L.ry);
    g.addColorStop(0, 'rgba(255,176,191,0.40)');
    g.addColorStop(1, 'rgba(233,102,142,0.26)');
    ctx.fillStyle = g;
    ctx.fill(p);
    ctx.save();
    ctx.clip(p);
    glare(ctx, L, 0.4);
    ctx.restore();
    ctx.strokeStyle = frame;
    ctx.lineWidth = 1.9;
    ctx.lineJoin = 'round';
    ctx.stroke(p);
    ctx.fillStyle = '#f4d1a0';
    ctx.beginPath();
    ctx.arc(L.x + L.side * L.rx, L.y - L.ry * 0.32, 0.86, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** 项圈上的星星挂件（挂在铃铛旁边） */
export function drawStarCharm(ctx: CanvasRenderingContext2D, x: number, y: number, swing: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(swing * 0.8);
  ctx.strokeStyle = '#c99a2e';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(0, 0, 1.4, 0, TAU);
  ctx.moveTo(0, 1.4);
  ctx.lineTo(0, 3.5);
  ctx.stroke();
  const cy = 8.6;
  const g = ctx.createRadialGradient(-1.4, cy - 1.8, 0.3, 0, cy, 6.5);
  g.addColorStop(0, '#fffbe0');
  g.addColorStop(0.5, '#ffd84a');
  g.addColorStop(1, '#e2a21c');
  ctx.fillStyle = g;
  ctx.beginPath();
  star(ctx, 0, cy, 5.6, 0.48);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,95,20,0.75)';
  ctx.lineWidth = 0.8;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.arc(-1.6, cy - 1.6, 0.9, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 摸喵工牌：两股挂绳从项圈收到挂扣，卡片随铃铛一起轻轻摆。坐标与 drawStarCharm 相同（身体坐标系）。 */
export function drawWorkBadge(ctx: CanvasRenderingContext2D, left: Pt, right: Pt, x: number, y: number, swing: number) {
  ctx.save();
  // 挂绳
  ctx.strokeStyle = '#2f6fd6';
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(left.x, left.y);
  ctx.quadraticCurveTo(lerpNum(left.x, x, 0.6), y + 2, x, y + 3);
  ctx.quadraticCurveTo(lerpNum(right.x, x, 0.6), y + 2, right.x, right.y);
  ctx.stroke();
  ctx.translate(x, y + 3);
  ctx.rotate(swing * 0.6);
  // 桌宠实际只有一百来像素高：卡片放大一些才认得出是工牌。
  ctx.scale(1.35, 1.35);
  // 金属挂扣
  ctx.fillStyle = '#c9ced8';
  ctx.beginPath();
  ctx.roundRect(-1.6, 0, 3.2, 3, 0.8);
  ctx.fill();
  // 卡片
  const w = 11, h = 13.5, top = 2.6;
  ctx.fillStyle = 'rgba(30,18,24,0.18)';
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 0.6, top + 0.8, w, h, 1.6);
  ctx.fill();
  ctx.fillStyle = '#fffdf7';
  ctx.beginPath();
  ctx.roundRect(-w / 2, top, w, h, 1.6);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(-w / 2, top, w, 3.4);
  ctx.restore();
  // 证件照：一只小猫头
  const fy = top + 7.4;
  ctx.fillStyle = '#3b3340';
  ctx.beginPath();
  ctx.arc(-1.9, fy, 2.2, 0, TAU);
  ctx.moveTo(-3.9, fy - 1.1);
  ctx.lineTo(-3.6, fy - 3.6);
  ctx.lineTo(-2.3, fy - 2);
  ctx.moveTo(0.1, fy - 1.1);
  ctx.lineTo(-0.2, fy - 3.6);
  ctx.lineTo(-1.5, fy - 2);
  ctx.fill();
  // 名字和编号
  ctx.fillStyle = 'rgba(59,51,64,0.55)';
  ctx.fillRect(1.2, fy - 1.6, 3.4, 1);
  ctx.fillRect(1.2, fy + 0.4, 2.4, 1);
  ctx.fillStyle = '#2f6fd6';
  ctx.fillRect(-w / 2 + 1.6, top + h - 2.6, w - 3.2, 1);
  ctx.strokeStyle = 'rgba(120,100,80,0.35)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.roundRect(-w / 2, top, w, h, 1.6);
  ctx.stroke();
  ctx.restore();
}

const lerpNum = (a: number, b: number, t: number) => a + (b - a) * t;

/** 小安全帽：亮黄色硬壳、中脊、宽帽檐，正面贴一枚爪印贴纸。帽子坐标系同 drawBeret。 */
function drawHardHat(ctx: CanvasRenderingContext2D) {
  ctx.translate(0, 2);
  contactShadow(ctx, 0, 3, 30, 6);
  // 帽檐（前宽后窄）
  const brim = ctx.createLinearGradient(0, -3, 0, 4);
  brim.addColorStop(0, '#ffcd38');
  brim.addColorStop(1, '#d48a0c');
  ctx.fillStyle = brim;
  ctx.beginPath();
  ctx.ellipse(0, 0.5, 31, 4.6, 0, 0, TAU);
  ctx.fill();
  // 硬壳
  const shell = new Path2D();
  shell.moveTo(-25, 0);
  shell.bezierCurveTo(-26.5, -17, -15, -25, 0, -25);
  shell.bezierCurveTo(15, -25, 26.5, -17, 25, 0);
  shell.quadraticCurveTo(0, 3, -25, 0);
  shell.closePath();
  const g = ctx.createRadialGradient(-8, -19, 2, 0, -8, 32);
  g.addColorStop(0, '#fff6b8');
  g.addColorStop(0.45, '#ffd02e');
  g.addColorStop(1, '#e39a0e');
  ctx.fillStyle = g;
  ctx.fill(shell);
  ctx.save();
  ctx.clip(shell);
  // 中脊和两条侧筋
  ctx.fillStyle = 'rgba(255,240,170,0.75)';
  ctx.beginPath();
  ctx.roundRect(-3.2, -26, 6.4, 27, 3);
  ctx.fill();
  ctx.strokeStyle = 'rgba(176,105,0,0.35)';
  ctx.lineWidth = 1.2;
  for (const x of [-11, 11]) {
    ctx.beginPath();
    ctx.moveTo(x, -21);
    ctx.quadraticCurveTo(x * 1.25, -9, x * 1.35, 1);
    ctx.stroke();
  }
  // 帽口阴影
  ctx.fillStyle = 'rgba(140,80,0,0.25)';
  ctx.fillRect(-26, -3, 52, 4);
  ctx.restore();
  ctx.strokeStyle = 'rgba(150,90,0,0.55)';
  ctx.lineWidth = 0.9;
  ctx.stroke(shell);
  // 爪印贴纸
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-14.5, -10, 4.6, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#c84b3e';
  ctx.beginPath();
  ctx.ellipse(-14.5, -9, 1.9, 1.5, 0, 0, TAU);
  for (const [dx, dy] of [[-2.1, -1.4], [-0.8, -2.6], [0.8, -2.6], [2.1, -1.4]]) {
    ctx.moveTo(-14.5 + dx + 0.7, -10 + dy);
    ctx.arc(-14.5 + dx, -10 + dy, 0.7, 0, TAU);
  }
  ctx.fill();
  // 高光
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-6, -19, 5, 2, -0.35, 0, TAU);
  ctx.fill();
}

/* ─────────────── 新增配饰 ─────────────── */

type Pt = { x: number; y: number };

/** 只在头骨内（inside）或头骨外作画；绕到脑后的部分自然被头挡住。须在头部坐标系下调用 */
function clipSkull(ctx: CanvasRenderingContext2D, geo: WardrobeGeo, inside: boolean) {
  if (!geo.skull) return;
  if (inside) {
    ctx.clip(geo.skull);
    return;
  }
  const outside = new Path2D();
  outside.rect(-400, -400, 800, 800);
  outside.addPath(geo.skull);
  ctx.clip(outside, 'evenodd');
}

const cubicAt = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt => {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
};

const sampleCubic = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, n = 12) =>
  Array.from({ length: n + 1 }, (_, i) => cubicAt(p0, p1, p2, p3, i / n));

/** 沿折线生成由粗到细的实心笔触（鹿角分叉用），末端圆润收尖 */
function taper(pts: Pt[], w0: number, w1: number): Path2D {
  const n = pts.length;
  const left: Pt[] = [], right: Pt[] = [];
  let tx = 0, ty = -1;
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    tx = (b.x - a.x) / len;
    ty = (b.y - a.y) / len;
    const w = lerp(w0, w1, i / (n - 1)) / 2;
    left.push({ x: pts[i].x - ty * w, y: pts[i].y + tx * w });
    right.push({ x: pts[i].x + ty * w, y: pts[i].y - tx * w });
  }
  const p = new Path2D();
  p.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < n; i++) p.lineTo(left[i].x, left[i].y);
  const end = pts[n - 1];
  p.quadraticCurveTo(end.x + tx * w1 * 1.3, end.y + ty * w1 * 1.3, right[n - 1].x, right[n - 1].y);
  for (let i = n - 2; i >= 0; i--) p.lineTo(right[i].x, right[i].y);
  p.closePath();
  return p;
}

/** 四角小闪光 */
function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * 0.18, y - r * 0.18, x + r, y);
  ctx.quadraticCurveTo(x + r * 0.18, y + r * 0.18, x, y + r);
  ctx.quadraticCurveTo(x - r * 0.18, y + r * 0.18, x - r, y);
  ctx.quadraticCurveTo(x - r * 0.18, y - r * 0.18, x, y - r);
  ctx.closePath();
}

/** 任意颜色的柔边椭圆光斑 */
function softSpot(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rgb: string, a: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 软乎乎的毛线帽：针织纹随帽顶收拢，翻边是罗纹，侧面缝一枚小皮标 */
function drawKnitBeanie(ctx: CanvasRenderingContext2D, wobble: number) {
  ctx.rotate(-0.06);
  contactShadow(ctx, 0, 6, 29, 7.5);
  const H = 27, W = 23.5, base = -2;
  const half = (v: number) => W * Math.sqrt(Math.max(0, 1 - v ** 2.2));
  const yAt = (v: number) => base - v * H;
  const body = new Path2D();
  const N = 24;
  body.moveTo(-W, base + 2);
  for (let i = 0; i <= N; i++) body.lineTo(-half(i / N), yAt(i / N));
  for (let i = N; i >= 0; i--) body.lineTo(half(i / N), yAt(i / N));
  body.lineTo(W, base + 2);
  body.closePath();
  const yarn = ctx.createLinearGradient(-W, yAt(1), W * 0.8, base);
  yarn.addColorStop(0, '#f2a6ae');
  yarn.addColorStop(0.5, '#de7787');
  yarn.addColorStop(1, '#b04f63');
  ctx.fillStyle = yarn;
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  // 一圈奶油色提花条
  const s0 = 0.3, s1 = 0.44;
  ctx.fillStyle = '#f7e9dc';
  ctx.beginPath();
  ctx.moveTo(-W - 2, yAt(s0) + 2.2);
  ctx.quadraticCurveTo(0, yAt(s0) + 5.2, W + 2, yAt(s0) + 2.2);
  ctx.lineTo(W + 2, yAt(s1) + 1.6);
  ctx.quadraticCurveTo(0, yAt(s1) + 4.2, -W - 2, yAt(s1) + 1.6);
  ctx.closePath();
  ctx.fill();
  // 针织 V 纹：列向帽顶收拢，近边缘变窄
  const cols = 11;
  const stitch = (light: boolean) => {
    ctx.beginPath();
    for (let r = 0; r < 9; r++) {
      const v = 0.05 + r * 0.105;
      const hw = half(v);
      const bow = 3.2 * (1 - v); // 前凸弧度：中间略低
      for (let c = 0; c < cols; c++) {
        const u = ((c + 0.5) / cols) * 2 - 1;
        const s = Math.sin((u * Math.PI) / 2);
        const x = s * hw;
        const y = yAt(v) + bow * (1 - s * s);
        const sw = 1.55 * Math.cos((u * Math.PI) / 2) * (0.55 + (0.45 * hw) / W);
        const o = light ? -0.5 : 0.35;
        ctx.moveTo(x - sw, y - 1.4 + o);
        ctx.lineTo(x, y + 0.9 + o);
        ctx.lineTo(x + sw, y - 1.4 + o);
      }
    }
    ctx.stroke();
  };
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(120,30,55,0.26)';
  stitch(false);
  ctx.strokeStyle = 'rgba(255,235,236,0.3)';
  ctx.lineWidth = 0.7;
  stitch(true);
  // 提花条上的小菱点
  ctx.fillStyle = '#d4677a';
  ctx.beginPath();
  for (let c = 0; c < 7; c++) {
    const u = ((c + 0.5) / 7) * 2 - 1;
    const s = Math.sin((u * Math.PI) / 2);
    const vm = (s0 + s1) / 2;
    const x = s * half(vm);
    const y = yAt(vm) + 3.2 * (1 - vm) * (1 - s * s) + 0.6;
    const k = Math.cos((u * Math.PI) / 2);
    ctx.moveTo(x, y - 1.3);
    ctx.lineTo(x + 1.3 * k, y);
    ctx.lineTo(x, y + 1.3);
    ctx.lineTo(x - 1.3 * k, y);
    ctx.closePath();
  }
  ctx.fill();
  // 体积：左上受光，右下背光
  const hi = ctx.createRadialGradient(-8, yAt(0.75), 1, -6, yAt(0.6), 20);
  hi.addColorStop(0, 'rgba(255,255,255,0.3)');
  hi.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hi;
  ctx.fillRect(-W - 2, yAt(1) - 2, 2 * W + 4, H + 6);
  const sh = ctx.createLinearGradient(-W, 0, W, 0);
  sh.addColorStop(0, 'rgba(80,10,30,0.1)');
  sh.addColorStop(0.35, 'rgba(80,10,30,0)');
  sh.addColorStop(0.8, 'rgba(80,10,30,0.1)');
  sh.addColorStop(1, 'rgba(80,10,30,0.3)');
  ctx.fillStyle = sh;
  ctx.fillRect(-W - 2, yAt(1) - 2, 2 * W + 4, H + 6);
  ctx.restore();

  // 罗纹翻边（前沿下垂，贴合额头弧度）
  const topY = (x: number) => -6.5 + 3.6 * (1 - (x / 25.5) ** 2);
  const botY = (x: number) => 2.6 + 5.6 * (1 - (x / 26) ** 2);
  const cuff = new Path2D();
  cuff.moveTo(-25.5, -6.5);
  cuff.quadraticCurveTo(0, 0.7, 25.5, -6.5);
  cuff.quadraticCurveTo(28.2, -2, 26, 2.6);
  cuff.quadraticCurveTo(0, 13.8, -26, 2.6);
  cuff.quadraticCurveTo(-28.2, -2, -25.5, -6.5);
  cuff.closePath();
  const cg = ctx.createLinearGradient(0, -6, 0, 9);
  cg.addColorStop(0, '#eb8b99');
  cg.addColorStop(0.55, '#d06a7c');
  cg.addColorStop(1, '#a9485d');
  ctx.fillStyle = cg;
  ctx.fill(cuff);
  ctx.save();
  ctx.clip(cuff);
  ctx.lineCap = 'round';
  for (let i = 0; i <= 18; i++) {
    const u = (i / 18) * 2 - 1;
    const x = (25 * Math.sin(u * 1.35)) / Math.sin(1.35);
    ctx.strokeStyle = 'rgba(110,25,50,0.3)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, topY(x) + 1);
    ctx.lineTo(x, botY(x) - 0.6);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,215,222,0.32)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x + 1.2, topY(x) + 1.4);
    ctx.lineTo(x + 1.2, botY(x) - 1);
    ctx.stroke();
  }
  // 翻边上沿压出的一道折痕影
  ctx.strokeStyle = 'rgba(90,15,40,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-27, -6.2);
  ctx.quadraticCurveTo(0, 1, 27, -6.2);
  ctx.stroke();
  ctx.restore();
  // 小皮标
  ctx.save();
  ctx.translate(15.5, 2.2);
  ctx.rotate(-0.22);
  const tag = ctx.createLinearGradient(0, -3, 0, 3);
  tag.addColorStop(0, '#b98257');
  tag.addColorStop(1, '#8a5a38');
  ctx.fillStyle = tag;
  ctx.beginPath();
  ctx.roundRect(-3.4, -2.7, 6.8, 5.4, 1.2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,236,210,0.75)';
  ctx.beginPath();
  for (const [x, y] of [[-2.4, -1.8], [2.4, -1.8], [-2.4, 1.8], [2.4, 1.8]]) {
    ctx.moveTo(x + 0.35, y);
    ctx.arc(x, y, 0.35, 0, TAU);
  }
  ctx.fill();
  ctx.fillStyle = 'rgba(255,240,220,0.85)';
  ctx.beginPath();
  ctx.arc(0, 0.2, 0.9, 0, TAU);
  ctx.fill();
  ctx.restore();
  // 绒球：帽顶落一小片影，再放球
  contactShadow(ctx, wobble * 0.3, yAt(1) + 2, 8, 2.4, 0.28);
  pompom(ctx, wobble * 0.4, yAt(1) - 4.5, 7.6, '#f7eee6');
}

/** 小绅士礼帽：缎面丝带 + 金扣，帽檐两侧微微上卷 */
function drawTopHat(ctx: CanvasRenderingContext2D) {
  ctx.translate(4, 2.5);
  ctx.rotate(0.13);
  contactShadow(ctx, 0, 3, 25, 6.5, 0.3);
  const H = 25;
  const brim = new Path2D();
  brim.moveTo(-23.5, -2.6);
  brim.bezierCurveTo(-23.5, 2.6, -12, 5.4, 0, 5.4);
  brim.bezierCurveTo(12, 5.4, 23.5, 2.6, 23.5, -2.6);
  brim.bezierCurveTo(21, -0.6, 12, -3.4, 0, -3.4);
  brim.bezierCurveTo(-12, -3.4, -21, -0.6, -23.5, -2.6);
  brim.closePath();
  const bg = ctx.createLinearGradient(0, -3.4, 0, 5.4);
  bg.addColorStop(0, '#4a4352');
  bg.addColorStop(0.5, '#25212b');
  bg.addColorStop(1, '#141218');
  ctx.fillStyle = bg;
  ctx.fill(brim);
  // 帽檐前沿一线反光
  ctx.strokeStyle = 'rgba(190,180,205,0.45)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-21.5, 0.2);
  ctx.bezierCurveTo(-15, 4, -6, 4.8, 3, 4.6);
  ctx.stroke();
  // 帽身落在帽檐上的影
  ctx.save();
  ctx.clip(brim);
  contactShadow(ctx, 1, 1, 17, 4.5, 0.55);
  ctx.restore();
  // 帽身：略带收腰的圆筒
  const crown = new Path2D();
  crown.moveTo(-13, 0);
  crown.bezierCurveTo(-12, -8, -12.4, -17, -14, -H);
  crown.lineTo(14, -H);
  crown.bezierCurveTo(12.4, -17, 12, -8, 13, 0);
  crown.ellipse(0, 0, 13, 3, 0, 0, Math.PI);
  crown.closePath();
  const cg = ctx.createLinearGradient(-14, 0, 14, 0);
  cg.addColorStop(0, '#2c2833');
  cg.addColorStop(0.2, '#5c5468');
  cg.addColorStop(0.32, '#2e2a35');
  cg.addColorStop(0.75, '#1b1920');
  cg.addColorStop(1, '#0f0e12');
  ctx.fillStyle = cg;
  ctx.fill(crown);
  ctx.save();
  ctx.clip(crown);
  // 缎带
  const rib = new Path2D();
  rib.moveTo(-15, -8.5);
  rib.quadraticCurveTo(0, -5.4, 15, -8.5);
  rib.lineTo(15, -1.5);
  rib.quadraticCurveTo(0, 1.8, -15, -1.5);
  rib.closePath();
  const rg = ctx.createLinearGradient(-14, 0, 14, 0);
  rg.addColorStop(0, '#7a1f33');
  rg.addColorStop(0.22, '#c4475f');
  rg.addColorStop(0.36, '#8f2a40');
  rg.addColorStop(1, '#4e1121');
  ctx.fillStyle = rg;
  ctx.fill(rib);
  ctx.strokeStyle = 'rgba(40,5,15,0.45)';
  ctx.lineWidth = 0.7;
  ctx.stroke(rib);
  // 竖向缎面高光
  const sheen = ctx.createLinearGradient(-10, 0, -4, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-10, -H, 6, H + 4);
  ctx.restore();
  // 帽顶
  const tg = ctx.createLinearGradient(-14, -H - 3, 14, -H + 3);
  tg.addColorStop(0, '#5a5266');
  tg.addColorStop(1, '#25212b');
  ctx.fillStyle = tg;
  ctx.beginPath();
  ctx.ellipse(0, -H, 14, 3.3, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,150,175,0.55)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.ellipse(0, -H, 14, 3.3, 0, 0.15, Math.PI - 0.15);
  ctx.stroke();
  // 金扣
  ctx.strokeStyle = '#e8c160';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(5.2, -7.6, 4.2, 5.4, 0.8);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,248,210,0.9)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(5.6, -7);
  ctx.lineTo(9, -7);
  ctx.stroke();
}

/** 派对尖帽：放射彩条 + 圆点，帽口一圈金绳，帽尖炸开一簇彩丝 */
function drawPartyHat(ctx: CanvasRenderingContext2D, wobble: number) {
  ctx.translate(-6, 2.5);
  ctx.rotate(-0.2);
  contactShadow(ctx, 0, 2, 19, 5, 0.26);
  const tip = { x: wobble * 0.15, y: -34 };
  const R = 14.5, r = 3.6;
  const cone = new Path2D();
  cone.moveTo(-R, 0);
  cone.lineTo(tip.x, tip.y);
  cone.lineTo(R, 0);
  cone.ellipse(0, 0, R, r, 0, 0, Math.PI);
  cone.closePath();
  ctx.fillStyle = '#fff4e4';
  ctx.fill(cone);
  ctx.save();
  ctx.clip(cone);
  // 从帽尖放射的彩条：每条是帽口前半圈上的一段弧和帽尖围成的扇面
  const stripes = ['#ff8fab', '#ffd166', '#7fd1e8'];
  const K = 9;
  for (let k = 0; k < K; k += 2) {
    const a0 = Math.PI - (k / K) * Math.PI, a1 = Math.PI - ((k + 1) / K) * Math.PI;
    ctx.fillStyle = stripes[(k / 2) % 3];
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(R * Math.cos(a0), r * Math.sin(a0) + 0.6);
    ctx.ellipse(0, 0.6, R, r, 0, a0, a1, true);
    ctx.closePath();
    ctx.fill();
  }
  // 圆点
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath();
  for (const [s, f] of [[0.22, -0.45], [0.42, 0.3], [0.62, -0.15], [0.3, 0.75], [0.72, 0.55], [0.5, -0.8]]) {
    const y = lerp(tip.y, 0, s);
    const x = lerp(tip.x, f * R, s);
    const rr = 0.7 + s * 0.8;
    ctx.moveTo(x + rr, y);
    ctx.arc(x, y, rr, 0, TAU);
  }
  ctx.fill();
  // 圆锥体积：左亮右暗
  const vol = ctx.createLinearGradient(-R, 0, R, 0);
  vol.addColorStop(0, 'rgba(255,255,255,0.12)');
  vol.addColorStop(0.3, 'rgba(255,255,255,0.28)');
  vol.addColorStop(0.55, 'rgba(255,255,255,0)');
  vol.addColorStop(1, 'rgba(60,20,60,0.3)');
  ctx.fillStyle = vol;
  ctx.fillRect(-R - 1, tip.y - 1, 2 * R + 2, -tip.y + r + 2);
  ctx.restore();
  // 帽口金绳
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#d99b2b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 0.2, R + 0.4, r + 0.3, 0, 0.02, Math.PI - 0.02);
  ctx.stroke();
  ctx.strokeStyle = '#ffe08a';
  ctx.lineWidth = 1.1;
  ctx.setLineDash([1.6, 1.8]);
  ctx.beginPath();
  ctx.ellipse(0, -0.3, R + 0.4, r + 0.3, 0, 0.1, Math.PI - 0.1);
  ctx.stroke();
  ctx.setLineDash([]);
  // 帽尖彩丝
  ctx.save();
  ctx.translate(tip.x, tip.y);
  ctx.rotate(wobble * 0.02);
  const strand = ['#ff6f91', '#ffc94d', '#59c3e0', '#b18cff', '#ff6f91', '#7ad38f', '#ffc94d'];
  ctx.lineWidth = 1.2;
  for (let i = 0; i < strand.length; i++) {
    const a = -Math.PI / 2 + (i / (strand.length - 1) - 0.5) * 2.4;
    const len = 6.5 + (i % 2) * 1.6;
    ctx.strokeStyle = strand[i];
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(Math.cos(a) * len * 0.6 + 1.2, Math.sin(a) * len * 0.6, Math.cos(a) * len, Math.sin(a) * len);
    ctx.stroke();
  }
  const kn = ctx.createRadialGradient(-0.6, -0.8, 0.2, 0, 0, 2.6);
  kn.addColorStop(0, '#fff6c8');
  kn.addColorStop(1, '#e9a92a');
  ctx.fillStyle = kn;
  ctx.beginPath();
  ctx.arc(0, 0, 2.3, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 头顶小黄鸭：坐在头顶轻轻晃 */
function drawRubberDuck(ctx: CanvasRenderingContext2D, geo: WardrobeGeo) {
  const t = geo.time;
  ctx.translate(1, 0.5);
  contactShadow(ctx, 0, 3.5, 16, 4.2, 0.3);
  ctx.translate(0, Math.sin(t * 2.3) * 0.5);
  ctx.rotate(Math.sin(t * 1.15) * 0.045 + clamp(geo.sway, -0.5, 0.5) * 0.3);
  ctx.translate(0, 2);
  const duck = new Path2D();
  duck.moveTo(-12.5, -7);
  duck.bezierCurveTo(-14, 0, -7, 3, 1, 3);
  duck.bezierCurveTo(9, 3, 14.5, 0, 14.5, -5);
  duck.quadraticCurveTo(16.8, -10.5, 15.6, -14.6);
  duck.quadraticCurveTo(11, -10.6, 5, -10);
  duck.quadraticCurveTo(-4, -9.5, -12.5, -7);
  duck.closePath();
  duck.moveTo(-4.2 + 8.4, -17.6);
  duck.arc(-4.2, -17.6, 8.4, 0, TAU);
  const g = ctx.createRadialGradient(-6, -21, 1, -1, -9, 24);
  g.addColorStop(0, '#fff6b8');
  g.addColorStop(0.35, '#ffdd45');
  g.addColorStop(0.8, '#f6b81f');
  g.addColorStop(1, '#e09a14');
  ctx.fillStyle = g;
  ctx.fill(duck);
  ctx.strokeStyle = 'rgba(176,105,10,0.55)';
  ctx.lineWidth = 0.8;
  ctx.stroke(duck);
  // 翅膀
  const wing = new Path2D();
  wing.moveTo(0.5, -6.5);
  wing.bezierCurveTo(4, -10, 11.5, -8, 10.5, -3.2);
  wing.bezierCurveTo(8.6, -0.4, 2.5, -0.8, 0.5, -6.5);
  wing.closePath();
  ctx.fillStyle = 'rgba(232,150,18,0.55)';
  ctx.fill(wing);
  ctx.strokeStyle = 'rgba(176,105,10,0.45)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(4, -5.2);
  ctx.quadraticCurveTo(7, -6.5, 9.4, -4.4);
  ctx.stroke();
  // 喙
  const beak = new Path2D();
  beak.moveTo(-10.6, -18.2);
  beak.quadraticCurveTo(-16.2, -19.6, -17.8, -16.4);
  beak.quadraticCurveTo(-16, -13.4, -10.4, -14.2);
  beak.closePath();
  const bk = ctx.createLinearGradient(0, -19.5, 0, -13.5);
  bk.addColorStop(0, '#ffa24d');
  bk.addColorStop(1, '#e8631c');
  ctx.fillStyle = bk;
  ctx.fill(beak);
  ctx.strokeStyle = 'rgba(160,60,10,0.6)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-17, -16.3);
  ctx.quadraticCurveTo(-14, -15.9, -11, -16.2);
  ctx.stroke();
  // 眼睛 + 腮红
  ctx.fillStyle = '#2b1b10';
  ctx.beginPath();
  ctx.ellipse(-6.6, -20, 1.45, 1.85, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(-7.1, -20.7, 0.6, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,130,110,0.35)';
  ctx.beginPath();
  ctx.ellipse(-6, -15.4, 2.2, 1.2, 0, 0, TAU);
  ctx.fill();
  // 高光
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.beginPath();
  ctx.ellipse(-2, -23, 2.6, 1.3, -0.45, 0, TAU);
  ctx.ellipse(-6, -4.5, 3, 1.1, 0.2, 0, TAU);
  ctx.fill();
}

/** 天使光环：悬在耳尖之上，前半圈亮、后半圈暗，头顶毛发被映上一点暖光 */
function drawHalo(ctx: CanvasRenderingContext2D, geo: WardrobeGeo) {
  const t = geo.time;
  const hx = Math.sin(geo.psi) * 14;
  ctx.save();
  clipSkull(ctx, geo, true);
  softSpot(ctx, hx, geo.top + 3, 24, 8, '255,214,120', 0.11);
  ctx.restore();
  ctx.save();
  const highestEar = Math.min(...geo.ears.map(ear => ear.tip.y - (ear.tuft ? 7 : 1)));
  ctx.translate(hx, Math.min(geo.top - 28, highestEar - 11) + Math.sin(t * 1.7) * 1.1);
  ctx.rotate(-0.06 + clamp(geo.sway, -0.4, 0.4) * 0.25);
  const RX = 17.5, RY = 4.8;
  softSpot(ctx, 0, 0, RX * 1.7, RX * 1.7 * 0.32, '255,230,140', 0.32);
  ctx.lineCap = 'round';
  // 后半圈
  ctx.strokeStyle = '#c99328';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, RX, RY, 0, Math.PI, TAU);
  ctx.stroke();
  // 前半圈
  const g = ctx.createLinearGradient(-RX, 0, RX, 0);
  g.addColorStop(0, '#ffe28a');
  g.addColorStop(0.35, '#fff6cf');
  g.addColorStop(0.7, '#ffd45a');
  g.addColorStop(1, '#e3a22a');
  ctx.strokeStyle = g;
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, RX, RY, 0, -0.05, Math.PI + 0.05);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.ellipse(0, 0.3, RX - 0.4, RY - 0.4, 0, 0.45 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  // 两颗闪光交替明灭
  ctx.fillStyle = '#fffbe6';
  for (const [x, y, ph] of [[RX + 2.5, -4, 0], [-RX + 1, -6.5, 2.1]] as const) {
    const k = 0.5 + 0.5 * Math.sin(t * 2.6 + ph);
    if (k < 0.08) continue;
    ctx.save();
    ctx.globalAlpha *= k;
    ctx.beginPath();
    sparkle(ctx, x, y, 1.2 + k * 1.6);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** 头骨轮廓上（稍内缩）的一点，转头时整体沿球面滑动 */
const onHead = (geo: WardrobeGeo, a: number, k: number): Pt => ({
  x: geo.headRx * k * Math.sin(a) + Math.sin(geo.psi) * 5,
  y: geo.top * k * Math.cos(a),
});

/**
 * 贴着头骨走的一条带子（发箍/耳机梁）。exitAt 之后带子逐渐外扩越过轮廓，
 * 配合头骨裁剪就像绕到了脑后，而不是在脸侧突然断掉。
 */
function headBand(geo: WardrobeGeo, a0: number, a1: number, k: number, exitAt = Infinity) {
  const p = new Path2D();
  for (let i = 0; i <= 28; i++) {
    const a = lerp(a0, a1, i / 28);
    const out = clamp((Math.abs(a) - exitAt) / 0.35, 0, 1);
    const q = onHead(geo, a, lerp(k, 1.12, out * out));
    if (i === 0) p.moveTo(q.x, q.y);
    else p.lineTo(q.x, q.y);
  }
  return p;
}

/** 圣诞小鹿角发箍：丝绒红发箍贴头骨走，两侧鹿角分叉，左角根别冬青、右角根挂小铃铛 */
function drawAntlers(ctx: CanvasRenderingContext2D, geo: WardrobeGeo) {
  const band = headBand(geo, -1.3, 1.3, 0.955, 0.78);
  ctx.save();
  clipSkull(ctx, geo, true);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.save();
  ctx.translate(0, 1.4);
  ctx.strokeStyle = 'rgba(40,10,20,0.28)';
  ctx.lineWidth = 5.6;
  ctx.stroke(band);
  ctx.restore();
  ctx.strokeStyle = '#a81f36';
  ctx.lineWidth = 4;
  ctx.stroke(band);
  ctx.save();
  ctx.translate(0, -0.9);
  ctx.strokeStyle = 'rgba(255,150,165,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke(band);
  ctx.restore();
  ctx.restore();

  for (const side of [-1, 1] as const) {
    const a = side * 0.36 + geo.psi * 0.8;
    const b = onHead(geo, a, 0.955);
    const facing = clamp(Math.cos(a) * 1.15, 0.6, 1);
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(a * 0.55 + clamp(geo.sway, -0.4, 0.4) * 0.08);
    ctx.scale(side * facing, 1);
    // 主干 + 三个分叉（局部坐标：x 向外，y 向上为负）
    const beam = taper(sampleCubic({ x: 0, y: 0 }, { x: 0.6, y: -8 }, { x: 3.2, y: -14 }, { x: 6.6, y: -22 }), 4.4, 1.5);
    const tineIn = taper(sampleCubic({ x: 2, y: -11 }, { x: 0.6, y: -13.6 }, { x: -1.4, y: -15.4 }, { x: -2.2, y: -19.2 }, 8), 2.6, 1.1);
    const tineOut = taper(sampleCubic({ x: 4.2, y: -16 }, { x: 6.6, y: -16.4 }, { x: 9, y: -17.4 }, { x: 10.8, y: -20.4 }, 8), 2.4, 1.05);
    const tineLow = taper(sampleCubic({ x: 1.2, y: -5.5 }, { x: 3.2, y: -6.2 }, { x: 5.2, y: -7.6 }, { x: 6.4, y: -10 }, 8), 2.4, 1);
    const g = ctx.createLinearGradient(-2, -20, 8, -2);
    g.addColorStop(0, '#d9a66c');
    g.addColorStop(0.5, '#a8713f');
    g.addColorStop(1, '#7a4c2a');
    ctx.fillStyle = g;
    ctx.strokeStyle = 'rgba(70,38,18,0.7)';
    ctx.lineWidth = 0.7;
    ctx.lineJoin = 'round';
    for (const p of [tineLow, tineIn, tineOut, beam]) {
      ctx.fill(p);
      ctx.stroke(p);
    }
    // 主干内侧一道受光
    ctx.strokeStyle = 'rgba(255,226,180,0.55)';
    ctx.lineWidth = 0.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.6, -3);
    ctx.bezierCurveTo(-0.2, -9, 2, -14, 4.6, -19);
    ctx.stroke();
    // 角根的小绒套
    const sock = ctx.createRadialGradient(-0.6, -0.8, 0.3, 0, 0, 3.6);
    sock.addColorStop(0, '#d8455c');
    sock.addColorStop(1, '#8e1d30');
    ctx.fillStyle = sock;
    ctx.beginPath();
    ctx.ellipse(0, 0.2, 3.6, 2.3, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  // 左角根：冬青叶 + 浆果
  const holly = onHead(geo, -0.36 + geo.psi * 0.8, 0.955);
  ctx.save();
  ctx.translate(holly.x + 5, holly.y + 1.2);
  ctx.rotate(-0.25);
  for (const [rot, len] of [[-0.35, 7.2], [0.55, 6.4]] as const) {
    ctx.save();
    ctx.rotate(rot);
    const leaf = new Path2D();
    leaf.moveTo(0, 0);
    leaf.quadraticCurveTo(len * 0.25, -2.6, len * 0.4, -1.4);
    leaf.quadraticCurveTo(len * 0.55, -3, len * 0.72, -1.6);
    leaf.quadraticCurveTo(len * 0.9, -2.4, len, 0);
    leaf.quadraticCurveTo(len * 0.9, 2.4, len * 0.72, 1.6);
    leaf.quadraticCurveTo(len * 0.55, 3, len * 0.4, 1.4);
    leaf.quadraticCurveTo(len * 0.25, 2.6, 0, 0);
    leaf.closePath();
    const lg = ctx.createLinearGradient(0, -2, 0, 2);
    lg.addColorStop(0, '#4fb36a');
    lg.addColorStop(1, '#23753f');
    ctx.fillStyle = lg;
    ctx.fill(leaf);
    ctx.strokeStyle = 'rgba(200,255,210,0.5)';
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(0.8, 0);
    ctx.lineTo(len * 0.85, 0);
    ctx.stroke();
    ctx.restore();
  }
  for (const [x, y] of [[-0.6, -1.4], [1.4, 0.6], [-1.6, 1.2]]) {
    const bg = ctx.createRadialGradient(x - 0.5, y - 0.6, 0.1, x, y, 1.8);
    bg.addColorStop(0, '#ff8a8a');
    bg.addColorStop(1, '#c4162b');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(x, y, 1.6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  // 右角根：小金铃
  const bell = onHead(geo, 0.36 + geo.psi * 0.8, 0.955);
  ctx.save();
  ctx.translate(bell.x - 4.6, bell.y + 3.4);
  ctx.rotate(clamp(geo.sway, -0.5, 0.5) * 0.6);
  ctx.strokeStyle = '#8e1d30';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -2.6);
  ctx.lineTo(0, -0.6);
  ctx.stroke();
  const gb = ctx.createRadialGradient(-0.8, 0.6, 0.2, 0, 1.8, 3);
  gb.addColorStop(0, '#fff6c4');
  gb.addColorStop(0.5, '#f2c64a');
  gb.addColorStop(1, '#b07d16');
  ctx.fillStyle = gb;
  ctx.beginPath();
  ctx.arc(0, 1.9, 2.5, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,70,10,0.8)';
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(-1.6, 2.4);
  ctx.lineTo(1.6, 2.4);
  ctx.stroke();
  ctx.restore();
}

/** 梁的两半接在各自耳罩的铰链上，远侧一半随着转头逐渐绕到颅骨后面。 */
function drawHeadphones(ctx: CanvasRenderingContext2D, geo: WardrobeGeo) {
  const cx = geo.crown.x * 0.48, cy = geo.crown.y - 3.0;
  for (const side of [-1, 1] as const) {
    const { pin, root } = geo.ears[side < 0 ? 0 : 1];
    const x = pin.x + side * (7.2 + 2.0 * pin.fore), y = lerp(root.y, pin.y, 0.48) + 3.8;
    // 从正面看见窄侧面；转头时近侧面盖展开，远侧能看到更多绒垫。
    const face = clamp(0.74 - side * Math.sin(geo.psi) * 0.56, 0.44, 1);
    const w = 8.9 * face, h = 9.5;
    const jointX = x - side * 0.8, jointY = y - h + 0.8;
    const beam = new Path2D();
    beam.moveTo(cx - side * 0.15, cy);
    beam.bezierCurveTo(lerp(cx, jointX, 0.42), cy, jointX - side * 4.4, jointY - 6.3, jointX, jointY);

    ctx.save();
    clipEarAccessory(ctx, geo.skull, side, geo.psi);
    ctx.lineCap = 'butt';
    ctx.strokeStyle = '#a56b70';
    ctx.lineWidth = 4.9;
    ctx.stroke(beam);
    ctx.strokeStyle = '#f2c2b6';
    ctx.lineWidth = 3.4;
    ctx.stroke(beam);
    ctx.save();
    ctx.translate(0, -0.8);
    ctx.strokeStyle = '#fff0d9';
    ctx.lineWidth = 1.0;
    ctx.stroke(beam);
    ctx.restore();

    ctx.translate(x, y);
    ctx.rotate(side * 0.09 + pin.tilt * 0.13);
    // 绒垫在内，奶油色包边和珐琅面盖向外突出。
    const cushion = ctx.createLinearGradient(0, -h, 0, h);
    cushion.addColorStop(0, '#d5aca8');
    cushion.addColorStop(0.46, '#ab8187');
    cushion.addColorStop(1, '#785965');
    ctx.fillStyle = cushion;
    ctx.beginPath();
    ctx.ellipse(-side * 1.9, 0.6, w + 0.4, h, 0, 0, TAU);
    ctx.fill();
    ctx.translate(side * 1.1, 0);
    ctx.fillStyle = '#ffebd4';
    ctx.beginPath();
    ctx.ellipse(0, 0, w, h, 0, 0, TAU);
    ctx.fill();
    const enamel = ctx.createLinearGradient(-w, -h, w * 0.6, h);
    enamel.addColorStop(0, '#ffe3cc');
    enamel.addColorStop(0.46, '#edaaae');
    enamel.addColorStop(1, '#b9687b');
    ctx.fillStyle = enamel;
    ctx.beginPath();
    ctx.ellipse(0, 0, w - 1.15, h - 1.05, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ab7d70';
    ctx.beginPath();
    ctx.arc(-side * 1.5, -h + 0.8, 1.7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffe6ae';
    ctx.beginPath();
    ctx.arc(-side * 1.5, -h + 0.6, 0.85, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffeeda';
    ctx.save();
    ctx.scale(w / 9, 1);
    ctx.beginPath();
    ctx.ellipse(0, 1.4, 2.6, 1.85, 0, 0, TAU);
    for (const [bx, by] of [[-2.7, -0.8], [-0.9, -2.3], [1.1, -2.3], [2.8, -0.7]]) {
      ctx.moveTo(bx + 0.85, by);
      ctx.ellipse(bx, by, 0.85, 1.05, 0, 0, TAU);
    }
    ctx.fill();
    ctx.restore();
    ctx.restore();
  }
}

/** 单片眼镜：金边圆片扣在右眼，细链垂向脸颊、绕到脑后 */
function drawMonocle(ctx: CanvasRenderingContext2D, geo: WardrobeGeo) {
  const L = lenses(geo, 3.8, 2.8, true)[1];
  const a0 = 0.55;
  const sx = L.x + L.rx * Math.cos(a0) + 0.6, sy = L.y + L.ry * Math.sin(a0) + 0.6;
  const ex = geo.headRx * 1.7, ey = L.y + 16;
  const cx = lerp(sx, ex, 0.4), cy = Math.max(sy, ey) + 13;
  ctx.save();
  // 链子：只画在头骨内，越过脸颊轮廓即视为绕到脑后
  ctx.save();
  clipSkull(ctx, geo, true);
  ctx.lineWidth = 0.75;
  const n = 26;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const x = u * u * sx + 2 * u * t * cx + t * t * ex;
    const y = u * u * sy + 2 * u * t * cy + t * t * ey;
    const dx = 2 * u * (cx - sx) + 2 * t * (ex - cx);
    const dy = 2 * u * (cy - sy) + 2 * t * (ey - cy);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.strokeStyle = i % 2 ? '#c8992f' : '#f1cf6a';
    ctx.beginPath();
    ctx.ellipse(0, 0, 1.45, i % 2 ? 0.75 : 0.3, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  // 镜片
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(L.x, L.y, L.rx, L.ry, 0, 0, TAU);
  ctx.fillStyle = 'rgba(232,242,255,0.16)';
  ctx.fill();
  ctx.clip();
  glare(ctx, L, 0.36);
  ctx.restore();
  // 金边：外暗线 + 金圈 + 内侧受光
  ctx.strokeStyle = 'rgba(90,60,10,0.55)';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.ellipse(L.x, L.y, L.rx, L.ry, 0, 0, TAU);
  ctx.stroke();
  const rim = ctx.createLinearGradient(L.x - L.rx, L.y - L.ry, L.x + L.rx, L.y + L.ry);
  rim.addColorStop(0, '#fff0b0');
  rim.addColorStop(0.45, '#e0b24a');
  rim.addColorStop(1, '#a87618');
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2.3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,250,220,0.8)';
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.ellipse(L.x, L.y, L.rx - 1.6, L.ry - 1.6, 0, Math.PI * 1.05, Math.PI * 1.55);
  ctx.stroke();
  // 挂链的小环
  ctx.strokeStyle = '#d9aa3c';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(sx, sy, 1.3, 0, TAU);
  ctx.stroke();
  ctx.restore();
}
