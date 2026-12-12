import type { CardboardTheme, Vec2 } from '../pets/types';
import { clamp, lerp } from './math';
import { GROUND_Y, PET_X } from './stage';

const DEFAULT_CARDBOARD_THEME: CardboardTheme = {
  ear: ['#383242', '#1d1c26'],
  earRim: 'rgba(185, 175, 205, 0.28)',
  innerEar: '#ec8fa8',
  eyeGlow: '255, 208, 72',
  iris: ['#fff6b8', '#ffcc3d', '#e0861b'],
  pupil: '#0a0a0d',
  pupilBias: 0,
  tail: ['#2a2433', '#181620'],
  tailRim: 'rgba(185, 175, 205, 0.30)',
  arm: ['#1d1c26', '#332d3b'],
  paw: '#24202c',
  toe: '#2d2836',
  pawRim: 'rgba(185, 175, 205, 0.25)',
  bean: '#f7a3b8',
};

export type CardboardPhase = 'drop' | 'approach' | 'sniff' | 'jump' | 'inside' | 'swat' | 'exit';
export const MAX_BOX_SWATS = 3;
export const BOX_TIME = { drop: 0.65, sniff: 1.14, jump: 0.68, flapClose: 0.48, contact: 0.16, slam: 0.44, swat: 0.64, exit: 0.82 } as const;

export interface CardboardBoxState {
  phase: CardboardPhase;
  phaseTime: number;
  /** 虚拟桌面坐标，纸箱不随猫的透明窗口一起走。 */
  screenX: number;
  approachX: number;
  tailSide: -1 | 1;
  pawTargetScreen: Vec2 | null;
  poked: boolean;
  swatCount: number;
  playingDead: boolean;
  wasPeeking: boolean;
}
export interface CardboardBoxView extends CardboardBoxState {
  x: number;
  fall: number;
  fold: number; // 普通猫从完整身形压进箱里的程度
  peek: number;
  lid: number;
  bulge: number;
  paw: number;
  wag: number;
  opacity: number;
  pawTarget: Vec2 | null;
  swatSide: -1 | 1;
  lookX: number;
  lookY: number;
  cursorNear: number;
  blink: number;
  slamBounce: number;
  dropSquash: number;
}

function ramp(t: number, from: number, to: number) {
  const u = clamp((t - from) / (to - from), 0, 1);
  return u * u * (3 - 2 * u);
}

export function sniffDip(t: number) {
  const dip = (start: number) => Math.sin(Math.PI * clamp((t - start) / 0.39, 0, 1)) ** 2;
  return dip(0.07) + dip(0.54);
}

