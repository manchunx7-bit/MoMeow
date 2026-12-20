import { clamp, invLerp, TAU } from '../../core/math';
import { POP_AT } from '../../core/tricks';
import type { Vec2 } from '../types';
import { rise, starArc, type TrickPose } from './tricks';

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
  ctx.restore();
}
