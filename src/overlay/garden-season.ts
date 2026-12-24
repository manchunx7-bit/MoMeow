import type { FlowerSpecies } from '../core/garden';
import { COVER_PX } from '../core/ledge-cover';
import { clamp, easeOutBack, lerp, TAU } from '../core/math';
import { lookHeight, type PlantLook } from '../core/season';
import type { GardenOverlayState, Rect } from '../platform';

/**
 * 秋冬的窗沿：积雪和落叶、冰凌、当季的植株、来做客的山雀和蜻蜓、夏夜的萤火虫、节日小装饰。
 * 坐标约定与 garden-draw.ts 相同；植株在自己的局部坐标里画，根在 (0,0)，往上为负。
 */

type Ctx = CanvasRenderingContext2D;
type PlantView = GardenOverlayState['plants'][number];
type Look = Exclude<PlantLook, 'flower'>;

const smooth = (t: number) => t * t * (3 - 2 * t);
const ramp = (v: number, a: number, b: number) => smooth(clamp((v - a) / (b - a), 0, 1));

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function dot(ctx: Ctx, x: number, y: number, rx: number, ry = rx, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
}

// ───────────────────────────── 积雪 ─────────────────────────────

const SNOW_EDGE = 'rgba(104,136,182,0.55)';

/** 窗口圆角的半径（屏幕逻辑像素，不随猫的大小变）：雪面顺着这个弧度弯下去，Windows 11 是 8 */
const CORNER = 8;
/** 雪底多垫进去一点：窗口的圆角再大些，雪和窗框之间也不露缝 */
const CORNER_UNDER = 12;
/** 雪顺着圆角往外包：[偏离正上方的角度, 厚度比例]，越往侧面越薄 */
const WRAP = [[8, 1], [26, 1], [44, 0.96], [60, 0.82], [74, 0.52], [86, 0.12]] as const;

/** 离窗角 e 处，圆角比窗沿低多少（屏幕逻辑像素） */
const cornerDrop = (e: number) => (e >= CORNER ? 0 : CORNER - Math.sqrt(CORNER ** 2 - (CORNER - Math.max(0, e)) ** 2));

/** 把窗口（上面两个角是圆的）加进当前路径。花圃按它裁切：雪和落叶能填进圆角外的缺口，又不压进窗口。 */
export function addWindowShape(ctx: Ctx, r: Rect) {
  const c = Math.min(CORNER_UNDER, r.w / 2, r.h);
  ctx.moveTo(r.x, r.y + r.h);
  ctx.arc(r.x + c, r.y + c, c, Math.PI, Math.PI * 1.5);
  ctx.arc(r.x + r.w - c, r.y + c, c, -Math.PI / 2, 0);
  ctx.lineTo(r.x + r.w, r.y + r.h);
  ctx.closePath();
}

interface SnowPoint { x: number; y: number; /** 这里的雪有多厚（逻辑像素） */ t: number }

/** 窗角上的雪有多厚（逻辑像素）。挂着冰凌的那一头，雪总要托得住它。 */
function cornerSnow(gd: GardenOverlayState, side: 0 | 1): number {
  const { depth } = gd.cover!;
  const at = (i: number) => depth[side ? depth.length - 1 - i : i] ?? 0;
  return Math.max((at(0) + at(1) + at(2)) / 30, (gd.ice?.[side] ?? 0) * 1.7) * COVER_PX * 0.92;
}

/** 雪面：每格的厚度连成一条圆滑的线，两头顺着窗口的圆角包下去。k 是画到几成高（前排矮一截，盖住植株的根）。 */
function snowTop(gd: GardenOverlayState, ledge: Rect, s: number, k: number): SnowPoint[] {
  const { cell, depth } = gd.cover!;
  const width = ledge.w / s;
  const corner = CORNER / s;
  const wrap = (side: 0 | 1): SnowPoint[] => {
    const dir = side ? 1 : -1;
    const x = side ? ledge.x + ledge.w : ledge.x;
    const h = cornerSnow(gd, side) * k;
    return WRAP.map(([deg, part]) => {
      const a = (deg * Math.PI) / 180;
      const r = corner + h * part;
      return { x: x + dir * (r * Math.sin(a) - corner) * s, y: ledge.y + (corner - r * Math.cos(a)) * s, t: h * part };
    });
  };
  const pts = wrap(0).reverse();
  depth.forEach((d, i) => {
    const off = (i + 0.5) * cell;
    if (off < corner || off > width - corner) return;
    // 雪面有一点天然的起伏
    const bump = 1 + 0.16 * Math.sin(i * 0.61) + 0.12 * (hash(i + 5) - 0.5);
    const t = (d / 10) * COVER_PX * k * bump;
    pts.push({ x: ledge.x + off * s, y: ledge.y - t * s, t });
  });
  return pts.concat(wrap(1));
}

function trace(ctx: Ctx, pts: SnowPoint[]) {
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  const end = pts[pts.length - 1];
  ctx.lineTo(end.x, end.y);
}

/** 雪的底边：沿着窗沿和两个圆角收回来。窗角没有雪的那一头不垫。 */
function traceUnder(ctx: Ctx, gd: GardenOverlayState, ledge: Rect) {
  for (const side of [1, 0] as const) {
    const dir = side ? 1 : -1;
    const x = side ? ledge.x + ledge.w : ledge.x;
    const r = cornerSnow(gd, side) > 0.5 ? CORNER_UNDER : CORNER;
    const from = side ? 0 : -Math.PI / 2, to = side ? -Math.PI / 2 : -Math.PI;
    ctx.arc(x - dir * r, ledge.y + r, r, from, to, true);
  }
}

export function drawSnow(ctx: Ctx, gd: GardenOverlayState, s: number, layer: 'back' | 'front') {
  const ledge = gd.ledge;
  if (!gd.cover || !ledge || !gd.cover.depth.some((d) => d > 0)) return;
  const pts = snowTop(gd, ledge, s, layer === 'back' ? 1 : 0.62);
  ctx.beginPath();
  trace(ctx, pts);
  traceUnder(ctx, gd, ledge);
  ctx.closePath();
  const fill = ctx.createLinearGradient(0, ledge.y - 3 * COVER_PX * s, 0, ledge.y);
  fill.addColorStop(0, '#ffffff');
  fill.addColorStop(0.45, '#f6faff');
  fill.addColorStop(1, layer === 'back' ? '#cfdff2' : '#dfeafa');
  ctx.fillStyle = fill;
  ctx.fill();
  if (layer === 'back') {
    // 一层一层：每满一层，雪里就留下一道淡淡的蓝线
    const { cell, depth } = gd.cover;
    ctx.strokeStyle = 'rgba(134,166,208,0.5)';
    ctx.lineWidth = 0.55 * s;
    ctx.beginPath();
    for (const line of [1, 2]) {
      let on = false;
      depth.forEach((d, i) => {
        const x = ledge.x + (i + 0.5) * cell * s;
        const y = ledge.y - (line + 0.12 * Math.sin(i * 0.8 + line * 2)) * COVER_PX * s * 0.96;
        const inside = (i + 0.5) * cell * s > CORNER && (i + 0.5) * cell * s < ledge.w - CORNER;
        if (inside && d / 10 > line + 0.22) {
          if (on) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
          on = true;
        } else on = false;
      });
    }
    ctx.stroke();
    // 雪面的描边：没积到雪的地方不画，免得窗沿上多出一条线
    ctx.strokeStyle = SNOW_EDGE;
    ctx.lineWidth = 0.75 * s;
    ctx.beginPath();
    let on = false;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (a.t < 0.5) { on = false; continue; }
      if (!on) ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
      on = true;
    }
    ctx.stroke();
    return;
  }
  // 雪里零星的闪光
  ctx.fillStyle = '#a9c8f0';
  for (let i = 1; i < pts.length - 1; i += 3) {
    if (hash(i + 40) < 0.55 || pts[i].t < 2) continue;
    dot(ctx, pts[i].x + (hash(i) - 0.5) * 8 * s, pts[i].y + (1 + hash(i + 9)) * s, 0.42 * s);
  }
}