export function toCardboardBoxView(
  box: CardboardBoxState,
  wx: number,
  wy: number,
  elapsed: number,
  cursor?: Vec2 | null,
): CardboardBoxView {
  const { phase, phaseTime: t } = box;
  const x = box.screenX - wx;
  let fold = 0, peek = 0, lid = 0, fall = 0, bulge = 0, paw = 0, opacity = 1, wag = 0;
  let slamBounce = 0, dropSquash = 0;
  switch (phase) {
    case 'drop': {
      const bounce = clamp((t - 0.46) / 0.19, 0, 1);
      fall = 145 * Math.max(0, 1 - (t / 0.46) ** 2) + 8 * 4 * bounce * (1 - bounce);
      if (t >= 0.46 && t <= 0.59) {
        dropSquash = Math.sin(Math.PI * clamp((t - 0.46) / 0.13, 0, 1));
      }
      break;
    }
    case 'sniff': lid = 0.16 * ramp(t, 0.85, BOX_TIME.sniff); break;
    case 'jump':
      fold = ramp(t, 0.32, 0.62);
      lid = (0.16 + 0.84 * ramp(t, 0, 0.27)) * (1 - ramp(t, BOX_TIME.flapClose, BOX_TIME.jump));
      bulge = ramp(t, BOX_TIME.flapClose, BOX_TIME.jump);
      break;
    case 'inside':
      fold = bulge = 1;
      if (box.playingDead) {
        peek = 0;
        lid = 0;
        wag = 0;
      } else {
        peek = ramp(t, 0.08, 0.40);
        bulge += box.swatCount === 0
          ? 0.48 * Math.sin(t * 22) * Math.exp(-7 * t)
          : 0.14 * Math.sin(t * 16) * Math.exp(-6 * t);
        wag = Math.sin(elapsed * 2.25) * 4.5;
      }
      break;
    case 'swat':
      fold = bulge = 1;
      peek = box.wasPeeking ? 1 - ramp(t, 0, 0.08) : 0;
      lid = ramp(t, 0, 0.08) * (1 - ramp(t, 0.35, BOX_TIME.slam));
      paw = ramp(t, 0.055, BOX_TIME.contact) * (1 - ramp(t, 0.25, 0.35));
      bulge += 0.24 * Math.sin(36 * t) * Math.exp(-5 * t);
      if (t >= BOX_TIME.slam) {
        slamBounce = Math.sin(Math.PI * clamp((t - BOX_TIME.slam) / 0.16, 0, 1));
      }
      wag = box.wasPeeking ? Math.sin(elapsed * 2.25) * 4.5 * (1 - ramp(t, 0, 0.14)) : 0;
      break;
    case 'exit':
      fold = 1 - ramp(t, 0.05, 0.34);
      peek = box.playingDead || box.poked ? 0 : 1 - ramp(t, 0, 0.10);
      lid = ramp(t, 0, 0.12) * (1 - ramp(t, 0.36, 0.53));
      bulge = fold;
      opacity = 1 - ramp(t, 0.55, BOX_TIME.exit);
      break;
  }
  const pawTarget = box.pawTargetScreen && { x: box.pawTargetScreen.x - wx, y: box.pawTargetScreen.y - wy };
  const swatSide = pawTarget && Math.abs(pawTarget.x - x) > 3 ? (pawTarget.x < x ? -1 : 1) : box.tailSide;

  // 视线追踪与警惕度（纯粹基于光标相对箱眼的位置与时间）
  const lip = -49 - 12 * peek - 24 * lid;
  const eyeX = x - 2;
  const eyeY = GROUND_Y + lip + 6;
  let lookX = 0, lookY = 0, cursorNear = 0;
  if (cursor) {
    const dx = cursor.x - eyeX;
    const dy = cursor.y - eyeY;
    const dist = Math.hypot(dx, dy);
    lookX = clamp(dx / 150, -1, 1);
    lookY = clamp(dy / 120, -1, 1);
    cursorNear = clamp(1 - (dist - 55) / 85, 0, 1);
  }
  const blinkPhase = elapsed % 3.7;
  const blink = cursorNear <= 0.45 && blinkPhase < 0.14 ? Math.sin(Math.PI * (blinkPhase / 0.14)) : 0;

  return {
    ...box,
    x,
    pawTarget,
    swatSide,
    fall,
    fold,
    peek,
    lid,
    bulge,
    paw,
    wag,
    opacity,
    lookX,
    lookY,
    cursorNear,
    blink,
    slamBounce,
    dropSquash,
  };
}

const lipY = (b: CardboardBoxView) => -49 - 12 * b.peek - 24 * b.lid;
export function cardboardBoxHitTest(b: CardboardBoxView, x: number, y: number) {
  const active = (b.phase === 'inside' && b.swatCount < MAX_BOX_SWATS) || b.phase === 'swat';
  if (!active) return false;
  const dx = x - b.x, dy = y - GROUND_Y;
  if (dy >= lipY(b) - 7 && dy <= 0 && Math.abs(dx) <= 52) return true;
  if (b.peek > 0.3 && Math.abs(dx) <= 34 && dy >= lipY(b) - 24 && dy < lipY(b)) return true;
  if (b.fold > 0.5 && dx * b.tailSide >= 34 && dx * b.tailSide <= 76 && dy >= -58 && dy <= -12) return true;
  return false;
}

