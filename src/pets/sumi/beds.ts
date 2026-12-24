import { TAU } from '../../core/math';
import type { BedId } from '../../core/bed';

/**
 * 猫窝。每个窝只画两层：back 在猫身后（后壁、软垫），front 在猫身前（前沿、外壁）。
 * 画窝用自己的坐标：原点在窝底中央，y 向上为负，地面在 FLOOR，半宽 HALF，前沿上边缘沿着 edge。
 * 猫的下巴、爪子和尾巴都搭在这条前沿线上，新窝照着它画就能直接换上，里面放图片也行。
 */
export interface BedArt {
  back(ctx: CanvasRenderingContext2D): void;
  front(ctx: CanvasRenderingContext2D): void;
}

const FLOOR = 4;
const HALF = 92;
/** 前沿上边缘的高度：中间低，两头翘 */
const edge = (x: number) => -24 - 13 * Math.min(1, Math.abs(x) / HALF) ** 2.2;

/** 画到猫身边时放大多少 */
const SCALE = 1.32;
/** 猫的坐标里，窝的半宽和前沿高度 */
export const BED_HALF = HALF * SCALE;
export const rimAt = (x: number) => FLOOR + (edge(x / SCALE) - FLOOR) * SCALE;

const fill = (ctx: CanvasRenderingContext2D, path: Path2D, style: string | CanvasGradient) => {
  ctx.fillStyle = style;
  ctx.fill(path);
};
const vertical = (ctx: CanvasRenderingContext2D, y0: number, y1: number, ...stops: [number, string][]) => {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
};
const oval = (x: number, y: number, rx: number, ry: number, rot = 0) => {
  const p = new Path2D();
  p.ellipse(x, y, rx, ry, rot, 0, TAU);
  return p;
};

/** 前壁轮廓：上边缘贴着 edge，下角收圆。waist 越大底越窄。 */
function wall(half: number, waist: number, round: number) {
  const p = new Path2D();
  for (let i = 0; i <= 24; i++) {
    const x = -half + (2 * half * i) / 24;
    if (i) p.lineTo(x, edge(x));
    else p.moveTo(x, edge(x));
  }
  const foot = half - waist;
  p.bezierCurveTo(half + 1, -16, foot + 4, FLOOR, foot - round, FLOOR);
  p.lineTo(-foot + round, FLOOR);
  p.bezierCurveTo(-foot - 4, FLOOR, -half - 1, -16, -half, edge(half));
  p.closePath();
  return p;
}

/** 前沿那一圈的中线，用来描边、缝线 */
function lip(half: number, dy = 0) {
  const p = new Path2D();
  for (let i = 0; i <= 24; i++) {
    const x = -half + (2 * half * i) / 24;
    if (i) p.lineTo(x, edge(x) + dy);
    else p.moveTo(x, edge(x) + dy);
  }
  return p;
}

function stroke(ctx: CanvasRenderingContext2D, path: Path2D, color: string | CanvasGradient, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(path);
}

// ───── 云朵绒窝 ─────
const PUFFS_FRONT = [-78, -55, -29, 0, 29, 55, 78];
const PUFFS_BACK = [-70, -44, -15, 15, 44, 70];

const cloud: BedArt = {
  back(ctx) {
    const rim = new Path2D();
    for (const x of PUFFS_BACK) rim.addPath(oval(x, -46 - 9 * (1 - (x / 80) ** 2), 22, 17));
    fill(ctx, rim, vertical(ctx, -73, -32, [0, '#fff3f4'], [1, '#eec3cd']));
    fill(ctx, oval(0, -32, 80, 20), vertical(ctx, -48, -14, [0, '#e0a9b8'], [1, '#f6d5d9']));
  },
  front(ctx) {
    const body = wall(88, 8, 14);
    fill(ctx, body, vertical(ctx, -36, FLOOR, [0, '#fbdde2'], [0.55, '#f4c6cf'], [1, '#dfa3b2']));
    // 一朵一朵鼓起来的绒边，每朵自己带一点明暗。
    for (const x of [...PUFFS_FRONT].sort((a, b) => Math.abs(b) - Math.abs(a))) {
      const y = edge(x) + 12, r = 18 - 3 * Math.abs(x) / 78;
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.55, 1, x, y, r * 1.2);
      g.addColorStop(0, '#fffafa');
      g.addColorStop(0.55, '#fde8eb');
      g.addColorStop(1, '#f0bfca');
      fill(ctx, oval(x, y, r * 1.06, r * 0.86), g);
    }
    ctx.save();
    ctx.globalAlpha *= 0.55;
    for (const x of [-42, -14, 14, 42]) {
      const d = new Path2D();
      d.moveTo(x - 6, edge(x) + 26);
      d.quadraticCurveTo(x, edge(x) + 29, x + 6, edge(x) + 26);
      stroke(ctx, d, '#d793a5', 1.1);
    }
    ctx.restore();
  },
};

