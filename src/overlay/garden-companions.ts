import { BLOOM, FLOWER_META, type FlowerSpecies } from '../core/garden';
import { clamp, TAU } from '../core/math';
import type { GardenOverlayState } from '../platform/types';

type Ctx = CanvasRenderingContext2D;
type Plant = GardenOverlayState['plants'][number];
type Herb = 'fern' | 'sage' | 'oats' | 'lace' | 'thyme';

// 主花旁边的高配草、低配草，以及同种再种时可替换的配草。
const companions: Record<FlowerSpecies, readonly [Herb, Herb, Herb]> = {
  sakura: ['fern', 'thyme', 'lace'],
  sunflower: ['oats', 'sage', 'lace'],
  lily: ['fern', 'sage', 'thyme'],
  forgetMeNot: ['lace', 'fern', 'oats'],
  hydrangea: ['sage', 'fern', 'lace'],
  foxtail: ['lace', 'thyme', 'sage'],
  lavender: ['sage', 'oats', 'thyme'],
  dandelion: ['oats', 'thyme', 'fern'],
  strawberry: ['lace', 'thyme', 'sage'],
};

const daylight = {
  stem: '#557559', fern: '#588362', fernTip: '#84a765', sage: '#79a39a', sageTip: '#a2bbae',
  straw: '#9a8556', grain: '#ceac72', silk: '#e6ce96', lace: '#fff4d9', thyme: '#789556',
};
const dusk: typeof daylight = {
  stem: '#76997b', fern: '#6d9b74', fernTip: '#a2bc83', sage: '#88afa6', sageTip: '#b7cfc2',
  straw: '#b29a6d', grain: '#d3b481', silk: '#efdaa9', lace: '#fff2d2', thyme: '#92b070',
};
type Palette = typeof daylight;

/** 从叶柄到叶尖的披针形叶片，直接用叶轴的法向量定宽。 */
function leaflet(ctx: Ctx, x: number, y: number, dx: number, dy: number, width: number) {
  const length = Math.hypot(dx, dy);
  const nx = (-dy / length) * width, ny = (dx / length) * width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + dx * 0.48 + nx, y + dy * 0.48 + ny, x + dx, y + dy);
  ctx.quadraticCurveTo(x + dx * 0.4 - nx, y + dy * 0.4 - ny, x, y);
  ctx.fill();
}

function fern(ctx: Ctx, c: Palette) {
  // 羽轴下段立起，上段逐渐向外探，羽片贴着弯曲的羽轴变短。
  ctx.strokeStyle = c.stem;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(2, -17, 17, -26);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const t = 0.22 + i * 0.13;
    const x = 4 * t + 13 * t * t, y = -34 * t + 8 * t * t;
    const r = 6.8 * (1 - t * t);
    ctx.fillStyle = c.fern;
    leaflet(ctx, x, y, -r * 0.6, -r * 1.25, r * 0.29);
    ctx.fillStyle = c.fernTip;
    leaflet(ctx, x, y, r * 1.35, -r * 0.42, r * 0.32);
  }
}

function sage(ctx: Ctx, c: Palette) {
  ctx.strokeStyle = c.stem;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(3, -15, 15, -24);
  ctx.stroke();
  // 银叶交替着生，宽叶的粉灰色衬出前面的花瓣。
  for (let i = 0; i < 6; i++) {
    const t = 0.27 + 0.13 * i;
    const x = 6 * t + 9 * t * t, y = -30 * t + 6 * t * t;
    const side = i % 2 === 0 ? 1 : -1;
    const length = 5.1 - 2.2 * t;
    ctx.fillStyle = side > 0 ? c.sageTip : c.sage;
    ctx.beginPath();
    ctx.ellipse(x + side * length * 0.68, y - length * 0.56,
      length, length * 0.56, side * -0.64, 0, TAU);
    ctx.fill();
  }
}