type Ctx = CanvasRenderingContext2D;
function polygon(ctx: Ctx, color: string | CanvasGradient, points: number[], outline?: string) {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) { ctx.strokeStyle = outline; ctx.stroke(); }
}
function oval(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, tilt = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}
function shade(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, a: string, b: string) {
  const g = ctx.createLinearGradient(x1, y1, x2, y2);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  return g;
}

function drawParcel(ctx: Ctx, box: CardboardBoxView) {
  const puff = 3.4 * box.bulge;
  // 两块折面共用折线。纸壁向外弯，箱底仍压在任务栏上。
  polygon(ctx, shade(ctx, 32, -52, 56, 0, '#c58a51', '#9c653e'),
    [32,-48, 52,-55, 52+puff,-30, 51,-7, 33,0], '#94603e');
  ctx.fillStyle = shade(ctx, -30, -49, 30, 0, '#edcb94', '#d9a56c');
  ctx.strokeStyle = '#ac794c';
  ctx.beginPath();
  ctx.moveTo(-51,-48);
  ctx.quadraticCurveTo(-12,-46-puff,33,-49);
  ctx.quadraticCurveTo(35+puff,-24,33,-1);
  ctx.quadraticCurveTo(-5,1.5,-50,-2);
  ctx.quadraticCurveTo(-52-puff,-25,-51,-48);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  polygon(ctx, '#cf9b62', [-16,-48,-5,-48,-5,-1,-15,-1]);
  polygon(ctx, '#efd2a0', [-14,-47,-11,-47,-11,-1,-14,-1]);
  // 略歪的快递面单，小尺寸下保留条码的轮廓。
  ctx.save(); ctx.translate(15,-28); ctx.rotate(-0.066);
  ctx.fillStyle = '#f6ecd7'; ctx.beginPath(); ctx.roundRect(-12,-8,24,16,1.4); ctx.fill();
  ctx.fillStyle = '#826b55'; ctx.fillRect(-8,-5,10,1.4);
  for (const [x,w] of [[-8,1],[-5,2],[-1,1],[2,1],[5,2],[9,1]]) ctx.fillRect(x,0,w,5);
  ctx.restore();
  ctx.strokeStyle = '#a6774d'; ctx.lineWidth = 1.3; ctx.beginPath();
  for (const x of [-42,-36]) {
    ctx.moveTo(x,-8); ctx.lineTo(x,-16); ctx.moveTo(x-2.3,-13.5); ctx.lineTo(x,-16); ctx.lineTo(x+2.3,-13.5);
  }
  ctx.stroke();
}

function drawBackRim(ctx: Ctx) {
  polygon(ctx, '#805739', [-51, -48, -34, -57, 52, -58, 52, -53, 33, -47]);
}

function drawOpenLid(ctx: Ctx, box: CardboardBoxView) {
  const lip = lipY(box);
  const back = -57 - box.peek * 5 - box.lid * 4;
  // 暗腔与 3/4 箱壁严丝合缝，右侧楔面贴合到 x = 52，不露出多余黑角。
  polygon(ctx, shade(ctx, 0, lip, 0, -46, '#171521', '#372b2c'), [-51, lip, 33, lip - 1, 33, -49, -51, -47]);
  polygon(ctx, '#201b24', [33, lip - 1, 52, back - 2, 52, -55, 33, -49]);
  polygon(ctx, shade(ctx, 0, Math.min(back, lip) - 1, 0, Math.max(back, lip) + 1, '#f5daa5', '#dfb47d'),
    [-52, lip, 33, lip - 1, 53, back - 2, -33, back], '#a87549');
  polygon(ctx, '#eac593', [-16, lip, -5, lip, 13, back - 1, 2, back - 1]);
  ctx.strokeStyle = '#f5d8a6'; ctx.lineWidth = 1.5; ctx.beginPath();
  ctx.moveTo(-50, lip + 0.5); ctx.lineTo(32, lip - 0.5); ctx.stroke();
}

