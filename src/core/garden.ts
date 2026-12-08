import type { Vec2 } from '../pets/types';
import type { GardenCloudState, GardenOverlayState, WinInfo } from '../platform/types';
import { clamp, damp, rand } from './math';
import type { World } from './world';

/**
 * 窗沿小花圃
 * ------------------------------------------------------------
 * 猫在窗口上沿种下的花草。种在哪扇窗就长在哪扇窗的上沿，那扇窗在前台、或者猫站在上面时才显示；
 * 窗口句柄每次启动都会变，所以存档只记植株，花圃会在猫下一次跳上窗口时"搬"过去。
 *
 * 每株花草只有一个角度弹簧：猫走过时被拨弯、拖动窗口时随加速度后仰、光标扫过时点头飘花瓣，
 * 停下后自己晃稳。没有任何东西在动时不需要逐帧重画。
 */

export type FlowerSpecies =
  | 'sakura' | 'sunflower' | 'lily' | 'forgetMeNot' | 'hydrangea' | 'foxtail' | 'lavender' | 'dandelion' | 'strawberry';

/** 九只猫各自种出的花 */
export const PET_FLOWER: Record<string, FlowerSpecies> = {
  calico: 'sakura',
  orange: 'sunflower',
  sumi: 'lily',
  siamese: 'forgetMeNot',
  ragdoll: 'hydrangea',
  lihua: 'foxtail',
  shorthair: 'lavender',
  tuxedo: 'dandelion',
  orangeWhite: 'strawberry',
};

export const FLOWER_META: Record<FlowerSpecies, { name: string; height: number; petal: string; center: string }> = {
  sakura: { name: '小樱花', height: 34, petal: '#ffc4d6', center: '#f0849f' },
  sunflower: { name: '向日葵', height: 42, petal: '#ffcd3c', center: '#7a4a22' },
  lily: { name: '夜光铃兰', height: 30, petal: '#f4fbff', center: '#c9f0d8' },
  forgetMeNot: { name: '勿忘我', height: 28, petal: '#7fb4f2', center: '#ffe37a' },
  hydrangea: { name: '小绣球', height: 32, petal: '#c7b8f5', center: '#f3e9ff' },
  foxtail: { name: '猫薄荷和狗尾巴草', height: 38, petal: '#c9b8e8', center: '#d8c98a' },
  lavender: { name: '薰衣草', height: 36, petal: '#a58ad8', center: '#7d63b8' },
  dandelion: { name: '蒲公英', height: 34, petal: '#ffd54a', center: '#f5b72a' },
  strawberry: { name: '草莓', height: 26, petal: '#ffffff', center: '#ffd75e' },
};

/** 生长值 0~3：0 双叶嫩芽，1 抽茎长叶，2 含苞，≥ BLOOM 盛开 */
export const BLOOM = 2.85;
/** 植株之间、离窗口两角至少留出的空隙（逻辑像素） */
const SPACING = 38;
const EDGE = 30;
const MAX_PLANTS = 14;
/** 蒲公英被吹散后多久重新长出绒球（毫秒） */
const DANDELION_REGROW = 4 * 60_000;

export interface PlantSave {
  id: number;
  species: FlowerSpecies;
  /** 在窗口宽度上的位置 0~1 */
  u: number;
  growth: number;
  /** 蒲公英绒毛被吹散的时刻 */
  puffedAt?: number;
}

export interface GardenSave {
  plants: PlantSave[];
  nextId: number;
  wateredAt?: number;
}

interface Plant extends PlantSave {
  angle: number;
  vel: number;
  rest: number;
  /** 0~1 破土弹出的动画进度 */
  pop: number;
  /** 画出来的生长值：攒够一小截才往上长，打字时不用每帧重画 */
  shown: number;
  shownTarget?: number;
  bloomed: boolean;
  petalCd: number;
  seed: number;
}

