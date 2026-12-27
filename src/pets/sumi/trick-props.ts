import { clamp, easeOutBack, invLerp, lerp, TAU } from '../../core/math';
import {
  BITE_AT, CLIP_AT, COUNT_AT, CRASH_AT, DEMERIT_AT, DRY_SHAKE_AT, DRY_SPAN, FLIP_AT, PULL_AT, ROPE_SPAN, STUCK_SPAN, FORTUNES, HICCUP_AT, KNOCK_AT, POP_AT, SLIP_SPAN, SNATCH_AT, SPIT_AT, TRICKS,
} from '../../core/tricks';
import type { Vec2 } from '../types';
import { FISH, GRIP, MALLET, PIN_Y, malletTip, rise, SLIP, starArc, TABLE, tableArc, type TrickPose } from './tricks';

type Context = CanvasRenderingContext2D;

function glint(ctx: Context, x: number, y: number, size: number) {
  if (size < 0.1) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size * 0.76, size);
  ctx.beginPath();
  ctx.moveTo(0, -1);
  for (let i = 0; i < 4; i++) {
    ctx.quadraticCurveTo(0.1, -0.1, 1, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.fill();
  ctx.restore();
}

export function bubbleAt(mouth: Vec2, side: number, size: number) {
  const radius = size * 32;
  return { x: mouth.x + side * 0.42 * radius, y: mouth.y + radius * 0.78, radius };
}

export function drawGum(ctx: Context, p: TrickPose, bubble: ReturnType<typeof bubbleAt>) {
  const r = bubble.radius;
  const u = invLerp(POP_AT, POP_AT + 0.48, p.t);
  if (r < 0.1 || u >= 1) return;
  ctx.save();
  ctx.translate(bubble.x, bubble.y);
  if (p.t >= POP_AT) {
    ctx.globalAlpha *= (1 - u) ** 1.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 11; i++) {
      const a = i * TAU / 11 + 0.23;
      const dist = r * 0.88 + (22 + 10 * Math.sin(i * 4)) * u * (2 - u);
      ctx.save();
      ctx.translate(Math.cos(a) * dist, Math.sin(a) * dist + 29 * u * u);
      ctx.rotate(a);
      ctx.strokeStyle = i % 2 ? '#ff87ae' : '#ffe1eb';
      ctx.lineWidth = 3.5 - 2 * u;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(6 * (1 - u), 0);
      ctx.stroke();
      ctx.restore();
    }
  } else {
    ctx.scale(r, r * (1 + 0.035 * Math.sin(12 * p.t)));
    const film = ctx.createRadialGradient(-0.26, -0.36, 0, 0, 0, 1);
    film.addColorStop(0, 'rgba(255,228,243,0.93)');
    film.addColorStop(0.54, 'rgba(255,161,207,0.87)');
    film.addColorStop(0.87, 'rgba(242,89,150,0.96)');
    film.addColorStop(1, '#ffc6dc');
    ctx.fillStyle = film;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, TAU);
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.91)';
    ctx.beginPath();
    ctx.ellipse(-0.39, -0.5, 0.24, 0.105, -0.59, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-0.65, -0.21, 0.057, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,237,215,0.74)';
    ctx.lineWidth = 0.066;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 0.8, 0.44, 1.18);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawDough(ctx: Context, p: TrickPose) {
  if (!p.dough) return;
  ctx.save();
  ctx.translate(0, 2);
  ctx.scale(p.dough, p.dough);
  const surprise = rise(p.t, 3.73, 3.95);
  const l = p.pressL, r = p.pressR;
  const width = 35 + (l + r) * 0.36 - p.bulge * 3;
  const top = -25 - p.bulge * 7;
  const left = top + l, right = top + r;
  const center = top - 2 + (l + r) * 0.25;
  const bread = ctx.createLinearGradient(0, top, 0, 1);
  bread.addColorStop(0, '#fff6ce');
  bread.addColorStop(0.52, '#ffdfa2');
  bread.addColorStop(0.89, '#e69b60');
  bread.addColorStop(1, '#be6c45');
  ctx.fillStyle = bread;
  ctx.beginPath();
  ctx.moveTo(-width, -7);
  ctx.bezierCurveTo(-width, left - 1, -26, left, -16, left);
  ctx.bezierCurveTo(-8, left, -8, center, 0, center);
  ctx.bezierCurveTo(8, center, 8, right, 16, right);
  ctx.bezierCurveTo(26, right, width, right - 1, width, -7);
  ctx.bezierCurveTo(width, 1, 21, 0, 0, 0);
  ctx.bezierCurveTo(-21, 0, -width, 1, -width, -7);
  ctx.closePath();
  ctx.save();
  ctx.shadowColor = 'rgba(63,31,24,0.33)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.clip();
  for (const [x, y, dent] of [[p.left.x, left, l], [p.right.x, right, r]]) {
    if (dent < 0.01) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(14, 5);
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    shade.addColorStop(0, 'rgba(144,64,21,0.54)');
    shade.addColorStop(1, 'rgba(161,89,34,0)');
    ctx.fillStyle = shade;
    ctx.globalAlpha *= Math.min(1, dent / 3);
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  ctx.restore();
  if (surprise > 0) {
    ctx.globalAlpha *= surprise;
    for (const d of [-1, 1]) {
      ctx.save();
      ctx.scale(d, 1);
      ctx.translate(0, top);
      ctx.beginPath();
      ctx.moveTo(10, 2);
      ctx.quadraticCurveTo(18, -11 * surprise, 21, -9 * surprise);
      ctx.quadraticCurveTo(24, -8 * surprise, 26, 4);
      ctx.closePath();
      ctx.fillStyle = '#fff0c2';
      ctx.fill();
      ctx.fillStyle = '#f5ad79';
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(21, -5 * surprise);
      ctx.lineTo(23, 1);
      ctx.fill();
      ctx.restore();
    }
    ctx.translate(0, 0.54 * top);
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.3;
    ctx.strokeStyle = '#74412b';
    ctx.fillStyle = '#f69871';
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(d * 13, -1, 3, Math.PI, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(d * 2.4, 0, 2.4, 0, Math.PI);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(d * 19, 1.8, 3.4, 1.8, 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** 一轮慢摇、两次快摇。音符从肩侧飘起，给耳饰和胡须留位置。 */
const notes = [0.38, 0.92, 1.95, 2.32, 2.65];
export function drawNotes(ctx: Context, p: TrickPose) {
  for (let i = 0; i < notes.length; i++) {
    const u = (p.t - notes[i]) / 0.6;
    if (u <= 0 || u >= 1) continue;
    const d = (i % 2 ? -1 : 1) * p.side;
    const k = Math.sin(Math.PI * u) ** 0.64;
    ctx.save();
    ctx.translate(d * (81 + 21 * u), -84 - 57 * u);
    ctx.scale(k, k);
    ctx.rotate(d * (0.44 - 0.8 * u));
    ctx.fillStyle = ctx.strokeStyle = i % 2 ? '#f16e96' : '#efa429';
    ctx.shadowColor = 'rgba(255,255,255,0.9)';
    ctx.shadowBlur = 3;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(1, 5);
    ctx.lineTo(1, -9);
    ctx.quadraticCurveTo(8, -6, 7, -2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-2.2, 5, 5.2, 3.7, -0.4, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

export function drawStar(ctx: Context, p: TrickPose) {
  if (p.star < 0.01) return;
  const u = p.flight;
  ctx.save();
  ctx.translate(p.starX, p.starY);
  ctx.fillStyle = '#ffe8a5';
  const trail = p.star * clamp(u * 10, 0, 1);
  for (let i = 1; i <= 4; i++) {
    const lag = Math.min(u, i * 0.035);
    const prev = starArc(u - lag, p.side, p.low);
    glint(ctx, prev.x - p.starX + 6 * Math.sin(i * 4), prev.y - p.starY + i * 2, (5 - 0.82 * i) * trail);
  }
  ctx.rotate(0.22 * Math.sin(p.t * 6) + p.side * TAU * u);
  const size = p.star * (13 + 4 * Math.sin(Math.PI * u));
  goldStar(ctx, size);
  ctx.restore();
}

/** 星星魔术和绕晕时的星星沿用同一种圆角轮廓和釉色。 */
function goldStar(ctx: Context, size: number) {
  ctx.scale(size, size);
  const gold = ctx.createLinearGradient(0, -1, 0, 1);
  gold.addColorStop(0, '#fff9b5');
  gold.addColorStop(0.47, '#ffdc56');
  gold.addColorStop(1, '#ff963d');
  ctx.fillStyle = gold;
  ctx.shadowColor = '#ffb332';
  const transform = ctx.getTransform();
  ctx.shadowBlur = 9 * Math.hypot(transform.a, transform.b) / size;
  ctx.beginPath();
  ctx.moveTo(-0.33, -0.44);
  for (let i = 0; i < 5; i++) {
    ctx.bezierCurveTo(-0.04, -1.14, 0.04, -1.14, 0.33, -0.44);
    ctx.rotate(TAU / 5);
  }
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fffdf1';
  glint(ctx, -0.17, -0.24, 0.21);
}

/** 前半圈掠过耳尖，后半圈藏到头后。靠近屏幕上沿时把轨道放低。 */
export function drawDizzyStars(ctx: Context, p: TrickPose, cx: number, cy: number, front: boolean) {
  if (p.dizzy < 0.02) return;
  const y = cy - 77 + 19 * p.low;
  const phase = p.side * TAU * (p.t * 1.26 - 0.15 * p.t ** 2);
  ctx.save();
  ctx.globalAlpha *= p.dizzy;
  ctx.translate(cx, y);
  ctx.rotate(-0.085 * p.side);
  const r = 57 + 5 * (1 - p.dizzy);
  for (let i = 0; i < 3; i++) {
    const a = phase + i * TAU / 3;
    const depth = Math.sin(a);
    if ((depth > 0) !== front) continue;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,224,130,0.75)';
    ctx.lineWidth = front ? 1.6 : 1.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(0, 0, r, 12, 0, a - p.side * 0.83, a - p.side * 0.14, p.side < 0);
    ctx.stroke();
    ctx.fillStyle = '#fff3bd';
    const lag = a - p.side * 1.07;
    glint(ctx, r * Math.cos(lag), 12 * Math.sin(lag), 3.1);
    ctx.translate(r * Math.cos(a), 12 * depth);
    ctx.rotate(a * 1.33);
    goldStar(ctx, (9.2 + 2 * depth) * p.dizzy);
    ctx.restore();
  }
  ctx.restore();
}

/** 保留每只猫原有的虹膜颜色，在瞳孔里画出逐渐减速的小漩涡。 */
export function drawDizzyPupil(ctx: Context, p: TrickPose, x: number, y: number, radius: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= p.dizzy;
  ctx.rotate(p.side * TAU * (1.18 * p.t - 0.21 * p.t ** 2));
  ctx.strokeStyle = '#fff2c3';
  ctx.lineWidth = radius * 0.25;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const u = i / 48, a = p.side * u * 1.63 * TAU;
    const r = radius * (0.05 + 0.95 * u);
    ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
  }
  ctx.stroke();
  ctx.restore();
}

/** 敲得越多越亮的金光。偷吃被扣功德时，光圈从头后面掉下来。 */
export function drawMeritGlow(ctx: Context, p: TrickPose, head: Vec2) {
  const fall = invLerp(DEMERIT_AT, DEMERIT_AT + 0.5, p.t);
  const glow = p.merit * (1 - fall) * p.weight;
  if (glow < 0.01) return;
  ctx.save();
  ctx.translate(head.x, head.y - 4);
  ctx.globalAlpha *= glow;
  const light = ctx.createRadialGradient(0, 0, 30, 0, 0, 86);
  light.addColorStop(0, 'rgba(255,214,96,0.62)');
  light.addColorStop(0.62, 'rgba(255,205,84,0.34)');
  light.addColorStop(1, 'rgba(255,196,64,0)');
  ctx.fillStyle = light;
  ctx.fillRect(-86, -86, 172, 172);
  ctx.translate(0, 46 * fall * fall);
  ctx.rotate(p.side * 0.5 * fall);
  ctx.strokeStyle = fall > 0 ? '#c9ab6a' : '#ffd257';
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, 64, 0, TAU);
  ctx.stroke();
  // 光芒长短相间，每敲一下往外蹿一点。
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let i = 0; i < 20; i++) {
    const a = (i + p.t * 0.5) * TAU / 20;
    const r = 75 + (i % 2 ? 0 : 4) + 4 * p.knock;
    ctx.moveTo(Math.cos(a) * 69, Math.sin(a) * 69);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.stroke();
  ctx.restore();
}

/** 坐在红垫子上的木鱼。每敲一下轻轻压扁再弹回，鱼身的椭圆就是槌头碰到的那条边。 */
export function drawWoodenFish(ctx: Context, p: TrickPose) {
  if (p.wood < 0.01) return;
  ctx.save();
  ctx.translate(0, 2);
  const size = p.t < 1 ? easeOutBack(p.wood) : p.wood;
  ctx.scale(size, size);
  ctx.translate(0, -2);

  const cushion = ctx.createLinearGradient(0, -9, 0, 2);
  cushion.addColorStop(0, '#e2483c');
  cushion.addColorStop(1, '#8d1a24');
  ctx.fillStyle = cushion;
  ctx.save();
  ctx.shadowColor = 'rgba(48,16,16,0.35)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.beginPath();
  ctx.roundRect(-36, -9, 72, 12.5, 5.5);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#f7c654';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-32, -2.4);
  ctx.quadraticCurveTo(0, 0.4, 32, -2.4);
  ctx.stroke();

  const { y, rx, ry } = FISH;
  ctx.translate(0, y + ry);
  ctx.scale(1 + 0.035 * p.knock, 1 - 0.07 * p.knock);
  ctx.translate(0, -ry);
  const body = new Path2D();
  body.ellipse(0, 0, rx, ry, 0, 0, TAU);
  const wood = ctx.createRadialGradient(-9, -11, 1, 0, 0, rx + 2);
  wood.addColorStop(0, '#f0a766');
  wood.addColorStop(0.45, '#c56c3a');
  wood.addColorStop(1, '#75301d');
  ctx.fillStyle = wood;
  ctx.fill(body);
  ctx.strokeStyle = 'rgba(66,22,12,0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke(body);
  ctx.lineCap = 'round';
  // 鱼嘴似的长槽，两头各钻一个圆孔。
  ctx.strokeStyle = '#ffc184';
  ctx.globalAlpha *= 0.55;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-17, 7.4);
  ctx.quadraticCurveTo(0, 16.8, 17, 7.4);
  ctx.stroke();
  ctx.globalAlpha /= 0.55;
  ctx.strokeStyle = ctx.fillStyle = '#3d140d';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(-17, 4.4);
  ctx.quadraticCurveTo(0, 13.6, 17, 4.4);
  ctx.stroke();
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(d * 18, 3.6, 3.1, 0, TAU);
    ctx.fill();
    // 两侧的卷纹是刻出来的鱼眼。
    ctx.save();
    ctx.scale(d, 1);
    ctx.strokeStyle = '#ffd08c';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(13, -5.6, 4.2, 0.3, 0.3 + TAU * 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(13, -5.6, 1.3, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(255,240,214,0.62)';
  ctx.beginPath();
  ctx.ellipse(-9, -12.4, 6.6, 2.1, -0.3, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 槌柄穿过握着它的爪子，和爪子同进同出。 */
export function drawMallet(ctx: Context, p: TrickPose, paw: Vec2) {
  const size = p.t < 1 ? p.wood : 1;
  const alpha = p.t < 1 ? 1 : p.wood * p.weight;
  if (size < 0.02 || alpha < 0.02) return;
  const tip = malletTip({ x: 0, y: 0 }, p.side, p.mallet);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(paw.x, paw.y);
  ctx.scale(size, size);
  ctx.lineCap = 'round';
  const dx = tip.x / MALLET.length, dy = tip.y / MALLET.length;
  for (const [color, width] of [['#6f3a1c', 5.2], ['#eabf82', 3.2]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(-dx * 11, -dy * 11);
    ctx.lineTo(tip.x, tip.y);
    ctx.stroke();
  }
  const r = MALLET.head;
  const bulb = ctx.createRadialGradient(tip.x - 1.6, tip.y - 1.8, 0.3, tip.x, tip.y, r);
  bulb.addColorStop(0, '#ff9a72');
  bulb.addColorStop(0.55, '#d8432f');
  bulb.addColorStop(1, '#8c1d1c');
  ctx.fillStyle = bulb;
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, r, 0, TAU);
  ctx.fill();
  ctx.restore();
}

const TALLY_FONT = '"Segoe UI Rounded", "SF Pro Rounded", "PingFang SC", "Microsoft YaHei", ui-rounded, sans-serif';

function tally(ctx: Context, text: string, x: number, y: number, size: number, scale: number, alpha: number, bad = false) {
  if (scale < 0.02 || alpha < 0.01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.font = `800 ${size}px ${TALLY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (bad) {
    ctx.strokeStyle = 'rgba(84,10,14,0.85)';
    ctx.lineWidth = size * 0.42;
    ctx.strokeText(text, 0, 0);
  }
  ctx.strokeStyle = bad ? '#fff4ee' : '#6a3407';
  ctx.lineWidth = size * 0.24;
  ctx.strokeText(text, 0, 0);
  const ink = ctx.createLinearGradient(0, -size / 2, 0, size / 2);
  ink.addColorStop(0, bad ? '#ff6a55' : '#fff0a0');
  ink.addColorStop(1, bad ? '#e3202c' : '#ffb526');
  ctx.fillStyle = ink;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

/** 每一下的横向位置和字号。越敲越急，字也越叠越大。 */
const floats = [[0, 17], [-15, 17], [14, 17.5], [-29, 18], [27, 19], [-7, 20], [33, 21], null, [0, 17.5]] as const;

export function drawMerit(ctx: Context, p: TrickPose, mouth: Vec2) {
  const end = TRICKS.woodenFish.seconds;
  floats.forEach((float, i) => {
    if (!float) return;
    const at = KNOCK_AT[i];
    const u = (p.t - at) / Math.min(0.96, end - at - 0.04);
    if (u <= 0 || u >= 1) return;
    const climb = (1 - (1 - u) ** 2) * (50 - 30 * p.low);
    // 字宽约为字号的 3.5 倍，留出描边，整行字都收在屏幕里。
    const x = Math.max(float[0], float[1] * 1.95 - p.wall);
    tally(ctx, '功德+1', x * p.side, -170 + 4 * p.low - climb, float[1],
      easeOutBack(clamp(u / 0.2, 0, 1)), 1 - rise(u, 0.62, 1));
  });

  if (p.snack > 0) {
    const size = p.snack * (1 - 0.72 * p.gulp);
    tally(ctx, '+1', lerp(p.snackX, mouth.x, p.gulp), lerp(p.snackY + 14 * p.low, mouth.y, p.gulp), 24, size, 1);
  }
  const crumb = invLerp(BITE_AT, BITE_AT + 0.42, p.t);
  if (crumb > 0 && crumb < 1) {
    ctx.save();
    ctx.translate(mouth.x, mouth.y);
    ctx.fillStyle = '#ffd257';
    for (let i = 0; i < 6; i++) {
      const a = -0.4 - i * 0.47, dist = 9 + (15 + 5 * (i % 2)) * crumb * (2 - crumb);
      glint(ctx, Math.cos(a) * dist, Math.sin(a) * dist + 24 * crumb * crumb, 4.6 * (1 - crumb));
    }
    ctx.restore();
  }

  const v = (p.t - DEMERIT_AT) / 0.94;
  if (v > 0 && v < 1) {
    // 砸下来，抖两下，再沉下去。
    const shake = 5 * Math.sin((p.t - DEMERIT_AT) * 62) * Math.exp(-(p.t - DEMERIT_AT) * 8);
    tally(ctx, '功德-1', shake + p.side * Math.max(0, 24 * 1.95 - p.wall), -186 + 16 * p.low + 7 * rise(v, 0, 0.16) + 9 * rise(v, 0.72, 1), 24,
      1 + 0.7 * (1 - rise(v, 0, 0.15)), rise(v, 0, 0.06) * (1 - rise(v, 0.76, 1)), true);
  }
}

/** 漫画里的拟声字和叹气声：纯色字，白描边，深浅桌面上都看得清。 */
function shout(ctx: Context, text: string, x: number, y: number, size: number, scale: number, alpha: number, color: string, angle = 0) {
  if (scale < 0.02 || alpha < 0.01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.font = `800 ${size}px ${TALLY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.28;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// ───────────────────────────── 灵魂出窍 ─────────────────────────────

/** 从嘴里往外冒时先鼓向脸颊外侧，再升到头顶，不从眼睛上划过去。 */
export function soulAt(p: TrickPose, mouth: Vec2) {
  const u = p.soulOut;
  return {
    x: lerp(mouth.x, p.soulX, u) + p.side * 42 * Math.sin(Math.PI * u),
    y: lerp(mouth.y, p.soulY, u) + 34 * Math.sin(Math.PI * u),
    size: p.soul * 1.3,
  };
}

/** 能点到的灵魂。被揪住以后就不再拦截鼠标。 */
export function soulTarget(p: TrickPose, mouth: Vec2) {
  return p.id === 'soulOut' && p.t < SNATCH_AT && p.soulOut > 0.4 ? soulAt(p, mouth) : null;
}

/** 连着嘴和灵魂的细线。平时绕过脸颊飘着，被爪子揪住后绷直。 */
export function drawSoulThread(ctx: Context, p: TrickPose, mouth: Vec2, paw: Vec2) {
  if (p.soul < 0.05) return;
  const soul = soulAt(p, mouth);
  const tail = { x: soul.x, y: soul.y + 20 * soul.size };
  const d = p.side;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(mouth.x, mouth.y);
  if (p.leash) {
    ctx.quadraticCurveTo(lerp(mouth.x, paw.x, 0.6), Math.max(mouth.y, paw.y) + 7 * (1 - p.strain), paw.x, paw.y);
    const slack = 1 - p.strain;
    ctx.quadraticCurveTo(d * lerp(58, 82, slack), lerp((paw.y + tail.y) / 2, -152, slack), tail.x, tail.y);
  } else {
    // 灵魂飘到头顶另一侧时，线从耳朵外面绕上去。
    const wrap = clamp((60 - soul.x * d) / 78, 0, 1) * p.soulOut;
    const sway = 3 * Math.sin(p.t * 4);
    ctx.bezierCurveTo(
      mouth.x + d * lerp(34, 96, wrap) * p.soulOut, mouth.y + 8 * p.soulOut,
      lerp(tail.x + d * 4, d * 66, wrap) + sway, lerp(lerp(mouth.y, tail.y + 34, p.soulOut), tail.y - 12, wrap),
      tail.x, tail.y,
    );
  }
  for (const [color, width] of [['rgba(120,190,255,0.4)', 6], ['rgba(244,252,255,0.92)', 2.6]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.restore();
}

/** 半透明的小猫魂：圆脑袋、两只圆耳朵和一条甩来甩去的尾巴。 */
function spirit(ctx: Context, p: TrickPose, x: number, y: number, size: number, alpha = 1) {
  if (size < 0.03 || alpha < 0.01) return;
  const pull = p.strain;
  const spin = rise(p.t, 2.5, 2.88) * (p.t < SNATCH_AT ? 1 : 0);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(p.side * (TAU * spin + 0.1 * Math.sin(p.t * 3.6) + 0.12 * pull));
  ctx.scale(size * (1 - 0.14 * pull), size * (1 + 0.26 * pull));
  const wag = 5 * Math.sin(p.t * 7) * (1 - pull);
  const shape = new Path2D();
  shape.moveTo(-13, 1);
  shape.bezierCurveTo(-14.5, -6, -15, -14, -12.6, -18.6);
  shape.quadraticCurveTo(-11, -20.6, -8.8, -18.6);
  shape.quadraticCurveTo(-5.4, -15.4, -4.6, -12.6);
  shape.quadraticCurveTo(0, -13.8, 4.6, -12.6);
  shape.quadraticCurveTo(5.4, -15.4, 8.8, -18.6);
  shape.quadraticCurveTo(11, -20.6, 12.6, -18.6);
  shape.bezierCurveTo(15, -14, 14.5, -6, 13, 1);
  shape.bezierCurveTo(12.4, 9, 8 + wag * 0.4, 13, 4.4 + wag * 0.7, 18);
  shape.quadraticCurveTo(2 + wag, 22, wag * 1.5, 25);
  shape.quadraticCurveTo(-3 + wag, 20, -5 + wag * 0.5, 15);
  shape.bezierCurveTo(-10 + wag * 0.2, 12, -12.6, 8, -13, 1);
  shape.closePath();
  const k = ctx.getTransform();
  ctx.save();
  ctx.shadowColor = 'rgba(110,190,255,0.95)';
  ctx.shadowBlur = 9 * Math.hypot(k.a, k.b) / size;
  const mist = ctx.createRadialGradient(-3, -5, 1, 0, 2, 25);
  mist.addColorStop(0, 'rgba(255,255,255,0.97)');
  mist.addColorStop(0.55, 'rgba(226,243,255,0.93)');
  mist.addColorStop(1, 'rgba(152,208,255,0.72)');
  ctx.fillStyle = mist;
  ctx.fill(shape);
  ctx.restore();
  ctx.strokeStyle = 'rgba(104,164,226,0.75)';
  ctx.lineWidth = 1.1;
  ctx.stroke(shape);

  ctx.fillStyle = 'rgba(255,164,190,0.7)';
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(d * 8.2, 2.2, 2.6, 1.6, 0, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = ctx.fillStyle = '#3b4a6b';
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = 1.7;
  const merry = p.t > 2.45 && p.t < 2.98;
  for (const d of [-1, 1]) {
    ctx.beginPath();
    if (pull > 0.3) {
      // 被硬拽回去：>_<
      ctx.moveTo(d * 7.4, -5);
      ctx.lineTo(d * 3.8, -2.4);
      ctx.lineTo(d * 7.4, 0.2);
      ctx.stroke();
    } else if (merry) {
      ctx.arc(d * 5.4, -1.4, 2.4, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    } else {
      const wide = 1 + 0.5 * p.startle;
      ctx.ellipse(d * 5.4, -2.6, 1.8 * wide, 2.3 * wide, 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  if (p.startle > 0.3) ctx.ellipse(0, 3.6, 1.7, 2.2 + pull, 0, 0, TAU);
  else {
    ctx.arc(-1.5, 2, 1.5, 0, Math.PI);
    ctx.moveTo(3, 2);
    ctx.arc(1.5, 2, 1.5, 0, Math.PI);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawSoul(ctx: Context, p: TrickPose, mouth: Vec2) {
  const d = p.side;
  const sigh = invLerp(1.06, 1.86, p.t);
  if (sigh > 0 && sigh < 1) {
    shout(ctx, '唉~', d * lerp(62, 82, sigh), lerp(-82, -98, sigh), 17,
      easeOutBack(clamp(sigh / 0.24, 0, 1)), 1 - rise(sigh, 0.66, 1), '#8490a6', d * 0.12);
  }
  const soul = soulAt(p, mouth);
  spirit(ctx, p, soul.x, soul.y, soul.size);
  // 转圈时哼着歌。
  const song = invLerp(2.5, 3.2, p.t);
  if (song > 0 && song < 1 && p.t < SNATCH_AT) {
    shout(ctx, '♪', soul.x - d * (30 + 12 * song), soul.y - 2 - lerp(12, 4, p.low) * song, 15, 1, Math.sin(Math.PI * song) ** 0.6, '#58b4ee', -d * 0.2);
  }
  const alarm = hop(p.t, SNATCH_AT, SNATCH_AT + 0.42);
  if (alarm > 0) shout(ctx, '!', soul.x - d * 29, soul.y - 5, 20, alarm, 1, '#ff7a59', -d * 0.16);

  // 打嗝漏出的一小缕，从捂着的爪子边上溜走。
  const leak = invLerp(HICCUP_AT + 0.02, HICCUP_AT + 0.62, p.t);
  if (leak > 0 && leak < 1) {
    const out = leak * (2 - leak);
    spirit(ctx, p, mouth.x - d * (14 + 56 * out), mouth.y + 7 - 30 * out ** 4, 0.4 + 0.3 * out, 1 - rise(leak, 0.6, 1));
  }
}

function hop(t: number, a: number, b: number) {
  const u = invLerp(a, b, t);
  return u > 0 && u < 1 ? Math.min(1, 4 * u, 5 * (1 - u)) : 0;
}

// ───────────────────────────── 掀桌 ─────────────────────────────

/** 桌子飞起来和四脚朝天时在最前面，其余时候压在两只爪子下面。 */
export const tableAloft = (p: TrickPose) => p.t >= FLIP_AT && p.t < 3.4;

export function drawTable(ctx: Context, p: TrickPose) {
  if (p.table < 0.01) return;
  const size = p.t < 1 ? easeOutBack(p.table) : p.table;
  ctx.save();
  ctx.translate(p.tableX, 0);
  ctx.scale(size * (1 + 0.1 * p.thud), size * (1 - 0.16 * p.thud));
  ctx.translate(0, p.tableY);
  ctx.rotate(p.tableA);
  const { half, width } = TABLE;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(78,42,18,0.6)';
  ctx.lineWidth = 1.1;
  const leg = ctx.createLinearGradient(0, -half, 0, half);
  leg.addColorStop(0, '#8e5a2e');
  leg.addColorStop(1, '#b8783f');
  for (const d of [-1, 1]) {
    ctx.fillStyle = leg;
    ctx.beginPath();
    ctx.moveTo(d * 21, -half + 6);
    ctx.lineTo(d * 28, -half + 6);
    ctx.lineTo(d * 27.4, half - 1);
    ctx.quadraticCurveTo(d * 24.6, half + 0.6, d * 22, half - 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#9a6032';
  ctx.beginPath();
  ctx.roundRect(-22, -half + 5, 44, 5, 1.5);
  ctx.fill();
  const top = ctx.createLinearGradient(0, -half, 0, -half + 8);
  top.addColorStop(0, '#f0c78d');
  top.addColorStop(0.45, '#dba267');
  top.addColorStop(1, '#ad6d3a');
  ctx.save();
  if (!tableAloft(p)) {
    ctx.shadowColor = 'rgba(48,24,10,0.3)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1.5;
  }
  ctx.fillStyle = top;
  ctx.beginPath();
  ctx.roundRect(-width, -half, width * 2, 8, 3.4);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.roundRect(-width, -half, width * 2, 8, 3.4);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,214,0.75)';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-width + 5, -half + 2.2);
  ctx.lineTo(width - 9, -half + 2.2);
  ctx.stroke();
  ctx.restore();
}

/** 怒气青筋、飞出去的速度线、落地的「啪」和扬尘。 */
export function drawTableFx(ctx: Context, p: TrickPose, head: Vec2) {
  const d = p.side;
  if (p.fury > 0.01) {
    ctx.save();
    ctx.translate(head.x - d * 37, head.y - 31);
    const beat = p.fury * (1 + 0.14 * Math.sin(p.t * 26));
    ctx.scale(beat, beat);
    ctx.rotate(d * 0.18);
    ctx.lineCap = 'round';
    for (const [color, width] of [['#ffffff', 6], ['#f0392f', 3.2]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        ctx.rotate(Math.PI / 2);
        ctx.moveTo(2.8, -9.5);
        ctx.quadraticCurveTo(3.2, -3.2, 9.5, -2.8);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  const u = invLerp(FLIP_AT, CRASH_AT, p.t);
  if (u > 0.3 && u < 0.62 || u > 0.84 && u < 1) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalAlpha *= u < 0.62 ? Math.min(1, (u - 0.3) * 12, (0.62 - u) * 12) : Math.min(1, (u - 0.84) * 12);
    ctx.beginPath();
    for (const off of [-18, 0, 18]) {
      const from = Math.max(u < 0.62 ? 0.14 : 0.64, u - (off ? 0.36 : 0.44));
      for (let i = 0; i <= 8; i++) {
        const v = lerp(from, Math.min(u < 0.62 ? 0.42 : 1, Math.max(from, u - 0.14)), i / 8);
        const at = tableArc(v, d, p.tableLand);
        if (i) ctx.lineTo(at.x + off, at.y);
        else ctx.moveTo(at.x + off, at.y);
      }
    }
    for (const [color, width] of [['rgba(120,92,70,0.45)', 3.8], ['rgba(255,255,255,0.95)', 2]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    ctx.restore();
  }
  const dust = invLerp(CRASH_AT, CRASH_AT + 0.5, p.t);
  if (dust > 0 && dust < 1) {
    ctx.save();
    ctx.globalAlpha *= 0.85 * (1 - dust) ** 1.3;
    for (const e of [-1, 1]) for (let i = 0; i < 3; i++) {
      const go = dust * (2 - dust);
      const x = p.tableX + e * (26 + (9 - 3 * i) * go * 1.6), y = -4 - i * 5 * go;
      ctx.fillStyle = i % 2 ? '#f3e9da' : '#dfd0ba';
      ctx.beginPath();
      ctx.arc(x, y, (5.5 - i) * (0.5 + 0.7 * go), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }
  const bang = invLerp(CRASH_AT, CRASH_AT + 0.62, p.t);
  if (bang > 0 && bang < 1) {
    shout(ctx, '啪!', p.tableX + d * 2, -50 - 6 * bang, 23, 1 + 0.5 * (1 - rise(bang, 0, 0.18)),
      rise(bang, 0, 0.06) * (1 - rise(bang, 0.7, 1)), '#ff5b4d', d * 0.1);
  }
}

// ───────────────────────────── 毛球签 ─────────────────────────────

/** 毛球的上半是盖子，下半是碗。掰开时盖子朝后翻，露出里面的浅色绒毛。 */
function furBall(ctx: Context, d: number, open: number, fur: string, rim: string) {
  const tufts = new Path2D();
  for (let i = 0; i < 15; i++) {
    const a = -Math.PI * (0.04 + 0.92 * i / 14), long = 12.6 + 1.7 * Math.sin(i * 5.3);
    tufts.moveTo(Math.cos(a - 0.17) * 8.6, Math.sin(a - 0.17) * 8.6);
    tufts.quadraticCurveTo(Math.cos(a) * 11, Math.sin(a) * 11, Math.cos(a + 0.12) * long, Math.sin(a + 0.12) * long);
    tufts.lineTo(Math.cos(a + 0.17) * 8.6, Math.sin(a + 0.17) * 8.6);
  }
  const dome = new Path2D();
  dome.arc(0, 0, 10.6, Math.PI, 0);
  const half = (up: boolean) => {
    ctx.save();
    if (up) {
      ctx.translate(-d * 10, 0);
      ctx.rotate(-d * 1.75 * open);
      ctx.translate(d * 10, 0);
    } else ctx.scale(1, -1);
    const wool = ctx.createRadialGradient(-3, -5, 0.5, 0, 0, 12);
    wool.addColorStop(0, up ? rim : fur);
    wool.addColorStop(0.62, fur);
    wool.addColorStop(1, fur);
    ctx.strokeStyle = 'rgba(70,46,34,0.5)';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1.8;
    ctx.stroke(tufts);
    ctx.stroke(dome);
    ctx.fillStyle = wool;
    ctx.fill(tufts);
    ctx.fill(dome);
    ctx.save();
    ctx.clip(dome);
    ctx.strokeStyle = rim;
    ctx.globalAlpha *= 0.7;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const q of [3.4, 6, 8.4]) {
      ctx.moveTo(q + 1, 1);
      ctx.ellipse(1, 1, q, q * 0.8, 0.5, 0, TAU);
    }
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  };
  half(true);
  if (open > 0.02) {
    ctx.fillStyle = '#fff1cf';
    ctx.strokeStyle = 'rgba(70,46,34,0.4)';
    ctx.lineWidth = 1;
    ctx.save();
    ctx.translate(-d * 10, 0);
    ctx.rotate(-d * 1.75 * open);
    ctx.beginPath();
    ctx.ellipse(d * 10, 0, 10, 2.8 * open, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  half(false);
  if (open > 0.02) {
    ctx.beginPath();
    ctx.ellipse(0, 0, 10.4, 3 * open, 0, 0, TAU);
    ctx.fillStyle = '#ffe9bd';
    ctx.fill();
    ctx.stroke();
  }
}

/** 毛球用自己的毛色，吐出来干干净净，落地弹两下再掰开。 */
export function drawHairball(ctx: Context, p: TrickPose, mouth: Vec2, fur: string, rim: string) {
  const d = p.side;
  const drop = invLerp(1.1, 2.3, p.t);
  if (drop > 0 && drop < 1) {
    ctx.save();
    ctx.globalAlpha *= Math.min(1, 6 * drop, 5 * (1 - drop));
    ctx.translate(-d * 60, -126 + 20 * drop * drop);
    ctx.fillStyle = '#8fd4ff';
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.bezierCurveTo(1.6, -4, 5, -1.4, 5, 2.4);
    ctx.arc(0, 2.4, 5, 0, Math.PI);
    ctx.bezierCurveTo(-5, -1.4, -1.6, -4, 0, -9);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }
  const puff = invLerp(SPIT_AT, SPIT_AT + 0.5, p.t);
  if (puff > 0 && puff < 1) {
    shout(ctx, '噗', d * (70 + 8 * puff), -92 - 6 * puff, 20, 1 + 0.4 * (1 - rise(puff, 0, 0.2)), 1 - rise(puff, 0.6, 1), '#a5744c', d * 0.12);
  }
  if (p.ball > 0.02) {
    const u = p.ballOut;
    ctx.save();
    ctx.translate(lerp(mouth.x, p.ballX, u), lerp(mouth.y, p.ballY, u) - 88 * u * (1 - u));
    ctx.rotate(d * (1 - u) * -4.2);
    ctx.scale(p.ball, p.ball);
    furBall(ctx, d, p.crack, fur, rim);
    ctx.restore();
  }
  ctx.fillStyle = '#ffd766';
  for (const [at, reach] of [[3.12, 27], [5.2, 21]]) {
    const u = invLerp(at, at + 0.46, p.t);
    if (u <= 0 || u >= 1) continue;
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * (0.08 + 0.168 * i), far = 7 + reach * u * (2 - u);
      glint(ctx, p.ballX + Math.cos(a) * far, -10 + Math.sin(a) * far, (6.4 - (i % 2) * 2) * (1 - u) ** 0.7);
    }
  }
}

/** 能点到的签条：立着给你看的那一段。 */
export function slipHit(p: TrickPose, x: number, y: number) {
  return p.id === 'hairballFortune' && p.t >= SLIP_SPAN[0] && p.t < SLIP_SPAN[1] &&
    Math.abs(x - p.slipX) <= SLIP.w / 2 + 4 && Math.abs(y - p.slipY) <= SLIP.h / 2 + 4;
}

export function drawSlip(ctx: Context, p: TrickPose) {
  if (p.slip < 0.03) return;
  const { w, h } = SLIP;
  ctx.save();
  ctx.translate(p.slipX, p.slipY - h / 2);
  ctx.rotate(p.slipA);
  ctx.translate(0, h / 2);
  ctx.scale(lerp(0.45, 1, p.slip) * p.slipFlip, lerp(0.08, 1, p.slip));
  ctx.save();
  ctx.shadowColor = 'rgba(70,30,20,0.34)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  const paper = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  paper.addColorStop(0, '#fffdf4');
  paper.addColorStop(1, '#ffefd0');
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 2.4);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = '#d23c2c';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 1.4);
  ctx.stroke();
  ctx.font = `800 16px ${TALLY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#b8261b';
  [...FORTUNES[p.fortune]].forEach((word, i) => ctx.fillText(word, 0, (i - 1) * 17.2 + 0.8));
  ctx.restore();
}

// ───────────────────────────── 引体向上 ─────────────────────────────

function sweat(ctx: Context, x: number, y: number, size: number, alpha: number) {
  if (alpha < 0.02) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.beginPath();
  ctx.moveTo(0, -1.5);
  ctx.bezierCurveTo(0.35, -0.7, 0.9, -0.1, 0.9, 0.5);
  ctx.arc(0, 0.5, 0.9, 0, Math.PI);
  ctx.bezierCurveTo(-0.9, -0.1, -0.35, -0.7, 0, -1.5);
  ctx.fillStyle = '#9fdcff';
  ctx.strokeStyle = '#3f8fc4';
  ctx.lineWidth = 0.24;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-0.32, 0.42, 0.24, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
  ctx.restore();
}

export function drawChinUp(ctx: Context, p: TrickPose) {
  const count = (text: string, at: number, stay: number, size: number, gold = false) => {
    const u = p.t - at;
    if (u <= 0 || u >= stay) return;
    const x = p.side * 82, y = -64 - 12 * rise(u, 0, stay);
    const scale = easeOutBack(clamp(u / 0.18, 0, 1)), alpha = 1 - rise(u, stay - 0.26, stay);
    if (gold) tally(ctx, text, x, y, size, scale, alpha);
    else shout(ctx, text, x, y, size, scale, alpha, '#3b4a63', p.side * 0.08);
  };
  count('1', PULL_AT[0] - 0.06, 0.9, 28);
  count('2', PULL_AT[1] - 0.06, 0.8, 28);
  if (p.helped) count('3!', COUNT_AT - 0.06, 1.1, 34, true);
  else count('算…3', COUNT_AT, 1.1, 21);
  if (p.helped && p.t > STUCK_SPAN[1]) {
    const u = (p.t - COUNT_AT + 0.1) / 0.8;
    if (u > 0 && u < 1) {
      ctx.save();
      ctx.fillStyle = '#ffcb45';
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI * (i + 0.5) / 7, dist = 62 + 30 * u * (2 - u);
        glint(ctx, Math.cos(a) * dist, -52 + Math.sin(a) * dist, 8 * Math.sin(Math.PI * u));
      }
      ctx.restore();
    }
  }
  // 卡住时汗珠从额角两边甩出去。
  for (let i = 0; i < 4; i++) {
    const u = ((p.t - STUCK_SPAN[0]) * 1.5 + i * 0.27) % 1, d = i % 2 ? 1 : -1;
    if (p.t < STUCK_SPAN[0] || u < 0) continue;
    const y = p.drop - 150;
    sweat(ctx, d * (48 + 22 * u), y - 14 * Math.sin(Math.PI * u) + 24 * u * u, 4.2, p.strain2 * Math.sin(Math.PI * u));
  }
}

// ───────────────────────────── 晾猫 ─────────────────────────────

/** 两只夹子的位置固定在窗沿上，点击范围比画出来的大一圈。 */
export function pinHit(x: number, y: number) {
  return Math.abs(Math.abs(x) - GRIP.dry) < 14 && y > PIN_Y - 20 && y < PIN_Y + 22;
}

function peg(ctx: Context, x: number, y: number, angle: number, alpha: number, open: number) {
  if (alpha < 0.01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(104,62,26,0.75)';
  ctx.lineWidth = 1;
  for (const d of [-1, 1]) {
    ctx.save();
    ctx.rotate(-d * 0.16 * open);
    const wood = ctx.createLinearGradient(0, 0, d * 5.4, 0);
    wood.addColorStop(0, d < 0 ? '#e9bd80' : '#cf9654');
    wood.addColorStop(1, d < 0 ? '#f7d9a6' : '#b97d3e');
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.moveTo(d * 0.5, -3);
    ctx.lineTo(d * 2.2, -16);
    ctx.quadraticCurveTo(d * 4.4, -18, d * 5.8, -16);
    ctx.lineTo(d * 5.2, 14);
    ctx.quadraticCurveTo(d * 3, 17, d * 0.5, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  const spring = ctx.createLinearGradient(0, -5, 0, 1);
  spring.addColorStop(0, '#f2f5f8');
  spring.addColorStop(1, '#8b97a6');
  ctx.fillStyle = spring;
  ctx.strokeStyle = 'rgba(70,80,94,0.8)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.roundRect(-6.6, -5, 13.2, 5.4, 2.4);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  for (const dx of [-3.3, 0, 3.3]) {
    ctx.moveTo(dx, -4.6);
    ctx.lineTo(dx, 0);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawPins(ctx: Context, p: TrickPose) {
  for (const d of [-1, 1]) {
    const first = d === p.side, at = CLIP_AT[first ? 0 : 1];
    const come = invLerp(at - 0.34, at, p.t);
    if (come <= 0) continue;
    const bite = Math.exp(-Math.max(0, p.t - at) * 10) * Math.sin(Math.max(0, p.t - at) * 42);
    const x = d * GRIP.dry;
    const u = p.t - DRY_SPAN[1];
    if (d === p.loose && u > 0) {
      peg(ctx, x + d * 58 * u, PIN_Y - 150 * u + 300 * u * u, d * 9 * u, 1 - rise(u, 0.5, 0.85), 1);
      const pop = u / 0.3;
      if (pop < 1) {
        ctx.save();
        ctx.globalAlpha *= 1 - pop;
        ctx.strokeStyle = '#ffb02e';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = i * TAU / 6 + 0.3, r = 12 + 15 * pop;
          ctx.moveTo(x + Math.cos(a) * r, PIN_Y + Math.sin(a) * r);
          ctx.lineTo(x + Math.cos(a) * (r + 7), PIN_Y + Math.sin(a) * (r + 7));
        }
        ctx.stroke();
        ctx.restore();
      }
      continue;
    }
    // 快崩开的那只会先一点点往上滑。
    const worn = d === p.loose ? rise(p.t, DRY_SPAN[1] - 1, DRY_SPAN[1]) : 0;
    const lift = 1 - come * come;
    peg(ctx, x + worn * Math.sin(p.t * 46) * 0.9, PIN_Y - 40 * lift - 5 * worn - 20 * (1 - p.pins), 0.08 * d + 0.16 * bite,
      Math.min(1, come * 4) * p.pins, Math.max(lift > 0 ? 1 : 0, 0.5 * worn));
  }
}

/** 水珠挂在脚尖和肚皮上，攒够了就往下掉。最后抖毛时朝四周甩开。 */
export function drawDrips(ctx: Context, p: TrickPose, belly: Vec2, feet: Vec2[]) {
  const from = [feet[0], feet[1], belly, feet[0], feet[1]];
  if (p.drip > 0) from.forEach((at, i) => {
    const u = (p.t * 0.85 + i * 0.37) % 1, swell = rise(u, 0, 0.35), fall = Math.max(0, u - 0.35);
    const edge = i === 2 ? 14 : i > 2 ? 0 : 5;
    sweat(ctx, at.x + (i > 2 ? -5 : 4), at.y + edge + 5 + 62 * fall * fall, 2.5 * swell, p.drip * (1 - rise(u, 0.7, 0.95)));
  });
  for (let i = 0; i < 16; i++) {
    const u = (p.t - DRY_SHAKE_AT - (i % 4) * 0.12) / 0.5;
    if (u <= 0 || u >= 1) continue;
    const a = -Math.PI * (0.02 + 0.96 * ((i * 0.618) % 1)), dist = 62 + 44 * u;
    sweat(ctx, Math.cos(a) * dist, -92 + Math.sin(a) * dist * 0.8 + 34 * u * u, 3.1, 1 - u);
  }
}

export function drawBreeze(ctx: Context, p: TrickPose) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const [at, y, length] of [[1.9, 34, 60], [2.15, 58, 44], [3.6, 22, 54], [3.85, 70, 66]] as const) {
    const u = (p.t - at) / 1;
    if (u <= 0 || u >= 1 || p.t > DRY_SPAN[1]) continue;
    const head = lerp(-120, 128, u), alpha = Math.sin(Math.PI * u);
    for (const [width, color] of [[4, `rgba(255,255,255,${0.5 * alpha})`], [1.8, `rgba(126,164,196,${0.75 * alpha})`]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i <= 10; i++) {
        const x = head - length * (1 - i / 10);
        ctx.lineTo(x, y + 4 * Math.sin(x * 0.055));
      }
      ctx.stroke();
    }
  }
  ctx.restore();
  // 晒干以后，毛尖闪一圈。
  const v = (p.t - 8.15) / 0.75;
  if (v <= 0 || v >= 1) return;
  ctx.save();
  ctx.fillStyle = '#ffd766';
  for (const [x, y, size, delay] of [[-66, -104, 9, 0], [70, -86, 7, 0.14], [-58, -44, 6, 0.24], [56, -138, 8, 0.1], [62, -30, 5, 0.3]] as const) {
    glint(ctx, x, y, size * Math.sin(Math.PI * clamp((v - delay) / 0.7, 0, 1)));
  }
  ctx.restore();
}

// ───────────────────────────── 走钢丝 ─────────────────────────────

/** 红白小纸伞。原点在握柄处，伞面在上方。 */
export function drawParasol(ctx: Context, p: TrickPose) {
  const open = p.parasol;
  if (open < 0.02) return;
  const r = 33, top = -66;
  ctx.save();
  if (p.fell) ctx.globalAlpha *= open;
  ctx.translate(p.parasolX, p.parasolY);
  ctx.rotate(p.parasolA);
  const spread = p.fell ? 1 : easeOutBack(open);
  if (!p.fell) ctx.scale(1, Math.min(1, open * 1.6));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [width, color] of [[4, 'rgba(92,48,22,0.75)'], [2.4, '#d9a060']] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(0, top - 5);
    ctx.stroke();
  }
  // 六瓣伞面，收起时向伞柄合拢。
  const rx = r * spread, dome = 25, N = 6;
  const rim = (i: number) => -Math.cos(Math.PI * i / N) * rx;
  ctx.save();
  ctx.translate(0, top + dome);
  for (let i = 0; i < N; i++) {
    const a = rim(i), b = rim(i + 1);
    ctx.fillStyle = i % 2 ? '#fff6e8' : '#f0604d';
    ctx.beginPath();
    ctx.moveTo(0, -dome);
    ctx.quadraticCurveTo(a * 0.92, -dome * 0.86, a, 0);
    ctx.quadraticCurveTo((a + b) / 2, -4.5, b, 0);
    ctx.quadraticCurveTo(b * 0.92, -dome * 0.86, 0, -dome);
    ctx.closePath();
    ctx.fill();
  }
  const outline = new Path2D();
  outline.moveTo(-rx, 0);
  outline.quadraticCurveTo(-rx * 0.92, -dome * 0.86, 0, -dome);
  outline.quadraticCurveTo(rx * 0.92, -dome * 0.86, rx, 0);
  for (let i = N - 1; i >= 0; i--) outline.quadraticCurveTo((rim(i) + rim(i + 1)) / 2, -4.5, rim(i), 0);
  outline.closePath();
  const light = ctx.createLinearGradient(-rx, -dome, rx, 0);
  light.addColorStop(0, 'rgba(255,255,255,0.32)');
  light.addColorStop(0.45, 'rgba(255,255,255,0)');
  light.addColorStop(1, 'rgba(96,24,24,0.2)');
  ctx.fillStyle = light;
  ctx.fill(outline);
  ctx.strokeStyle = 'rgba(118,36,30,0.7)';
  ctx.lineWidth = 1.2;
  ctx.stroke(outline);
  ctx.fillStyle = '#ffc24a';
  ctx.beginPath();
  ctx.arc(0, -dome - 2, 2.8, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

export function drawRopeFx(ctx: Context, p: TrickPose) {
  const u = p.t - ROPE_SPAN[1];
  if (u <= 0) {
    // 歪得快站不住时，要倒的那一侧冒出提示。
    const danger = rise(Math.abs(p.swing), 0.2, 0.4);
    if (danger > 0.02) {
      const d = Math.sign(p.swing);
      shout(ctx, '!', d * 112, -26 + 2 * Math.sin(p.t * 24), 34, danger, danger, '#ea4b3c', d * 0.16);
    }
    return;
  }
  if (p.fell) return;
  shout(ctx, '走完啦!', 0, -190, 20, easeOutBack(clamp(u / 0.2, 0, 1)), 1 - rise(u, 1.1, 1.4), '#e8663c');
  const v = u / 1.5;
  if (v >= 1) return;
  const colors = ['#ff7b6b', '#ffd05c', '#6fcf9a', '#74b8ff', '#d79bff'];
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI * (0.06 + 0.88 * ((i * 0.618) % 1)), speed = 96 + 44 * ((i * 0.37) % 1);
    ctx.save();
    ctx.globalAlpha *= 1 - rise(v, 0.66, 1);
    ctx.translate(Math.cos(a) * speed * (1 - Math.exp(-3 * u)), -84 + Math.sin(a) * speed * (1 - Math.exp(-3 * u)) + 52 * u * u);
    ctx.rotate(i + u * (4 + i % 5));
    ctx.scale(1, Math.cos(u * 9 + i));
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(-3.4, -2.1, 6.8, 4.2);
    ctx.restore();
  }
}
