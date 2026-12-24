import { drawFishShape } from '../core/fx';
import { HandoverPlayer } from '../core/handover';
import { VisitPlayer } from '../core/visit';
import { duoSeed, TAU, withSeed } from '../core/math';
import { YARN_COLORS } from '../core/yarn';
import { GardenLayer } from './garden-layer';
import type { CupOverlayState, GardenOverlayState, HandoverOverlayState, VisitOverlayState, YarnOverlayState } from '../platform';

/** 特效层场景（本窗口的逻辑坐标） */
export interface OverlayScene {
  laser: boolean;
  fish: { x: number; y: number; rot: number; size?: number } | null;
  cup: CupOverlayState | null;
  yarn?: YarnOverlayState | null;
  heist?: { x: number; y: number; rot: number; alpha: number; size?: number } | null;
  garden?: GardenOverlayState | null;
  handover?: HandoverOverlayState | null;
  visit?: VisitOverlayState | null;
}

/**
 * 全屏特效层的绘制：激光红点（带余晖拖尾）、飞行中的小鱼干、换班动画、搭子串门。
 * Tauri 的特效层窗口和浏览器预览共用这一份代码。
 */
export class OverlayView {
  scene: OverlayScene = { laser: false, fish: null, cup: null, yarn: null, handover: null, visit: null };
  cursor = { x: -9999, y: -9999 };
  private trail: { x: number; y: number; t: number }[] = [];
  private handoverPlayer = new HandoverPlayer();
  private visitPlayer = new VisitPlayer();
  private garden = new GardenLayer();

  /** 与主窗口的演出镜像用同一个种子，两边交接时保留同一姿势。 */
  drawFrame(ctx: CanvasRenderingContext2D, now: number) {
    const duo = this.scene.handover ?? this.scene.visit;
    if (duo) withSeed(duoSeed(duo.id, duo.time), () => this.draw(ctx, now));
    else this.draw(ctx, now);
  }

  /** 画布由调用方清空：它可能只占窗口的一块 */
  draw(ctx: CanvasRenderingContext2D, now: number) {
    if (this.scene.garden) this.garden.draw(ctx, this.scene.garden, now);
    else this.garden.clear();
    if (this.scene.yarn) drawYarn(ctx, this.scene.yarn);
    if (this.scene.heist) drawFakeCursor(ctx, this.scene.heist);
    const fish = this.scene.fish;
    if (fish) drawFishShape(ctx, fish.x, fish.y, fish.rot, 1.15 * (fish.size ?? 1));
    const cup = this.scene.cup;
    if (cup) drawCup(ctx, cup);
    if (this.scene.handover) this.handoverPlayer.draw(ctx, this.scene.handover);
    else this.handoverPlayer.clear();
    if (this.scene.visit && !this.scene.handover) this.visitPlayer.draw(ctx, this.scene.visit);
    else this.visitPlayer.clear();
    if (this.scene.laser) this.drawLaser(ctx, now);
    else this.trail.length = 0;
  }

  private drawLaser(ctx: CanvasRenderingContext2D, now: number) {
    const { x, y } = this.cursor;
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - x, last.y - y) > 0.5) this.trail.push({ x, y, t: now });
    while (this.trail.length && now - this.trail[0].t > 0.22) this.trail.shift();

    // 余晖：越旧越细越淡
    ctx.lineCap = 'round';
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1];
      const b = this.trail[i];
      const k = 1 - (now - b.t) / 0.22;
      ctx.strokeStyle = `rgba(255, 40, 40, ${0.45 * k})`;
      ctx.lineWidth = 2 + 5 * k;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // 光晕 + 亮芯，带一点点闪烁
    const flicker = 0.9 + Math.sin(now * 37) * 0.05 + Math.sin(now * 13) * 0.05;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 22);
    glow.addColorStop(0, `rgba(255, 60, 60, ${0.55 * flicker})`);
    glow.addColorStop(0.4, `rgba(255, 30, 30, ${0.22 * flicker})`);
    glow.addColorStop(1, 'rgba(255, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ff2b2b';
    ctx.beginPath();
    ctx.arc(x, y, 4.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 235, 235, ${flicker})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.9, 0, TAU);
    ctx.fill();
  }
}


