import { clamp, rand, TAU } from './math';
import { drawYarnWrap, type YarnWrap } from './yarn';

export type ParticleKind =
  | 'heart'
  | 'zzz'
  | 'note'
  | 'sparkle'
  | 'anger'
  | 'sweat'
  | 'exclaim'
  | 'question'
  | 'dust'
  | 'crumb'
  | 'pawprint'
  /** 朱红"摸喵认证"印章：AI 提交代码时啪地盖下 */
  | 'seal';

interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  size: number;
  rot: number;
  vrot: number;
  color: string;
  /** 正弦左右飘动幅度 */
  wobble: number;
  seed: number;
}

/** 叼在嘴里的小鱼干相对嘴锚点的偏移与倾角（由 renderer 与 brain 共用，确保无缝交接）。 */
export const MOUTH_FISH = { dx: 8, dy: 3, rot: 0.1 } as const;

/** 道具：比如喂的小鱼干 */
interface Prop {
  kind: 'fish';
  x: number;
  y: number;
  /** 剩余比例 1→0（被吃掉） */
  amount: number;
  appear: number;
  /** 叼在嘴里时画在猫前面，直接贴着嘴锚点而不是放在地面上 */
  inMouth?: boolean;
  dir?: 1 | -1;
  rot?: number;
}

const PARTICLE_DEFAULTS: Record<ParticleKind, Partial<Particle>> = {
  heart: { vy: -38, life: 1.6, size: 9, color: '#ff6b8b', wobble: 10 },
  zzz: { vy: -18, vx: 10, life: 2.6, size: 11, color: '#cfd8ff', wobble: 6 },
  note: { vy: -30, life: 1.6, size: 10, color: '#ffd36b', wobble: 12 },
  sparkle: { vy: -12, life: 0.9, size: 7, color: '#fff3b0', wobble: 0 },
  anger: { vy: -4, life: 1.1, size: 10, color: '#ff4b4b', wobble: 0 },
  sweat: { vy: 10, gravity: 140, life: 1.0, size: 6, color: '#8fd3ff', wobble: 0 },
  exclaim: { vy: -20, life: 0.9, size: 16, color: '#ffde59', wobble: 0 },
  question: { vy: -14, life: 1.2, size: 15, color: '#9ad7ff', wobble: 4 },
  dust: { vy: -8, life: 0.55, size: 6, color: 'rgba(200,200,210,0.7)', wobble: 0 },
  crumb: { vy: -60, gravity: 320, life: 0.7, size: 2.5, color: '#e8a24a', wobble: 0 },
  pawprint: { vy: -10, life: 1.1, size: 8, color: '#f6c94e', wobble: 0 },
  seal: { vy: 0, life: 2.4, size: 30, color: '#c84b3e', wobble: 0 },
};

/** 打字时飘出来的"按键萤火虫" */
export interface Firefly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  seed: number;
  popping: number; // >0 正在被拍散
}

export type KeyGlyphKind = 'char' | 'symbol' | 'enter' | 'back';

interface KeyGlyph {
  text: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  rot: number;
  color: string;
  wobble: number;
  seed: number;
}

const KEY_COLORS: Record<KeyGlyphKind, readonly string[]> = {
  char: ['#fffbf2', '#ffefc2', '#ffe5d4', '#e8f3ff', '#f0e6ff'],
  symbol: ['#ffd96b', '#ffabc2', '#b9e3ff'],
  enter: ['#ffe066'],
  back: ['#c4dcff'],
};

export class Fx {
  private particles: Particle[] = [];
  private props: Prop[] = [];
  private keyGlyphs: KeyGlyph[] = [];
  private keySide: 1 | -1 = 1;
  readonly fireflies: Firefly[] = [];
  /** 缠在猫身上的毛线；由大脑每帧更新位置和进度 */
  yarnWrap: YarnWrap | null = null;

  spawnFirefly(x: number, y: number) {
    this.fireflies.push({ x, y, vx: rand(-20, 20), vy: rand(-30, -10), life: rand(5, 8), seed: Math.random() * 100, popping: 0 });
  }