interface Particle {
  kind: 'petal' | 'fluff' | 'drop' | 'splash' | 'sparkle';
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
  max: number;
  color: string;
  size: number;
  floor?: number;
}

interface Butterfly {
  x: number;
  y: number;
  phase: 'in' | 'land' | 'out';
  t: number;
  stay: number;
  target: number;
  dir: 1 | -1;
  hue: number;
  exit: Vec2;
}

export interface GardenInput {
  world: World;
  /** 猫脚底的屏幕坐标、水平速度、是否站在花圃那扇窗上、是否在睡觉 */
  cat: { x: number; speed: number; onHost: boolean; asleep: boolean };
  cursor: Vec2 | null;
  cursorVel: Vec2;
}

export interface GardenEvents {
  bloomed: FlowerSpecies[];
  dandelionBurst: boolean;
}

export class Garden {
  plants: Plant[] = [];
  /** 花圃所在窗口的句柄；null 表示还没找到窗口 */
  host: number | null = null;
  rect: WinInfo | null = null;
  alpha = 0;
  particles: Particle[] = [];
  butterfly: Butterfly | null = null;
  /** 种花/浇水演出时由大脑每帧摆好的小雨云 */
  cloud: GardenCloudState | null = null;
  seed: { x: number; y: number; vy: number; landed: boolean } | null = null;
  wateredAt = 0;
  private nextId = 1;
  private time = 0;
  private hostSeenAt = -Infinity;
  private lastX: number | null = null;
  private velX = 0;
  private accX = 0;
  private vine = { angle: 0, vel: 0 };
  private nextButterflyAt = 75;
  /** 画面有变化，需要通知特效层 */
  private dirty = true;

  restore(save?: Partial<GardenSave>) {
    if (!save || !Array.isArray(save.plants)) return;
    const species = new Set(Object.keys(FLOWER_META));
    this.plants = save.plants
      .filter((p) => p && species.has(p.species) && Number.isFinite(p.u) && Number.isFinite(p.growth))
      .slice(0, MAX_PLANTS)
      .map((p) => this.revive(p));
    this.nextId = Math.max(save.nextId ?? 1, ...this.plants.map((p) => p.id + 1));
    this.wateredAt = Number.isFinite(save.wateredAt) ? save.wateredAt! : 0;
  }

  get save(): GardenSave {
    return {
      plants: this.plants.map(({ id, species, u, growth, puffedAt }) => ({ id, species, u, growth: Math.round(growth * 1000) / 1000, puffedAt })),
      nextId: this.nextId,
      wateredAt: this.wateredAt,
    };
  }

  private revive(p: PlantSave): Plant {
    const growth = clamp(p.growth, 0, 3);
    return {
      ...p, growth, u: clamp(p.u, 0, 1), angle: 0, vel: 0, rest: 0, pop: 1, shown: growth,
      bloomed: growth >= BLOOM, petalCd: 0, seed: Math.random() * 10,
    };
  }

  get visible() {
    return this.alpha > 0.01 && !!this.rect;
  }

  get blooms() {
    return this.plants.filter((p) => p.growth >= BLOOM).length;
  }

  /** 画面上是否还有东西在动：有的话主循环要逐帧发送、保持满帧 */
  get animating(): boolean {
    if (this.particles.length || this.butterfly || this.cloud || this.seed) return true;
    if (this.alpha > 0.01 && this.alpha < 0.99) return true;
    return this.plants.some((p) => p.pop < 1 || Math.abs(p.vel) > 0.01 || Math.abs(p.angle - p.rest) > 0.004 || Math.abs(p.shown - p.growth) > 0.002)
      || Math.abs(this.vine.vel) > 0.01 || Math.abs(this.vine.angle) > 0.004;
  }

  /** 取走"有变化"的标记：静止的花圃只在变化后发一次 */
  takeDirty(): boolean {
    const d = this.dirty || this.animating;
    this.dirty = false;
    return d;
  }