/** 窗角的冰凌：从包过圆角的雪下沿垂出来，都在窗框外侧，不伸进窗口。画在雪的后面，根部由雪盖住。 */
export function drawIcicles(ctx: Ctx, gd: GardenOverlayState, s: number) {
  const ledge = gd.ledge;
  if (!gd.ice || !gd.cover || !ledge) return;
  ([0, 1] as const).forEach((side) => {
    const grown = gd.ice![side];
    if (grown < 0.05) return;
    // 雪往窗外探出多少，冰凌就挂多宽
    const reach = (CORNER / s + cornerSnow(gd, side) * 0.8) * Math.sin(Math.PI / 3) - CORNER / s;
    const room = Math.min(26, (ledge.h / s) * 0.6);
    ctx.save();
    ctx.translate(side ? ledge.x + ledge.w : ledge.x, ledge.y);
    ctx.scale(side ? s : -s, s);
    // 离窗框越远，冰凌越短
    [[1.5, 1, 1.35], [3.7, 0.56, 1.05], [5.5, 0.34, 0.8]].forEach(([x, k, w], n) => {
      if (x + w * 0.4 > reach) return;
      const top = 3.2;
      const len = top + 1.5 + room * k * grown * (0.85 + 0.3 * hash(n + side * 14 - 7));
      const ice = ctx.createLinearGradient(x - w, 0, x + w, 0);
      ice.addColorStop(0, 'rgba(196,226,250,0.95)');
      ice.addColorStop(0.45, 'rgba(255,255,255,0.98)');
      ice.addColorStop(1, 'rgba(150,196,238,0.92)');
      ctx.fillStyle = ice;
      ctx.beginPath();
      ctx.moveTo(x - w, top);
      ctx.quadraticCurveTo(x - w * 0.55, top + (len - top) * 0.6, x + 0.1, len);
      ctx.quadraticCurveTo(x + w * 0.6, top + (len - top) * 0.55, x + w, top);
      ctx.fill();
      ctx.strokeStyle = 'rgba(92,140,196,0.5)';
      ctx.lineWidth = 0.4;
      ctx.stroke();
    });
    ctx.restore();
  });
}

// ───────────────────────────── 落叶 ─────────────────────────────

const LEAVES = ['#c4502f', '#dd7a34', '#ecb244', '#b9793a', '#e2963c', '#a8432f'];
/** 枫叶外轮廓（叶柄朝下，叶尖朝上），右半边；左半边镜像 */
const MAPLE = [[0, -1.15], [0.2, -0.62], [0.5, -0.78], [0.44, -0.4], [1.02, -0.36], [0.72, -0.06], [0.84, 0.2], [0.3, 0.16], [0.07, 0.34]] as const;

function addLeaf(path: Path2D, kind: number, x: number, y: number, r: number, rot: number, flat = 1) {
  const c = Math.cos(rot), n = Math.sin(rot);
  const at = (u: number, v: number) => [x + (u * c - v * n) * r, y + (u * n + v * c) * r * flat] as const;
  if (kind === 0) {
    MAPLE.forEach(([u, v], i) => (i ? path.lineTo(...at(u, v)) : path.moveTo(...at(u, v))));
    for (let i = MAPLE.length - 1; i > 0; i--) path.lineTo(...at(-MAPLE[i][0], MAPLE[i][1]));
  } else if (kind === 1) {
    // 银杏：一把小扇子
    path.moveTo(...at(0, 0.8));
    path.quadraticCurveTo(...at(-0.5, 0.1), ...at(-1, -0.35));
    path.quadraticCurveTo(...at(-0.5, -0.95), ...at(-0.08, -0.62));
    path.lineTo(...at(0, -0.42));
    path.lineTo(...at(0.08, -0.62));
    path.quadraticCurveTo(...at(0.5, -0.95), ...at(1, -0.35));
    path.quadraticCurveTo(...at(0.5, 0.1), ...at(0, 0.8));
  } else {
    path.moveTo(...at(0, -1.15));
    path.quadraticCurveTo(...at(0.78, -0.2), ...at(0, 1));
    path.quadraticCurveTo(...at(-0.78, -0.2), ...at(0, -1.15));
  }
  path.closePath();
}

/** 落叶一层压一层：每格按厚度决定这里躺着几片，位置固定，重画时不会乱跳 */
export function drawLeafLitter(ctx: Ctx, gd: GardenOverlayState, s: number, layer: 'back' | 'front') {
  const ledge = gd.ledge;
  if (!gd.cover || !ledge) return;
  const { cell, depth } = gd.cover;
  const paths = LEAVES.map(() => new Path2D());
  depth.forEach((d, i) => {
    for (let n = 0; n < 4; n++) {
      const id = i * 5.77 + n * 71.3;
      if ((hash(id + 1.1) < 0.45) !== (layer === 'front')) continue;
      // 第 n 片要积到这么厚才出现
      if (d / 10 < n * 0.72 + 0.12 + hash(id) * 0.6) continue;
      const r = (2.5 + 1.7 * hash(id + 2.2)) * s;
      const x = clamp(ledge.x + (i + hash(id + 3.3)) * cell * s, ledge.x + r * 0.6, ledge.x + ledge.w - r * 0.6);
      // 窗角的叶子跟着圆角落低一点，不悬在外面
      const drop = cornerDrop(Math.min(x - ledge.x, ledge.x + ledge.w - x));
      const y = ledge.y + drop - (0.9 + n * 2 + 1.1 * hash(id + 4.4)) * s;
      const kind = hash(id + 5.5) < 0.34 ? 0 : hash(id + 5.5) < 0.52 ? 1 : 2;
      const tint = kind === 1 ? 2 : Math.floor(hash(id + 6.6) * LEAVES.length);
      addLeaf(paths[tint], kind, x, y, r, hash(id + 7.7) * TAU, 0.7);
    }
  });
  ctx.strokeStyle = 'rgba(96,44,18,0.34)';
  ctx.lineWidth = 0.4 * s;
  LEAVES.forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.fill(paths[i]);
    ctx.stroke(paths[i]);
  });
}

// ───────────────────────────── 秋冬的植株 ─────────────────────────────