/** 假光标替身：标准的白色箭头 + 黑边，以箭头尖为旋转中心 */
function drawFakeCursor(ctx: CanvasRenderingContext2D, c: { x: number; y: number; rot: number; alpha: number; size?: number }) {
  if (c.alpha <= 0) return;
  const s = c.size ?? 1;
  ctx.save();
  ctx.globalAlpha = c.alpha;
  ctx.translate(c.x, c.y);
  ctx.rotate(c.rot);
  ctx.scale(s, s);
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 3 * s;
  ctx.shadowOffsetY = 1.5 * s;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 17);
  ctx.lineTo(4.2, 13.2);
  ctx.lineTo(7, 19.6);
  ctx.lineTo(9.6, 18.5);
  ctx.lineTo(6.9, 12.2);
  ctx.lineTo(12.2, 12.2);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.strokeStyle = '#111111';
  ctx.lineWidth = 1.1;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

/** 毛线球：挂着时的那段线、地上松开的线，以及一边滚一边转的线球。 */
function drawYarn(ctx: CanvasRenderingContext2D, y: YarnOverlayState) {
  if (y.alpha <= 0) return;
  const s = y.size ?? 1;
  const r = y.r * s;
  const c = YARN_COLORS[y.color] ?? YARN_COLORS[0];
  ctx.save();
  ctx.globalAlpha = y.alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = c.base;
  ctx.lineWidth = 1.7 * s;
  if (y.anchor) {
    // 挂在光标下：线微微下垂
    const mx = (y.anchor.x + y.x) / 2, my = (y.anchor.y + y.y - r) / 2;
    ctx.beginPath();
    ctx.moveTo(y.anchor.x, y.anchor.y);
    ctx.quadraticCurveTo(mx + (y.x - y.anchor.x) * 0.15, my + 6 * s, y.x, y.y - r * 0.8);
    ctx.stroke();
  }
  const t = y.trail;
  if (t.length >= 2) {
    // 地上的线：用中点做二次曲线，看起来是软的
    ctx.beginPath();
    ctx.moveTo(t[0], t[1]);
    for (let i = 2; i < t.length - 2; i += 2) {
      ctx.quadraticCurveTo(t[i], t[i + 1], (t[i] + t[i + 2]) / 2, (t[i + 1] + t[i + 3]) / 2);
    }
    const lx = t[t.length - 2], ly = t[t.length - 1];
    ctx.lineTo(lx, ly);
    // 最后一段连到球底，球在空中时会被拉成一条斜线
    ctx.quadraticCurveTo((lx + y.x) / 2, Math.max(ly, y.y + r), y.x, y.y + r * 0.55);
    ctx.stroke();
    // 线头打个小卷
    ctx.beginPath();
    ctx.arc(t[0] - 3 * s, t[1] - 2.5 * s, 2.4 * s, 0, TAU * 0.8);
    ctx.stroke();
  }

  ctx.translate(y.x, y.y);
  // 落地阴影
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  ctx.beginPath();
  ctx.ellipse(0, r + 1 * s, r * 0.9, r * 0.22, 0, 0, TAU);
  ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  g.addColorStop(0, c.light);
  g.addColorStop(0.45, c.base);
  g.addColorStop(1, c.dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  // 缠绕的线纹：两组交叉的弧线，随滚动角转动
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.clip();
  ctx.rotate(y.rot);
  ctx.strokeStyle = c.dark;
  ctx.globalAlpha = y.alpha * 0.55;
  ctx.lineWidth = 1.1 * s;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(0, (i - 1.5) * r * 0.34, r * 1.05, r * 0.32, 0.5, 0, Math.PI);
    ctx.stroke();
  }
  ctx.rotate(1.9);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(0, (i - 1) * r * 0.4, r * 1.05, r * 0.28, -0.3, Math.PI, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = y.alpha * 0.5;
  ctx.strokeStyle = c.light;
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.2, r * 0.8, r * 0.25, 0.5, Math.PI * 1.1, Math.PI * 1.7);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = c.dark;
  ctx.lineWidth = 1 * s;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

export function drawCup(ctx: CanvasRenderingContext2D, cup: CupOverlayState) {
  if (cup.phase === 'shatter') {
    drawCupShards(ctx, cup);
    return;
  }
  const appear = cup.phase === 'appear' ? clamp01(cup.progress) : 1;
  const s = cup.size ?? 1;
  const popScale = cup.phase === 'appear' ? 0.45 + 0.55 * easeOutBack(appear) : 1;
  const scale = s * popScale;
  ctx.save();
  ctx.translate(cup.x, cup.y);

  // 出现瞬间的轻量波纹，提示桌面"凭空冒出"了一只小茶杯
  if (cup.phase === 'appear' && appear < 0.85) {
    const ringT = appear / 0.85;
    ctx.save();
    ctx.globalAlpha = 0.55 * (1 - ringT);
    ctx.strokeStyle = '#fff5d6';
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.ellipse(0, 12 * s, (12 + 16 * ringT) * s, (4 + 4 * ringT) * s, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  ctx.globalAlpha = appear;
  if (cup.phase === 'appear' || cup.phase === 'slide') {
    const shadowAlpha = 0.18 * clamp01(1 - Math.abs(cup.rot) * 1.35);
    if (shadowAlpha > 0.01) {
      ctx.fillStyle = `rgba(24, 18, 22, ${shadowAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 15 * s, 20 * s, 4.5 * s, 0, 0, TAU);
      ctx.fill();
    }
  }

  if (cup.phase === 'fall') {
    ctx.save();
    ctx.fillStyle = 'rgba(216, 134, 128, 0.72)';
    const drops = [
      { dx: -cup.side * 12, dy: -20, r: 2.2 },
      { dx: -cup.side * 22, dy: -32, r: 1.7 },
      { dx: cup.side * 6, dy: -26, r: 1.4 },
    ];
    for (const d of drops) {
      ctx.beginPath();
      ctx.arc(d.dx * s, d.dy * s, d.r * s, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.rotate(cup.rot);
  ctx.scale(cup.side * scale, scale);

  ctx.strokeStyle = '#76525a';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.ellipse(15, -1, 9, 9, 0, -Math.PI * 0.78, Math.PI * 0.78);
  ctx.stroke();

  const body = ctx.createLinearGradient(0, -12, 0, 15);
  body.addColorStop(0, '#fff5e6');
  body.addColorStop(0.56, '#f2c5bd');
  body.addColorStop(1, '#c97978');
  ctx.fillStyle = body;
  ctx.strokeStyle = '#76525a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-15, -9);
  ctx.quadraticCurveTo(-13, 5, -9, 13);
  ctx.quadraticCurveTo(0, 17, 9, 13);
  ctx.quadraticCurveTo(13, 4, 15, -9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#d88680';
  ctx.beginPath();
  ctx.ellipse(0, -9, 15, 5, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(91, 51, 58, 0.35)';
  ctx.beginPath();
  ctx.ellipse(0, -9, 10.5, 2.5, 0, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-9, -3);
  ctx.quadraticCurveTo(-7, 4, -5, 8);
  ctx.stroke();
  ctx.restore();
}

function drawCupShards(ctx: CanvasRenderingContext2D, cup: CupOverlayState) {
  const t = clamp01(cup.progress);
  const s = cup.size ?? 1;
  const fade = t < 0.62 ? 1 : clamp01(1 - (t - 0.62) / 0.38);

  // 任务栏表面的小滩茶渍
  ctx.save();
  const puddleGrow = easeOut(clamp01(t / 0.28));
  ctx.globalAlpha = 0.42 * fade;
  ctx.fillStyle = '#c4756f';
  ctx.beginPath();
  ctx.ellipse(cup.x, cup.y - 2 * s, (12 + 24 * puddleGrow) * s, (2.2 + 2.6 * puddleGrow) * s, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  // 陶瓷碎片（含一小截摔断的杯耳），弹跳一次后停在任务栏线上
  const pieces: {
    x: number; y: number; vx: number; vy: number; rot: number; spin: number; color: string;
    pts?: [number, number][]; handle?: boolean;
  }[] = [
    { x: -12, y: -6, vx: -58, vy: -95, rot: -1.4, spin: -4.2, color: '#f4c5bd', pts: [[-7, -4], [5, -6], [7, 3], [-4, 6]] },
    { x: -2, y: -10, vx: -14, vy: -125, rot: 0.2, spin: 4.8, color: '#fff0dc', pts: [[-6, -5], [6, -4], [4, 5], [-5, 4]] },
    { x: 9, y: -5, vx: 54, vy: -102, rot: 1.0, spin: 3.9, color: '#d9827f', pts: [[-5, -6], [7, -3], [5, 5], [-6, 4]] },
    { x: -6, y: -4, vx: -34, vy: -64, rot: 2.1, spin: -3.1, color: '#c97978', pts: [[-6, -3], [4, -5], [6, 3], [-3, 5]] },
    { x: 5, y: -4, vx: 32, vy: -72, rot: -0.7, spin: 2.8, color: '#f6d5c8', pts: [[-5, -4], [5, -5], [7, 2], [-4, 4]] },
    { x: 1, y: -7, vx: 12, vy: -84, rot: 0.9, spin: -5.2, color: '#fff5e6', pts: [[-4, -4], [4, -2], [2, 5], [-4, 2]] },
    { x: cup.side * 12, y: -6, vx: cup.side * 66, vy: -88, rot: 0.4, spin: cup.side * 4.5, color: '#f2c5bd', handle: true },
  ];
  const g = 340;
  const restY = -5;
  ctx.save();
  ctx.lineJoin = 'round';
  for (const piece of pieces) {
    const rawY = piece.y + piece.vy * t + 0.5 * g * t * t;
    let localY = rawY;
    let angle = piece.rot + piece.spin * t;
    if (rawY > restY) {
      // 第一次砸到任务栏后轻弹一下再静止
      const hitT = (-piece.vy + Math.sqrt(Math.max(0, piece.vy * piece.vy - 2 * g * (piece.y - restY)))) / g;
      const dt = Math.max(0, t - hitT);
      const bounceV = -Math.max(18, (piece.vy + g * hitT) * 0.28);
      const bouncedY = restY + bounceV * dt + 0.5 * g * dt * dt;
      localY = Math.min(restY, bouncedY);
      angle = piece.rot + piece.spin * Math.min(t, hitT + 0.16);
    }
    const x = cup.x + (piece.x + piece.vx * Math.min(t, 0.72) * (1 - 0.15 * t)) * s;
    const y = cup.y + localY * s;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(s, s);
    ctx.strokeStyle = '#76525a';
    if (piece.handle) {
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, 6.5, -Math.PI * 0.65, Math.PI * 0.65);
      ctx.stroke();
    } else if (piece.pts) {
      ctx.fillStyle = piece.color;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(piece.pts[0][0], piece.pts[0][1]);
      for (let i = 1; i < piece.pts.length; i++) ctx.lineTo(piece.pts[i][0], piece.pts[i][1]);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 飞溅出的几滴茶水
  if (t < 0.5) {
    const dt = t / 0.5;
    const droplets = [
      { vx: -46, vy: -92, r: 2.2 },
      { vx: -18, vy: -115, r: 1.8 },
      { vx: 15, vy: -108, r: 2.0 },
      { vx: 44, vy: -86, r: 2.1 },
      { vx: 62, vy: -64, r: 1.6 },
    ];
    ctx.fillStyle = 'rgba(216, 134, 128, 0.85)';
    ctx.globalAlpha = 1 - dt;
    for (const d of droplets) {
      const dx = d.vx * t * s;
      const dy = Math.min(-1, d.vy * t + 190 * t * t) * s;
      ctx.beginPath();
      ctx.arc(cup.x + dx, cup.y + dy, d.r * s, 0, TAU);
      ctx.fill();
    }
  }

  // "啪嚓"漫画风炸裂放射线
  if (t < 0.36) {
    const u = t / 0.36;
    const burst = (1 + u * 22) * s;
    ctx.globalAlpha = 0.8 * (1 - u);
    ctx.strokeStyle = '#fff1bd';
    ctx.lineWidth = 2.2 * s;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      ctx.beginPath();
      ctx.moveTo(cup.x + Math.cos(a) * 10 * s, cup.y - 4 * s + Math.sin(a) * 7 * s);
      ctx.lineTo(cup.x + Math.cos(a) * (10 * s + burst), cup.y - 4 * s + Math.sin(a) * (7 * s + burst * 0.72));
      ctx.stroke();
    }
  }
  ctx.restore();
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

function easeOut(v: number) {
  const t = clamp01(v);
  return 1 - (1 - t) ** 3;
}

function easeOutBack(v: number) {
  const t = clamp01(v);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
}
