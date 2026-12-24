import { BLOOM, FLOWER_META, stemHeight, type FlowerSpecies } from '../core/garden';
import { clamp, easeOutBack, lerp, TAU } from '../core/math';
import type { GardenOverlayState, GardenVineState, Rect } from '../platform';
import { lookSway, type Season } from '../core/season';
import { drawGardenCompanions } from './garden-companions';
import {
  addWindowShape, drawCornerLanterns, drawDragonfly, drawFireflies, drawGust, drawIcicles, drawLeafLitter, drawPuddles, drawSeasonParticle, drawSeasonPlant, drawSnow, drawTit,
} from './garden-season';

type Ctx = CanvasRenderingContext2D;
type PlantView = GardenOverlayState['plants'][number];

const STEM = '#5ea65c';
const STEM_DARK = '#3f7f45';
const LEAF = '#79c46e';
const LEAF_DARK = '#4f9a4f';
const BRANCH = '#8b5a45';

/** 每一季的地面：草色、草高、疏密，以及窗角藤叶的颜色 */
interface Ground {
  back: readonly [string, string, string];
  front: readonly [string, string, string];
  moss: string;
  tall: number;
  dense: number;
  vine: { stem: string; light: string; leaf: string; dark: string };
}
const GROUND: Record<Season, Ground> = {
  spring: {
    back: ['#5f9a5c', '#7db56a', '#9dcb7c'], front: ['#86b85a', '#a8cf72', '#c2dd86'], moss: '#97b765', tall: 0.94, dense: 1,
    vine: { stem: STEM_DARK, light: '#9bda82', leaf: LEAF, dark: LEAF_DARK },
  },
  summer: {
    back: ['#3c6f4c', '#4f8a55', '#6ba163'], front: ['#5c8a45', '#7ba357', '#95b768'], moss: '#6f9550', tall: 1.32, dense: 0.74,
    vine: { stem: '#2f6a3b', light: '#69b463', leaf: '#4f9d54', dark: '#337844' },
  },
  autumn: {
    back: ['#8d7441', '#a98a4c', '#c4a45c'], front: ['#a88f4c', '#c3a85f', '#d6bd76'], moss: '#a08b4c', tall: 0.86, dense: 1.25,
    vine: { stem: '#7a4a34', light: '#ea8a3c', leaf: '#d9532f', dark: '#a8322a' },
  },
  winter: {
    back: ['#9a8a62', '#b19f72', '#c4b488'], front: ['#a4946a', '#b9a87c', '#cbbc92'], moss: '#a79a74', tall: 1, dense: 3.4,
    vine: { stem: STEM_DARK, light: LEAF, leaf: LEAF, dark: LEAF_DARK },
  },
};

const smooth = (t: number) => t * t * (3 - 2 * t);

/** 整个花圃：小藤 / 冰凌 → 地面后排（土垄、长草、积雪或落叶）→ 植株 → 地面前排（短草、小野花、盖住根部的雪和叶）→ 粒子和访客 */
export function drawGarden(ctx: Ctx, gd: GardenOverlayState, time: number) {
  drawGardenBase(ctx, gd);
  drawGardenAir(ctx, gd, time);
}

const isDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;

/** 花床和植株都长在窗沿上方：以窗口外框为界裁一下，土垄、草根一丝都不压进窗口 */
function clipOutsideWindow(ctx: Ctx, gd: GardenOverlayState) {
  if (!gd.ledge) return;
  ctx.beginPath();
  ctx.rect(-1e5, -1e5, 2e5, 2e5);
  addWindowShape(ctx, gd.ledge);
  ctx.clip('evenodd');
}

/** 长在窗沿上的一切。只取决于 `baseKey` 里的内容，没变时画面可以原样复用。 */
export function drawGardenBase(ctx: Ctx, gd: GardenOverlayState) {
  const s = gd.size ?? 1;
  const dark = isDark();
  ctx.save();
  ctx.globalAlpha = gd.alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const vines = gd.vines ?? (gd.vine ? [gd.vine] : []);
  const season = gd.season ?? 'spring';
  const ground = GROUND[season];
  drawIcicles(ctx, gd, s);
  for (const v of vines) drawVine(ctx, v, s, season, gd.ledge);
  drawCornerLanterns(ctx, gd, s);
  const beds = bedsOf(gd, s);
  clipOutsideWindow(ctx, gd);
  drawPuddles(ctx, gd, s);
  if (season === 'winter') drawSnow(ctx, gd, s, 'back');
  for (const b of beds) {
    // 冬天的土垄埋在雪里，只有几茎枯草探出头
    if (season === 'winter') {
      grassRow(ctx, b, s, { salt: 11, step: 6.6 * ground.dense, hMin: 7, hMax: 14, width: 0.6, curl: 0.7, colors: ground.back });
      continue;
    }
    drawBedBack(ctx, b, s, dark, ground);
    if (season === 'autumn') continue;
    b.plants.forEach((p, i) => {
      const prev = b.plants[i - 1], next = b.plants[i + 1];
      const left = prev ? (p.x - prev.x) / 2 : p.x - b.x0;
      const right = next ? (next.x - p.x) / 2 : b.x1 - p.x;
      drawGardenCompanions(ctx, p, s, dark, left, right);
    });
  }
  if (season === 'autumn') drawLeafLitter(ctx, gd, s, 'back');
  if (gd.seed) drawSeed(ctx, gd.seed.x, gd.seed.y, s, season === 'winter');
  for (const p of gd.plants) drawPlant(ctx, p, s, dark, gd);
  if (season === 'winter') drawSnow(ctx, gd, s, 'front');
  else for (const b of beds) drawBedFront(ctx, b, s, ground, season);
  if (season === 'autumn') drawLeafLitter(ctx, gd, s, 'front');
  ctx.restore();
}

/** `drawGardenBase` 的画面由什么决定：除了 `drawGardenAir` 画的那几样，其余全算。 */
export function baseKey(gd: GardenOverlayState): string {
  return JSON.stringify({ ...gd, particles: 0, butterfly: 0, cloud: 0, fireflies: 0, dark: isDark() });
}

/** 盖在花草上面、时时在动的：花瓣、雪花、雨云、访客。不随花圃一起淡出，窗口没了时告别的花瓣照样从原处飘完。 */
export function drawGardenAir(ctx: Ctx, gd: GardenOverlayState, time: number) {
  const s = gd.size ?? 1;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // 滑下窗沿的雪块、还在飘的雪花和叶子：掉到窗口背后去，不从标题栏上飘过
  if (gd.particles.some((q) => q.behind)) {
    ctx.save();
    clipOutsideWindow(ctx, gd);
    for (const q of gd.particles) if (q.behind) drawParticle(ctx, q, s);
    ctx.restore();
  }
  for (const q of gd.particles) if (!q.behind) drawParticle(ctx, q, s);
  if (gd.cloud) {
    if (gd.cloud.kind === 'wind') drawGust(ctx, gd.cloud, s, time);
    else drawCloud(ctx, gd.cloud, s, time);
  }
  drawFireflies(ctx, gd, s);
  if (gd.butterfly?.kind === 'tit') drawTit(ctx, gd.butterfly, s);
  else if (gd.butterfly?.kind === 'dragonfly') drawDragonfly(ctx, gd.butterfly, s);
  else if (gd.butterfly) drawButterfly(ctx, gd.butterfly, s);
  ctx.restore();
}