function drawPeekHead(ctx: Ctx, box: CardboardBoxView, theme: CardboardTheme) {
  if (box.peek <= 0.001) return;
  const lip = lipY(box);
  const alertTilt = box.cursorNear * 0.8;
  const pupilScaleY = 1 - 0.92 * box.blink;
  const pupilRx = 1.7 + theme.pupilBias * 1.6 + box.cursorNear * 0.85;
  const gazeX = box.lookX * 2.2;
  const gazeY = box.lookY * 1.4;

  ctx.save();
  ctx.translate(-2, lip);
  ctx.scale(1, box.peek);
  for (const side of [-1, 1] as const) {
    // 尖耳（按角色毛色渲染，保留描边便于暗色壁纸识别）
    const tipX = side * (20 + alertTilt);
    const tipY = -20 - alertTilt * 0.8;
    polygon(
      ctx,
      theme.earSides ? theme.earSides[side < 0 ? 0 : 1] : shade(ctx, 0, -20, 0, 0, theme.ear[0], theme.ear[1]),
      [side * 6, 2, tipX, tipY, side * 24, 3],
      theme.earRim,
    );
    polygon(ctx, theme.innerEar, [side * 12, -2, side * (18.8 + alertTilt * 0.5), -12.4, side * 21, -1]);

    // 发光眼睛，瞳孔随光标移动、靠近时略微放大
    const x = side * 13, y = 6;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, 12.5);
    const eye = side > 0 ? theme.rightEye : undefined;
    const light = eye?.glow ?? theme.eyeGlow;
    glow.addColorStop(0, `rgba(${light}, 0.72)`);
    glow.addColorStop(1, `rgba(${light}, 0)`);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-40, 0, 80, 12);
    ctx.clip();
    oval(ctx, x, y, 12.5, 11.5, glow);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, pupilScaleY);
    const iris = ctx.createRadialGradient(0, -1, 0.5, 0, 0, 6.8);
    const colors = eye?.iris ?? theme.iris;
    iris.addColorStop(0, colors[0]);
    iris.addColorStop(0.55, colors[1]);
    iris.addColorStop(1, colors[2]);
    oval(ctx, 0, 0, 6.5, 5, iris, -side * 0.11);
    oval(ctx, gazeX, gazeY, pupilRx, 4, theme.pupil);
    if (box.blink < 0.5) {
      oval(ctx, gazeX - 1.5, gazeY - 1.7, 1.45, 1.45, '#fff9d6');
    }
    ctx.restore();
    ctx.restore();
  }
  ctx.restore();
}

function drawTail(ctx: Ctx, box: CardboardBoxView, theme: CardboardTheme) {
  if (box.fold <= 0.01) return;
  ctx.save();
  ctx.translate(box.tailSide * 42, -52);
  ctx.scale(box.tailSide * box.fold, box.fold);
  ctx.strokeStyle = shade(ctx, 0, 0, 28, 29, theme.tail[0], theme.tail[1]);
  ctx.lineWidth = 8.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(11, -5, 13, 2, 15, 13);
  ctx.bezierCurveTo(18, 28, 25 + box.wag, 32 + box.wag * 0.45, 30 + box.wag, 22 + box.wag);
  ctx.stroke();
  ctx.strokeStyle = theme.tailRim;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(1, -2.5);
  ctx.quadraticCurveTo(10, -4.5, 13, 5);
  ctx.stroke();
  ctx.restore();
}