interface Coat {
  mark: 'cap' | 'mask' | 'stripes' | 'calico' | 'vee' | 'blaze';
  color: string;
  ear: string;
  eye: string;
  scarf: string;
}
/** 每只猫堆的雪猫都像它自己：花纹、眼睛颜色和小围巾照着本尊来 */
const COATS: Record<FlowerSpecies, Coat> = {
  lily: { mark: 'cap', color: '#57536a', ear: '#4b475d', eye: '#f2b52f', scarf: '#d8453f' }, // 墨丸
  forgetMeNot: { mark: 'mask', color: '#8b6b5a', ear: '#765647', eye: '#4a9fe6', scarf: '#f08fae' }, // 奶团子
  sunflower: { mark: 'stripes', color: '#e08a35', ear: '#f0a550', eye: '#8a4a16', scarf: '#3e9660' }, // 大橘
  foxtail: { mark: 'stripes', color: '#6b4f36', ear: '#94744f', eye: '#4c9f55', scarf: '#c8402f' }, // 虎仔
  lavender: { mark: 'stripes', color: '#67728a', ear: '#9aa5b8', eye: '#35a08c', scarf: '#4a6fa5' }, // 银豆
  sakura: { mark: 'calico', color: '#ef9341', ear: '#ef9341', eye: '#b9692f', scarf: '#d64550' }, // 花卷
  dandelion: { mark: 'blaze', color: '#45424f', ear: '#45424f', eye: '#93b637', scarf: '#e3a92f' }, // 奥利奥
  hydrangea: { mark: 'vee', color: '#a8917f', ear: '#8f7a69', eye: '#5b93ee', scarf: '#b39ae6' }, // 泡芙
  strawberry: { mark: 'vee', color: '#f29e49', ear: '#ee9440', eye: '#dd9a22', scarf: '#f28bb0' }, // 布丁
};

function snowBall(ctx: Ctx, x: number, y: number, rx: number, ry = rx) {
  const g = ctx.createRadialGradient(x - rx * 0.35, y - ry * 0.45, rx * 0.15, x, y, rx * 1.15);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.6, '#f1f7ff');
  g.addColorStop(1, '#bdd2ea');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = SNOW_EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
}

const BULBS = ['#ff5f57', '#ffcf3f', '#4fc36b', '#53a8ff', '#ff8fd0'];

/** 一只雪猫：雪堆 → 两个雪球 → 长出耳朵 → 点上眼睛、围上围巾 */
function drawSnowCat(ctx: Ctx, p: PlantView, gd: GardenOverlayState) {
  const g = p.growth;
  const coat = COATS[p.species as FlowerSpecies] ?? COATS.lily;
  const base = clamp(g, 0, 1), body = smooth(clamp(g - 1, 0, 1)), face = clamp((g - 2) / 0.85, 0, 1);
  // 脚下的雪堆，长大以后成了底座
  const mw = 8 + 5.5 * base, mh = (4 + 5.5 * base) * (1 - 0.5 * body);
  ctx.fillStyle = '#eef5fd';
  ctx.beginPath();
  ctx.moveTo(-mw, 0.6);
  ctx.bezierCurveTo(-mw * 0.72, -mh * 1.15, mw * 0.66, -mh * 1.35, mw, 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = SNOW_EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  if (body <= 0.02) return;

  const br = 9.4 * body, bodyY = -br * 0.86;
  const hr = 8.1 * ramp(body, 0.35, 1);
  const headY = bodyY - br * 0.62 - hr * 0.72;
  // 尾巴：从身后绕出来的一条小雪辫
  if (face > 0.2) {
    const t = ramp(face, 0.2, 0.6);
    ctx.strokeStyle = SNOW_EDGE;
    ctx.lineWidth = 5.2 * t;
    ctx.beginPath();
    ctx.moveTo(br * 0.6, -2.4);
    ctx.quadraticCurveTo(br * 1.75, -2.2, br * 1.42, -8.5 * t);
    ctx.stroke();
    ctx.strokeStyle = '#f7fbff';
    ctx.lineWidth = 4 * t;
    ctx.stroke();
    ctx.strokeStyle = coat.ear;
    ctx.globalAlpha *= 0.85;
    ctx.beginPath();
    ctx.moveTo(br * 1.5, -7 * t);
    ctx.lineTo(br * 1.42, -8.5 * t);
    ctx.stroke();
    ctx.globalAlpha /= 0.85;
  }
  snowBall(ctx, 0, bodyY, br * 1.06, br);
  if (hr < 0.4) return;
  // 耳朵垫在脑袋后面
  if (face > 0) {
    const e = easeOutBack(clamp(face * 2.6, 0, 1));
    for (const side of [-1, 1]) {
      const color = coat.mark === 'calico' && side > 0 ? '#3b3644' : coat.ear;
      ctx.save();
      ctx.translate(side * hr * 0.66, headY - hr * 0.74);
      ctx.rotate(side * 0.3);
      ctx.scale(e * 1.12, e * 1.12);
      ctx.fillStyle = color;
      ctx.strokeStyle = 'rgba(70,80,110,0.35)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(-3.3, 1.8);
      ctx.quadraticCurveTo(-1.6, -4.6, 0, -5.4);
      ctx.quadraticCurveTo(1.6, -4.6, 3.3, 1.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f7b9c4';
      ctx.beginPath();
      ctx.moveTo(-1.5, 1.2);
      ctx.quadraticCurveTo(-0.6, -2.6, 0, -3.1);
      ctx.quadraticCurveTo(0.6, -2.6, 1.5, 1.2);
      ctx.fill();
      // 耳尖落了一点雪
      ctx.fillStyle = '#ffffff';
      dot(ctx, 0, -4.7, 1.25, 0.85);
      ctx.restore();
    }
  }
  snowBall(ctx, 0, headY, hr * 1.12, hr);
  if (face > 0.15) drawSnowFace(ctx, coat, headY, hr, ramp(face, 0.15, 0.6), p.species === 'sunflower');
  if (face > 0.55) {
    // 围巾
    const t = ramp(face, 0.55, 0.9);
    const y = headY + hr * 0.82;
    ctx.strokeStyle = coat.scarf;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-6.6 * t, y - 0.6);
    ctx.quadraticCurveTo(0, y + 2.2, 6.6 * t, y - 0.6);
    ctx.stroke();
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.moveTo(3.4, y + 0.6);
    ctx.quadraticCurveTo(4.6, y + 3, 3.9, y + 0.6 + 5 * t);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(-5.6 * t, y - 0.9);
    ctx.quadraticCurveTo(0, y + 1.4, 5.6 * t, y - 0.9);
    ctx.stroke();
    // 揣在身前的两只小爪子
    for (const side of [-1, 1]) snowBall(ctx, side * 3.3, -1.9, 2.6 * t, 1.9 * t);
  }
  if (gd.festival === 'christmas' && face > 0.8) drawFairyLights(ctx, bodyY, br, ramp(face, 0.8, 1), gd.blink ?? 0, Math.round(p.seed * 10));
}

function drawSnowFace(ctx: Ctx, coat: Coat, y: number, r: number, k: number, tangerine: boolean) {
  ctx.save();
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, y, r * 1.1, r * 0.97, 0, 0, TAU);
  ctx.clip();
  ctx.globalAlpha *= 0.86 * k;
  ctx.fillStyle = coat.color;
  ctx.strokeStyle = coat.color;
  ctx.lineWidth = 1.25;
  switch (coat.mark) {
    case 'cap':
      // 墨丸是黑猫：大半个脑袋都糊上煤灰，只露出白白的嘴套
      ctx.beginPath();
      ctx.ellipse(0, y - r * 0.32, r * 1.3, r * 0.98, 0, 0, TAU);
      ctx.fill();
      break;
    case 'mask':
      dot(ctx, 0, y + r * 0.26, r * 0.74, r * 0.62);
      break;
    case 'stripes':
      ctx.beginPath();
      for (const x of [-0.3, 0, 0.3]) {
        ctx.moveTo(x * r, y - r);
        ctx.lineTo(x * r * 0.75, y - r * (x ? 0.6 : 0.46));
      }
      for (const side of [-1, 1]) {
        ctx.moveTo(side * r * 1.15, y - r * 0.06);
        ctx.lineTo(side * r * 0.8, y + r * 0.04);
        ctx.moveTo(side * r * 1.1, y + r * 0.34);
        ctx.lineTo(side * r * 0.78, y + r * 0.34);
      }
      ctx.stroke();
      break;
    case 'calico':
      dot(ctx, -r * 0.7, y - r * 0.6, r * 0.72, r * 0.62, 0.4);
      ctx.fillStyle = '#3b3644';
      dot(ctx, r * 0.72, y - r * 0.62, r * 0.66, r * 0.6, -0.4);
      break;
    default:
      // 正八字 / 白鼻梁：中间留出一道白
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * r * (coat.mark === 'blaze' ? 0.1 : 0.05), y - r * 1.1);
        ctx.quadraticCurveTo(side * r * 0.22, y - r * 0.2, side * r * (coat.mark === 'blaze' ? 0.66 : 0.8), y + r * (coat.mark === 'blaze' ? 0.44 : 0.14));
        ctx.lineTo(side * r * 1.4, y + r * 0.3);
        ctx.lineTo(side * r * 1.3, y - r * 1.3);
        ctx.fill();
      }
  }
  ctx.restore();
  ctx.globalAlpha *= k;
  // 脑门上薄薄一层新雪
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, y - r * 0.86);
  ctx.quadraticCurveTo(0, y - r * 1.24, r * 0.5, y - r * 0.86);
  ctx.quadraticCurveTo(r * 0.2, y - r * 0.72, 0, y - r * 0.84);
  ctx.quadraticCurveTo(-r * 0.24, y - r * 0.7, -r * 0.5, y - r * 0.86);
  ctx.fill();
  for (const side of [-1, 1]) {
    ctx.fillStyle = coat.eye;
    dot(ctx, side * r * 0.42, y + r * 0.02, 1.65, 1.95);
    ctx.fillStyle = '#231d2b';
    dot(ctx, side * r * 0.42, y + r * 0.04, 1, 1.5);
    ctx.fillStyle = '#ffffff';
    dot(ctx, side * r * 0.42 - 0.45, y - r * 0.07, 0.5);
    ctx.fillStyle = 'rgba(245,150,165,0.5)';
    dot(ctx, side * r * 0.72, y + r * 0.36, 1.15, 0.75);
  }
  // 小树枝胡须
  ctx.strokeStyle = '#8a6a50';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(side * r * 0.86, y + r * 0.24);
    ctx.lineTo(side * r * 1.42, y + r * 0.1);
    ctx.moveTo(side * r * 0.86, y + r * 0.42);
    ctx.lineTo(side * r * 1.4, y + r * 0.46);
  }
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  dot(ctx, 0, y + r * 0.46, 2.5, 1.55);
  ctx.fillStyle = '#ef7f8f';
  dot(ctx, 0, y + r * 0.31, 0.95, 0.7);
  ctx.strokeStyle = '#6b4a55';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(-1.4, y + r * 0.5);
  ctx.quadraticCurveTo(-0.7, y + r * 0.64, 0, y + r * 0.48);
  ctx.quadraticCurveTo(0.7, y + r * 0.64, 1.4, y + r * 0.5);
  ctx.stroke();
  if (tangerine) {
    // 大橘那只，头顶也有一颗小橘子
    ctx.fillStyle = '#f79a2c';
    dot(ctx, 0, y - r * 1.27, 2.7, 2.35);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    dot(ctx, -0.9, y - r * 1.38, 0.8, 0.5, -0.5);
    ctx.fillStyle = '#5aa653';
    dot(ctx, 1.1, y - r * 1.55, 1.5, 0.6, -0.5);
  }
  ctx.restore();
}