function drawPlant(ctx: Ctx, p: PlantView, s: number, dark: boolean, gd: GardenOverlayState) {
  const species = p.species as FlowerSpecies;
  const g = p.growth;
  const pop = (p.pop < 1 ? easeOutBack(Math.max(0, p.pop)) : 1) * (p.scale ?? 1);
  if (pop <= 0.01) return;
  const h = stemHeight(species, g);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(s * pop, s * pop);
  if (p.look && p.look !== 'flower') {
    ctx.rotate(p.angle * lookSway(p.look));
    drawSeasonPlant(ctx, p, gd);
    ctx.restore();
    return;
  }
  ctx.rotate(p.angle);
  // 一点点各自不同的弯度，整排看起来不像复制粘贴
  const bend = Math.sin(p.seed * 3.1) * 2.2;

  // 根部的土和草交给花床统一画，这里只画植株本身
  if (species === 'strawberry') {
    drawStrawberry(ctx, g, h);
    ctx.restore();
    return;
  }
  const woody = species === 'sakura' && g >= 1.6;
  // 茎
  ctx.strokeStyle = woody ? BRANCH : STEM;
  ctx.lineWidth = woody ? 2.1 : species === 'foxtail' || species === 'lavender' ? 1.4 : 1.8;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  if (species === 'lily' && g >= 1) {
    ctx.bezierCurveTo(1, -h * 0.45, -1, -h * 1.03, 6, -h);
  } else {
    ctx.quadraticCurveTo(species === 'foxtail' ? 4 : bend, -h * 0.55, bend * 0.4, -h);
  }
  ctx.stroke();

  // 叶子：嫩芽是顶上一对圆叶，长大后变成茎两侧的叶片
  if (g < 1) {
    const open = 0.5 + 0.5 * g;
    leaf(ctx, 0, -h, -1, 4.6 + 2 * g, 0.9 * open);
    leaf(ctx, 0, -h, 1, 4.6 + 2 * g, 0.9 * open);
  } else if (species === 'lily') {
    // 铃兰从根部长出两片宽叶，一高一低夹着弯花梗。
    const tilt = Math.sin(p.seed) * 0.18;
    leaf(ctx, -0.6, -h * 0.06, -1, h * 0.78, 1.13 + tilt, true);
    leaf(ctx, 0.5, -h * 0.05, 1, h * 0.59, 0.86 - tilt);
  } else {
    const k = clamp(g - 1, 0, 1);
    const big = species === 'sunflower' ? 1.35 : species === 'foxtail' ? 0.8 : 1;
    leaf(ctx, bend * 0.15, -h * 0.22, -1, (6 + 2 * k) * big, 0.75, species === 'foxtail');
    leaf(ctx, bend * 0.2, -h * 0.34, 1, (5.5 + 2 * k) * big, 0.7, species === 'foxtail');
    if (g > 1.6 && species !== 'foxtail') {
      leaf(ctx, bend * 0.3, -h * 0.55, -1, 4.2 * big, 0.6);
    }
  }

  if (species === 'foxtail' && g >= 1) drawCatnip(ctx, clamp((g - 1) / 1.85, 0, 1));
  if (g >= 1.4) {
    const tip = { x: species === 'lily' ? 6 : bend * 0.4, y: -h };
    const bud = clamp((g - 1.4) / 1.1, 0, 1);
    const open = smooth(clamp((g - 2.5) / (BLOOM - 2.5), 0, 1));
    // 薰衣草长成一小丛：主穗两侧再斜出两根矮一点的花穗
    if (species === 'lavender') {
      for (const side of [-1, 1]) {
        const sh = h * (side < 0 ? 0.78 : 0.68);
        const sx = side * (3.2 + 1.2 * bud);
        ctx.save();
        ctx.strokeStyle = STEM;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(side * 0.6, 0);
        ctx.quadraticCurveTo(sx * 0.3, -sh * 0.5, sx, -sh);
        ctx.stroke();
        ctx.translate(sx, -sh);
        ctx.rotate(side * 0.18);
        lavenderSpike(ctx, bud * 0.85, open * 0.85);
        ctx.restore();
      }
    }
    ctx.save();
    ctx.translate(tip.x, tip.y);
    drawHead(ctx, species, bud, open, p, dark);
    ctx.restore();
  }
  ctx.restore();
}

/** 一片叶子：从 (x,y) 朝 side 一侧伸出去 */
function leaf(ctx: Ctx, x: number, y: number, side: number, len: number, lift: number, blade = false, tint = { leaf: LEAF, dark: LEAF_DARK }) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  ctx.rotate(-lift);
  const w = blade ? len * 0.22 : len * 0.38;
  const grad = ctx.createLinearGradient(0, -w, 0, w);
  grad.addColorStop(0, tint.leaf);
  grad.addColorStop(1, tint.dark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.45, -w * 1.3, len, 0);
  ctx.quadraticCurveTo(len * 0.45, w * 1.1, 0, 0);
  ctx.fill();
  // 一圈很淡的深绿描边：放在白色窗口上也看得清叶形
  ctx.strokeStyle = 'rgba(40,95,50,0.28)';
  ctx.lineWidth = 0.45;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(len * 0.1, 0);
  ctx.lineTo(len * 0.8, -w * 0.05);
  ctx.stroke();
  ctx.restore();
}