// ───── 藤编篮 ─────
const basket: BedArt = {
  back(ctx) {
    fill(ctx, oval(0, -39, 89, 25), vertical(ctx, -64, -20, [0, '#d9a868'], [1, '#a87340']));
    stroke(ctx, oval(0, -40, 86, 23), '#edc78c', 3.4);
    fill(ctx, oval(0, -34, 81, 22), vertical(ctx, -56, -14, [0, '#8d5d36'], [0.5, '#c98274'], [1, '#e8a596']));
  },
  front(ctx) {
    const body = wall(88, 13, 10);
    fill(ctx, body, vertical(ctx, -36, FLOOR, [0, '#e0b071'], [0.5, '#cd9654'], [1, '#a9713d']));
    ctx.save();
    ctx.clip(body);
    // 上下错开的藤条
    for (let row = 0; row < 4; row++) {
      for (let i = -9; i <= 9; i++) {
        const x = i * 13 + (row % 2) * 6.5, y = -17 + row * 7 - 9 * Math.min(1, Math.abs(x) / 90) ** 2;
        const g = ctx.createLinearGradient(0, y - 3.4, 0, y + 3.4);
        g.addColorStop(0, '#f1cd92');
        g.addColorStop(0.55, '#dcaa69');
        g.addColorStop(1, '#b47c45');
        fill(ctx, oval(x, y, 7, 3.3, 0.06 * Math.sign(x)), g);
      }
    }
    ctx.restore();
    // 翻出来的格子布，波浪边压在篮沿外面
    const cloth = new Path2D(), n = 9, w = 170 / n;
    cloth.moveTo(-85, edge(85) - 1);
    for (let i = 1; i <= 24; i++) {
      const x = -85 + (170 * i) / 24;
      cloth.lineTo(x, edge(x) - 2);
    }
    for (let i = 0; i < n; i++) {
      const x = 85 - i * w, next = x - w;
      cloth.quadraticCurveTo(x - w * 0.5, edge(x - w / 2) + 17, next, edge(next) + 8);
    }
    cloth.closePath();
    ctx.save();
    ctx.shadowColor = 'rgba(80,45,20,0.35)';
    ctx.shadowBlur = 3 * ctx.getTransform().d;
    ctx.shadowOffsetY = 1.2 * ctx.getTransform().d;
    fill(ctx, cloth, '#fff4e8');
    ctx.restore();
    ctx.save();
    ctx.clip(cloth);
    ctx.fillStyle = 'rgba(217,104,88,0.42)';
    for (let x = -84; x < 88; x += 12) ctx.fillRect(x, -48, 6, 50);
    for (let y = -42; y < 0; y += 12) {
      const band = new Path2D(lip(92, y + 24));
      stroke(ctx, band, 'rgba(217,104,88,0.42)', 5);
    }
    ctx.restore();
  },
};

// ───── 西瓜窝 ─────
const melon: BedArt = {
  back(ctx) {
    fill(ctx, oval(0, -39, 90, 25), vertical(ctx, -64, -18, [0, '#5d9d57'], [1, '#3b7a45']));
    fill(ctx, oval(0, -38, 85, 22.5), '#eef5d2');
    fill(ctx, oval(0, -36, 80, 20.5), vertical(ctx, -56, -18, [0, '#d9474f'], [0.6, '#f0686a'], [1, '#f88b84']));
    for (const [x, y, r] of [[-66, -40, 0.7], [-50, -47, 0.45], [-28, -52, 0.2], [0, -53, 0], [28, -52, -0.2], [50, -47, -0.45], [66, -40, -0.7]] as const) {
      fill(ctx, oval(x, y, 1.8, 3, r), '#3a2422');
    }
  },
  front(ctx) {
    const body = wall(89, 20, 22);
    fill(ctx, body, vertical(ctx, -36, FLOOR, [0, '#8cc872'], [0.5, '#69b05c'], [1, '#468a4b']));
    ctx.save();
    ctx.clip(body);
    // 顺着瓜皮弯下去的锯齿条纹
    for (const u of [-0.92, -0.62, -0.3, 0, 0.3, 0.62, 0.92]) {
      const p = new Path2D(), w = 5.4 * (1 - 0.35 * Math.abs(u));
      const at = (k: number) => 88 * u * (1 - 0.32 * k * k);
      for (let i = 0; i <= 8; i++) p.lineTo(at(i / 8) - w + (i % 2 ? 2.2 : -1.4), -40 + i * 6);
      for (let i = 8; i >= 0; i--) p.lineTo(at(i / 8) + w + (i % 2 ? -2.2 : 1.4), -40 + i * 6);
      p.closePath();
      fill(ctx, p, 'rgba(38,102,60,0.72)');
    }
    const gloss = ctx.createRadialGradient(-46, -20, 2, -46, -18, 34);
    gloss.addColorStop(0, 'rgba(255,255,255,0.36)');
    gloss.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gloss;
    ctx.fillRect(-92, -44, 184, 50);
    ctx.restore();
    // 切口：一圈瓜白，里侧透出一线瓜瓤
    stroke(ctx, lip(86, 2.6), '#f4f8dc', 6.4);
    stroke(ctx, lip(82, -0.2), '#f58680', 2);
  },
};