  /** 把花圃搬到这扇窗口上（种花时、或者原来那扇窗很久没出现时） */
  bind(hwnd: number) {
    if (this.host !== hwnd) {
      this.host = hwnd;
      this.lastX = null;
      this.dirty = true;
    }
    this.hostSeenAt = this.time;
  }

  plantX(p: PlantSave, rect = this.rect): number {
    return rect ? rect.x + p.u * rect.w : 0;
  }

  /** 在 x 附近找一个空位，返回 0~1 的位置；窗口太窄或种满了返回 null */
  freeSlot(rect: WinInfo, nearX: number): number | null {
    if (this.plants.length >= MAX_PLANTS || rect.w < EDGE * 2 + 20) return null;
    const lo = rect.x + EDGE, hi = rect.x + rect.w - EDGE;
    const taken = this.host === null ? [] : this.plants.map((p) => rect.x + p.u * rect.w);
    let best: number | null = null;
    for (let x = lo; x <= hi; x += 6) {
      if (taken.some((t) => Math.abs(t - x) < SPACING)) continue;
      if (best === null || Math.abs(x - nearX) < Math.abs(best - nearX)) best = x;
    }
    return best === null ? null : (best - rect.x) / rect.w;
  }

  addPlant(species: FlowerSpecies, u: number, growth = 0): Plant {
    const p = this.revive({ id: this.nextId++, species, u, growth });
    p.pop = 0;
    p.shown = growth;
    p.bloomed = growth >= BLOOM;
    this.plants.push(p);
    this.seed = null;
    this.dirty = true;
    return p;
  }

  /** 生长。返回这一次刚开花的品种 */
  feed(amount: number, only?: number): FlowerSpecies[] {
    const bloomed: FlowerSpecies[] = [];
    for (const p of this.plants) {
      if (only !== undefined && p.id !== only) continue;
      p.growth = Math.min(3, p.growth + amount);
      if (!p.bloomed && p.growth >= BLOOM) {
        p.bloomed = true;
        bloomed.push(p.species);
      }
    }
    return bloomed;
  }

  /** 摘下一朵盛开的花：植株退回长叶阶段，过一阵再开 */
  pick(id: number): FlowerSpecies | null {
    const p = this.plants.find((q) => q.id === id);
    if (!p || p.growth < BLOOM) return null;
    p.growth = 1.3;
    p.shown = 1.3;
    p.bloomed = false;
    p.vel += 4;
    this.burst(p, 4, 'petal');
    this.dirty = true;
    return p.species;
  }

  /** 清扫花圃：把窗沿上的花化作花瓣雨收起 */
  clear(): boolean {
    if (!this.plants.length) return false;
    for (const p of this.plants) {
      const kind = p.species === 'dandelion' && p.growth >= BLOOM && !p.puffedAt ? 'fluff' : 'petal';
      this.burst(p, p.growth >= BLOOM ? 5 : 3, kind);
    }
    this.plants = [];
    this.wateredAt = 0;
    this.butterfly = null;
    this.dirty = true;
    return true;
  }

  headOf(p: Plant): Vec2 {
    const h = this.heightOf(p);
    return { x: this.plantX(p) + Math.sin(p.angle) * h, y: (this.rect?.y ?? 0) - Math.cos(p.angle) * h };
  }

  private heightOf(p: Plant): number {
    const g = p.shown;
    const full = FLOWER_META[p.species].height;
    return g < 1 ? 7 + g * 7 : 14 + (full - 14) * clamp((g - 1) / 1.8, 0, 1);
  }

  /** 种花时：小种子从猫嘴边掉进土里 */
  dropSeed(x: number, fromY: number) {
    if (!this.plants.length && this.host !== null) this.alpha = 1;
    this.seed = { x, y: fromY, vy: 0, landed: false };
    this.dirty = true;
  }