function drawFairyLights(ctx: Ctx, y: number, r: number, k: number, blink: number, offset: number) {
  ctx.strokeStyle = '#3f7a55';
  ctx.lineWidth = 0.6;
  const at = (u: number, row: number) => ({ x: lerp(-r, r, u) * (row ? 1 : 0.94), y: y + r * (row ? 0.42 : -0.12) + Math.sin(u * Math.PI) * 2.4 });
  for (const row of [0, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const q = at((i / 8) * k, row);
      if (i) ctx.lineTo(q.x, q.y);
      else ctx.moveTo(q.x, q.y);
    }
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const u = (i + (row ? 0.75 : 0.45)) / 4.4;
      if (u > k) continue;
      const q = at(u, row);
      const n = i + row * 4 + offset;
      const on = n % 3 !== blink;
      const color = BULBS[n % BULBS.length];
      if (on) {
        ctx.save();
        ctx.globalAlpha *= 0.32;
        ctx.fillStyle = color;
        dot(ctx, q.x, q.y + 0.8, 2.7);
        ctx.restore();
      }
      ctx.save();
      if (!on) ctx.globalAlpha *= 0.55;
      ctx.fillStyle = color;
      dot(ctx, q.x, q.y + 0.9, 1.1, 1.35);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      dot(ctx, q.x - 0.3, q.y + 0.4, 0.35);
      ctx.restore();
    }
  }
}

function branch(ctx: Ctx, color: string, width: number, ...line: number[]) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(line[0], line[1]);
  ctx.quadraticCurveTo(line[2], line[3], line[4], line[5]);
  ctx.stroke();
}

