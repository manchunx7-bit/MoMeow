import { BLOOM, FLOWER_META, type FlowerSpecies } from '../core/garden';
import { clamp, easeOutBack, lerp, TAU } from '../core/math';
import type { GardenOverlayState } from '../platform';

type Ctx = CanvasRenderingContext2D;
type PlantView = GardenOverlayState['plants'][number];

const STEM = '#5ea65c';
const STEM_DARK = '#3f7f45';
const LEAF = '#79c46e';
const LEAF_DARK = '#4f9a4f';
const BRANCH = '#8b5a45';

const smooth = (t: number) => t * t * (3 - 2 * t);

/** 植株高度：和 core/garden 里的 heightOf 一致，花头位置才能和蝴蝶、光标对上 */
function heightOf(species: FlowerSpecies, g: number): number {
  const full = FLOWER_META[species].height;
  return g < 1 ? 7 + g * 7 : 14 + (full - 14) * clamp((g - 1) / 1.8, 0, 1);
}

/** 整个花圃：先画小藤和植株，再画粒子和蝴蝶 */
export function drawGarden(ctx: Ctx, gd: GardenOverlayState, time: number) {
  const s = gd.size ?? 1;
  const dark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  ctx.save();
  ctx.globalAlpha = gd.alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const vines = gd.vines ?? (gd.vine ? [gd.vine] : []);
  for (const v of vines) drawVine(ctx, v, s);
  if (gd.seed) drawSeed(ctx, gd.seed.x, gd.seed.y, s);
  for (const p of gd.plants) drawPlant(ctx, p, s, dark, time);
  for (const q of gd.particles) drawParticle(ctx, q, s);
  if (gd.cloud) drawCloud(ctx, gd.cloud, s, time);
  if (gd.butterfly) drawButterfly(ctx, gd.butterfly, s);
  ctx.restore();
}

function drawPlant(ctx: Ctx, p: PlantView, s: number, dark: boolean, time: number) {
  const species = p.species as FlowerSpecies;
  const g = p.growth;
  const pop = p.pop < 1 ? easeOutBack(p.pop) : 1;
  if (pop <= 0.01) return;
  const h = heightOf(species, g);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(s * pop, s * pop);
  ctx.rotate(p.angle);
  // 一点点各自不同的弯度，整排看起来不像复制粘贴
  const bend = Math.sin(p.seed * 3.1) * 2.2;

  // 根部一小撮土和几簇苔草细叶
  ctx.fillStyle = '#8a6748';
  ctx.beginPath();
  ctx.ellipse(0, 0.6, 5.8, 2.1, 0, Math.PI, TAU);
  ctx.fill();
  const tuftScale = 0.6 + 0.4 * clamp(g / 1.4, 0, 1);
  ctx.strokeStyle = STEM_DARK;
  ctx.lineWidth = 0.9;
  for (let i = 0; i < 3; i++) {
    const bx = (i - 1) * 3.1 + Math.sin(p.seed * 5.7 + i * 2.1) * 0.7;
    const bh = (2.6 + (i === 1 ? 0.9 : 0) + Math.abs(Math.cos(p.seed * 4.3 + i)) * 1.4) * tuftScale;
    const lean = ((i - 1) * 1.4 + Math.sin(p.seed * 2.9 + i) * 0.8) * tuftScale;
    ctx.beginPath();
    ctx.moveTo(bx, 0.2);
    ctx.quadraticCurveTo(bx + lean * 0.4, -bh * 0.55, bx + lean, -bh);
    ctx.stroke();
  }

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
  const archX = species === 'lily' ? 5 : species === 'foxtail' ? 4 : bend;
  ctx.quadraticCurveTo(archX, -h * 0.55, species === 'lily' ? 6 : bend * 0.4, -h);
  ctx.stroke();

  // 叶子：嫩芽是顶上一对圆叶，长大后变成茎两侧的叶片
  if (g < 1) {
    const open = 0.5 + 0.5 * g;
    leaf(ctx, 0, -h, -1, 4.6 + 2 * g, 0.9 * open);
    leaf(ctx, 0, -h, 1, 4.6 + 2 * g, 0.9 * open);
  } else {
    const k = clamp(g - 1, 0, 1);
    const big = species === 'sunflower' ? 1.35 : species === 'lily' ? 1.25 : species === 'foxtail' ? 0.8 : 1;
    leaf(ctx, bend * 0.15, -h * 0.22, -1, (6 + 2 * k) * big, 0.75, species === 'lily' || species === 'foxtail');
    leaf(ctx, bend * 0.2, -h * 0.34, 1, (5.5 + 2 * k) * big, 0.7, species === 'lily' || species === 'foxtail');
    if (g > 1.6 && species !== 'lily' && species !== 'foxtail') {
      leaf(ctx, bend * 0.3, -h * 0.55, -1, 4.2 * big, 0.6);
    }
  }

  if (species === 'foxtail' && g >= 1) drawCatnip(ctx, clamp((g - 1) / 1.85, 0, 1));
  if (g >= 1.4) {
    const tip = { x: species === 'lily' ? 6 : bend * 0.4, y: -h };
    const bud = clamp((g - 1.4) / 1.1, 0, 1);
    const open = smooth(clamp((g - 2.5) / (BLOOM - 2.5), 0, 1));
    ctx.save();
    ctx.translate(tip.x, tip.y);
    drawHead(ctx, species, bud, open, p, dark, time);
    ctx.restore();
  }
  ctx.restore();
}