/** 五瓣小花，r 为花瓣长度 */
function blossom(ctx: Ctx, x: number, y: number, r: number, petal: string, center: string, rot = 0, notch = false, edge?: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = petal;
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = 0.55;
  }
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i / 5) * TAU);
    ctx.beginPath();
    if (notch) {
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-r * 0.75, -r * 0.6, -r * 0.3, -r * 1.05);
      ctx.lineTo(0, -r * 0.85);
      ctx.lineTo(r * 0.3, -r * 1.05);
      ctx.quadraticCurveTo(r * 0.75, -r * 0.6, 0, 0);
    } else {
      ctx.ellipse(0, -r * 0.55, r * 0.42, r * 0.58, 0, 0, TAU);
    }
    ctx.fill();
    if (edge) ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = center;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.28, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawHead(ctx: Ctx, species: FlowerSpecies, bud: number, open: number, p: PlantView, dark: boolean) {
  const meta = FLOWER_META[species];
  // 花苞：渐渐鼓起来，开花时被花朵盖住
  if (open < 1 && species !== 'lily' && species !== 'lavender' && species !== 'foxtail') {
    ctx.save();
    ctx.globalAlpha *= 1 - open * 0.9;
    const r = 2 + 2.2 * bud;
    ctx.fillStyle = LEAF_DARK;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.6, r * 0.7, r, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = species === 'dandelion' ? '#ffd54a' : meta.petal;
    ctx.beginPath();
    ctx.ellipse(0, -r * 1.05, r * 0.45, r * 0.6 * bud, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  if (open <= 0.01 && species !== 'lavender' && species !== 'foxtail' && species !== 'lily') return;
  const k = open;
  switch (species) {
    case 'sakura': {
      // 小樱花枝：两根细枝，各开一簇粉白小花
      ctx.strokeStyle = BRANCH;
      ctx.lineWidth = 1.2;
      for (const [dx, dy] of [[-6, -5], [6, -3]]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(dx * 0.4, dy * 0.8, dx, dy);
        ctx.stroke();
      }
      const spots = [[0, -3, 3.6], [-6, -6, 3], [6, -4, 3.1], [-2, -8, 2.4], [3, -8.5, 2.2]] as const;
      spots.forEach(([x, y, r], i) => blossom(ctx, x, y, r * k, i % 2 ? '#ffd6e2' : meta.petal, meta.center, i * 0.6, true, 'rgba(140,85,105,0.22)'));
      break;
    }
    case 'sunflower': {
      const r = 7 * k;
      // 后排一圈深一点的橙色花瓣错开半格，前排花瓣从根部橙到尖端浅黄，看起来更饱满
      ctx.fillStyle = '#f2a227';
      for (let i = 0; i < 14; i++) {
        ctx.save();
        ctx.rotate(((i + 0.5) / 14) * TAU);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.9, r * 0.2, r * 0.46, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      const petals = ctx.createRadialGradient(0, 0, r * 0.4, 0, 0, r * 1.45);
      petals.addColorStop(0, '#ffb42a');
      petals.addColorStop(0.45, meta.petal);
      petals.addColorStop(1, '#ffe58a');
      ctx.fillStyle = petals;
      ctx.strokeStyle = 'rgba(190,120,20,0.35)';
      ctx.lineWidth = 0.4;
      for (let i = 0; i < 14; i++) {
        ctx.save();
        ctx.rotate((i / 14) * TAU);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.95, r * 0.22, r * 0.5, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      const disc = ctx.createRadialGradient(-r * 0.15, -r * 0.15, 0, 0, 0, r * 0.58);
      disc.addColorStop(0, '#a5703a');
      disc.addColorStop(1, meta.center);
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(70,40,15,0.55)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,220,150,0.5)';
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3, 0.6, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case 'lily': {
      // 铃兰：弯弯的花茎上垂着几只小白铃铛，深色模式下微微发光
      const n = Math.round(1 + 3 * Math.max(bud * 0.5, k));
      ctx.strokeStyle = STEM;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(9, -1, 15, 5.5);
      ctx.stroke();
      if (dark && k > 0.3) {
        const glow = ctx.createRadialGradient(8, 4, 1, 8, 4, 11);
        glow.addColorStop(0, `rgba(210,255,230,${0.32 * k})`);
        glow.addColorStop(1, 'rgba(210,255,230,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(-3, -7, 22, 22);
      }
      for (let i = 0; i < n; i++) {
        const u = 0.08 + i * 0.3;
        const bx = 18 * u - 3 * u * u, by = -2 * u + 7.5 * u * u;
        const drop = 1.4 + (1 - u) * 2.4;
        const r = (1.5 + 1.15 * k) * (1 - i * 0.08);
        ctx.strokeStyle = STEM;
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx - 0.9, by + 1, bx - 1.1, by + drop);
        ctx.stroke();
        ctx.save();
        ctx.translate(bx - 1.1, by + drop);
        ctx.fillStyle = k > 0.2 ? meta.petal : '#cfe8c8';
        ctx.beginPath();
        ctx.moveTo(-r, 1.5 * r);
        ctx.bezierCurveTo(-0.7 * r, r, -r, 0, 0, 0);
        ctx.bezierCurveTo(r, 0, 0.7 * r, r, r, 1.5 * r);
        ctx.quadraticCurveTo(r * 0.5, r * 1.2, 0, r * 1.65);
        ctx.quadraticCurveTo(-r * 0.5, r * 1.2, -r, r * 1.5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(72,104,87,0.52)';
        ctx.lineWidth = 0.55;
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case 'forgetMeNot': {
      const spots = [[0, -2, 3], [-4.5, 1, 2.5], [4.5, 0, 2.6], [-2, -6, 2.2], [2.8, -5.5, 2.3]] as const;
      spots.forEach(([x, y, r], i) => blossom(ctx, x, y, r * k, i % 2 ? '#9cc6f7' : meta.petal, meta.center, i));
      break;
    }
    case 'hydrangea': {
      // 小绣球：一团四瓣小花，颜色在紫、粉、蓝之间
      const colors = ['#c7b8f5', '#f5c4dc', '#a9c8f5', '#d9c9f7'];
      const R = 7 * k;
      for (let i = 0; i < 16; i++) {
        const a = i * 2.399, d = Math.sqrt((i + 0.5) / 16) * R;
        const x = Math.cos(a) * d, y = Math.sin(a) * d * 0.85 - 1;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(a);
        ctx.fillStyle = colors[i % colors.length];
        for (let j = 0; j < 4; j++) {
          ctx.beginPath();
          ctx.ellipse(0, -1.3 * k, 1 * k, 1.4 * k, (j * TAU) / 4, 0, TAU);
          ctx.rotate(TAU / 4);
          ctx.fill();
        }
        ctx.restore();
      }
      break;
    }
    case 'foxtail': {
      // 狗尾巴草：毛茸茸的穗子低头点着，中间一团软毛，四周一圈向上斜伸的短刚毛
      const len = 4 + 9 * Math.max(bud, k);
      ctx.save();
      ctx.rotate(0.75);
      const body = ctx.createLinearGradient(0, 0, 0, -len);
      body.addColorStop(0, 'rgba(184,197,106,0.85)');
      body.addColorStop(1, 'rgba(226,216,150,0.85)');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.ellipse(0, -len * 0.5, 1.7, len * 0.5, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(214,204,140,0.95)';
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const u = (i + 0.5) / 16;
        const y = -u * len;
        const reach = 1.8 + 1.6 * Math.sin(Math.PI * Math.min(1, u * 1.15));
        for (const side of [-1, 1]) {
          ctx.moveTo(side * 1.2, y);
          ctx.lineTo(side * (1.2 + reach), y - reach * 0.9);
        }
      }
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'lavender': {
      lavenderSpike(ctx, bud, k);
      break;
    }
    case 'dandelion': {
      if (p.puffed) {
        // 绒毛被吹散后只剩一个小托
        ctx.fillStyle = '#b9a76a';
        ctx.beginPath();
        ctx.arc(0, 0, 1.6, 0, TAU);
        ctx.fill();
        break;
      }
      // 含苞时是黄色小花，盛开后变成白色绒球
      if (k < 1) {
        ctx.save();
        ctx.globalAlpha *= 1 - k;
        blossom(ctx, 0, -1, 4, meta.petal, meta.center);
        ctx.restore();
      }
      const R = 7 * k;
      ctx.save();
      ctx.globalAlpha *= k;
      const glow = ctx.createRadialGradient(0, -1, 0, 0, -1, R);
      glow.addColorStop(0, 'rgba(255,255,255,0.75)');
      glow.addColorStop(1, 'rgba(255,255,255,0.15)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -1, R, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,120,105,0.34)';
      ctx.lineWidth = 0.5;
      for (let i = 0; i < 22; i++) {
        const a = i * 2.399;
        ctx.beginPath();
        ctx.moveTo(0, -1);
        ctx.lineTo(Math.cos(a) * R, -1 + Math.sin(a) * R);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 0.4;
      for (let i = 0; i < 22; i++) {
        const a = i * 2.399;
        ctx.beginPath();
        ctx.moveTo(0, -1);
        ctx.lineTo(Math.cos(a) * R * 0.94, -1 + Math.sin(a) * R * 0.94);
        ctx.stroke();
      }
      ctx.fillStyle = '#c9b77a';
      ctx.beginPath();
      ctx.arc(0, -1, 1.2, 0, TAU);
      ctx.fill();
      ctx.restore();
      break;
    }
    default:
      break;
  }
  // 盛开后花头一点点呼吸般的高光，被光标扫过时才会动
}

/** 一根薰衣草花穗：自下而上一对对紫色小花，越往上越小 */
function lavenderSpike(ctx: Ctx, bud: number, k: number) {
  const meta = FLOWER_META.lavender;
  const n = Math.round(3 + 7 * Math.max(bud * 0.6, k));
  for (let i = 0; i < n; i++) {
    const y = -i * 1.7;
    const r = 1.5 * (1 - i / 14) * (0.6 + 0.4 * Math.max(bud, k));
    ctx.fillStyle = i % 2 ? meta.petal : meta.center;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * r * 0.75, y, r, r * 0.75, side * 0.4, 0, TAU);
      ctx.fill();
    }
  }
}

// ───────────────────────────── 花床 ─────────────────────────────
// 相邻的植株连成一条窄窄的花床：底下一道带苔边的土垄，后排长草、前排短草，
// 草间随花圃长势慢慢冒出小雏菊、毛茛、和主花同色的小野花、三叶草，偶尔一朵小蘑菇。
// 所有排布都用以窗口左端为原点的稳定伪随机，重画、拖窗时草不会乱跳；草叶跟着附近花草的角度一起摆。

/** 稳定的伪随机：同一个序号永远得到同一个 0~1 的数 */
function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

interface Bed {
  x0: number;
  x1: number;
  y: number;
  /** 排布原点（窗口左端） */
  origin: number;
  plants: PlantView[];
  /** 0~1 繁茂度：随花草长势从一道光秃秃的土垄长成一片草丛 */
  lush: number;
}

/** 相距不远的植株归成一块花床；单独一株也有一小片草窝 */
function bedsOf(gd: GardenOverlayState, s: number): Bed[] {
  const plants = gd.plants.filter((p) => p.pop > 0.01 && (p.scale ?? 1) > 0).sort((a, b) => a.x - b.x);
  if (!plants.length) return [];
  const lo = gd.ledge ? gd.ledge.x + 4 * s : -Infinity;
  const hi = gd.ledge ? gd.ledge.x + gd.ledge.w - 4 * s : Infinity;
  const origin = gd.ledge?.x ?? 0;
  const grown = (p: PlantView) => clamp(p.growth / BLOOM, 0, 1) * smooth(clamp(p.pop, 0, 1));
  const pad = (p: PlantView, side: number) => (10 + (22 + 5 * Math.sin(p.seed) * side) * grown(p)) *
    s * smooth(clamp(p.pop, 0, 1)) * (p.scale ?? 1);
  const beds: Bed[] = [];
  for (const p of plants) {
    let x0 = Math.max(lo, p.x - pad(p, -1)), x1 = Math.min(hi, p.x + pad(p, 1));
    // 猫垂在旁边时，花床的草收到它身子外面
    if (gd.gap && p.x < gd.gap.x) x1 = Math.min(x1, Math.max(p.x, gd.gap.x - gd.gap.half));
    else if (gd.gap) x0 = Math.max(x0, Math.min(p.x, gd.gap.x + gd.gap.half));
    const last = beds[beds.length - 1];
    if (last && x0 <= last.x1) {
      last.x0 = Math.min(last.x0, x0);
      last.x1 = Math.max(last.x1, x1);
      last.lush = (last.lush * last.plants.length + grown(p)) / (last.plants.length + 1);
      last.plants.push(p);
    } else {
      beds.push({ x0, x1, y: p.y, origin, plants: [p], lush: grown(p) });
    }
  }
  return beds.filter((b) => b.x1 - b.x0 > 2 * s);
}

/** 花床两端柔和收尖 */
function envAt(b: Bed, x: number, s: number): number {
  return smooth(clamp(Math.min(x - b.x0, b.x1 - x) / (12 * s), 0, 1));
}

/** 这一点上的草跟着附近花草的角度摆（拖窗、猫走过、光标扫过时整片一起动） */
function swayAt(b: Bed, x: number, s: number): number {
  let sum = 0, wsum = 0;
  for (const p of b.plants) {
    const d = (x - p.x) / (30 * s);
    const w = Math.exp(-d * d);
    sum += w * p.angle;
    wsum += w;
  }
  return wsum > 1e-4 ? (sum / wsum) * Math.min(1, wsum * 1.5) : 0;
}

interface GrassRow {
  salt: number;
  step: number;
  hMin: number;
  hMax: number;
  width: number;
  curl: number;
  colors: readonly string[];
}

/** 一片两头尖的草叶 */
function blade(path: Path2D, x: number, y: number, h: number, w: number, lean: number) {
  path.moveTo(x - w, y);
  path.quadraticCurveTo(x - w * 0.2 + lean * 0.25, y - h * 0.6, x + lean, y - h);
  path.quadraticCurveTo(x + w * 0.4 + lean * 0.35, y - h * 0.5, x + w, y);
  path.closePath();
}

/** 一排草：按颜色分桶合成几条路径一次填充，几百片草也只要几次 fill */
function grassRow(ctx: Ctx, b: Bed, s: number, o: GrassRow) {
  const step = o.step * s;
  const paths = o.colors.map(() => new Path2D());
  const k0 = Math.ceil((b.x0 - b.origin) / step) - 1;
  const k1 = Math.floor((b.x1 - b.origin) / step) + 1;
  const grow = 0.4 + 0.6 * b.lush;
  for (let k = k0; k <= k1; k++) {
    const id = k * 7.31 + o.salt * 101.3;
    const x = b.origin + (k + (hash(id) - 0.5) * 0.8) * step;
    if (x < b.x0 || x > b.x1) continue;
    const e = envAt(b, x, s);
    if (e < 0.05) continue;
    const h = lerp(o.hMin, o.hMax, Math.pow(hash(id + 1.7), 1.5)) * s * grow * (0.35 + 0.65 * e);
    const lean = (hash(id + 3.3) - 0.5) * o.curl * h + swayAt(b, x, s) * h * 0.9;
    const w = o.width * s * (0.8 + 0.4 * hash(id + 5.1));
    const path = paths[Math.floor(hash(id + 8.9) * paths.length)];
    const base = b.y - 0.4 * s;
    blade(path, x, base, h, w, lean);
    blade(path, x - w, base, h * 0.68, w * 0.83, lean - h * 0.45);
    blade(path, x + w, base, h * 0.50, w * 0.72, lean + h * 0.57);
  }
  o.colors.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fill(paths[i]);
  });
}

/** 花床后排：带苔边的土垄 + 一排深绿长草，画在植株后面 */
function drawBedBack(ctx: Ctx, b: Bed, s: number, dark: boolean, ground: Ground) {
  const step = 2.5 * s;
  const topAt = (x: number) => {
    let bump = 0;
    for (const p of b.plants) {
      const d = (x - p.x) / (13 * s * (p.scale ?? 1));
      bump += Math.exp(-d * d);
    }
    const u = (x - b.origin) / s;
    const wav = Math.sin(u / 5.3) * 0.25 + Math.sin(u / 2.1) * 0.15;
    return b.y - (0.8 + wav + Math.min(1, bump) * (1.3 + 2.6 * b.lush)) * s * envAt(b, x, s);
  };
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(b.x0, b.y + 0.6 * s);
  for (let x = b.x0; x < b.x1; x += step) ctx.lineTo(x, topAt(x));
  ctx.lineTo(b.x1, topAt(b.x1));
  ctx.lineTo(b.x1, b.y + 0.6 * s);
  ctx.closePath();
  const soil = ctx.createLinearGradient(0, b.y - 5 * s, 0, b.y + 0.6 * s);
  soil.addColorStop(0, '#9a8563');
  soil.addColorStop(1, '#766148');
  ctx.fillStyle = soil;
  ctx.fill();
  // 土面一线苔绿
  ctx.beginPath();
  let started = false;
  for (let x = b.x0 + 3 * s; x < b.x1 - 3 * s; x += step) {
    const ty = topAt(x) + 0.3 * s;
    if (started) ctx.lineTo(x, ty);
    else ctx.moveTo(x, ty);
    started = true;
  }
  ctx.strokeStyle = dark ? '#799364' : ground.moss;
  ctx.lineWidth = 1.2 * s;
  ctx.stroke();
  grassRow(ctx, b, s, { salt: 11, step: 6.6 * ground.dense, hMin: 2.4 * ground.tall, hMax: 8.5 * ground.tall, width: 0.9, curl: 0.85, colors: ground.back });
  ctx.restore();
}

/** 花床前排：小石子和三叶草 → 一排浅绿短草 → 草间的小野花，画在植株前面，把根部藏进草丛 */
function drawBedFront(ctx: Ctx, b: Bed, s: number, ground: Ground, season: Season) {
  ctx.save();
  if (season !== 'autumn') fillers(ctx, b, s, 'ground');
  grassRow(ctx, b, s, { salt: 23, step: 8.4 * ground.dense, hMin: 1.9 * ground.tall, hMax: 4.8 * ground.tall, width: 0.85, curl: 0.9, colors: ground.front });
  if (season !== 'autumn') fillers(ctx, b, s, 'bloom');
  if (season === 'spring') fallenPetals(ctx, b, s);
  ctx.restore();
}

/** 春天：开过的花在草尖上落了薄薄一层花瓣，颜色跟着近旁那株花 */
function fallenPetals(ctx: Ctx, b: Bed, s: number) {
  const step = 5.2 * s;
  const k1 = Math.floor((b.x1 - b.origin) / step);
  for (let k = Math.ceil((b.x0 - b.origin) / step); k <= k1; k++) {
    const id = k * 9.17 + 733;
    if (hash(id) < 0.4) continue;
    const x = b.origin + (k + hash(id + 1.3)) * step;
    if (x < b.x0 || x > b.x1) continue;
    const near = b.plants.reduce((a, p) => (Math.abs(p.x - x) < Math.abs(a.x - x) ? p : a));
    // 只有快开、正开的花下面才有落瓣
    const show = smooth(clamp((near.growth - 2.2 - 0.5 * hash(id + 2.6)) / 0.3, 0, 1)) * envAt(b, x, s);
    if (show < 0.1) continue;
    ctx.save();
    ctx.translate(x, b.y - (0.8 + 1.7 * hash(id + 3.1)) * s);
    ctx.rotate((hash(id + 4.7) - 0.5) * 1.6);
    ctx.scale(show * s, show * s);
    ctx.fillStyle = FLOWER_META[near.species as FlowerSpecies]?.petal ?? '#ffc4d6';
    ctx.beginPath();
    ctx.ellipse(0, 0, 1.9, 0.95, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,80,100,0.3)';
    ctx.lineWidth = 0.35;
    ctx.stroke();
    ctx.restore();
  }
}

type Filler = 'daisy' | 'buttercup' | 'clover' | 'pebble' | 'mushroom' | null;

function fillerKind(r: number): Filler {
  if (r < 0.26) return null;
  if (r < 0.42) return 'daisy';
  if (r < 0.53) return 'buttercup';
  if (r < 0.79) return 'clover';
  if (r < 0.9) return 'pebble';
  if (r < 0.94) return 'mushroom';
  return null;
}

function fillers(ctx: Ctx, b: Bed, s: number, layer: 'ground' | 'bloom') {
  const step = 8.5 * s;
  const k0 = Math.ceil((b.x0 - b.origin) / step) - 1;
  const k1 = Math.floor((b.x1 - b.origin) / step) + 1;
  for (let k = k0; k <= k1; k++) {
    const id = k * 13.7 + 401;
    const x = b.origin + (k + (hash(id) - 0.5) * 0.7) * step;
    if (x < b.x0 || x > b.x1) continue;
    const e = envAt(b, x, s);
    if (e < 0.35) continue;
    // 别挤在花茎根上
    if (b.plants.some((p) => Math.abs(p.x - x) < 5 * s)) continue;
    const kind = fillerKind(hash(id + 2.2));
    if (!kind) continue;
    const ground = kind === 'clover' || kind === 'pebble';
    if (ground !== (layer === 'ground')) continue;
    // 每一株小东西有自己的「出场繁茂度」：花圃越旺，草里冒出来的越多
    const th = hash(id + 4.4);
    const need = kind === 'pebble' ? -1 : kind === 'clover' ? th * 0.5 : kind === 'mushroom' ? 0.55 + th * 0.3 : 0.15 + th * 0.75;
    const show = smooth(clamp((b.lush - need) / 0.18, 0, 1)) * e;
    if (show < 0.05) continue;
    const by = b.y - 0.8 * s;
    switch (kind) {
      case 'pebble': {
        const rx = (1.5 + 1.3 * hash(id + 6.6)) * s;
        const grad = ctx.createLinearGradient(0, by - rx, 0, by + rx * 0.4);
        grad.addColorStop(0, '#d3cec4');
        grad.addColorStop(1, '#9a9387');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(x, by + 0.3 * s, rx, rx * 0.62, (hash(id + 7.7) - 0.5) * 0.5, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.ellipse(x - rx * 0.3, by - rx * 0.15, rx * 0.3, rx * 0.16, -0.3, 0, TAU);
        ctx.fill();
        break;
      }
      case 'clover': {
        const r = 1.15 * s * show;
        const cx = x + swayAt(b, x, s) * 2 * s, cy = by - 1.4 * s * show;
        ctx.strokeStyle = STEM;
        ctx.lineWidth = 0.5 * s;
        ctx.beginPath();
        ctx.moveTo(x, b.y);
        ctx.lineTo(cx, cy);
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + (i * TAU) / 3;
          ctx.fillStyle = i === 0 ? '#6dbb62' : '#5aa653';
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, r, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(cx, cy - r * 0.9, r * 0.35, 0, TAU);
        ctx.fill();
        break;
      }
      case 'mushroom': {
        const k = show;
        const lean = swayAt(b, x, s) * 1.5 * s;
        const sh = 3.2 * s * k, rx = 2.6 * s * k;
        ctx.fillStyle = '#f6efe2';
        ctx.beginPath();
        ctx.moveTo(x - 0.75 * s * k, b.y);
        ctx.quadraticCurveTo(x - 0.5 * s * k + lean * 0.5, by - sh * 0.5, x - 0.55 * s * k + lean, by - sh);
        ctx.lineTo(x + 0.55 * s * k + lean, by - sh);
        ctx.quadraticCurveTo(x + 0.5 * s * k + lean * 0.5, by - sh * 0.5, x + 0.75 * s * k, b.y);
        ctx.fill();
        const cap = ctx.createLinearGradient(0, by - sh - rx, 0, by - sh);
        cap.addColorStop(0, '#f06a5c');
        cap.addColorStop(1, '#c8453b');
        ctx.fillStyle = cap;
        ctx.beginPath();
        ctx.ellipse(x + lean, by - sh, rx, rx * 0.8, 0, Math.PI, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff6ee';
        for (const [dx, dy, dr] of [[-0.45, -0.35, 0.22], [0.3, -0.55, 0.18], [0.55, -0.15, 0.14]] as const) {
          ctx.beginPath();
          ctx.arc(x + lean + dx * rx, by - sh + dy * rx, dr * rx, 0, TAU);
          ctx.fill();
        }
        break;
      }
      default: {
        // 草窝边上的小雏菊和毛茛。
        const h = (3.5 + 4 * hash(id + 6.6)) * s * show;
        const lean = swayAt(b, x, s) * h + (hash(id + 7.7) - 0.5) * 2 * s;
        const hx = x + lean, hy = by - h;
        ctx.strokeStyle = STEM;
        ctx.lineWidth = 0.6 * s;
        ctx.beginPath();
        ctx.moveTo(x, b.y);
        ctx.quadraticCurveTo(x + lean * 0.3, by - h * 0.6, hx, hy);
        ctx.stroke();
        const rot = hash(id + 9.9) * TAU;
        if (kind === 'daisy') blossom(ctx, hx, hy, 2.1 * s * show, '#ffffff', '#ffcf3a', rot, false, 'rgba(110,110,90,0.32)');
        else blossom(ctx, hx, hy, 1.6 * s * show, '#f5d97c', '#d5a343', rot, false, 'rgba(170,110,10,0.3)');
        break;
      }
    }
  }
}

/** 虎仔的猫薄荷：从根部斜长出来的一小丛，对生叶，顶上一小穗紫花 */
function drawCatnip(ctx: Ctx, k: number) {
  ctx.save();
  ctx.translate(-2, 0);
  ctx.rotate(-0.35);
  const h = 8 + 8 * k;
  ctx.strokeStyle = STEM;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-1, -h * 0.5, 0, -h);
  ctx.stroke();
  for (const [y, size] of [[0.35, 4], [0.65, 3.4]] as const) {
    leaf(ctx, 0, -h * y, -1, size, 0.4);
    leaf(ctx, 0, -h * y, 1, size, 0.4);
  }
  if (k > 0.5) {
    const n = 4;
    ctx.fillStyle = '#c7b2ea';
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      ctx.ellipse(0, -h - i * 1.5, 1.4 * (1 - i * 0.15) * (k - 0.5) * 2, 1, 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** 草莓：矮矮一丛三出复叶，开白花，挂红草莓 */
function drawStrawberry(ctx: Ctx, g: number, h: number) {
  const k = clamp(g, 0, 3);
  const leafSize = 3.5 + 2 * Math.min(1, k);
  const trio = (x: number, y: number, r: number, rot: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    for (const a of [-0.9, 0, 0.9]) {
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = LEAF;
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.75, r * 0.5, r * 0.75, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = LEAF_DARK;
      ctx.lineWidth = 0.4;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };
  ctx.strokeStyle = STEM;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-3, -h * 0.5, -5, -h * 0.7);
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(3, -h * 0.4, 5, -h * 0.55);
  ctx.stroke();
  trio(-5, -h * 0.7, leafSize, -0.3);
  trio(5, -h * 0.55, leafSize * 0.9, 0.3);
  if (k < 1.4) return;
  const bloom = clamp((k - 1.4) / 1.1, 0, 1);
  // 一朵白花
  ctx.strokeStyle = STEM;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.quadraticCurveTo(1, -h * 0.8, 0, -h);
  ctx.stroke();
  blossom(ctx, 0, -h, 3.4 * bloom, '#ffffff', '#ffd75e', 0, false, 'rgba(60,75,65,0.22)');
  if (k < 2.5) return;
  // 红彤彤的小草莓垂在一侧
  const berry = smooth(clamp((k - 2.5) / (BLOOM - 2.5), 0, 1));
  ctx.strokeStyle = STEM;
  ctx.beginPath();
  ctx.moveTo(2, -h * 0.4);
  ctx.quadraticCurveTo(8, -h * 0.45, 9, -h * 0.2);
  ctx.stroke();
  ctx.save();
  ctx.translate(9, -h * 0.2 + 3 * berry);
  ctx.scale(berry, berry);
  const grad = ctx.createRadialGradient(-1, -1, 0.5, 0, 0, 4.5);
  grad.addColorStop(0, '#ff7b7b');
  grad.addColorStop(1, '#d8283b');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 4.6);
  ctx.quadraticCurveTo(-4.4, 1, -3, -1.5);
  ctx.quadraticCurveTo(0, -3.4, 3, -1.5);
  ctx.quadraticCurveTo(4.4, 1, 0, 4.6);
  ctx.fill();
  ctx.fillStyle = '#ffe9a6';
  for (const [x, y] of [[-1.4, 0], [1.4, 0.3], [0, 2], [-0.6, -1.4], [1.2, -1.6]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, 0.35, 0.5, 0, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = LEAF_DARK;
  ctx.beginPath();
  ctx.ellipse(-1.2, -2.4, 1.6, 0.7, -0.4, 0, TAU);
  ctx.ellipse(1.2, -2.4, 1.6, 0.7, 0.4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 牵牛花的三种配色：浅色花冠 / 深色花缘 */
const GLORY: readonly (readonly [string, string])[] = [
  ['#9cbcff', '#5a7fe0'],
  ['#f5b0da', '#d0609f'],
  ['#c7adf7', '#8a63d6'],
];

/**
 * 窗框外侧的藤蔓：从窗沿角上翻过去，贴着窗框外侧往下垂，叶子朝外长，花圃快盛开时开出牵牛花。
 * 以窗口外框为界裁剪：伸进窗口里的部分一律不画，绝不挡住窗口内容。
 */
function drawVine(ctx: Ctx, v: GardenVineState, s: number, season: Season, ledge?: Rect) {
  const tint = GROUND[season].vine;
  const len = v.len ?? 8 + v.leaves * 6;
  // 窗口不高时，藤别垂过窗底
  const L = Math.min(len, ledge ? (ledge.h / s) * 0.8 : Infinity);
  if (L < 2) return;
  const side = v.side;
  const sway = v.angle * 0.6;
  // 秋天只剩一藤红叶，不再开花；夏天叶子挨得更密
  const bloom = season === 'autumn' ? 0 : v.bloom ?? 0;
  ctx.save();
  if (ledge) {
    ctx.beginPath();
    ctx.rect(-1e5, -1e5, 2e5, 2e5);
    ctx.rect(ledge.x, ledge.y, ledge.w, ledge.h);
    ctx.clip('evenodd');
  }
  ctx.translate(v.x, v.y);
  ctx.scale(s, s);
  // 从窗角往下 d 处藤的位置：贴着窗框外侧 1~4px 小幅蜿蜒，越往下被风吹得越开
  const phase = side > 0 ? 0.6 : 2.1;
  const at = (d: number) => {
    const k = d / L;
    return {
      x: side * (2.6 + Math.sin(d / 8.5 + phase) * 1.6 * (0.4 + 0.6 * k)) - Math.sin(sway) * d * (0.3 + 0.7 * k),
      y: d,
    };
  };

  // 藤茎：从窗沿上翻过窗角，再顺着外侧垂下
  ctx.strokeStyle = tint.stem;
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(-side * 7, -1.2);
  const p3 = at(3);
  ctx.quadraticCurveTo(side * 1.2, -3.4, p3.x, p3.y);
  for (let d = 4.5; d <= L; d += 1.5) {
    const p = at(d);
    ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  // 窗角上一对小叶，把藤和窗沿上的花床接起来
  leaf(ctx, -side * 5, -1.4, -side, 4.2, 0.5, false, tint);
  leaf(ctx, -side * 2.5, -2, side, 3.4, 0.9, false, tint);

  // 节上的叶子、卷须和牵牛花
  let i = 0;
  for (let d = 5; d < L - 1.5; d += season === 'summer' ? 4.6 : 6.2, i++) {
    const p = at(d);
    const id = i * 5.3 + (side > 0 ? 31 : 77);
    const young = clamp((L - d) / 12, 0.4, 1);
    // 叶子一律朝外（远离窗口），上下交替着翘
    const tilt = 0.45 + (i % 2 ? 0.45 : -0.3) + (hash(id) - 0.5) * 0.3;
    ivyLeaf(ctx, p.x, p.y, side > 0 ? tilt : Math.PI - tilt, (2.6 + 0.9 * hash(id + 1.1)) * young, hash(id + 2.2) > 0.5, tint);
    if (hash(id + 3.3) > 0.68) tendril(ctx, p.x + side * 0.6, p.y + 1.2, side, 2.4 * young);
    if (i % 3 === 1 && bloom > 0) {
      const show = smooth(clamp((bloom - hash(id + 4.4) * 0.5) / 0.35, 0, 1));
      if (show > 0.02) morningGlory(ctx, p.x + side * 3.4, p.y + 2.4, show, Math.floor(hash(id + 5.5) * GLORY.length), side);
    }
  }
  // 藤梢一个嫩嫩的小卷
  const tip = at(L);
  tendril(ctx, tip.x, tip.y, side, 1.8);
  ctx.restore();
}

/** 常春藤式的心形叶：基部有小凹口，ang 是叶尖朝向 */
function ivyLeaf(ctx: Ctx, x: number, y: number, ang: number, r: number, light: boolean, tint: Ground['vine']) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.strokeStyle = STEM;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(r * 0.55, 0);
  ctx.stroke();
  ctx.translate(r * 0.55, 0);
  const grad = ctx.createLinearGradient(0, -r, 0, r);
  grad.addColorStop(0, light ? tint.light : tint.leaf);
  grad.addColorStop(1, tint.dark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-r * 0.35, -r * 1.0, r * 0.95, -r * 1.05, r * 1.55, 0);
  ctx.bezierCurveTo(r * 0.95, r * 1.05, -r * 0.35, r * 1.0, 0, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,95,50,0.3)';
  ctx.lineWidth = 0.4;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.moveTo(r * 0.1, 0);
  ctx.lineTo(r * 1.2, 0);
  ctx.stroke();
  ctx.restore();
}

/** 一根朝外打圈的细卷须 */
function tendril(ctx: Ctx, x: number, y: number, side: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  ctx.strokeStyle = STEM;
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let a = 0; a <= Math.PI * 3; a += 0.25) {
    const rr = r * (1 - a / (Math.PI * 3.4));
    ctx.lineTo(r + Math.cos(Math.PI + a) * rr, Math.sin(Math.PI + a) * rr * 0.9 + a * 0.25);
  }
  ctx.stroke();
  ctx.restore();
}

/** 侧着朝外的小牵牛花；show 很小时是一个拧着的花苞 */
function morningGlory(ctx: Ctx, x: number, y: number, show: number, color: number, side: number) {
  const [light, deep] = GLORY[color % GLORY.length];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  ctx.strokeStyle = STEM;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(-3.2, -2.2);
  ctx.quadraticCurveTo(-2.2, -0.4, -0.9, 0);
  ctx.stroke();
  if (show < 0.4) {
    const k = 0.5 + show * 1.25;
    ctx.fillStyle = deep;
    ctx.beginPath();
    ctx.ellipse(0, 0.6, 0.9 * k, 2 * k, -0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
    return;
  }
  const r = 3 * show;
  ctx.rotate(-0.35);
  ctx.scale(0.78, 1);
  // 绿色小萼片
  ctx.fillStyle = LEAF_DARK;
  ctx.beginPath();
  ctx.ellipse(-r * 0.75, 0, r * 0.35, r * 0.3, 0, 0, TAU);
  ctx.fill();
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  grad.addColorStop(0, '#fffbe8');
  grad.addColorStop(0.32, '#ffffff');
  grad.addColorStop(0.55, light);
  grad.addColorStop(1, deep);
  ctx.fillStyle = grad;
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * TAU;
    const rr = r * (1 - 0.08 * Math.cos(a * 5));
    if (i) ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    ctx.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
    ctx.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9);
  }
  ctx.stroke();
  ctx.fillStyle = '#ffe58a';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.14, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawSeed(ctx: Ctx, x: number, y: number, s: number, snow = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  if (snow) {
    // 冬天放下的不是种子，是刚团好的小雪球
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(104,136,182,0.7)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(0, -2.6, 3.4, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.fillStyle = '#7a5434';
  ctx.beginPath();
  ctx.ellipse(0, -1.2, 1.5, 2, 0.3, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.beginPath();
  ctx.arc(-0.4, -1.8, 0.5, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawCloud(ctx: Ctx, c: NonNullable<GardenOverlayState['cloud']>, s: number, time: number) {
  const pop = easeOutBack(clamp(c.scale, 0, 1));
  if (pop <= 0.01) return;
  const k = s * 1.18 * pop;
  ctx.save();
  ctx.globalAlpha *= clamp(c.scale * 1.4, 0, 1);
  ctx.translate(c.x, c.y);
  ctx.scale(k * (1 + 0.16 * c.squish), k * (1 - 0.2 * c.squish));

  // 雨后淡淡的迷你小彩虹，从云朵右上方探出来
  const storm = c.kind === 'storm', snowy = c.kind === 'snow';
  if (c.rainbow > 0.02 && !snowy) {
    const arcs: readonly [string, number][] = [
      ['#ffb3c1', 17],
      ['#ffe38f', 14.8],
      ['#96e0ff', 12.6],
    ];
    ctx.save();
    ctx.globalAlpha *= 0.55 * clamp(c.rainbow, 0, 1);
    ctx.lineWidth = 2.1;
    for (const [color, rad] of arcs) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(5, -1, rad, -Math.PI * 0.82, -Math.PI * 0.08);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 下雨时云底的三道轻柔蓝雨帘反光
  if (c.rain > 0.12 && !snowy) {
    ctx.save();
    ctx.strokeStyle = `rgba(130, 202, 255, ${(0.32 * clamp(c.rain, 0, 1)).toFixed(3)})`;
    ctx.lineWidth = 1.0;
    for (let i = -1; i <= 1; i++) {
      const drift = ((time * 18 + (i + 1) * 3.1) % 5) - 2.5;
      const rx = i * 6.5;
      const ry = 7 + Math.max(0, drift) * 0.6;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 0.6, ry + 7.5);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 软蓬蓬的绘本感小积云路径（宽 ~34px，高 ~18px）
  const traceCloud = () => {
    ctx.beginPath();
    ctx.moveTo(-10.5, 6);
    ctx.arc(-10, 1, 6.5, Math.PI * 0.65, Math.PI * 1.48);
    ctx.arc(-3, -4, 8.2, Math.PI * 1.08, Math.PI * 1.92);
    ctx.arc(6, -2, 7.2, Math.PI * 1.24, Math.PI * 2.02);
    ctx.arc(12, 2, 5.2, Math.PI * 1.52, Math.PI * 0.48);
    ctx.quadraticCurveTo(2, 6.6, -10.5, 6);
    ctx.closePath();
  };

  // 雷阵雨的云压得更黑，闪光时一下照亮；雪云始终是淡淡的灰白
  const flash = clamp(c.flash ?? 0, 0, 1);
  const rWet = clamp(c.rain, 0, 1) * (snowy ? 0.35 : 1) * (1 - flash * 0.8);
  const heavy = storm ? 1 : 0;
  const topR = Math.round(lerp(255, 240 - 92 * heavy, rWet));
  const topG = Math.round(lerp(255, 247 - 88 * heavy, rWet));
  const topB = Math.round(lerp(255, 255 - 66 * heavy, rWet));
  const botR = Math.round(lerp(230, 189 - 92 * heavy, rWet));
  const botG = Math.round(lerp(242, 218 - 100 * heavy, rWet));
  const botB = Math.round(lerp(252, 242 - 82 * heavy, rWet));
  const body = ctx.createLinearGradient(0, -12, 0, 7);
  body.addColorStop(0, `rgb(${topR},${topG},${topB})`);
  body.addColorStop(1, `rgb(${botR},${botG},${botB})`);

  traceCloud();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(105, 148, 188, 0.42)';
  ctx.lineWidth = 1.15;
  ctx.stroke();

  // 左上云团的小高光与底部浅阴影
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(-3, -4, 5.6, Math.PI * 1.15, Math.PI * 1.68);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(140, 182, 218, 0.28)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(-8.5, 4.4);
  ctx.quadraticCurveTo(1.5, 5.4, 10.5, 4.1);
  ctx.stroke();

  if (flash > 0.05) {
    // 云底一道小闪电
    ctx.globalAlpha *= Math.min(1, flash * 1.6);
    ctx.fillStyle = '#ffe24a';
    ctx.strokeStyle = 'rgba(190,120,10,0.7)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (const [x, y] of [[2, 6], [-3.6, 15.5], [0.2, 15], [-3, 25], [6.4, 12.4], [2.6, 12.8], [6, 6]]) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawParticle(ctx: Ctx, q: GardenOverlayState['particles'][number], s: number) {
  ctx.save();
  ctx.globalAlpha *= clamp(q.alpha, 0, 1);
  ctx.translate(q.x, q.y);
  ctx.scale(s, s);
  ctx.rotate(q.rot);
  const r = q.size;
  if (drawSeasonParticle(ctx, q.kind, r, q.color)) {
    ctx.restore();
    return;
  }
  if (q.kind === 'petal') {
    ctx.fillStyle = q.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.55, r, 0, 0, TAU);
    ctx.fill();
  } else if (q.kind === 'fluff') {
    // 蒲公英种子：细杆 + 一圈白绒
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(0, r * 1.2);
    ctx.lineTo(0, 0);
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * 0.95 + (i / 6) * Math.PI * 0.9;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.stroke();
    ctx.fillStyle = '#b9a06a';
    ctx.beginPath();
    ctx.ellipse(0, r * 1.3, 0.5, 0.9, 0, 0, TAU);
    ctx.fill();
  } else if (q.kind === 'drop') {
    ctx.fillStyle = 'rgba(116, 198, 255, 0.88)';
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.5);
    ctx.quadraticCurveTo(r * 0.88, 0, 0, r * 0.85);
    ctx.quadraticCurveTo(-r * 0.88, 0, 0, -r * 1.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.arc(-r * 0.2, 0, r * 0.22, 0, TAU);
    ctx.fill();
  } else if (q.kind === 'splash') {
    ctx.fillStyle = q.color;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, TAU);
    ctx.fill();
  } else {
    ctx.fillStyle = q.color;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      ctx.lineTo(Math.cos(a + TAU / 8) * r * 0.3, Math.sin(a + TAU / 8) * r * 0.3);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawButterfly(ctx: Ctx, b: NonNullable<GardenOverlayState['butterfly']>, s: number) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.scale(s * b.dir, s);
  const hue = Math.round(b.hue * 360);
  const wing = `hsl(${hue}, 85%, 76%)`;
  const edge = `hsl(${hue}, 60%, 52%)`;
  const flap = lerp(0.18, 1, b.flap);
  for (const [dy, rx, ry, rot] of [[-1.5, 4.6, 3.4, -0.5], [1.6, 3.4, 2.6, 0.5]] as const) {
    ctx.save();
    ctx.scale(flap, 1);
    ctx.fillStyle = wing;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 0.6;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * rx * 0.8, dy, rx, ry, side * rot, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.fillStyle = '#3b2f3a';
  ctx.beginPath();
  ctx.ellipse(0, 0.5, 0.9, 3.4, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#3b2f3a';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(0, -2.6);
  ctx.quadraticCurveTo(1.5, -5.5, 2.8, -6);
  ctx.moveTo(0, -2.6);
  ctx.quadraticCurveTo(-1.5, -5.5, -2.8, -6);
  ctx.stroke();
  ctx.restore();
}