  /** 被拍到：散成一小簇火花 */
  popFirefly(f: Firefly) {
    if (f.popping > 0) return;
    f.popping = 0.01;
    this.burst('sparkle', f.x, f.y, 5, 40);
  }

  emit(kind: ParticleKind, x: number, y: number, over: Partial<Particle> = {}) {
    const d = PARTICLE_DEFAULTS[kind];
    const life = (over.life ?? d.life ?? 1) * rand(0.85, 1.15);
    this.particles.push({
      kind,
      x,
      y,
      // 印章是"盖"在原地的，不随机漂移。
      vx: (over.vx ?? d.vx ?? 0) + (kind === 'seal' ? 0 : rand(-8, 8)),
      vy: (over.vy ?? d.vy ?? 0) * rand(0.85, 1.15),
      gravity: over.gravity ?? d.gravity ?? 0,
      life,
      maxLife: life,
      size: (over.size ?? d.size ?? 8) * rand(0.85, 1.15),
      rot: over.rot ?? rand(-0.3, 0.3),
      vrot: over.vrot ?? 0,
      color: over.color ?? d.color ?? '#fff',
      wobble: over.wobble ?? d.wobble ?? 0,
      seed: Math.random() * 100,
    });
  }

  burst(kind: ParticleKind, x: number, y: number, n: number, spread = 30) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      this.emit(kind, x + Math.cos(a) * rand(0, spread * 0.3), y + Math.sin(a) * rand(0, spread * 0.2), {
        vx: Math.cos(a) * spread,
        vy: Math.sin(a) * spread * 0.5 + (PARTICLE_DEFAULTS[kind].vy ?? 0),
      });
    }
  }

  /** appear 为 1 时直接以原大小出现（例如刚钓上来叼住的那条）。 */
  addFish(x: number, y: number, appear = 0, opts?: { inMouth?: boolean; dir?: 1 | -1; rot?: number }) {
    this.props = [{ kind: 'fish', x, y, amount: 1, appear, ...opts }];
  }

  /** 叼在嘴里吃时每帧对齐嘴锚点与咀嚼微摆。 */
  placeFish(x: number, y: number, rot?: number) {
    const f = this.props[0];
    if (!f) return;
    f.x = x;
    f.y = y;
    if (rot !== undefined) f.rot = rot;
  }

  get hasMouthFish() {
    return !!this.props[0]?.inMouth;
  }

  /** 吃一口，返回是否吃完 */
  biteFish(amount: number): boolean {
    const f = this.props[0];
    if (!f) return true;
    f.amount -= amount;
    this.burst('crumb', f.x, f.inMouth ? f.y : f.y - 3, 3, 40);
    if (f.amount <= 0) {
      this.props = [];
      return true;
    }
    return false;
  }

  get hasProp() {
    return this.props.length > 0;
  }

  get hasKeyGlyphs(): boolean {
    return this.keyGlyphs.length > 0;
  }

  /** 有爱心、问号、灰尘或萤火虫在飘 */
  get drifting(): boolean {
    return this.particles.length > 0 || this.fireflies.length > 0;
  }

  /** 有印章正在盖下或淡出：需要满帧，否则压下来那一下会卡顿 */
  get hasSeal(): boolean {
    return this.particles.some((p) => p.kind === 'seal');
  }

  emitKeyGlyph(text: string, originX: number, originY: number, kind: KeyGlyphKind = 'char') {
    this.keySide = (this.keySide * -1) as 1 | -1;
    const side = this.keySide;
    const palette = KEY_COLORS[kind];
    const color = palette[Math.floor(Math.random() * palette.length)];
    const maxLife = rand(1.1, 1.35);
    const size = kind === 'enter' ? 15.5 : kind === 'back' ? 14 : kind === 'symbol' ? rand(14, 16.5) : rand(13.5, 16);
    this.keyGlyphs.push({
      text,
      x: clamp(originX + side * rand(22, 36), 34, 266),
      y: originY + rand(-8, 4),
      vx: side * rand(34, 52),
      vy: -rand(76, 96),
      life: maxLife,
      maxLife,
      size,
      rot: side * rand(0.04, 0.16) + rand(-0.06, 0.06),
      color,
      wobble: rand(3.5, 7),
      seed: Math.random() * 100,
    });
    if (this.keyGlyphs.length > 14) this.keyGlyphs.shift();
  }

  clear() {
    this.yarnWrap = null;
    this.particles = [];
    this.props = [];
    this.keyGlyphs = [];
    this.fireflies.length = 0;
  }

  update(dt: number) {
    for (const p of this.particles) {
      p.life -= dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-1.5 * dt);
      p.rot += p.vrot * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const g of this.keyGlyphs) {
      g.life -= dt;
      g.x += g.vx * dt;
      g.vx *= Math.exp(-2.0 * dt);
      g.y += g.vy * dt;
      g.vy = Math.min(-22, g.vy * Math.exp(-1.15 * dt));
    }
    this.keyGlyphs = this.keyGlyphs.filter((g) => g.life > 0);
    for (const f of this.fireflies) {
      f.life -= dt;
      if (f.popping > 0) f.popping += dt;
      // 慢悠悠地飘：随机游走 + 轻微上浮，被限制在猫附近
      const t = f.life + f.seed;
      f.vx += (Math.sin(t * 1.7) * 30 - f.vx * 0.8) * dt;
      f.vy += (Math.cos(t * 1.3) * 24 - 6 - f.vy * 0.8) * dt;
      f.x = Math.max(30, Math.min(270, f.x + f.vx * dt));
      f.y = Math.max(90, Math.min(270, f.y + f.vy * dt));
    }
    for (let i = this.fireflies.length - 1; i >= 0; i--) {
      if (this.fireflies[i].life <= 0 || this.fireflies[i].popping > 0.2) this.fireflies.splice(i, 1);
    }
    for (const f of this.props) f.appear = Math.min(1, f.appear + dt * 3);
  }

  /** 地上道具画在宠物身后/脚边；嘴里叼着的鱼和粒子画在宠物前面 */
  drawProps(ctx: CanvasRenderingContext2D) {
    for (const f of this.props) if (!f.inMouth) drawFish(ctx, f);
  }

  draw(ctx: CanvasRenderingContext2D, time: number) {
    if (this.yarnWrap) drawYarnWrap(ctx, this.yarnWrap, time);
    for (const f of this.props) if (f.inMouth) drawFish(ctx, f);
    for (const f of this.fireflies) {
      const a = Math.min(1, f.life / 1.2) * (f.popping > 0 ? 1 - f.popping * 5 : 1) * (0.75 + Math.sin(time * 6 + f.seed) * 0.25);
      if (a <= 0) continue;
      const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 9);
      g.addColorStop(0, `rgba(255,248,190,${a})`);
      g.addColorStop(0.35, `rgba(255,225,110,${a * 0.6})`);
      g.addColorStop(1, 'rgba(255,210,80,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 9, 0, TAU);
      ctx.fill();
    }
    for (const p of this.particles) {
      const t = 1 - p.life / p.maxLife; // 0→1
      const fadeIn = p.kind === 'seal' ? 1 : Math.min(1, t * 6);
      const fadeOut = Math.min(1, p.life / (p.maxLife * 0.35));
      const alpha = fadeIn * fadeOut;
      const pop = p.kind === 'seal'
        ? 1 + Math.max(0, 0.12 - t) * 9 // 从高处重重压下来
        : p.kind === 'exclaim' || p.kind === 'anger' ? 1 + Math.max(0, 0.4 - t) * 1.5 : 0.6 + fadeIn * 0.4;
      const x = p.x + Math.sin(time * 4 + p.seed) * p.wobble * t;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(pop, pop);
      drawParticle(ctx, p, time);
      ctx.restore();
    }
    for (const g of this.keyGlyphs) {
      const t = 1 - g.life / g.maxLife;
      const fadeIn = clamp(t / 0.12, 0, 1);
      const out = clamp((1 - t) / 0.38, 0, 1);
      const alpha = fadeIn * out * out * (3 - 2 * out);
      if (alpha <= 0.01) continue;
      let scale: number;
      if (t < 0.18) {
        const u = t / 0.18;
        scale = 0.38 + (1.15 - 0.38) * (1 - (1 - u) * (1 - u));
      } else if (t < 0.34) {
        const u = (t - 0.18) / 0.16;
        scale = 1.15 - 0.15 * u * u * (3 - 2 * u);
      } else {
        scale = 1 + 0.06 * clamp((t - 0.34) / 0.66, 0, 1);
      }
      const swayX = Math.sin(t * 5.2 + g.seed) * g.wobble * Math.min(1, t * 2.5);
      const tilt = g.rot + Math.sin(t * 4.5 + g.seed) * 0.08;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(clamp(g.x + swayX, 20, 280), g.y);
      ctx.rotate(tilt);
      ctx.scale(scale, scale);
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, g.size * 0.95);
      glow.addColorStop(0, 'rgba(255, 244, 212, 0.20)');
      glow.addColorStop(1, 'rgba(255, 244, 212, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, g.size * 0.95, 0, TAU);
      ctx.fill();
      ctx.font = `700 ${g.size}px "Segoe UI Rounded", "SF Pro Rounded", "PingFang SC", "Microsoft YaHei", ui-rounded, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(40, 30, 48, 0.78)';
      ctx.strokeText(g.text, 0, 0);
      ctx.shadowColor = 'rgba(28, 20, 38, 0.24)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = g.color;
      ctx.fillText(g.text, 0, 0);
      ctx.restore();
    }
  }
}

function drawParticle(ctx: CanvasRenderingContext2D, p: Particle, time: number) {
  const s = p.size;
  ctx.fillStyle = p.color;
  ctx.strokeStyle = p.color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (p.kind) {
    case 'heart': {
      ctx.beginPath();
      ctx.moveTo(0, s * 0.35);
      ctx.bezierCurveTo(-s * 1.1, -s * 0.35, -s * 0.45, -s * 1.05, 0, -s * 0.45);
      ctx.bezierCurveTo(s * 0.45, -s * 1.05, s * 1.1, -s * 0.35, 0, s * 0.35);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.ellipse(-s * 0.35, -s * 0.45, s * 0.16, s * 0.1, -0.6, 0, TAU);
      ctx.fill();
      break;
    }
    case 'zzz': {
      ctx.font = `bold ${s * 1.5}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(30,30,60,0.6)';
      ctx.strokeText('z', 0, 0);
      ctx.fillText('z', 0, 0);
      break;
    }
    case 'note': {
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(-s * 0.3, s * 0.4, s * 0.38, s * 0.28, -0.4, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(s * 0.05, s * 0.35);
      ctx.lineTo(s * 0.05, -s * 0.8);
      ctx.quadraticCurveTo(s * 0.5, -s * 0.5, s * 0.6, -s * 0.1);
      ctx.stroke();
      break;
    }
    case 'sparkle': {
      const r = s * (0.8 + Math.sin(time * 20 + p.seed) * 0.2);
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU;
        ctx.quadraticCurveTo(0, 0, Math.cos(a) * r, Math.sin(a) * r);
        ctx.quadraticCurveTo(0, 0, Math.cos(a + TAU / 8) * r * 0.2, Math.sin(a + TAU / 8) * r * 0.2);
      }
      ctx.fill();
      break;
    }
    case 'anger': {
      // 漫画"青筋"井字符号
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 4; i++) {
        ctx.save();
        ctx.rotate((i * TAU) / 4);
        ctx.beginPath();
        ctx.moveTo(s * 0.25, -s * 0.85);
        ctx.quadraticCurveTo(s * 0.2, -s * 0.25, s * 0.85, -s * 0.25);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case 'sweat': {
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(s * 0.8, s * 0.2, 0, s * 0.6);
      ctx.quadraticCurveTo(-s * 0.8, s * 0.2, 0, -s);
      ctx.fill();
      break;
    }
    case 'exclaim':
    case 'question': {
      ctx.font = `900 ${s * 1.4}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(20,20,30,0.75)';
      const ch = p.kind === 'exclaim' ? '!' : '?';
      ctx.strokeText(ch, 0, 0);
      ctx.fillText(ch, 0, 0);
      break;
    }
    case 'dust': {
      const t = 1 - p.life / p.maxLife;
      ctx.beginPath();
      ctx.arc(0, 0, s * (0.6 + t), 0, TAU);
      ctx.fill();
      break;
    }
    case 'crumb': {
      ctx.fillRect(-s / 2, -s / 2, s, s);
      break;
    }
    case 'pawprint': {
      // 金色爪印 + 小对勾：回车"盖章"
      ctx.beginPath();
      ctx.ellipse(0, s * 0.35, s * 0.55, s * 0.42, 0, 0, TAU);
      ctx.fill();
      for (const [dx, dy] of [[-0.62, -0.25], [-0.22, -0.62], [0.22, -0.62], [0.62, -0.25]]) {
        ctx.beginPath();
        ctx.arc(dx * s, dy * s, s * 0.2, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = '#2b2433';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-s * 0.22, s * 0.35);
      ctx.lineTo(-s * 0.04, s * 0.52);
      ctx.lineTo(s * 0.28, s * 0.16);
      ctx.stroke();
      break;
    }
    case 'seal': {
      // 与小票上的"摸喵认证"章同款：双圈、猫爪、四个字，按 s / 44 缩放。
      const k = s / 44;
      ctx.globalAlpha *= 0.88;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3 * k;
      ctx.beginPath();
      ctx.arc(0, 0, 44 * k, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 1.2 * k;
      ctx.beginPath();
      ctx.arc(0, 0, 38 * k, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 3 * k, 10.5 * k, 8 * k, 0, 0, TAU);
      ctx.fill();
      for (const [tx, ty] of [[-11.5, -7], [-4.3, -12.5], [4.3, -12.5], [11.5, -7]]) {
        ctx.beginPath();
        ctx.ellipse(tx * k, ty * k, 3.5 * k, 4.6 * k, tx * 0.03, 0, TAU);
        ctx.fill();
      }
      ctx.font = `700 ${(10.5 * k).toFixed(1)}px "Microsoft YaHei UI", "PingFang SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('摸喵认证', 0, 25 * k);
      break;
    }
  }
}