function drawPaw(ctx: Ctx, box: CardboardBoxView, theme: CardboardTheme) {
  if (!box.pawTarget || box.paw <= 0.001) return;
  const side = box.swatSide, t = box.phaseTime;
  const tx = box.pawTarget.x - box.x, ty = box.pawTarget.y - GROUND_Y;
  const follow = 30 * ramp(t, BOX_TIME.contact, 0.25) * box.paw;
  const startX = -side * 18, startY = -52;
  const x = lerp(startX, tx, box.paw) + side * follow;
  const y = lerp(startY, ty, box.paw) - follow * 0.32;

  ctx.save();
  ctx.strokeStyle = theme.pawRim;
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.quadraticCurveTo(lerp(startX, x, 0.5), Math.min(startY, y) - 7 * box.paw, x, y);
  ctx.stroke();
  ctx.strokeStyle = shade(ctx, startX, startY, x, y + 1, theme.arm[0], theme.arm[1]);
  ctx.lineWidth = 9.5;
  ctx.stroke();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(ty - startY, tx - startX));
  ctx.scale(box.paw, box.paw);
  oval(ctx, -1, 0, 9.2, 7.5, theme.paw);
  ctx.strokeStyle = theme.pawRim;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  for (const toe of [-1, 0, 1]) oval(ctx, 4.6 - Math.abs(toe) * 2.4, toe * 4.6, 4.9, 3.2, theme.toe, toe * 0.28);
  oval(ctx, 0, 0, 3.7, 3, theme.bean);
  for (const toe of [-1, 0, 1]) oval(ctx, 5.8 - Math.abs(toe) * 2, toe * 3.7, 1.5, 1.1, theme.bean);
  ctx.restore();

  if (t >= BOX_TIME.contact && t < 0.29) {
    ctx.save();
    ctx.globalAlpha *= 1 - ramp(t, 0.20, 0.29);
    // 挥爪弧线残影
    ctx.strokeStyle = 'rgba(255, 232, 168, 0.65)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(lerp(startX, tx, 0.45), lerp(startY, ty, 0.45) - 6);
    ctx.quadraticCurveTo(tx + side * 8, ty - 11, x + side * 4, y);
    ctx.stroke();
    // 三道击中光线
    ctx.strokeStyle = '#ffe5a0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const a of [-0.9, -0.35, 0.25]) {
      ctx.moveTo(tx + side * Math.cos(a) * 13, ty + Math.sin(a) * 13);
      ctx.lineTo(tx + side * Math.cos(a) * 21, ty + Math.sin(a) * 21);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** 前半拍画正常猫；跃入/跃出时盖板在猫身后、箱壁遮挡身体；钻入后由箱缝、耳尖、发光眼和外搭尾巴接替渲染。 */
export function drawCardboardScene(
  ctx: Ctx,
  box: CardboardBoxView,
  drawPet: () => void,
  theme: CardboardTheme = DEFAULT_CARDBOARD_THEME,
) {
  const baseY = GROUND_Y - box.fall;
  const sy = 1 - 0.055 * box.slamBounce - 0.05 * box.dropSquash;
  const sx = 1 + 0.03 * box.slamBounce + 0.03 * box.dropSquash;
  const jumpingOver = (box.phase === 'jump' || box.phase === 'exit') && box.fold < 0.999;

  ctx.save();
  ctx.globalAlpha *= box.opacity;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.lineWidth = 1.1;
  const shadow = clamp(1 - box.fall / 180, 0.25, 1);
  oval(ctx, box.x, GROUND_Y - 1, 51 * shadow * sx, 3.5 * shadow, 'rgba(62,42,37,.17)');
  ctx.translate(box.x, baseY);
  ctx.scale(sx, sy);
  drawBackRim(ctx);
  if (jumpingOver) drawOpenLid(ctx, box);
  ctx.restore();

  if (box.fold < 0.999) {
    ctx.save();
    ctx.translate(PET_X, GROUND_Y);
    ctx.scale(1 - 0.55 * box.fold, 1 - 0.90 * box.fold);
    ctx.translate(-PET_X, -GROUND_Y);
    drawPet();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(box.x, baseY);
  ctx.scale(sx, sy);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.lineWidth = 1.1;
  ctx.globalAlpha *= box.opacity;
  drawParcel(ctx, box);
  if (!jumpingOver) {
    drawOpenLid(ctx, box);
    drawPeekHead(ctx, box, theme);
  }
  drawTail(ctx, box, theme);
  drawPaw(ctx, box, theme);
  ctx.restore();
}