// ───── 鱼罐头 ─────
const can: BedArt = {
  back(ctx) {
    // 卷起来的罐头盖
    const lid = new Path2D();
    lid.moveTo(-70, -48);
    lid.bezierCurveTo(-66, -106, 66, -106, 70, -48);
    lid.closePath();
    fill(ctx, lid, vertical(ctx, -94, -48, [0, '#f2f6f8'], [0.45, '#b9c6ce'], [1, '#8b9aa5']));
    const curl = new Path2D();
    curl.moveTo(-68, -52);
    curl.bezierCurveTo(-60, -104, 60, -104, 68, -52);
    stroke(ctx, curl, '#dfe7eb', 7);
    stroke(ctx, curl, 'rgba(255,255,255,0.9)', 2);
    fill(ctx, oval(0, -39, 90, 24), vertical(ctx, -63, -20, [0, '#eef3f5'], [1, '#9fafb9']));
    fill(ctx, oval(0, -37, 84, 21), vertical(ctx, -58, -18, [0, '#7d8c97'], [0.55, '#e8b65a'], [1, '#f6d384']));
  },
  front(ctx) {
    const body = wall(88, 3, 7);
    const metal = ctx.createLinearGradient(-88, 0, 88, 0);
    for (const [at, c] of [[0, '#8898a3'], [0.12, '#e6ecef'], [0.3, '#bccad2'], [0.62, '#f5f8f9'], [0.86, '#a9b8c1'], [1, '#7f8f9a']] as const) metal.addColorStop(at, c);
    fill(ctx, body, metal);
    ctx.save();
    ctx.clip(body);
    const label = ctx.createLinearGradient(-88, 0, 88, 0);
    for (const [at, c] of [[0, '#2f6f96'], [0.3, '#4d9cc4'], [0.62, '#5fb0d4'], [1, '#2c678d']] as const) label.addColorStop(at, c);
    ctx.fillStyle = label;
    const wrap = new Path2D();
    wrap.moveTo(-92, edge(88) + 11);
    for (let i = 0; i <= 24; i++) {
      const x = -92 + (184 * i) / 24;
      wrap.lineTo(x, edge(x) + 9.5);
    }
    wrap.lineTo(92, -2.5);
    wrap.quadraticCurveTo(0, 0.5, -92, -2.5);
    wrap.closePath();
    ctx.fill(wrap);
    for (const x of [-58, 0, 58]) {
      const y = edge(x) + 17.5 + Math.abs(x) * 0.02;
      const f = oval(x - 2, y, 9.5, 4.8);
      f.moveTo(x + 6, y);
      f.lineTo(x + 13, y - 4.8);
      f.lineTo(x + 13, y + 4.8);
      f.closePath();
      fill(ctx, f, '#fff6dd');
      fill(ctx, oval(x - 6.5, y - 1.1, 1, 1), '#2c5d7c');
    }
    ctx.restore();
    stroke(ctx, lip(86, 3), metal, 6.5);
    stroke(ctx, lip(85, 1.2), 'rgba(255,255,255,0.85)', 1.3);
    stroke(ctx, lip(87, 6.6), 'rgba(60,80,95,0.35)', 1);
  },
};

const BED_ART: Record<BedId, BedArt> = { cloud, basket, melon, can };

/** 在猫的坐标里画窝的一层 */
export function drawBedLayer(ctx: CanvasRenderingContext2D, id: BedId, layer: keyof BedArt) {
  ctx.save();
  ctx.translate(0, FLOOR);
  ctx.scale(SCALE, SCALE);
  ctx.translate(0, -FLOOR);
  BED_ART[id][layer](ctx);
  ctx.restore();
}

/** 菜单里的小图：只画窝，不画猫 */
export function drawBedPreview(ctx: CanvasRenderingContext2D, id: BedId) {
  BED_ART[id].back(ctx);
  BED_ART[id].front(ctx);
}