function drawFish(ctx: CanvasRenderingContext2D, f: Prop) {
  const s = f.appear * (0.55 + f.amount * 0.45);
  if (f.inMouth) drawFishShape(ctx, f.x, f.y, f.rot ?? 0, s, f.dir ?? 1);
  else drawFishShape(ctx, f.x, f.y - 6, 0, s);
}

/** 小鱼干（主窗口的道具、钓鱼和特效层里飞的那条共用）；dir=-1 时水平镜像（嘴叼鱼头时尾巴朝外）。 */
export function drawFishShape(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number, s: number, dir: 1 | -1 = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(s * dir, s);
  // 小鱼干：金黄色
  const g = ctx.createLinearGradient(0, -8, 0, 8);
  g.addColorStop(0, '#ffcf73');
  g.addColorStop(1, '#d98a2b');
  ctx.fillStyle = g;
  ctx.strokeStyle = '#8a4b14';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-16, 0);
  ctx.quadraticCurveTo(-4, -10, 10, -2);
  ctx.lineTo(18, -8);
  ctx.lineTo(16, 0);
  ctx.lineTo(18, 8);
  ctx.lineTo(10, 2);
  ctx.quadraticCurveTo(-4, 10, -16, 0);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#3a1d05';
  ctx.beginPath();
  ctx.arc(-10, -1.5, 1.6, 0, TAU);
  ctx.fill();
  ctx.restore();
}