/** 一片叶子：从 (x,y) 朝 side 一侧伸出去 */
function leaf(ctx: Ctx, x: number, y: number, side: number, len: number, lift: number, blade = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  ctx.rotate(-lift);
  const w = blade ? len * 0.22 : len * 0.38;
  const grad = ctx.createLinearGradient(0, -w, 0, w);
  grad.addColorStop(0, LEAF);
  grad.addColorStop(1, LEAF_DARK);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.45, -w * 1.3, len, 0);
  ctx.quadraticCurveTo(len * 0.45, w * 1.1, 0, 0);
  ctx.fill();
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

function drawHead(ctx: Ctx, species: FlowerSpecies, bud: number, open: number, p: PlantView, dark: boolean, time: number) {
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
      ctx.fillStyle = meta.petal;
      for (let i = 0; i < 14; i++) {
        ctx.save();
        ctx.rotate((i / 14) * TAU);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.95, r * 0.22, r * 0.5, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = meta.center;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, 0, TAU);
      ctx.fill();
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
      ctx.quadraticCurveTo(8, -2, 12, 6);
      ctx.stroke();
      for (let i = 0; i < n; i++) {
        const u = (i + 1) / 5;
        const bx = 12 * u + 1, by = -1.6 + 8 * u * u;
        const r = (1.6 + 1.2 * k) * (1 - i * 0.08);
        if (dark && k > 0.3) {
          const glow = ctx.createRadialGradient(bx, by + 3, 0, bx, by + 3, r * 4);
          glow.addColorStop(0, `rgba(210,255,230,${0.45 * k})`);
          glow.addColorStop(1, 'rgba(210,255,230,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(bx, by + 3, r * 4, 0, TAU);
          ctx.fill();
        }
        ctx.strokeStyle = STEM;
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by + 1.6);
        ctx.stroke();
        ctx.fillStyle = k > 0.2 ? meta.petal : '#cfe8c8';
        ctx.beginPath();
        ctx.moveTo(bx - r, by + 1.6 + r * 1.5);
        ctx.quadraticCurveTo(bx - r * 1.05, by + 1.6, bx, by + 1.6);
        ctx.quadraticCurveTo(bx + r * 1.05, by + 1.6, bx + r, by + 1.6 + r * 1.5);
        ctx.quadraticCurveTo(bx + r * 0.5, by + 1.6 + r * 1.1, bx, by + 1.6 + r * 1.55);
        ctx.quadraticCurveTo(bx - r * 0.5, by + 1.6 + r * 1.1, bx - r, by + 1.6 + r * 1.5);
        ctx.fill();
        ctx.strokeStyle = 'rgba(60,90,75,0.28)';
        ctx.lineWidth = 0.55;
        ctx.stroke();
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
  void time;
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

function drawVine(ctx: Ctx, v: NonNullable<GardenOverlayState['vine']>, s: number) {
  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.scale(s, s);
  ctx.rotate(v.angle);
  const len = 8 + v.leaves * 6;
  ctx.strokeStyle = STEM_DARK;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.bezierCurveTo(v.side * 4, len * 0.3, -v.side * 3, len * 0.65, v.side * 1.5, len);
  ctx.stroke();
  for (let i = 0; i < v.leaves; i++) {
    const u = (i + 0.6) / (v.leaves + 0.4);
    const x = v.side * (Math.sin(u * 5.5) * 3), y = u * len;
    leaf(ctx, x, y, i % 2 ? 1 : -1, 4.4 - u * 1.2, -0.5);
  }
  ctx.restore();
}

function drawSeed(ctx: Ctx, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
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
  if (c.rainbow > 0.02) {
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
  if (c.rain > 0.12) {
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

  const rWet = clamp(c.rain, 0, 1);
  const topR = Math.round(lerp(255, 240, rWet));
  const topG = Math.round(lerp(255, 247, rWet));
  const botR = Math.round(lerp(230, 189, rWet));
  const botG = Math.round(lerp(242, 218, rWet));
  const botB = Math.round(lerp(252, 242, rWet));
  const body = ctx.createLinearGradient(0, -12, 0, 7);
  body.addColorStop(0, `rgb(${topR},${topG},255)`);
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

  ctx.restore();
}

function drawParticle(ctx: Ctx, q: GardenOverlayState['particles'][number], s: number) {
  ctx.save();
  ctx.globalAlpha *= clamp(q.alpha, 0, 1);
  ctx.translate(q.x, q.y);
  ctx.scale(s, s);
  ctx.rotate(q.rot);
  const r = q.size;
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