function oats(ctx: Ctx, c: Palette) {
  // 轻穗朝外低垂，远处另一根短梗只挑一小粒。
  ctx.strokeStyle = c.straw;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(4, -31, 15, -23);
  ctx.moveTo(1, -4);
  ctx.quadraticCurveTo(8, -18, 17, -15);
  ctx.stroke();
  for (const [x, y, dx, dy] of oatGrains) {
    ctx.fillStyle = c.grain;
    leaflet(ctx, x, y, dx, dy, 1.8);
    ctx.strokeStyle = c.silk;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(x + dx * 0.55, y + dy * 0.55);
    ctx.lineTo(x + dx * 1.45, y + dy * 1.45);
    ctx.stroke();
  }
}
const oatGrains = [[7.3, -21.9, -1.2, 5.6], [10.8, -24.1, 1, 6.2],
  [14.7, -23.2, 3, 4.8], [16, -15.1, 3.8, 3.6]] as const;

function lace(ctx: Ctx, c: Palette) {
  ctx.strokeStyle = c.stem;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(3, -11, 10, -18);
  ctx.moveTo(3.6, -8.1);
  ctx.quadraticCurveTo(7, -13, 16, -13.2);
  ctx.stroke();
  for (const [x, y, k] of laceUmbels) {
    ctx.beginPath();
    for (const [dx, dy] of laceTips) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx * k, y + dy * k);
    }
    ctx.lineWidth = 0.6;
    ctx.stroke();
    for (const [dx, dy] of laceTips) {
      const tipX = x + dx * k, tipY = y + dy * k;
      ctx.fillStyle = c.lace;
      ctx.beginPath();
      ctx.ellipse(tipX, tipY, 1.65 * k, 1.13 * k, -0.2, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = c.straw;
      ctx.lineWidth = 0.36;
      ctx.stroke();
    }
    ctx.strokeStyle = c.stem;
  }
}
const laceUmbels = [[10, -18, 1], [16, -13.2, 0.68]] as const;
const laceTips = [[-4.6, -3.5], [-2.1, -5.7], [0.8, -6.7], [3.7, -5.4], [5.2, -3.7]] as const;

function thyme(ctx: Ctx, c: Palette) {
  // 贴地匍匐的细枝，人字形小叶间留出空隙。
  ctx.strokeStyle = c.stem;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(8, -9, 23, -9);
  ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const t = 0.15 + 0.18 * i;
    const x = 16 * t + 7 * t * t, y = -18 * t + 9 * t * t;
    ctx.fillStyle = c.thyme;
    leaflet(ctx, x, y, 1.1, -4.9 + t, 2.1 - 0.4 * t);
    ctx.fillStyle = c.fernTip;
    leaflet(ctx, x + 1, y, 4.5 - t, 1.2, 1.7 - 0.4 * t);
  }
}

const drawHerb: Record<Herb, (ctx: Ctx, c: Palette) => void> = { fern, sage, oats, lace, thyme };

export function drawGardenCompanions(ctx: Ctx, p: Plant, s: number, dark: boolean, leftRoom: number, rightRoom: number) {
  const species = p.species as FlowerSpecies;
  const recipe = companions[species];
  const unit = s * (p.scale ?? 1);
  const pop = clamp(p.pop, 0, 1);
  if (!recipe || unit <= 0 || pop <= 0) return;
  const maturity = clamp(p.growth / BLOOM, 0, 1);
  const growth = (0.12 + 0.88 * maturity) * pop;
  const choice = Math.sin(p.seed * 3.6);
  const dominantSide = Math.cos(p.seed * 5.3) >= 0 ? 1 : -1;
  const height = FLOWER_META[species].height / 40;
  const colors = dark ? dusk : daylight;

  function drawSide(kind: Herb, side: number, size: number) {
    const room = (side > 0 ? rightRoom : leftRoom) / unit;
    const spread = 9 + 5 * size;
    const fit = clamp(room / (spread + 27 * size), 0, 1);
    if (fit < 0.12) return;
    ctx.save();
    ctx.translate(p.x + side * spread * fit * growth * unit, p.y);
    ctx.scale(side * unit * growth * size * fit, unit * growth * size * (0.55 + 0.45 * fit));
    ctx.rotate(side * clamp(p.angle * 0.38, -0.14, 0.14));
    drawHerb[kind](ctx, colors);
    ctx.restore();
  }
  drawSide(choice < -0.45 ? recipe[2] : recipe[0], dominantSide, height * (0.94 + 0.12 * choice));
  drawSide(choice > 0.6 ? recipe[2] : recipe[1], -dominantSide, height * (0.60 - 0.10 * choice));
}