/** 蜡梅：光秃秃的枝条，半透明的蜡黄小花贴着枝开，枝上托着雪 */
function drawWintersweet(ctx: Ctx, p: PlantView, h: number, gd: GardenOverlayState) {
  const g = p.growth, k = clamp(g / 2.6, 0, 1);
  const side = Math.sin(p.seed * 2.3) >= 0 ? 1 : -1;
  ctx.save();
  ctx.scale(side, 1);
  const wood = '#7c5b48';
  branch(ctx, wood, 2.3, 0, 0, -4, -h * 0.45, 1.5, -h * 0.72);
  branch(ctx, wood, 1.4, 1.5, -h * 0.72, 3.4, -h * 0.86, 1.4, -h);
  // 侧枝等主枝站稳了再抽
  const fork = ramp(g, 0.5, 1.5);
  const twigs = [[-1.6, -0.36, -8, -0.5, -10.5 * k, -0.72], [0.6, -0.6, 8, -0.62, 11.5 * k, -0.84], [-0.8, -0.55, -4, -0.72, -4.8 * k, -0.93]];
  if (fork > 0.05) for (const [x, y, u, v, a, b] of twigs) branch(ctx, wood, 1.15, x, y * h, lerp(x, u, fork * k), lerp(y, v, fork) * h, lerp(x, a, fork), lerp(y, b, fork) * h);
  if (g > 0.6) {
    // 枝杈上的积雪
    const a = ramp(g, 0.6, 1.4);
    branch(ctx, '#ffffff', 1.5 * a, -3, -h * 0.47, -7, -h * 0.56, -9.6 * k, -h * 0.71);
    branch(ctx, '#ffffff', 1.5 * a, 2.6, -h * 0.64, 7, -h * 0.68, 10.6 * k, -h * 0.84);
    ctx.fillStyle = '#ffffff';
    dot(ctx, -1.8, -h * 0.43, 1.9 * a, 1 * a, -0.6);
  }
  const bud = ramp(g, 0.9, 2), open = ramp(g, 2, 2.85);
  const spots = [[1.4, -1, 3.3], [-4.8, -0.94, 2.7], [11.2, -0.85, 3], [-10.3, -0.73, 3.1], [6.6, -0.67, 2.6], [-1, -0.62, 2.8], [3.2, -0.86, 2.3], [-7, -0.55, 2.2]] as const;
  spots.forEach(([x, y, r], i) => {
    const cx = x * (Math.abs(x) > 4 ? k : 1), cy = y * h;
    if (open < 0.05 || i > 6) {
      ctx.fillStyle = '#efc33d';
      dot(ctx, cx, cy, 1.3 * bud, 1.6 * bud, 0.3);
      return;
    }
    // 外圈蜡黄、内圈略深，花心一点紫红
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(i * 0.7 + p.seed);
    const size = r * (0.45 + 0.55 * open);
    for (const [n, len, tint] of [[6, 1, '#fbe07a'], [5, 0.66, '#f3bd35']] as const) {
      ctx.fillStyle = tint;
      ctx.strokeStyle = 'rgba(158,108,14,0.42)';
      ctx.lineWidth = 0.4;
      for (let j = 0; j < n; j++) {
        ctx.save();
        ctx.rotate((j / n) * TAU + (n === 5 ? 0.5 : 0));
        ctx.beginPath();
        ctx.ellipse(0, -size * len * 0.55, size * len * 0.36, size * len * 0.56, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.fillStyle = '#96412f';
    dot(ctx, 0, 0, size * 0.24);
    ctx.restore();
  });
  ctx.restore();
  if (gd.festival === 'lunarNewYear' && g > 2) {
    ctx.save();
    ctx.translate(side * 11.2 * k, -h * 0.84);
    drawLantern(ctx, 0.52 * ramp(g, 2, 2.6), -p.angle * 1.4);
    ctx.restore();
  }
}

/** 冬青：油亮的锯齿叶拢成一丛，中间一簇红果，顶上压着雪 */
function drawHolly(ctx: Ctx, p: PlantView, h: number) {
  const g = p.growth, k = clamp(g / 2.4, 0.2, 1);
  const leaves = [[-1.25, 1, 0], [1.25, 1, 0], [-0.8, 1.12, 1], [0.8, 1.12, 1], [-0.32, 1.2, 0], [0.38, 1.16, 1], [-1.75, 0.72, 1], [1.75, 0.72, 0]] as const;
  const count = Math.ceil(2 + 6 * clamp(g / 1.8, 0, 1));
  branch(ctx, '#5f4d3a', 1.7, 0, 0, 0.8, -h * 0.3, 0, -h * 0.5);
  leaves.slice(0, count).reverse().forEach(([rot, len, light]) => {
    ctx.save();
    ctx.translate(0, -h * 0.34);
    ctx.rotate(rot);
    hollyLeaf(ctx, h * 0.62 * len, light ? '#3f8a55' : '#2c6b45');
    ctx.restore();
  });
  if (g > 1.6) {
    const berry = ramp(g, 1.6, 2.7);
    for (const [x, y, r] of [[-2.4, -0.44, 2.2], [2.2, -0.4, 2.3], [0.1, -0.56, 2.4], [-4.6, -0.6, 1.8], [4.7, -0.62, 1.8], [0.4, -0.28, 1.9]] as const) {
      ctx.fillStyle = '#b81f2e';
      dot(ctx, x * k, y * h, r * berry);
      ctx.fillStyle = '#e23b45';
      dot(ctx, x * k - 0.25, y * h - 0.3, r * 0.76 * berry);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      dot(ctx, x * k - r * 0.35, y * h - r * 0.4, 0.5 * berry);
    }
  }
  if (g > 0.8) {
    const a = ramp(g, 0.8, 1.8);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = SNOW_EDGE;
    ctx.lineWidth = 0.5;
    for (const [x, y, rx, ry, rot] of [[-0.6, -0.99, 4.6, 1.9, -0.1], [-7.4, -0.74, 3, 1.3, -0.62], [7.6, -0.72, 2.9, 1.25, 0.62]] as const) {
      ctx.beginPath();
      ctx.ellipse(x * k, y * h, rx * a * k, ry * a * k, rot, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }
}

function hollyLeaf(ctx: Ctx, len: number, color: string) {
  const w = len * 0.3;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  // 两侧各三个尖刺，刺之间往里收
  const spikes = [[0.24, 0.9], [0.52, 1.15], [0.78, 0.78]] as const;
  let v = 0;
  for (const [t, a] of spikes) {
    ctx.quadraticCurveTo(w * 0.42, -len * (v + t) / 2, w * a, -len * t);
    v = t;
  }
  ctx.quadraticCurveTo(w * 0.3, -len * 0.88, 0, -len);
  ctx.quadraticCurveTo(-w * 0.3, -len * 0.88, -w * 0.78, -len * 0.78);
  v = 0.78;
  for (const [t, a] of [[0.52, 1.15], [0.24, 0.9], [0, 0]] as const) {
    ctx.quadraticCurveTo(-w * 0.42, -len * (v + t) / 2, -w * a, -len * t);
    v = t;
  }
  ctx.fill();
  ctx.strokeStyle = 'rgba(18,60,36,0.45)';
  ctx.lineWidth = 0.45;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(214,240,214,0.6)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(0, -len * 0.08);
  ctx.lineTo(0, -len * 0.86);
  ctx.stroke();
}

const VINE_GREEN = '#7a8f45';

function dryLeaf(ctx: Ctx, x: number, y: number, side: number, len: number, lift: number, color = '#86a04e') {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  ctx.rotate(-lift);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.4, -len * 0.52, len, 0);
  ctx.quadraticCurveTo(len * 0.4, len * 0.42, 0, 0);
  ctx.fill();
  ctx.strokeStyle = 'rgba(70,80,30,0.35)';
  ctx.lineWidth = 0.45;
  ctx.stroke();
  ctx.restore();
}

/** 小南瓜：贴地的藤先开一朵黄花，再结出青瓜，慢慢鼓起来、变橙 */
function drawPumpkin(ctx: Ctx, p: PlantView) {
  const g = p.growth;
  const side = Math.sin(p.seed * 1.9) >= 0 ? 1 : -1;
  ctx.save();
  ctx.scale(side, 1);
  const vine = clamp(g / 1.2, 0.35, 1);
  branch(ctx, VINE_GREEN, 1.4, -2, 0, -11 * vine, -7 * vine, -14 * vine, -0.6);
  dryLeaf(ctx, -9 * vine, -4.6 * vine, -1, 6.5 * vine, 0.7);
  dryLeaf(ctx, -5 * vine, -3.6 * vine, 1, 5.4 * vine, 1.15, '#9bb05a');
  if (g < 1) {
    // 两片圆圆的子叶举得高高的，免得被落叶埋住
    const y = -8 - 3 * g;
    branch(ctx, '#8fa552', 1.5, 0, 0, -0.8, y * 0.6, 0, y);
    dryLeaf(ctx, 0, y, -1, 6 + 2 * g, 0.5, '#9cbf5c');
    dryLeaf(ctx, 0, y, 1, 6 + 2 * g, 0.5, '#8fb350');
    ctx.restore();
    return;
  }
  const size = ramp(g, 1, 2.85), ripe = ramp(g, 1.8, 2.85);
  if (size < 0.14) {
    ctx.fillStyle = '#f6c945';
    for (let i = 0; i < 5; i++) dot(ctx, Math.cos((i / 5) * TAU) * 1.9, -4 + Math.sin((i / 5) * TAU) * 1.9, 1.6, 1.2, (i / 5) * TAU);
  }
  const r = 2.6 + 7.4 * size, cy = -r * 0.78;
  const mix = (a: readonly number[], b: readonly number[]) => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], ripe))).join(',')})`;
  const light = mix([170, 194, 92], [255, 176, 74]), mid = mix([128, 158, 66], [238, 134, 40]), deep = mix([92, 122, 48], [196, 88, 22]);
  // 五瓣瓜棱，从两边往中间叠
  for (const [x, w] of [[-0.62, 0.52], [0.62, 0.52], [-0.33, 0.56], [0.33, 0.56], [0, 0.5]] as const) {
    const lobe = ctx.createRadialGradient(x * r - r * 0.14, cy - r * 0.34, r * 0.08, x * r, cy, r * 0.95);
    lobe.addColorStop(0, light);
    lobe.addColorStop(0.55, mid);
    lobe.addColorStop(1, deep);
    ctx.fillStyle = lobe;
    ctx.beginPath();
    ctx.ellipse(x * r, cy, w * r, r * 0.8, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,52,12,0.28)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  dot(ctx, -r * 0.36, cy - r * 0.42, r * 0.17, r * 0.1, -0.5);
  branch(ctx, '#7b7a3a', 1.9, 0, cy - r * 0.7, 0.4, cy - r * 1.02, 2.4, cy - r * 1.08);
  // 瓜蒂旁的卷须和一片小叶
  if (size > 0.4) {
    dryLeaf(ctx, 0.6, cy - r * 0.74, -1, 5 * size, 0.3, '#93a84f');
    ctx.strokeStyle = VINE_GREEN;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    for (let a = 0; a < 9; a += 0.4) ctx.lineTo(3 + a * 0.62, cy - r * 0.72 + Math.sin(a * 1.5) * 1.3);
    ctx.stroke();
  }
  ctx.restore();
}

const MUM_TINTS = [['#f7c53b', '#d98f1d'], ['#fff6e2', '#e8c85a'], ['#c48ad8', '#8f54ad'], ['#ef8a4a', '#bb5324'], ['#f2a3b9', '#cc6484']] as const;

/** 小菊花：一丛三朵，细长的花瓣里外两圈 */
function drawMum(ctx: Ctx, p: PlantView, h: number) {
  const g = p.growth;
  const [petal, deep] = MUM_TINTS[Math.floor(p.seed * 7) % MUM_TINTS.length];
  const bud = ramp(g, 1, 2), open = ramp(g, 1.9, 2.85), spread = clamp(g / 2, 0.2, 1);
  const heads = [[0, -h, 5.6], [-7.2 * spread, -h * 0.72, 4.5], [7 * spread, -h * 0.62, 4.2]] as const;
  for (const [x, y] of heads) branch(ctx, '#6f8a4a', 1.35, x * 0.12, 0, x * 0.35, y * 0.6, x, y);
  dryLeaf(ctx, 0, -h * 0.2, -1, 6.6 * spread, 0.55);
  dryLeaf(ctx, 0.4, -h * 0.3, 1, 6 * spread, 0.6, '#739350');
  dryLeaf(ctx, 0, -h * 0.46, -1, 4.4 * spread, 0.8, '#94ab5a');
  if (g < 1) {
    dryLeaf(ctx, 0, -h, -1, 4.4, 0.8, '#8fb45a');
    dryLeaf(ctx, 0, -h, 1, 4.4, 0.8, '#8fb45a');
    return;
  }
  heads.forEach(([x, y, r], i) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(x * 0.03 + i);
    if (open < 0.06) {
      ctx.fillStyle = '#7f9a4c';
      dot(ctx, 0, 0, 2.3 * bud, 2.1 * bud);
      ctx.fillStyle = petal;
      dot(ctx, 0, -0.6, 1.3 * bud);
      ctx.restore();
      return;
    }
    for (const [n, len, tint] of [[15, 1, deep], [13, 0.82, petal], [9, 0.5, petal]] as const) {
      ctx.fillStyle = tint;
      ctx.strokeStyle = 'rgba(110,60,20,0.2)';
      ctx.lineWidth = 0.35;
      for (let j = 0; j < n; j++) {
        ctx.save();
        ctx.rotate(((j + len) / n) * TAU);
        const l = r * len * (0.4 + 0.6 * open);
        ctx.beginPath();
        ctx.ellipse(0, -l * 0.6, l * 0.15, l * 0.44, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.fillStyle = deep;
    dot(ctx, 0, 0, r * 0.22 * open);
    ctx.restore();
  });
}

/** 枫树苗：先是两片嫩叶，越长越高、越长越红 */
function drawMaple(ctx: Ctx, p: PlantView, h: number) {
  const g = p.growth;
  const side = Math.cos(p.seed * 2.9) >= 0 ? 1 : -1;
  ctx.save();
  ctx.scale(side, 1);
  const bark = '#8b5f48';
  const k = clamp(g / 2.6, 0, 1);
  branch(ctx, bark, 1.2 + 1.2 * k, 0, 0, -1.8, -h * 0.5, 0.6, -h * 0.92);
  const twigs = [[-0.8, -0.42, -9.5, -0.66], [0, -0.54, 10, -0.76], [0, -0.68, -6.6, -0.92], [0.4, -0.78, 5.8, -1]] as const;
  if (g > 0.7) {
    const t = ramp(g, 0.7, 1.7);
    for (const [x, y, u, v] of twigs) branch(ctx, bark, 0.95, x, y * h, lerp(x, u, 0.6) * t, lerp(y, v, 0.4) * h, lerp(x, u, t), lerp(y, v, t) * h);
  }
  // 叶子从青黄一路红上去
  const early = ['#a9b84a', '#c2bd4c', '#d8b444'], late = ['#cf4327', '#e2632f', '#ef9238', '#b8342c'];
  const spots = g < 0.7
    ? [[-3.2, -0.92, 3.6, -0.8], [3.6, -0.96, 3.6, 0.8]] as const
    : [[0.6, -1, 5.2, 0.1], [-9.6, -0.68, 4.9, -0.7], [10, -0.78, 5, 0.6], [-6.8, -0.94, 4.6, -0.35], [6, -1.02, 4.5, 0.45], [-4.4, -0.56, 4, -1], [5.4, -0.62, 4.1, 1], [-1.4, -0.8, 4.4, -0.2], [-12.4, -0.56, 3.5, -1.4], [12.6, -0.66, 3.6, 1.2]] as const;
  const shown = g < 0.7 ? 2 : Math.ceil(2 + 8 * ramp(g, 0.7, 2.5));
  ctx.strokeStyle = 'rgba(100,30,14,0.4)';
  ctx.lineWidth = 0.45;
  for (let i = shown - 1; i >= 0; i--) {
    const spot = spots[i];
    if (!spot) continue;
    const [x, y, r, rot] = spot;
    const red = g > 1.3 + hash(i + p.seed) * 1.3;
    ctx.fillStyle = red ? late[(i + Math.floor(p.seed * 3)) % late.length] : early[i % early.length];
    const path = new Path2D();
    addLeaf(path, 0, x * (g < 0.7 ? 1 : ramp(g, 0.5, 1.7)), y * h, r * (0.6 + 0.4 * k), rot + (hash(i + p.seed * 3) - 0.5) * 0.7);
    ctx.fill(path);
    ctx.stroke(path);
  }
  ctx.restore();
}

/** 一株秋冬植物；调用前坐标已移到根部并按大小缩放好 */
export function drawSeasonPlant(ctx: Ctx, p: PlantView, gd: GardenOverlayState) {
  const look = p.look as Look;
  const h = lookHeight(look, p.growth);
  if (look === 'snowcat') drawSnowCat(ctx, p, gd);
  else if (look === 'wintersweet') drawWintersweet(ctx, p, h, gd);
  else if (look === 'holly') drawHolly(ctx, p, h);
  else if (look === 'pumpkin') drawPumpkin(ctx, p);
  else if (look === 'mum') drawMum(ctx, p, h);
  else drawMaple(ctx, p, h);
}

// ───────────────────────────── 节日 ─────────────────────────────

/** 一只红灯笼，挂绳的顶端在 (0,0) */
function drawLantern(ctx: Ctx, k: number, swing: number) {
  if (k <= 0.02) return;
  ctx.save();
  ctx.rotate(clamp(swing, -0.7, 0.7));
  ctx.scale(k, k);
  ctx.strokeStyle = '#a8322a';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 6);
  ctx.stroke();
  const glow = ctx.createRadialGradient(0, 13, 2, 0, 13, 15);
  glow.addColorStop(0, 'rgba(255,196,96,0.4)');
  glow.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = glow;
  dot(ctx, 0, 13, 15);
  const body = ctx.createRadialGradient(-2, 11, 1, 0, 13, 8.6);
  body.addColorStop(0, '#ff8a5c');
  body.addColorStop(0.5, '#e8402f');
  body.addColorStop(1, '#b9241f');
  ctx.fillStyle = body;
  dot(ctx, 0, 13, 7.8, 6.6);
  ctx.strokeStyle = 'rgba(255,205,120,0.65)';
  ctx.lineWidth = 0.6;
  for (const rx of [2.4, 5.4]) {
    ctx.beginPath();
    ctx.ellipse(0, 13, rx, 6.5, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = '#f0b63e';
  ctx.fillRect(-3.4, 5.4, 6.8, 1.9);
  ctx.fillRect(-3.4, 18.8, 6.8, 1.9);
  ctx.lineWidth = 0.7;
  ctx.strokeStyle = '#e25040';
  ctx.beginPath();
  for (const x of [-1.6, 0, 1.6]) {
    ctx.moveTo(x, 20.7);
    ctx.lineTo(x * 1.25, 26.5);
  }
  ctx.stroke();
  ctx.restore();
}

/** 过年时，两边窗角外侧各挂一只小灯笼 */
export function drawCornerLanterns(ctx: Ctx, gd: GardenOverlayState, s: number) {
  const ledge = gd.ledge;
  if (gd.festival !== 'lunarNewYear' || !ledge) return;
  const swing = gd.vines?.[0]?.angle ?? 0;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side < 0 ? ledge.x : ledge.x + ledge.w, ledge.y);
    ctx.scale(s, s);
    branch(ctx, '#7c5b48', 1.5, side * -6, -1, side * 5, -3.4, side * 13, -1.2);
    ctx.translate(side * 12.4, -1.2);
    drawLantern(ctx, 0.82, swing);
    ctx.restore();
  }
}

// ───────────────────────────── 访客 ─────────────────────────────

type Visitor = NonNullable<GardenOverlayState['butterfly']>;

/** 小山雀：黑帽子、白脸颊、鹅黄肚皮上一道黑领带 */
export function drawTit(ctx: Ctx, b: Visitor, s: number) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.scale(s * b.dir, s);
  const air = !b.perched;
  const bow = (b.peck ?? 0) * 0.62;
  if (!air) {
    ctx.strokeStyle = '#4d4a55';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (const x of [-1, 1.2]) {
      ctx.moveTo(x, -3);
      ctx.lineTo(x + 0.3, 0);
      ctx.lineTo(x + 1.6, 0.2);
    }
    ctx.stroke();
  }
  ctx.translate(0, air ? -6 : -3);
  ctx.rotate(bow - (air ? 0.12 : 0));
  // 尾羽
  ctx.fillStyle = '#4e6076';
  ctx.beginPath();
  ctx.moveTo(-4, -3.6);
  ctx.lineTo(-12.4, -2.6);
  ctx.lineTo(-12, -0.8);
  ctx.lineTo(-3.6, -1);
  ctx.closePath();
  ctx.fill();
  const flap = air ? lerp(-1, 1, b.flap) : 0;
  const wing = (front: boolean) => {
    ctx.save();
    ctx.translate(-0.6, -4.8);
    ctx.fillStyle = front ? '#6f8399' : '#5a6d83';
    ctx.strokeStyle = 'rgba(40,48,62,0.45)';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    if (air) {
      ctx.moveTo(-3, 0.6);
      ctx.quadraticCurveTo(-7, -7 * flap - 1, -5.5, -11 * flap);
      ctx.quadraticCurveTo(1.5, -8 * flap, 3, 0.4);
    } else {
      ctx.moveTo(2.4, 0);
      ctx.quadraticCurveTo(-2, -1.6, -8, 2.4);
      ctx.quadraticCurveTo(-2.4, 4, 2.4, 0);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (!air) {
      ctx.strokeStyle = '#eef3f8';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0.4, 1.3);
      ctx.lineTo(-3, 1.8);
      ctx.stroke();
    }
    ctx.restore();
  };
  if (air) wing(false);
  const belly = ctx.createLinearGradient(0, -8.6, 0, 1);
  belly.addColorStop(0, '#93a45c');
  belly.addColorStop(0.38, '#f3dc6d');
  belly.addColorStop(1, '#fbf0b4');
  ctx.fillStyle = belly;
  ctx.strokeStyle = 'rgba(80,80,50,0.45)';
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.ellipse(0, -3.6, 5.8, 4.5, -0.28, 0, TAU);
  ctx.fill();
  ctx.stroke();
  branch(ctx, '#2c2a36', 1.3, 4.3, -5, 4.4, -2.2, 2, 0);
  wing(true);
  // 脑袋
  ctx.fillStyle = '#2c2a36';
  dot(ctx, 4.6, -8.4, 4);
  ctx.fillStyle = '#ffffff';
  dot(ctx, 4.9, -7.4, 2.4, 1.7);
  ctx.fillStyle = '#12101a';
  dot(ctx, 5.7, -9.1, 0.72);
  ctx.fillStyle = '#ffffff';
  dot(ctx, 5.95, -9.35, 0.28);
  ctx.fillStyle = '#3d3b46';
  ctx.beginPath();
  ctx.moveTo(8, -8.9);
  ctx.lineTo(10.6, -7.9);
  ctx.lineTo(8, -7.3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** 红蜻蜓：停下时翅膀平摊，飞的时候抖成一片 */
export function drawDragonfly(ctx: Ctx, b: Visitor, s: number) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.scale(s * b.dir, s);
  ctx.rotate(b.perched ? -0.22 : -0.08);
  const beat = b.perched ? 1 : 0.35 + 0.65 * b.flap;
  ctx.strokeStyle = 'rgba(90,120,150,0.6)';
  ctx.lineWidth = 0.45;
  for (const [x, len, rot] of [[0.6, 11, -1.15], [-1.4, 10, -1.75], [0.6, 9.5, 0.95], [-1.4, 8.8, 1.6]] as const) {
    ctx.save();
    ctx.translate(x, -0.8);
    ctx.rotate(rot);
    ctx.scale(1, beat);
    const wing = ctx.createLinearGradient(0, 0, len, 0);
    wing.addColorStop(0, 'rgba(255,214,150,0.75)');
    wing.addColorStop(0.35, 'rgba(226,242,255,0.72)');
    wing.addColorStop(1, 'rgba(200,226,248,0.6)');
    ctx.fillStyle = wing;
    ctx.beginPath();
    ctx.ellipse(len * 0.52, 0, len * 0.52, 1.7, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(120,40,30,0.75)';
    ctx.fillRect(len * 0.86, -1, 1.4, 0.8);
    ctx.restore();
  }
  branch(ctx, '#c93a2b', 1.7, 0, 0, -6, 0.6, -13, -0.6);
  ctx.strokeStyle = 'rgba(110,20,14,0.5)';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  for (let x = -11; x < -2; x += 2) {
    ctx.moveTo(x, -0.9);
    ctx.lineTo(x, 1);
  }
  ctx.stroke();
  ctx.fillStyle = '#b5342a';
  dot(ctx, 0.4, -0.2, 3, 2);
  ctx.fillStyle = '#7e2a2a';
  dot(ctx, 3.8, -0.4, 1.9, 1.7);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  dot(ctx, 4.3, -1, 0.5);
  ctx.restore();
}

export function drawFireflies(ctx: Ctx, gd: GardenOverlayState, s: number) {
  for (const f of gd.fireflies ?? []) {
    if (f.glow < 0.02) continue;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(s, s);
    ctx.globalAlpha *= clamp(f.glow, 0, 1);
    const halo = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 9);
    halo.addColorStop(0, 'rgba(240,255,140,0.95)');
    halo.addColorStop(0.28, 'rgba(206,246,92,0.5)');
    halo.addColorStop(1, 'rgba(190,240,80,0)');
    ctx.fillStyle = halo;
    dot(ctx, 0, 0, 9);
    ctx.fillStyle = '#fdffdc';
    dot(ctx, 0, 0, 1.3);
    ctx.restore();
  }
}

// ───────────────────────────── 飘落物和天气 ─────────────────────────────

/** 雪花、雪块、落叶、断掉的冰凌。坐标已移到粒子中心。返回是否由这里画掉了。 */
export function drawSeasonParticle(ctx: Ctx, kind: string, r: number, color: string): boolean {
  if (kind === 'flake') {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(112,148,196,0.6)';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.stroke();
    return true;
  }
  if (kind === 'clump') {
    snowBall(ctx, 0, 0, r, r * 0.72);
    ctx.fillStyle = '#f7fbff';
    dot(ctx, r * 0.5, -r * 0.3, r * 0.5, r * 0.42);
    return true;
  }
  if (kind === 'leaf') {
    const path = new Path2D();
    addLeaf(path, r > 3.6 ? 0 : r > 3.2 ? 1 : 2, 0, 0, r, 0);
    ctx.fillStyle = color;
    ctx.fill(path);
    ctx.strokeStyle = 'rgba(96,44,18,0.4)';
    ctx.lineWidth = 0.4;
    ctx.stroke(path);
    return true;
  }
  if (kind === 'ice') {
    ctx.fillStyle = 'rgba(214,238,255,0.95)';
    ctx.strokeStyle = 'rgba(92,140,196,0.55)';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(-1.4, -r / 2);
    ctx.lineTo(1.4, -r / 2);
    ctx.lineTo(0, r / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    return true;
  }
  return false;
}

/** 一阵秋风：几道卷起来的风线 */
export function drawGust(ctx: Ctx, c: NonNullable<GardenOverlayState['cloud']>, s: number, time: number) {
  const a = clamp(c.scale, 0, 1);
  if (a <= 0.02) return;
  ctx.save();
  ctx.translate(c.x, c.y + 34 * s);
  ctx.scale(s, s);
  ctx.globalAlpha *= a;
  ctx.lineWidth = 1.5;
  for (const [y, len, off] of [[-22, 34, 0], [-6, 46, 1.4], [12, 38, 2.6], [30, 30, 0.7]] as const) {
    const x = Math.sin(time * 5 + off) * 7 - len / 2;
    for (const [color, width] of [['rgba(122,140,158,0.45)', 2.4], ['rgba(255,255,255,0.95)', 1.3]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + len * 0.5, y + 3.4, x + len * 0.84, y);
      ctx.bezierCurveTo(x + len * 1.06, y - 3, x + len * 0.96, y - 8.6, x + len * 0.8, y - 6.4);
      ctx.quadraticCurveTo(x + len * 0.72, y - 4.4, x + len * 0.84, y - 3.4);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** 雷阵雨过后窗沿上的小水洼：只在草丛之间，薄薄一片，映着天光 */
export function drawPuddles(ctx: Ctx, gd: GardenOverlayState, s: number) {
  const ledge = gd.ledge;
  if (!gd.wet || !ledge) return;
  const n = Math.floor(ledge.w / (92 * s));
  for (let i = 0; i <= n; i++) {
    const x = ledge.x + (i + 0.25 + 0.5 * hash(i + 3)) * 92 * s;
    const rx = (9 + 8 * hash(i + 8)) * s * (0.35 + 0.65 * gd.wet);
    if (x - rx < ledge.x + 4 * s || x + rx > ledge.x + ledge.w - 4 * s) continue;
    const water = ctx.createLinearGradient(0, ledge.y - 2.6 * s, 0, ledge.y);
    water.addColorStop(0, '#d6f0ff');
    water.addColorStop(1, '#6fb4e6');
    ctx.fillStyle = water;
    ctx.beginPath();
    ctx.ellipse(x, ledge.y, rx, 2.5 * s * (0.5 + 0.5 * gd.wet), 0, Math.PI, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 0.6 * s;
    ctx.beginPath();
    ctx.ellipse(x - rx * 0.15, ledge.y - 0.5 * s, rx * 0.5, 1.1 * s, 0, Math.PI * 1.1, Math.PI * 1.7);
    ctx.stroke();
  }
}