  /** 浇水：小雨云落下一串细雨 */
  rainDrop(cloudX: number, cloudY: number, spread = 16, count = 1) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        kind: 'drop',
        x: cloudX + rand(-spread, spread),
        y: cloudY + rand(6, 10),
        vx: rand(-10, 10),
        vy: rand(110, 165),
        rot: 0,
        vr: 0,
        life: 1.1,
        max: 1.1,
        color: '#74c6ff',
        size: rand(1.4, 2.0),
        floor: this.rect?.y,
      });
    }
    this.dirty = true;
  }

  private splash(x: number, y: number) {
    for (let i = 0; i < 2; i++) {
      this.particles.push({
        kind: 'splash',
        x,
        y: y - 1,
        vx: (i === 0 ? -1 : 1) * rand(14, 34),
        vy: -rand(28, 52),
        rot: 0,
        vr: 0,
        life: rand(0.24, 0.36),
        max: 0.36,
        color: '#9cd8ff',
        size: rand(1.1, 1.7),
      });
    }
  }

  sparkle(x: number, y: number, n = 3) {
    for (let i = 0; i < n; i++) {
      this.particles.push({ kind: 'sparkle', x: x + rand(-8, 8), y: y + rand(-6, 2), vx: rand(-12, 12), vy: rand(-40, -16), rot: 0, vr: 0, life: 0.7, max: 0.7, color: '#fff6b0', size: rand(2.2, 3.4) });
    }
  }

  private burst(p: Plant, n: number, kind: 'petal' | 'fluff') {
    const head = this.headOf(p);
    const meta = FLOWER_META[p.species];
    for (let i = 0; i < n; i++) {
      if (kind === 'fluff') {
        const a = rand(-Math.PI * 0.9, -Math.PI * 0.1);
        this.particles.push({ kind, x: head.x, y: head.y, vx: Math.cos(a) * rand(20, 55), vy: Math.sin(a) * rand(18, 45), rot: rand(0, 6), vr: rand(-1, 1), life: rand(6, 8.5), max: 8.5, color: '#ffffff', size: rand(3.2, 4.4) });
      } else {
        const color = p.species === 'strawberry' ? '#ffffff' : p.species === 'foxtail' ? '#c9b8e8' : meta.petal;
        this.particles.push({ kind, x: head.x + rand(-4, 4), y: head.y + rand(-3, 3), vx: rand(-14, 14), vy: rand(-6, 6), rot: rand(0, 6), vr: rand(-4, 4), life: rand(2.6, 3.6), max: 3.6, color, size: rand(2.4, 3.4) });
      }
    }
  }

  private resolveHost(world: World): WinInfo | null {
    if (this.host === null) return null;
    const w = world.ledge?.hwnd === this.host && world.onLedge ? world.ledge : world.fg?.hwnd === this.host ? world.fg : null;
    return w && world.perchable(w) ? w : null;
  }

  update(dt: number, input: GardenInput): GardenEvents {
    const events: GardenEvents = { bloomed: [], dandelionBurst: false };
    this.time += dt;
    const { world, cat } = input;
    if (!this.plants.length && !this.seed && !this.particles.length && !this.cloud) {
      if (this.rect || this.alpha > 0) this.dirty = true;
      this.rect = null;
      this.alpha = 0;
      return events;
    }
    // 花圃那扇窗很久没出现（多半关了，或者是上次启动的窗口），猫再站上别的窗口时就把花圃搬过去
    const found = this.resolveHost(world);
    if (found) this.hostSeenAt = this.time;
    else if (world.onLedge && world.ledge && world.perchable(world.ledge) &&
      (this.host === null || this.time - this.hostSeenAt > 600)) this.bind(world.ledge.hwnd);
    const rect = found ?? this.resolveHost(world);
    if (rect) this.rect = rect;
    const before = this.alpha;
    this.alpha = rect ? Math.min(1, this.alpha + dt / 0.35) : Math.max(0, this.alpha - dt / 0.35);
    if (before !== this.alpha) this.dirty = true;
    if (!this.rect) return events;
    const r = this.rect;

    // 窗口被拖动：用水平加速度让花草后仰
    if (rect) {
      if (this.lastX !== null && dt > 0) {
        const v = (r.x - this.lastX) / dt;
        const a = (v - this.velX) / dt;
        this.velX = damp(this.velX, v, 18, dt);
        this.accX = damp(this.accX, clamp(a, -40000, 40000), 14, dt);
      }
      this.lastX = r.x;
    }
    const windForce = clamp(-this.accX * 0.0016, -40, 40);
    const now = Date.now();
    const cursor = input.cursor;
    const cursorSpeed = Math.hypot(input.cursorVel.x, input.cursorVel.y);

    for (const p of this.plants) {
      const x = this.plantX(p);
      let force = windForce;
      // 猫路过：身子把花草往走的方向拨弯
      const dx = x - cat.x;
      if (cat.onHost && Math.abs(dx) < 26 && Math.abs(cat.speed) > 8) {
        force += Math.sign(cat.speed) * clamp(Math.abs(cat.speed) / 50, 0.6, 3.2) * 14;
        if (p.species === 'dandelion' && p.growth >= BLOOM && !p.puffedAt) {
          // 尾巴一扫，绒毛呼啦散开
          p.puffedAt = now;
          this.burst(p, 16, 'fluff');
          events.dandelionBurst = true;
          this.dirty = true;
        }
      }
      // 猫趴在花丛里睡：两边的花草往外让开，脑袋垫在叶子中间
      p.rest = cat.onHost && cat.asleep && Math.abs(dx) < 48 ? Math.sign(dx || 1) * 0.5 * (1 - Math.abs(dx) / 48) : 0;
      // 光标微风：扫过花头时点头、飘下一两片花瓣
      if (cursor && cursorSpeed > 120 && p.pop >= 1) {
        const head = this.headOf(p);
        if (Math.hypot(cursor.x - head.x, cursor.y - head.y) < 30) {
          force += clamp(input.cursorVel.x * 0.02, -16, 16);
          if (p.petalCd <= 0 && p.growth >= BLOOM) {
            p.petalCd = 1.2;
            if (p.species === 'dandelion') {
              if (!p.puffedAt) this.burst(p, 2, 'fluff');
            } else this.burst(p, Math.random() < 0.5 ? 1 : 2, 'petal');
          }
        }
      }
      p.petalCd -= dt;
      if (p.puffedAt && now - p.puffedAt > DANDELION_REGROW) {
        p.puffedAt = undefined;
        this.dirty = true;
      }
      // 一维角度弹簧：Q 弹地回正
      const acc = -70 * (p.angle - p.rest) - 5 * p.vel + force;
      p.vel += acc * dt;
      p.angle = clamp(p.angle + p.vel * dt, -0.95, 0.95);
      if (p.pop < 1) p.pop = Math.min(1, p.pop + dt / 0.6);
      // 画出来的生长值攒够一小截再长，长的过程用 0.6 秒缓过去
      if (p.growth - p.shown > 0.05 || p.growth < p.shown) p.shownTarget = p.growth;
      if (p.shownTarget !== undefined) {
        p.shown = damp(p.shown, p.shownTarget, 5, dt);
        if (Math.abs(p.shown - p.shownTarget) < 0.002) {
          p.shown = p.shownTarget;
          p.shownTarget = undefined;
        }
      }
    }
    // 窗角垂下来的小藤：同样跟着窗口晃
    const vineAcc = -40 * this.vine.angle - 3 * this.vine.vel + windForce * 0.8;
    this.vine.vel += vineAcc * dt;
    this.vine.angle = clamp(this.vine.angle + this.vine.vel * dt, -0.8, 0.8);
    if (Math.abs(this.vine.vel) < 0.002 && Math.abs(this.vine.angle) < 0.002) this.vine.angle = this.vine.vel = 0;
    for (const p of this.plants) {
      if (Math.abs(p.vel) < 0.002 && Math.abs(p.angle - p.rest) < 0.002) {
        p.vel = 0;
        p.angle = p.rest;
      }
    }

    this.updateSeed(dt);
    this.updateParticles(dt);
    this.updateButterfly(dt, cursor);
    return events;
  }

  private updateSeed(dt: number) {
    const s = this.seed;
    if (!s || !this.rect) return;
    if (!s.landed) {
      s.vy += 900 * dt;
      s.y += s.vy * dt;
      if (s.y >= this.rect.y - 1.5) {
        s.y = this.rect.y - 1.5;
        s.landed = true;
      }
    }
  }

  private updateParticles(dt: number) {
    const r = this.rect;
    for (const q of this.particles) {
      q.life -= dt;
      if (q.kind === 'petal') {
        q.vy += 34 * dt;
        q.vx += Math.sin(q.life * 3 + q.rot) * 18 * dt;
        q.vy = Math.min(q.vy, 38);
      } else if (q.kind === 'fluff') {
        // 绒毛越飘越慢，慢慢往上、左右摆
        q.vx *= Math.exp(-0.25 * dt);
        q.vy = q.vy * Math.exp(-0.6 * dt) - 6 * dt;
        q.vx += Math.sin(q.life * 1.7 + q.rot) * 10 * dt;
      } else if (q.kind === 'drop') {
        q.vy += 420 * dt;
        if (r && q.y >= r.y - 1) {
          q.life = 0;
          this.splash(q.x, r.y);
          for (const p of this.plants) {
            const px = this.plantX(p);
            if (Math.abs(px - q.x) < 22) {
              p.vel += (q.x >= px ? -1 : 1) * rand(0.9, 2.0);
            }
          }
        }
      } else if (q.kind === 'splash') {
        q.vy += 260 * dt;
      } else {
        q.vy += 30 * dt;
      }
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.rot += q.vr * dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    if (this.particles.length > 120) this.particles.splice(0, this.particles.length - 120);
  }

  /** 开满三朵以上时，偶尔飞来一只小蝴蝶停在花上 */
  private updateButterfly(dt: number, cursor: Vec2 | null) {
    const r = this.rect;
    const b = this.butterfly;
    if (!b) {
      if (!r || this.alpha < 0.9 || this.blooms < 3 || this.time < this.nextButterflyAt) return;
      this.nextButterflyAt = this.time + rand(120, 260);
      const blooms = this.plants.filter((p) => p.growth >= BLOOM);
      const target = blooms[Math.floor(Math.random() * blooms.length)];
      const from: 1 | -1 = Math.random() < 0.5 ? -1 : 1;
      const x = from < 0 ? r.x - 160 : r.x + r.w + 160;
      this.butterfly = {
        x, y: r.y - rand(110, 170), phase: 'in', t: 0, stay: rand(5, 9), target: target.id,
        dir: from < 0 ? 1 : -1, hue: Math.random(), exit: { x: from < 0 ? r.x + r.w + 220 : r.x - 220, y: r.y - 260 },
      };
      return;
    }
    b.t += dt;
    const target = this.plants.find((p) => p.id === b.target && p.growth >= BLOOM);
    if (b.phase !== 'out' && (!target || !r || this.alpha < 0.5)) {
      b.phase = 'out';
      b.t = 0;
    }
    if (b.phase === 'in' && target) {
      const head = this.headOf(target);
      const dx = head.x - b.x, dy = head.y - 4 - b.y;
      const d = Math.hypot(dx, dy);
      const step = Math.min(d, 95 * dt);
      b.x += (dx / (d || 1)) * step;
      b.y += (dy / (d || 1)) * step + Math.sin(b.t * 9) * 26 * dt;
      b.dir = dx >= 0 ? 1 : -1;
      if (d < 3) {
        b.phase = 'land';
        b.t = 0;
      }
    } else if (b.phase === 'land' && target) {
      const head = this.headOf(target);
      b.x = head.x;
      b.y = head.y - 4;
      // 光标靠太近，吓飞了
      if (b.t > b.stay || (cursor && Math.hypot(cursor.x - b.x, cursor.y - b.y) < 46)) {
        b.phase = 'out';
        b.t = 0;
        target.vel += 3;
      }
    } else {
      const dx = b.exit.x - b.x, dy = b.exit.y - b.y;
      const d = Math.hypot(dx, dy);
      b.x += (dx / (d || 1)) * 120 * dt;
      b.y += (dy / (d || 1)) * 120 * dt + Math.sin(b.t * 10) * 30 * dt;
      b.dir = dx >= 0 ? 1 : -1;
      if (d < 10 || b.t > 6) this.butterfly = null;
    }
  }

  /** 给特效层的画面（屏幕逻辑坐标） */
  get overlay(): GardenOverlayState | null {
    const r = this.rect;
    if (!r || this.alpha <= 0.01) return null;
    const now = Date.now();
    const plants = this.plants.map((p) => ({
      x: this.plantX(p), y: r.y, species: p.species, growth: p.shown, angle: p.angle, pop: p.pop,
      puffed: !!p.puffedAt && now - p.puffedAt < DANDELION_REGROW, seed: p.seed,
    }));
    // 种满两株以上，窗角垂下小绿藤；种满四株以上两侧各垂一缕（右侧保持短小，避开关闭按钮）
    const vines: NonNullable<GardenOverlayState['vines']> = [];
    if (this.plants.length >= 2) {
      const mean = this.plants.reduce((s, p) => s + p.u, 0) / this.plants.length;
      const primary: 1 | -1 = mean > 0.5 ? 1 : -1;
      const makeVine = (side: 1 | -1) => ({
        x: side > 0 ? r.x + r.w - 6 : r.x + 6,
        y: r.y + 2,
        angle: this.vine.angle,
        side,
        leaves: side > 0 ? Math.min(4, 2 + Math.floor(this.plants.length / 2)) : Math.min(7, 3 + this.plants.length),
      });
      vines.push(makeVine(primary));
      if (this.plants.length >= 4) vines.push(makeVine((primary * -1) as 1 | -1));
    }
    const vine = vines[0] ?? null;
    const b = this.butterfly;
    return {
      alpha: this.alpha,
      plants,
      particles: this.particles.map((q) => ({
        kind: q.kind, x: q.x, y: q.y, rot: q.rot, size: q.size, color: q.color,
        alpha: q.kind === 'sparkle' ? q.life / q.max : Math.min(1, q.life / 0.8),
      })),
      butterfly: b ? { x: b.x, y: b.y, flap: b.phase === 'land' ? 0.35 + 0.65 * Math.abs(Math.sin(b.t * 2.2)) : Math.abs(Math.sin(b.t * 16)), dir: b.dir, hue: b.hue } : null,
      cloud: this.cloud,
      seed: this.seed ? { x: this.seed.x, y: this.seed.y } : null,
      vine,
      vines,
    };
  }

  get butterflyPos(): Vec2 | null {
    return this.butterfly ? { x: this.butterfly.x, y: this.butterfly.y } : null;
  }

  rescale(ratio: number) {
    for (const q of this.particles) {
      q.x *= ratio;
      q.y *= ratio;
    }
    if (this.butterfly) {
      this.butterfly.x *= ratio;
      this.butterfly.y *= ratio;
      this.butterfly.exit = { x: this.butterfly.exit.x * ratio, y: this.butterfly.exit.y * ratio };
    }
    if (this.seed) {
      this.seed.x *= ratio;
      this.seed.y *= ratio;
    }
    if (this.cloud) {
      this.cloud.x *= ratio;
      this.cloud.y *= ratio;
    }
    this.lastX = null;
  }
}
