import type { Vec2 } from '../pets/types';
import type { GardenCloudState, GardenOverlayState, GardenParticleKind, GardenVineState, Rect, WinInfo } from '../platform/types';
import { COVER_CELL, COVER_PX, LedgeCover, type CoverPiece } from './ledge-cover';
import { clamp, damp, lerp, rand } from './math';
import { hasCover, LOOK_META, lookHeight, lookOf, lookSway, pickable, type Festival, type PlantLook, type Season } from './season';
import type { World } from './world';

/**
 * 窗沿小花圃
 * ------------------------------------------------------------
 * 猫在窗口上沿种下的花草。种在哪扇窗就长在哪扇窗的上沿，那扇窗在前台、或者猫站在上面时才显示；
 * 窗口句柄每次启动都会变，所以存档只记植株，花圃会在猫下一次跳上窗口时"搬"过去。
 *
 * 每株花草只有一个角度弹簧：猫走过时被拨弯、拖动窗口时随加速度后仰、光标扫过时点头飘花瓣，
 * 停下后自己晃稳。没有任何东西在动时不需要逐帧重画。
 *
 * 窗沿随季节换装（见 season.ts）：植株存档不变，秋冬换一副样子；秋天积落叶，冬天积雪（见 ledge-cover.ts）。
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

export function stemHeight(species: FlowerSpecies, growth: number): number {
  if (growth < 1) return 7 + growth * 7;
  return 14 + (FLOWER_META[species].height - 14) * clamp((growth - 1) / 1.8, 0, 1);
}

/** 花簇中心相对茎梢的位置，供蝴蝶停靠、摘花和花瓣粒子共用。 */
const BLOOM_OFFSETS: Partial<Record<FlowerSpecies, readonly [number, number]>> = {
  lily: [13, 4], lavender: [0, -7], foxtail: [4, -5], sakura: [0, -5], forgetMeNot: [0, -3],
};

/**
 * 生长速度（生长值 / 秒，按真实时间算；0 → BLOOM 约 2.85 才开花）：
 *   - 自然生长 natural：约 30 分钟开花
 *   - 猫在花圃那扇窗上歇着 company：约 5 分钟开花
 *   - 打字 perKey：约 700 次按键开花
 *   - 浇一次水 water：长一大截，嫩芽浇三次就能开；冷却 waterCooldown
 *   - 程序没开、桌宠藏起来或电脑睡着 away：约 6 小时开花，第二天打开一定开好了
 */
export const GROW = {
  natural: 0.0016,
  company: 0.009,
  perKey: 0.004,
  water: 1,
  waterCooldown: 3 * 60_000,
  away: BLOOM / (6 * 3600),
} as const;
/** 同一丛里的两三株靠得近些，两丛之间留出一段窗沿（逻辑像素）。 */
const PLANTING_PATTERN = [
  { gap: 108, neighbors: 0 }, { gap: 32, neighbors: 1 },
  { gap: 120, neighbors: 0 }, { gap: 30, neighbors: 1 }, { gap: 41, neighbors: 2 },
] as const;
const EDGE = 30;
const MAX_PLANTS = 14;
/** 蒲公英被吹散后多久重新长出绒球（毫秒） */
const DANDELION_REGROW = 4 * 60_000;
/**
 * 花圃何时「搬家」到猫新落脚的窗口（秒）：
 *   - GONE_REHOST：猫脚下的花圃窗确认消失（关闭 / 最小化 / 隐藏）。留一小会儿，最小化后马上还原的不搬；
 *   - STALE_REHOST：只是很久没再见到那扇窗（上次启动的窗口，或猫不在上面时被关掉了）。
 * 那扇窗只要还在前台出现过（哪怕最大化了），就说明还活着，计时清零。
 */
const GONE_REHOST = 15;
const STALE_REHOST = 600;
/** 花圃淡入 / 淡出用时（秒）：窗口没了，花草要跟着立刻收，慢了就像悬在半空 */
const FADE_IN = 0.35;
const FADE_OUT = 0.12;
/** 窗口变窄时：植株之间至少留的间距、离窗角的边距；实在挤不下时最小缩到多大，再挤就先收起长得慢的 */
const LAYOUT_GAP = 28;
const LAYOUT_EDGE = 14;
const LAYOUT_MIN_SCALE = 0.6;
/** 窗沿上的雪和落叶：猫刚坐上去就有的薄薄一层；之后陪着它约 12 分钟积满三层 */
const COVER_THIN = 0.5;
const COVER_RATE = 2.5 / (12 * 60);
/** 一株都没种时，猫走开这么久以后，窗沿上的雪自己化掉（秒） */
const BARE_STAY = 90;
/** 猫垂在窗沿下面时，身子两侧各让出这么宽；再往外一点的植株歪开身子 */
const HANG_HALF = 68;
const HANG_LEAN = 30;
/** 扫干净、甩干净以后，这么久内不再积（秒） */
const SWEPT_HOLD = 120;
const SHAKEN_HOLD = 40;
/** 雷阵雨留下的小水洼多久晒干（毫秒） */
const PUDDLE_DRY = 20 * 60_000;
const LEAF_TINTS = ['#d9573a', '#e98a34', '#efb840', '#c98a3c', '#b8482f'];

/** 窗口两次位置更新之间超过这么远，算瞬移（换屏、Win+方向键），不当成甩动 */
const TELEPORT = 260;

/** 窗口是否适合显示花圃：比猫落脚的要求宽松，窗口顶贴近屏幕上沿、窗口偏窄时花照样在 */
export function gardenable(w: WinInfo | null, monitors: readonly Rect[]): w is WinInfo {
  if (!w || w.maximized || w.w < 120 || w.h < 40) return false;
  const cx = w.x + w.w / 2;
  const m = monitors.find((q) => cx >= q.x && cx < q.x + q.w && w.y >= q.y - 1 && w.y < q.y + q.h) ??
    monitors.find((q) => cx >= q.x && cx < q.x + q.w);
  if (!m) return true;
  // 顶边留得下一排矮草、离任务栏还有点距离
  return w.y - m.y >= 24 && w.y < m.y + m.h - 40;
}

interface Slot {
  /** 植株到窗口左端的距离 */
  off: number;
  /** 植株本身的大小，乘以当前窗沿的缩放；0 表示窗口太窄先收起来 */
  scale: number;
}

/**
 * 窗口两侧的藤蔓：从窗沿两角翻过去，沿窗框**外侧**垂下来，不伸进窗口里挡内容。
 * 种一株时只在靠近花的那一侧长；两株以上两侧都长。花圃越旺藤越长，快盛开时藤上开出牵牛花。
 */
export function sideVines(r: Rect, plants: { u: number; growth: number }[], angle: number): GardenVineState[] {
  if (!plants.length) return [];
  const lush = plants.reduce((s, p) => s + clamp(p.growth / BLOOM, 0, 1), 0) / plants.length;
  const mean = plants.reduce((s, p) => s + p.u, 0) / plants.length;
  const primary: 1 | -1 = mean > 0.5 ? 1 : -1;
  const sides: (1 | -1)[] = plants.length >= 2 ? [primary, (primary * -1) as 1 | -1] : [primary];
  const base = 14 + 46 * lush + 5 * Math.min(plants.length, 8);
  const t = clamp((lush - 0.55) / 0.4, 0, 1);
  const bloom = t * t * (3 - 2 * t);
  return sides.map((side, i) => {
    const len = base * (i === 0 ? 1 : 0.78);
    return { x: side > 0 ? r.x + r.w : r.x, y: r.y, angle, side, leaves: Math.max(2, Math.round(len / 6.5)), len, bloom };
  });
}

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
  layout?: 'clumps';
  /** 窗沿上积了多厚，重启后接着积；换季作废 */
  cover?: { season: Season; level: number };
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
  lean: number;
  /** 0~1 猫垂在这里时缩进窗沿，免得挡在它脸前 */
  duck: number;
}

interface Particle {
  kind: GardenParticleKind;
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
  /** 落到窗沿上时积起来的厚度 */
  settle?: number;
  behind?: boolean;
}

interface Butterfly {
  kind: 'butterfly' | 'dragonfly' | 'tit';
  /** 不停在植株上，而是落在窗沿的这个位置（到窗口左端的距离） */
  spot?: number;
  hop?: { from: number; to: number; t: number };
  nextHop: number;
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
  cat: { x: number; speed: number; onHost: boolean; asleep: boolean; resting?: boolean; /** 整个身子垂在窗沿下面 */ hanging?: boolean };
  /** 休眠或陪学中：不下雪、不来客人，窗沿保持原样 */
  calm?: boolean;
  cursor: Vec2 | null;
  cursorVel: Vec2;
}

export interface GardenEvents {
  bloomed: string[];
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
  /** 猫脚下的花圃窗被关 / 最小化的时刻；那扇窗再出现就清掉 */
  private hostGoneAt: number | null = null;
  private wasOnHost = false;
  /** 窗口中心上一次真正挪动的位置和时刻：速度只在位置更新时算，避免 30Hz 的位置流把帧间速度算成 0/2 倍来回跳 */
  private lastMove: { cx: number; t: number } | null = null;
  private rawVelX = 0;
  private velX = 0;
  private accX = 0;
  private layoutVersion = 0;
  private layoutCache: { w: number; version: number; slots: Map<number, Slot> } | null = null;
  private vine = { angle: 0, vel: 0 };
  private nextButterflyAt = 75;
  season: Season = 'spring';
  festival: Festival | null = null;
  readonly cover = new LedgeCover();
  /** 换季前先不动，等第一次设好季节 */
  private seasonSet = false;
  private coverFloor = COVER_THIN;
  private coverHoldUntil = -Infinity;
  /** 正在铺上最初那薄薄一层 */
  private filling = false;
  private sweeping: { x: number; reach: number } | null = null;
  private shake = 0;
  private bareUntil = -Infinity;
  private lastPrint = NaN;
  /** 猫垂在窗沿下的位置（到窗口左端的距离），以及窗沿让开的程度 0~1 */
  private hangAt = 0;
  private hangGap = 0;
  private ice: [number, number] = [0, 0];
  private weather: { until: number; next: number } | null = null;
  private nextWeatherAt = 30;
  private fireflies: { x: number; y: number; cx: number; cy: number; seed: number; glow: number }[] = [];
  private firefliesUntil = 0;
  private nextFirefliesAt = 45;
  private flash = 0;
  private wet = 0;
  private blink = 0;
  private lastCloudX: number | null = null;
  /** 自检用：固定白天或黑夜；平时看电脑时间 */
  night: boolean | null = null;
  /** 宿主窗口上一次挪动 / 改变宽度的时刻 */
  private movedAt = -Infinity;
  /** 宿主窗口正在被拖动或调整大小 */
  private get hostMoving() {
    return this.alpha > 0.01 && this.time - this.movedAt < 0.3;
  }
  /** 花圃那扇窗不见了，花草正在快速淡出 */
  private leaving = false;
  /** 画面有变化，需要通知特效层 */
  private dirty = true;

  restore(save?: Partial<GardenSave>) {
    if (!save || !Array.isArray(save.plants)) return;
    const species = new Set(Object.keys(FLOWER_META));
    this.plants = save.plants
      .filter((p) => p && species.has(p.species) && Number.isFinite(p.u) && Number.isFinite(p.growth))
      .slice(0, MAX_PLANTS)
      .map((p) => this.revive(p));
    if (save.layout !== 'clumps') {
      // 旧花园里等距的花，两三株向同一处略微靠拢。只在读旧存档时调整一次。
      const row = [...this.plants].sort((a, b) => a.u - b.u);
      for (let i = 0; i < row.length;) {
        const group = row.slice(i, i + (i % 5 === 0 ? 2 : 3));
        const center = (group[0].u + group[group.length - 1].u) / 2;
        for (const p of group) p.u += clamp((center - p.u) * 0.4, -0.022, 0.022);
        i += group.length;
      }
    }
    this.nextId = Math.max(save.nextId ?? 1, ...this.plants.map((p) => p.id + 1));
    this.wateredAt = Number.isFinite(save.wateredAt) ? save.wateredAt! : 0;
    if (save.cover?.season === this.season && Number.isFinite(save.cover.level)) {
      this.coverFloor = clamp(save.cover.level, COVER_THIN, 3);
    }
    this.layoutVersion++;
    this.dirty = true;
  }

  get save(): GardenSave {
    return {
      plants: this.plants.map(({ id, species, u, growth, puffedAt }) => ({ id, species, u, growth: Math.round(growth * 1000) / 1000, puffedAt })),
      nextId: this.nextId,
      wateredAt: this.wateredAt,
      layout: 'clumps',
      cover: hasCover(this.season) && !this.cover.empty ? { season: this.season, level: Math.round(this.cover.mean * 10) / 10 } : undefined,
    };
  }

  /** 换季：窗沿上的雪或落叶收走，植株一株株「啵」地换上这一季的样子。启动后的第一次直接就位。 */
  setSeason(season: Season, festival: Festival | null) {
    if (festival !== this.festival) {
      this.festival = festival;
      this.dirty = true;
    }
    if (season === this.season && this.seasonSet) return;
    const first = !this.seasonSet;
    this.seasonSet = true;
    if (season === this.season) return;
    this.season = season;
    this.cover.clear();
    this.coverFloor = COVER_THIN;
    this.coverHoldUntil = -Infinity;
    this.ice = [0, 0];
    this.sweeping = this.weather = this.butterfly = null;
    this.fireflies = [];
    this.wet = 0;
    this.nextWeatherAt = this.time + rand(8, 20);
    this.nextButterflyAt = this.time + rand(40, 75);
    this.nextFirefliesAt = this.time + rand(20, 45);
    this.layoutVersion++;
    if (!first) {
      [...this.plants].sort((a, b) => a.u - b.u).forEach((p, i) => { p.pop = -i * 0.07; });
    }
    this.dirty = true;
  }

  lookOf(p: PlantSave): PlantLook {
    return lookOf(this.season, p.id);
  }

  /** 顶着一团白绒的蒲公英 */
  private isClock(p: Plant): boolean {
    return p.species === 'dandelion' && this.lookOf(p) === 'flower' && p.growth >= BLOOM && !p.puffedAt;
  }

  /** 这一株的名字：春夏是花的品种，秋冬是当季的样子。开花记录、耳边的小花都用它。 */
  nameOf(p: PlantSave): string {
    const look = this.lookOf(p);
    return look === 'flower' ? p.species : look;
  }

  private revive(p: PlantSave): Plant {
    const growth = clamp(p.growth, 0, 3);
    // 相邻种下的花高矮交错，同一株重新打开时仍向原来的方向生长。
    const seed = ((p.id * Math.SQRT2 + 0.36) % 1) * 10;
    return {
      ...p, growth, u: clamp(p.u, 0, 1), angle: 0, vel: 0, rest: 0, pop: 1, shown: growth,
      bloomed: growth >= BLOOM, petalCd: 0, seed, lean: Math.sin(seed * 1.7) * 0.15, duck: 0,
    };
  }

  get visible() {
    return this.alpha > 0.01 && !!this.rect;
  }

  /** 特效层要不要开着：花圃看得见，或者窗口刚没了、告别的花瓣还在往下飘 */
  get needsOverlay(): boolean {
    return this.visible || !!this.seed || !!this.cloud || this.particles.length > 0;
  }

  get blooms() {
    return this.plants.filter((p) => p.growth >= BLOOM).length;
  }

  /** 能摘下来别到耳边的 */
  canPick(p: PlantSave): boolean {
    return p.growth >= BLOOM && pickable(this.lookOf(p));
  }

  /** 画面上是否还有东西在动：有的话主循环要逐帧发送、保持满帧 */
  get animating(): boolean {
    if (this.particles.length || this.butterfly || this.cloud || this.seed) return true;
    // 花圃不在屏幕上（宿主窗口不在前台）：花草怎么晃都看不见，不必为它出帧。
    if (this.alpha <= 0.01) return false;
    if (this.alpha < 0.99) return true;
    if (this.hangGap > 0 && this.hangGap < 1) return true;
    if (this.filling || this.sweeping || this.weather || this.fireflies.length || this.flash > 0) return true;
    // 生长值每帧都在一点点涨，画面要攒够一小截才跟上（见 update）。只有真正在补长的那 0.6 秒算在动，
    // 否则只要还没长满，主循环和全屏特效层就会一直被拉满帧。
    return this.plants.some((p) => p.pop < 1 || (p.duck > 0 && p.duck < 1) || Math.abs(p.vel) > 0.01 || Math.abs(p.angle - p.rest) > 0.004 || p.shownTarget !== undefined)
      || Math.abs(this.vine.vel) > 0.01 || Math.abs(this.vine.angle) > 0.004 || this.hostMoving;
  }

  /**
   * 需要满帧的花圃动画：种子下落、雨云浇水、宿主窗口正在被拖动（花草要贴着窗沿走）、窗口没了正在收起。
   * 其余的摇摆、飘花瓣、蝴蝶都很柔和，30 帧就够了，全屏特效层能少合成一半的帧。
   */
  get brisk(): boolean {
    return !!(this.cloud || this.seed || this.sweeping) || this.hostMoving || this.leaving;
  }

  /** 取走"有变化"的标记：静止的花圃只在变化后发一次 */
  takeDirty(): boolean {
    const d = this.dirty || this.animating;
    this.dirty = false;
    return d;
  }

  /**
   * 把花圃搬到这扇窗口上（种花时、启动后第一次落脚、或者原来那扇窗没了时）。
   * 已有的花草从左到右依次「啵」地重新冒出来，而不是凭空出现。
   */
  bind(hwnd: number) {
    if (this.host !== hwnd) {
      // 换了一扇窗，雪从薄薄一层重新积；重启后第一次绑定则接着上回的厚度
      if (this.host !== null) this.coverFloor = COVER_THIN;
      this.host = hwnd;
      this.cover.clear();
      this.ice = [0, 0];
      this.sweeping = null;
      this.coverHoldUntil = -Infinity;
      this.lastMove = null;
      this.rawVelX = this.velX = this.accX = 0;
      this.hostGoneAt = null;
      this.wasOnHost = false;
      this.butterfly = null;
      [...this.plants].sort((a, b) => a.u - b.u).forEach((p, i) => {
        p.pop = Math.min(p.pop, -i * 0.07);
        p.angle = p.vel = 0;
      });
      this.dirty = true;
    }
    this.hostSeenAt = this.time;
  }

  /** 植株在这扇窗上的摆放：按原有比例排开；窗口太窄时保持顺序挤一挤、缩一缩，再不行先收起长得慢的 */
  private slots(rect: Rect): Map<number, Slot> {
    const c = this.layoutCache;
    if (c && c.w === rect.w && c.version === this.layoutVersion) return c.slots;
    const slots = new Map<number, Slot>();
    const w = rect.w;
    const lo = Math.min(LAYOUT_EDGE, w / 2), hi = Math.max(lo, w - LAYOUT_EDGE);
    const avail = hi - lo;
    const n = this.plants.length;
    const cap = n <= 1 ? n : Math.max(1, Math.floor(avail / (LAYOUT_GAP * LAYOUT_MIN_SCALE)) + 1);
    const shown = n > cap
      ? [...this.plants].sort((a, b) => b.growth - a.growth || a.id - b.id).slice(0, cap)
      : [...this.plants];
    shown.sort((a, b) => a.u - b.u || a.id - b.id);
    const m = shown.length;
    const gap = m > 1 ? Math.min(LAYOUT_GAP, avail / (m - 1)) : LAYOUT_GAP;
    const scale = clamp(gap / LAYOUT_GAP, LAYOUT_MIN_SCALE, 1);
    const xs = shown.map((p) => clamp(p.u * w, lo, hi));
    for (let i = 1; i < m; i++) xs[i] = Math.max(xs[i], xs[i - 1] + gap);
    if (m && xs[m - 1] > hi) {
      xs[m - 1] = hi;
      for (let i = m - 2; i >= 0; i--) xs[i] = Math.min(xs[i], xs[i + 1] - gap);
    }
    // 夏天的花草长得更高
    const tall = this.season === 'summer' ? 1.12 : 1;
    shown.forEach((p, i) => slots.set(p.id, { off: xs[i], scale: scale * tall * (0.75 + 0.058 * p.seed) }));
    for (const p of this.plants) if (!slots.has(p.id)) slots.set(p.id, { off: clamp(p.u * w, lo, hi), scale: 0 });
    this.layoutCache = { w, version: this.layoutVersion, slots };
    return slots;
  }

  private slotOf(p: PlantSave, rect: Rect): Slot {
    return this.slots(rect).get(p.id) ?? { off: p.u * rect.w, scale: 1 };
  }

  plantX(p: PlantSave, rect: Rect | null = this.rect): number {
    return rect ? rect.x + this.slotOf(p, rect).off : 0;
  }

  /** 这一株在这扇窗上画出来了没有（窗口太窄时长得慢的先收起来） */
  isShown(p: PlantSave, rect: Rect | null = this.rect): boolean {
    return !rect || this.slotOf(p, rect).scale > 0;
  }

  private hidden(p: Plant): boolean {
    return p.duck > 0.5 || !this.isShown(p);
  }

  /** 在 x 附近找一个空位，返回 0~1 的位置；窗口太窄或种满了返回 null */
  freeSlot(rect: WinInfo, nearX: number, visible?: [number, number]): number | null {
    if (this.plants.length >= MAX_PLANTS || rect.w < EDGE * 2 + 20) return null;
    const lo = Math.max(rect.x + EDGE, visible?.[0] ?? -Infinity);
    const hi = Math.min(rect.x + rect.w - EDGE, visible?.[1] ?? Infinity);
    if (lo > hi) return null;
    const spot = clamp(nearX, lo, hi);
    const taken = this.plants.map((p) => this.plantX(p, rect));
    const distance = (x: number, roots: number[]) => roots.reduce((min, root) => Math.min(min, Math.abs(root - x)), Infinity);
    // 猫已经走到另一段空窗沿时，就地种下新的一丛。
    if (distance(spot, taken) > 170) return (spot - rect.x) / rect.w;
    // 先种两株，然后另起一丛三株。给刚种的那丛配花时，优先保留与前一丛之间的空隙。
    const { gap, neighbors } = PLANTING_PATTERN[taken.length % PLANTING_PATTERN.length];
    const cluster = neighbors ? taken.slice(-neighbors) : taken;
    const others = neighbors ? taken.slice(0, -neighbors) : [];
    let best: number | null = null;
    let bestScore = Infinity;
    for (let x = lo; x <= hi; x += 2) {
      if (distance(x, taken) < LAYOUT_GAP) continue;
      const clusterFit = Math.abs(distance(x, cluster) - gap);
      const crowding = Math.max(0, 88 - distance(x, others));
      const walk = Math.abs(x - spot);
      const score = clusterFit + crowding + 0.18 * walk + Math.max(0, walk - 280);
      if (score < bestScore) {
        bestScore = score;
        best = x;
      }
    }
    return best === null ? null : (best - rect.x) / rect.w;
  }

  addPlant(species: FlowerSpecies, u: number, growth = 0): Plant {
    const p = this.revive({ id: this.nextId++, species, u, growth });
    p.pop = 0;
    p.shown = growth;
    p.bloomed = growth >= BLOOM;
    this.plants.push(p);
    this.layoutVersion++;
    this.seed = null;
    this.dirty = true;
    return p;
  }

  /** 生长。返回这一次刚开花的品种 */
  feed(amount: number, only?: number): string[] {
    const bloomed: string[] = [];
    for (const p of this.plants) {
      if (only !== undefined && p.id !== only) continue;
      p.growth = Math.min(3, p.growth + amount);
      if (!p.bloomed && p.growth >= BLOOM) {
        p.bloomed = true;
        bloomed.push(this.nameOf(p));
      }
    }
    return bloomed;
  }

  /** 摘下一朵盛开的花：植株退回长叶阶段，过一阵再开 */
  pick(id: number): string | null {
    const p = this.plants.find((q) => q.id === id);
    if (!p || !this.canPick(p)) return null;
    this.burst(p, 4, 'petal');
    p.growth = 1.3;
    p.shown = 1.3;
    p.bloomed = false;
    p.vel += 4;
    this.dirty = true;
    return this.nameOf(p);
  }

  /** 清扫花圃：把窗沿上的花化作花瓣雨收起 */
  clear(): boolean {
    if (!this.plants.length) return false;
    for (const p of this.plants) {
      this.burst(p, p.growth >= BLOOM ? 5 : 3, this.isClock(p) ? 'fluff' : 'petal');
    }
    this.plants = [];
    this.layoutVersion++;
    this.hostGoneAt = null;
    this.wateredAt = 0;
    this.butterfly = null;
    this.dirty = true;
    return true;
  }

  /** 猫尾巴一扫，积雪或落叶从它身边往两头滑下窗沿。窗沿上没积东西时返回 false。 */
  sweep(fromX: number): boolean {
    const r = this.rect;
    if (!r || this.alpha < 0.5 || this.sweeping || this.cover.mean < 0.12) return !!this.sweeping;
    this.sweeping = { x: clamp(fromX - r.x, 0, r.w), reach: 0 };
    this.coverFloor = COVER_THIN;
    this.dirty = true;
    return true;
  }

  headOf(p: Plant, rect = this.rect): Vec2 {
    const scale = rect ? this.slotOf(p, rect).scale : 1;
    const look = this.lookOf(p);
    if (look !== 'flower') {
      const h = lookHeight(look, p.shown) * scale;
      const angle = (p.angle + p.lean) * lookSway(look);
      return { x: this.plantX(p, rect) + Math.sin(angle) * h, y: (rect?.y ?? 0) - Math.cos(angle) * h };
    }
    const open = clamp((p.shown - 1.4) / (BLOOM - 1.4), 0, 1);
    const offset = BLOOM_OFFSETS[p.species];
    const dx = (offset?.[0] ?? 0) * open * scale;
    const h = (stemHeight(p.species, p.shown) - (offset?.[1] ?? 0) * open) * scale;
    const angle = p.angle + p.lean;
    return {
      x: this.plantX(p, rect) + Math.sin(angle) * h + Math.cos(angle) * dx,
      y: (rect?.y ?? 0) - Math.cos(angle) * h + Math.sin(angle) * dx,
    };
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

  /** 这一季的「浇水」：春雨、雷阵雨、飘雪，或者一阵裹着落叶的秋风 */
  pour(x: number, y: number, spread = 16, count = 1) {
    if (this.season === 'winter') {
      for (let i = 0; i < count; i++) this.flake(x + rand(-spread, spread), y + rand(4, 9), rand(46, 74), 0.1);
    } else if (this.season === 'autumn') {
      if (Math.random() < 0.55) this.leafFall(x + rand(-spread, spread), y + rand(-6, 40), this.windDir * rand(50, 120), 0.3);
    } else if (this.season === 'summer') this.rainDrop(x, y, spread * 1.15, count + 1);
    else this.rainDrop(x, y, spread, count);
  }

  /** 雷阵雨的一下闪光 */
  lightning() {
    this.flash = 1;
    this.dirty = true;
  }

  /** 秋风往哪边吹 */
  private windDir: 1 | -1 = 1;

  private flake(x: number, y: number, vy: number, settle: number, vx = rand(-8, 8)) {
    this.particles.push({
      kind: 'flake', x, y, vx, vy, rot: rand(0, 6), vr: rand(-0.8, 0.8), life: 7, max: 7,
      color: '#ffffff', size: rand(0.9, 2), settle, behind: true,
    });
    this.dirty = true;
  }

  private leafFall(x: number, y: number, vx: number, settle: number, vy = rand(10, 26)) {
    this.particles.push({
      kind: 'leaf', x, y, vx, vy, rot: rand(0, 6), vr: rand(-3, 3), life: 6, max: 6,
      color: LEAF_TINTS[Math.floor(Math.random() * LEAF_TINTS.length)], size: rand(2.8, 4.2), settle, behind: true,
    });
    this.dirty = true;
  }

  /** 从窗沿上掉下来的一块：雪块往后抛、落到窗口背后，落叶被风卷起来 */
  private shed(pieces: CoverPiece[], push: number, hop = 1) {
    const r = this.rect;
    if (!r) return;
    for (const { off, depth } of pieces) {
      const x = r.x + off, y = r.y - depth * COVER_PX * 0.6;
      if (this.season === 'autumn') {
        for (let i = 0; i < Math.ceil(depth); i++) {
          this.leafFall(x + rand(-9, 9), y, push * rand(0.6, 1.3) + rand(-22, 22), 0, -rand(24, 74) * hop);
        }
        continue;
      }
      this.particles.push({
        kind: 'clump', x, y, vx: push * rand(0.6, 1.2) + rand(-12, 12), vy: -rand(14, 60) * hop, rot: rand(0, 6), vr: rand(-4, 4),
        life: 1.5, max: 1.5, color: '#ffffff', size: 2.2 + depth * 1.7, behind: true,
      });
      if (Math.random() < 0.6) this.flake(x + rand(-8, 8), y - 2, -rand(6, 26), 0, push * 0.5 + rand(-26, 26));
    }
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

  private burst(p: Plant, n: number, kind: 'petal' | 'fluff', tint?: string) {
    const head = this.headOf(p);
    const look = this.lookOf(p);
    if (look !== 'flower') {
      const h = lookHeight(look, p.shown) * this.slotOf(p, this.rect ?? { x: 0, y: 0, w: 1e4, h: 1 }).scale;
      for (let i = 0; i < n; i++) {
        const x = head.x + rand(-5, 5), y = head.y + rand(0, h * 0.6);
        if (look === 'snowcat') this.flake(x, y, rand(4, 30), 0, rand(-26, 26));
        else if (look === 'maple' || look === 'pumpkin') this.leafFall(x, y, rand(-16, 16), 0);
        else this.particles.push({ kind: 'petal', x, y, vx: rand(-14, 14), vy: rand(-6, 6), rot: rand(0, 6), vr: rand(-4, 4), life: rand(2.6, 3.6), max: 3.6, color: LOOK_META[look].petal, size: rand(1.8, 2.6) });
      }
      return;
    }
    const meta = FLOWER_META[p.species];
    for (let i = 0; i < n; i++) {
      if (kind === 'fluff') {
        const a = rand(-Math.PI * 0.9, -Math.PI * 0.1);
        this.particles.push({ kind, x: head.x, y: head.y, vx: Math.cos(a) * rand(20, 55), vy: Math.sin(a) * rand(18, 45), rot: rand(0, 6), vr: rand(-1, 1), life: rand(6, 8.5), max: 8.5, color: '#ffffff', size: rand(3.2, 4.4) });
      } else {
        const color = tint ?? (p.species === 'strawberry' ? '#ffffff' : p.species === 'foxtail' ? '#c9b8e8' : meta.petal);
        this.particles.push({ kind, x: head.x + rand(-4, 4), y: head.y + rand(-3, 3), vx: rand(-14, 14), vy: rand(-6, 6), rot: rand(0, 6), vr: rand(-4, 4), life: rand(2.6, 3.6), max: 3.6, color, size: rand(2.4, 3.4) });
      }
    }
  }

  private resolveHost(world: World): WinInfo | null {
    if (this.host === null) return null;
    const w = world.ledge?.hwnd === this.host && world.onLedge ? world.ledge : world.fg?.hwnd === this.host ? world.fg : null;
    return gardenable(w, world.monitors) ? w : null;
  }

  /**
   * 猫脚下的花圃窗没了（关闭 / 最小化 / 隐藏）：花草化作一阵花瓣和落叶从原来的位置飘下去，
   * 花圃先「收起来」，稍后跟着猫搬到它新落脚的窗口上，花草一株株重新冒出来。
   */
  private hostGone() {
    if (this.hostGoneAt !== null) return;
    this.hostGoneAt = this.time;
    if (!this.rect || this.alpha < 0.05) return;
    const before = this.particles.length;
    for (const p of this.plants) {
      if (this.hidden(p) || p.pop < 0.5) continue;
      if (this.isClock(p)) this.burst(p, 4, 'fluff');
      else if (p.growth >= BLOOM) this.burst(p, 3, 'petal');
      else this.burst(p, 1, 'petal', '#8fd07a');
    }
    this.shed(this.cover.take(0, this.rect.w), 0, 0.5);
    this.ice = [0, 0];
    // 告别的花瓣一秒左右就散尽，不在空荡荡的桌面上久留
    for (const q of this.particles.slice(before)) q.life = rand(0.7, 1.1);
    this.butterfly = null;
    this.dirty = true;
  }

  update(dt: number, input: GardenInput): GardenEvents {
    const events: GardenEvents = { bloomed: [], dandelionBurst: false };
    this.time += dt;
    const { world, cat } = input;
    // 秋冬没种东西也有景：猫坐上哪扇窗，哪扇窗的上沿就积薄薄一层；它走开一阵子，雪自己化掉
    const bare = !this.plants.length;
    const seat = bare && hasCover(this.season) && world.onLedge && gardenable(world.ledge, world.monitors) ? world.ledge : null;
    if (seat) {
      if (this.host !== seat.hwnd) this.bind(seat.hwnd);
      this.bareUntil = this.time + BARE_STAY;
    }
    const melting = bare && !seat && !this.seed && !this.cloud && (this.cover.empty || this.time > this.bareUntil);
    if (melting && !this.particles.length && (this.alpha <= 0 || this.cover.empty)) {
      if (this.rect || this.alpha > 0) this.dirty = true;
      this.rect = null;
      this.alpha = 0;
      this.cover.clear();
      this.ice = [0, 0];
      this.butterfly = null;
      this.fireflies = [];
      this.weather = this.sweeping = null;
      this.filling = false;
      this.leaving = false;
      return events;
    }
    // 那扇窗还活着吗：在前台或脚下见到它（哪怕最大化了）就算
    const onHostNow = world.onLedge && world.ledge?.hwnd === this.host;
    if (this.host !== null && (world.fg?.hwnd === this.host || onHostNow)) {
      this.hostSeenAt = this.time;
      this.hostGoneAt = null;
    }
    // 猫正站在花圃窗上，窗口没了（不是被拎走、不是自己跳开）：world 会让它顺着原位置滑落
    if (this.wasOnHost && !onHostNow && world.windowSlip !== null) this.hostGone();
    this.wasOnHost = onHostNow;

    // 花圃那扇窗没了或很久没出现，猫再站上别的窗口时就把花圃搬过去
    const found = this.resolveHost(world);
    if (!found && world.onLedge && world.ledge && gardenable(world.ledge, world.monitors)) {
      const away = this.hostGoneAt !== null ? this.time - this.hostGoneAt > GONE_REHOST : this.time - this.hostSeenAt > STALE_REHOST;
      if (this.host === null || away) this.bind(world.ledge.hwnd);
    }
    // 刚启动、花圃还没有窗口（窗口句柄不存档）：直接挂到眼前这扇窗上。
    // 否则要等猫哪天跳上一扇够矮的窗才露面，窗口都开得靠上或最大化时，存着的花就一直看不见。
    if (this.host === null && this.plants.length && gardenable(world.fg, world.monitors)) this.bind(world.fg.hwnd);
    const rect = found ?? this.resolveHost(world);
    const prev = this.rect;
    // 窗口位置约 30Hz 才更新一次，移动后保持一小会儿，拖动途中不会一帧满帧一帧降帧地来回切。
    if (rect && prev && (rect.x !== prev.x || rect.y !== prev.y || rect.w !== prev.w)) {
      this.movedAt = this.time;
      this.dirty = true;
    }
    if (rect) this.rect = rect;
    else this.lastMove = null;
    const before = this.alpha;
    // 没花没草、猫也走远了：雪慢慢化掉；窗口没了则立刻收起
    const melt = melting && !this.cover.empty;
    this.alpha = rect && !melt ? Math.min(1, this.alpha + dt / FADE_IN) : Math.max(0, this.alpha - dt / (rect ? 1.6 : FADE_OUT));
    this.leaving = !rect && this.alpha > 0;
    if (before !== this.alpha) this.dirty = true;
    if (!this.rect) return events;
    const r = this.rect;

    // 窗口被拖动：用水平加速度让花草后仰。
    // 窗口位置是 30Hz（猫站在上面时 125Hz）推过来的，速度只在位置真的变了时按真实间隔算；
    // 用窗口中心，拖左边框改宽度时只算一半位移，不会被当成甩窗；一下跳太远（换屏、贴边）算瞬移。
    if (rect) {
      const cx = r.x + r.w / 2;
      const m = this.lastMove;
      if (!m) this.lastMove = { cx, t: this.time };
      else if (cx !== m.cx) {
        const span = Math.max(1 / 240, this.time - m.t);
        const jump = Math.abs(cx - m.cx);
        this.rawVelX = jump > TELEPORT || span > 0.5 ? 0 : (cx - m.cx) / span;
        if (jump > TELEPORT) this.velX = this.accX = 0;
        this.lastMove = { cx, t: this.time };
      } else if (this.time - m.t > 0.12) this.rawVelX = 0;
      if (dt > 0) {
        const prev = this.velX;
        this.velX = damp(this.velX, this.rawVelX, 14, dt);
        this.accX = damp(this.accX, clamp((this.velX - prev) / dt, -40000, 40000), 14, dt);
      }
    }
    const windForce = clamp(-this.accX * 0.0016, -40, 40);
    const now = Date.now();
    const cursor = input.cursor;
    const cursorSpeed = Math.hypot(input.cursorVel.x, input.cursorVel.y);
    // 只有看得见的花圃才和猫、光标互动，免得对着一块看不见的地方飘花瓣
    const live = !!rect && this.alpha > 0.5;
    const calm = !!input.calm;
    // 秋风的风头走到哪，哪里的花草就跟着弯
    const gust = this.season === 'autumn' && this.cloud ? this.cloud : null;
    if (gust && this.lastCloudX !== null && Math.abs(gust.x - this.lastCloudX) > 0.01) this.windDir = gust.x > this.lastCloudX ? 1 : -1;
    this.lastCloudX = this.cloud?.x ?? null;
    const hanging = cat.onHost && !!cat.hanging;
    if (hanging) this.hangAt = cat.x - r.x;
    if (this.hangGap !== (hanging ? 1 : 0)) {
      this.hangGap = clamp(this.hangGap + (hanging ? dt / 0.16 : -dt / 0.45), 0, 1);
      this.dirty = true;
    }
    this.updateCover(dt, cat, live, calm, windForce);

    for (const p of this.plants) {
      const x = this.plantX(p);
      let force = windForce;
      if (gust) force += this.windDir * 20 * gust.rain * Math.exp(-(((x - gust.x) / 55) ** 2));
      const shown = live && !this.hidden(p) && p.pop >= 1;
      // 甩窗太猛：开着的花被晃掉一两片花瓣
      if (shown && Math.abs(windForce) > 24 && p.growth >= BLOOM && p.petalCd <= 0 && Math.random() < dt * 4) {
        p.petalCd = 0.9;
        if (p.species !== 'dandelion' || this.lookOf(p) !== 'flower') this.burst(p, 1, 'petal');
        else if (!p.puffedAt) this.burst(p, 1, 'fluff');
      }
      // 猫路过：身子把花草往走的方向拨弯
      const dx = x - cat.x;
      if (shown && cat.onHost && Math.abs(dx) < 26 && Math.abs(cat.speed) > 8) {
        force += Math.sign(cat.speed) * clamp(Math.abs(cat.speed) / 50, 0.6, 3.2) * 14;
        if (this.isClock(p)) {
          // 尾巴一扫，绒毛呼啦散开
          p.puffedAt = now;
          this.burst(p, 16, 'fluff');
          events.dandelionBurst = true;
          this.dirty = true;
        }
      }
      // 猫趴在花丛里睡：两边的花草往外让开，脑袋垫在叶子中间
      p.rest = cat.onHost && cat.asleep && Math.abs(dx) < 48 ? Math.sign(dx || 1) * 0.5 * (1 - Math.abs(dx) / 48) : 0;
      const away = hanging ? Math.abs(dx) - HANG_HALF : Infinity;
      if (away > 0 && away < HANG_LEAN) p.rest = Math.sign(dx) * 0.3 * (1 - away / HANG_LEAN);
      if (p.duck !== (away <= 0 ? 1 : 0)) {
        p.duck = clamp(p.duck + (away <= 0 ? dt / 0.16 : -dt / 0.45), 0, 1);
        this.dirty = true;
      }
      // 光标微风：扫过花头时点头、飘下一两片花瓣
      if (shown && cursor && cursorSpeed > 120) {
        const head = this.headOf(p);
        if (Math.hypot(cursor.x - head.x, cursor.y - head.y) < 30) {
          force += clamp(input.cursorVel.x * 0.02, -16, 16);
          if (p.petalCd <= 0 && p.growth >= BLOOM) {
            p.petalCd = 1.2;
            if (p.species !== 'dandelion' || this.lookOf(p) !== 'flower') this.burst(p, Math.random() < 0.5 ? 1 : 2, 'petal');
            else if (!p.puffedAt) this.burst(p, 2, 'fluff');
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
    this.updateWeather(dt, cat.onHost ? cat.x : r.x + r.w / 2, live && !calm);
    this.updateButterfly(dt, cursor, calm);
    this.updateFireflies(dt, live && !calm);
    this.updateDecor(dt, calm);
    return events;
  }

  private get isNight(): boolean {
    const h = new Date().getHours();
    return this.night ?? (h >= 19 || h < 5);
  }

  /** 积雪和落叶：慢慢积、被踩出脚印、被压出坑、拖窗时往下滑、扫掉 */
  private updateCover(dt: number, cat: GardenInput['cat'], live: boolean, calm: boolean, wind: number) {
    const r = this.rect!;
    const c = this.cover;
    this.filling = false;
    if (!hasCover(this.season)) return;
    let changed = c.resize(r.w);
    const at = cat.x - r.x;
    // 睡着压出一个猫形的坑，坐着、揣手时只浅浅陷一点
    const hanging = cat.onHost && !!cat.hanging;
    const half = !cat.onHost ? 0 : hanging ? HANG_HALF : cat.asleep ? 42 : cat.resting ? 26 : 0;
    const skip: [number, number] | null = half ? [at - half, at + half] : null;

    // 猫垂到窗沿下面：身子蹭过的这一段掉个干净，之后也不往它脸上积
    if (hanging && c.depth.some((d, i) => d > 0 && (i + 1) * COVER_CELL > at - half && i * COVER_CELL < at + half)) {
      // 往两边飞，正中间的本来就在它身后，不从脸前飘过
      const loose = c.take(at - half, at + half).filter((q) => Math.abs(q.off - at) > 34);
      this.shed(loose.filter((q) => q.off < at), -120, 0.6);
      this.shed(loose.filter((q) => q.off > at), 120, 0.6);
      changed = true;
    }

    const s = this.sweeping;
    if (s) {
      const from = s.reach;
      s.reach += 620 * dt;
      this.shed(c.take(s.x + from, s.x + s.reach), 130);
      this.shed(c.take(s.x - s.reach, s.x - from), -130);
      this.coverHoldUntil = this.time + SWEPT_HOLD;
      changed = true;
      if (s.x + s.reach > r.w && s.x - s.reach < 0) this.sweeping = null;
    } else if (live) {
      const force = Math.abs(wind);
      this.shake = force > 18 ? this.shake + dt : Math.max(0, this.shake - dt * 0.3);
      if (this.shake > 0.14 && !c.empty) {
        // 猛甩：整片掉光，冰凌也断
        this.shed(c.take(0, r.w), Math.sign(wind) * 70);
        for (const i of [0, 1] as const) {
          if (this.ice[i] > 0.15) {
            this.particles.push({ kind: 'ice', x: i ? r.x + r.w + 2 : r.x - 2, y: r.y + 8, vx: (i ? 1 : -1) * rand(8, 24), vy: 20, rot: 0, vr: rand(-2, 2), life: 1.4, max: 1.4, color: '#d9f0ff', size: 5 + 9 * this.ice[i] });
          }
        }
        this.ice = [0, 0];
        this.shake = 0;
        this.coverFloor = COVER_THIN;
        this.coverHoldUntil = this.time + SHAKEN_HOLD;
        changed = true;
      } else if (force > 4 && Math.random() < dt * force * 1.1) {
        const piece = c.slip(rand(0, r.w));
        if (piece) {
          this.shed([piece], Math.sign(wind) * 46);
          changed = true;
        }
      }
      if (!calm && this.time > this.coverHoldUntil && !this.hostMoving) {
        // 最初那薄薄一层连猫身下也铺上，免得它一起身就露出一块空地；睡着压出的坑除外
        const nest = cat.asleep || hanging || this.coverFloor > 1 ? skip : null;
        if (c.thinner(this.coverFloor, nest)) {
          this.filling = true;
          changed = c.fall(0.3 * dt, this.coverFloor, nest) || changed;
        } else if (cat.onHost) changed = c.fall(COVER_RATE * dt, undefined, skip) || changed;
      }
    }
    if (cat.onHost && live && !hanging) {
      if (half) changed = c.press(at, half, cat.asleep ? 0.3 : 1, dt) || changed;
      if (Math.abs(cat.speed) > 8 && !(Math.abs(at - this.lastPrint) < 13)) {
        this.lastPrint = at;
        if (c.print(at)) {
          changed = true;
          if (this.season === 'autumn' && Math.random() < 0.5) this.leafFall(cat.x, r.y - 4, Math.sign(cat.speed) * rand(20, 50), 0.15, -rand(20, 50));
        }
      }
    }
    if (this.season === 'winter' && this.time > this.coverHoldUntil) {
      const grown = clamp((c.mean - 0.35) / 1.6, 0, 1);
      for (const i of [0, 1] as const) {
        const len = Math.round(grown * (i ? 1 : 0.82) * 20) / 20;
        if (len > this.ice[i]) {
          this.ice[i] = len;
          changed = true;
        }
      }
    }
    if (changed) this.dirty = true;
  }

  /** 隔几分钟一小阵：冬天飘雪、秋天落叶、春天飞花。其余时间窗沿是静止的。 */
  private updateWeather(dt: number, x: number, active: boolean) {
    const r = this.rect!;
    if (!this.weather) {
      if (!active || this.season === 'summer' || this.time < this.nextWeatherAt) return;
      if (this.season === 'spring' && this.blooms < 2) return;
      this.weather = { until: this.time + rand(9, 14), next: 0 };
    }
    const w = this.weather;
    if (!active || this.time > w.until) {
      this.weather = null;
      this.nextWeatherAt = this.time + rand(240, 480);
      return;
    }
    w.next -= dt;
    if (w.next > 0) return;
    const at = clamp(x + rand(-230, 230), r.x - 20, r.x + r.w + 20);
    if (this.season === 'winter') {
      w.next = rand(0.05, 0.12);
      this.flake(at, r.y - rand(96, 150), rand(22, 40), 0.06);
    } else if (this.season === 'autumn') {
      w.next = rand(0.25, 0.55);
      this.leafFall(at, r.y - rand(90, 140), rand(-24, 24), 0.3);
    } else {
      w.next = rand(0.3, 0.6);
      const open = this.plants.filter((p) => p.growth >= BLOOM && !this.hidden(p));
      const p = open[Math.floor(Math.random() * open.length)];
      if (p) this.particles.push({ kind: 'petal', x: at, y: r.y - rand(70, 120), vx: rand(10, 30), vy: rand(4, 14), rot: rand(0, 6), vr: rand(-3, 3), life: 5, max: 5, color: FLOWER_META[p.species].petal, size: rand(2.2, 3.2), behind: true });
    }
  }

  /** 夏天的夜里，几只萤火虫绕着花转一会儿 */
  private updateFireflies(dt: number, active: boolean) {
    const r = this.rect!;
    if (!this.fireflies.length) {
      if (!active || this.season !== 'summer' || !this.isNight || !this.blooms || this.time < this.nextFirefliesAt) return;
      const near = this.plants.filter((p) => !this.hidden(p));
      if (!near.length) return;
      this.firefliesUntil = this.time + rand(20, 28);
      this.nextFirefliesAt = this.firefliesUntil + rand(150, 300);
      for (let i = 0; i < 6; i++) {
        const home = this.headOf(near[i % near.length]);
        this.fireflies.push({ x: home.x, y: home.y, cx: home.x + rand(-34, 34), cy: home.y - rand(4, 34), seed: rand(0, 40), glow: 0 });
      }
    }
    const left = active ? this.firefliesUntil - this.time : 0;
    for (const f of this.fireflies) {
      const t = this.time + f.seed;
      f.x = f.cx + Math.sin(t * 0.53) * 30 + Math.sin(t * 1.31) * 9;
      f.y = Math.min(r.y - 6, f.cy + Math.cos(t * 0.71) * 15 + Math.sin(t * 1.7) * 4);
      const pulse = 0.25 + 0.75 * Math.max(0, Math.sin(t * 2.1)) ** 2;
      f.glow = damp(f.glow, left > 1.5 ? pulse : 0, 5, dt);
    }
    if (left <= 0) this.fireflies = [];
  }

  /** 闪光、水洼和彩灯：慢慢变的东西只在真的变了一档时才重画 */
  private updateDecor(dt: number, calm: boolean) {
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.6);
    const wet = this.season === 'summer' && this.wateredAt
      ? Math.round(clamp(1 - (Date.now() - this.wateredAt) / PUDDLE_DRY, 0, 1) * 10) / 10 : 0;
    // 彩灯只缠在雪猫身上：窗沿上没有雪猫，就不用为它一闪一闪地重画
    const lit = this.festival === 'christmas' && this.alpha > 0.5 && !calm && this.plants.some((p) => this.lookOf(p) === 'snowcat' && p.growth > 2.6);
    const blink = lit ? Math.floor(this.time / 1.4) % 3 : this.blink;
    if (wet !== this.wet || blink !== this.blink) this.dirty = true;
    this.wet = wet;
    this.blink = blink;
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
      } else if (q.kind === 'clump' || q.kind === 'ice') {
        q.vy += 460 * dt;
      } else if (q.kind === 'flake' || q.kind === 'leaf') {
        const leaf = q.kind === 'leaf';
        q.vx = damp(q.vx, Math.sin(q.life * 1.9 + q.rot) * (leaf ? 26 : 9), leaf ? 1.4 : 1.8, dt);
        q.vy = damp(q.vy, leaf ? 34 : Math.max(q.vy, 26), 1.6, dt);
        if (r && q.vy > 0 && q.x > r.x && q.x < r.x + r.w && q.y >= r.y - this.cover.at(q.x - r.x) * COVER_PX - 1 && q.y < r.y + 8) {
          q.life = 0;
          if (q.settle && !this.sweeping) this.cover.land(q.x - r.x, q.settle);
        }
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

  /** 偶尔来做客的小动物：春夏是停在花上的蝴蝶，秋天是红蜻蜓，冬天是落在雪地里啄来啄去的小山雀 */
  private updateButterfly(dt: number, cursor: Vec2 | null, calm = false) {
    const r = this.rect;
    const b = this.butterfly;
    if (!b) {
      if (!r || calm || this.alpha < 0.9 || this.time < this.nextButterflyAt) return;
      if (this.season === 'summer' && this.isNight) return;
      const cold = hasCover(this.season);
      if (cold ? !this.blooms && this.cover.mean < 0.45 : this.blooms < 3) return;
      this.nextButterflyAt = this.time + rand(120, 260);
      const blooms = this.plants.filter((p) => p.growth >= BLOOM && p.pop >= 1 && !this.hidden(p));
      const ground = this.season === 'winter' && (!blooms.length || Math.random() < 0.5) || (cold && !blooms.length);
      if (!ground && !blooms.length) return;
      const target = blooms[Math.floor(Math.random() * blooms.length)];
      const from: 1 | -1 = Math.random() < 0.5 ? -1 : 1;
      const x = from < 0 ? r.x - 160 : r.x + r.w + 160;
      this.butterfly = {
        kind: this.season === 'winter' ? 'tit' : this.season === 'autumn' ? 'dragonfly' : 'butterfly',
        spot: ground ? rand(Math.min(24, r.w / 2), Math.max(r.w / 2, r.w - 24)) : undefined, nextHop: rand(1, 1.8),
        x, y: r.y - rand(110, 170), phase: 'in', t: 0, stay: rand(5, 9), target: ground ? -1 : target.id,
        dir: from < 0 ? 1 : -1, hue: Math.random(), exit: { x: from < 0 ? r.x + r.w + 220 : r.x - 220, y: r.y - 260 },
      };
      return;
    }
    b.t += dt;
    const target = this.plants.find((p) => p.id === b.target && p.growth >= BLOOM && !this.hidden(p));
    const crowded = b.spot !== undefined && this.hangGap > 0 && Math.abs(b.spot - this.hangAt) < HANG_HALF + 16;
    if (b.phase !== 'out' && ((!target && b.spot === undefined) || crowded || !r || this.alpha < 0.5)) {
      b.phase = 'out';
      b.t = 0;
    }
    const perch = (): Vec2 => {
      if (target) {
        const head = this.headOf(target);
        return { x: head.x, y: head.y - (b.kind === 'tit' ? 0 : 4) };
      }
      return { x: r!.x + b.spot!, y: r!.y - this.cover.at(b.spot!) * COVER_PX * 0.5 };
    };
    const speed = b.kind === 'tit' ? 210 : b.kind === 'dragonfly' ? 150 : 95;
    if (b.phase === 'in') {
      const p = perch();
      const dx = p.x - b.x, dy = p.y - b.y;
      const d = Math.hypot(dx, dy);
      // 蜻蜓飞一段、停一下
      const pace = b.kind === 'dragonfly' ? 0.35 + 1.1 * Math.max(0, Math.sin(b.t * 3.2)) : 1;
      const step = Math.min(d, speed * pace * dt);
      b.x += (dx / (d || 1)) * step;
      b.y += (dy / (d || 1)) * step + (d > 6 ? Math.sin(b.t * 9) * (b.kind === 'butterfly' ? 26 : 12) * dt : 0);
      b.dir = dx >= 0 ? 1 : -1;
      if (d < 3) {
        b.phase = 'land';
        b.t = 0;
        if (b.kind === 'tit') {
          if (target) target.vel += b.dir * 2;
          for (let i = 0; i < 3; i++) this.flake(p.x + rand(-4, 4), p.y - 1, -rand(4, 16), 0, rand(-24, 24));
        }
      }
    } else if (b.phase === 'land') {
      let lift = 0;
      if (b.kind === 'tit' && b.spot !== undefined && r) {
        // 小山雀在雪地里一蹦一蹦地换地方，留下小小的坑
        if (b.hop) {
          b.hop.t += dt / 0.26;
          const u = Math.min(1, b.hop.t);
          b.spot = lerp(b.hop.from, b.hop.to, u);
          lift = Math.sin(u * Math.PI) * 7;
          if (u >= 1) b.hop = undefined;
        } else if (b.t > b.nextHop) {
          const to = clamp(b.spot + (Math.random() < 0.5 ? -1 : 1) * rand(12, 24), 14, Math.max(14, r.w - 14));
          b.dir = to >= b.spot ? 1 : -1;
          b.hop = { from: b.spot, to, t: 0 };
          b.nextHop = b.t + rand(1.2, 2.4);
        }
      }
      const p = perch();
      b.x = p.x;
      b.y = p.y - lift;
      // 光标靠太近，吓飞了
      if (b.t > b.stay || (cursor && Math.hypot(cursor.x - b.x, cursor.y - b.y) < 46)) {
        b.phase = 'out';
        b.t = 0;
        if (target) target.vel += 3;
      }
    } else {
      const dx = b.exit.x - b.x, dy = b.exit.y - b.y;
      const d = Math.hypot(dx, dy);
      b.x += (dx / (d || 1)) * speed * 1.26 * dt;
      b.y += (dy / (d || 1)) * speed * 1.26 * dt + Math.sin(b.t * 10) * 30 * dt;
      b.dir = dx >= 0 ? 1 : -1;
      if (d < 10 || b.t > 6) this.butterfly = null;
    }
  }

  /** 小山雀低头啄食的程度 */
  private get peck(): number {
    const b = this.butterfly;
    if (!b || b.kind !== 'tit' || b.phase !== 'land' || b.hop) return 0;
    return Math.max(0, Math.sin(b.t * 7)) * (Math.sin(b.t * 1.7) > 0 ? 1 : 0);
  }

  /** 给特效层的画面（屏幕逻辑坐标） */
  get overlay(): GardenOverlayState | null {
    const r = this.rect;
    // 花圃收起来以后，告别的花瓣、雨滴还要飘完，不能跟着一起凭空消失
    const show = !!r && this.alpha > 0.01;
    if (!r || (!show && !this.particles.length)) return null;
    const now = Date.now();
    const plants = show
      ? this.plants.flatMap((p) => {
        const slot = this.slotOf(p, r);
        if (slot.scale <= 0) return [];
        return [{
          x: r.x + slot.off, y: r.y, species: p.species, growth: p.shown, angle: p.angle + p.lean, pop: Math.max(0, p.pop) * (1 - p.duck),
          puffed: !!p.puffedAt && now - p.puffedAt < DANDELION_REGROW, seed: p.seed, scale: slot.scale,
          look: this.lookOf(p),
        }];
      })
      : [];
    // 冬天窗角挂冰凌，不长藤
    const vines = show && this.season !== 'winter' ? sideVines(r, this.plants.map((p) => ({ u: p.u, growth: p.shown })), this.vine.angle) : [];
    const vine = vines[0] ?? null;
    const b = this.butterfly;
    return {
      alpha: this.alpha,
      plants,
      particles: this.particles.map((q) => ({
        kind: q.kind, x: q.x, y: q.y, rot: q.rot, size: q.size, color: q.color, behind: q.behind && show ? true : undefined,
        alpha: q.kind === 'sparkle' ? q.life / q.max : Math.min(1, q.life / 0.8),
      })),
      butterfly: b ? {
        x: b.x, y: b.y, dir: b.dir, hue: b.hue, kind: b.kind, perched: b.phase === 'land' && !b.hop, peck: this.peck,
        flap: b.phase === 'land' && b.kind === 'butterfly' ? 0.35 + 0.65 * Math.abs(Math.sin(b.t * 2.2)) : Math.abs(Math.sin(b.t * (b.kind === 'tit' ? 26 : 16))),
      } : null,
      cloud: this.cloud && { ...this.cloud, kind: ({ spring: 'rain', summer: 'storm', autumn: 'wind', winter: 'snow' } as const)[this.season], flash: this.flash },
      seed: this.seed ? { x: this.seed.x, y: this.seed.y } : null,
      vine,
      vines,
      ledge: show ? { x: r.x, y: r.y, w: r.w, h: r.h } : undefined,
      gap: show && this.hangGap > 0 ? { x: r.x + this.hangAt, y: r.y, half: HANG_HALF * this.hangGap } : undefined,
      season: this.season,
      festival: this.festival,
      blink: this.blink,
      cover: show && hasCover(this.season) ? { cell: COVER_CELL, depth: this.cover.packed } : undefined,
      ice: show && this.season === 'winter' ? [this.ice[0], this.ice[1]] : undefined,
      wet: this.wet || undefined,
      fireflies: this.fireflies.length ? this.fireflies.map(({ x, y, glow }) => ({ x, y, glow })) : undefined,
    };
  }

  /** 猫会盯着看的客人：蝴蝶、蜻蜓、小山雀，或者飞在最前面的萤火虫 */
  get butterflyPos(): Vec2 | null {
    const guest = this.butterfly ?? this.fireflies[0];
    return guest ? { x: guest.x, y: guest.y } : null;
  }

  rescale(ratio: number) {
    this.fireflies = [];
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
    // 整个坐标系换了比例：旧矩形和速度都作废，等下一帧的新窗口位置
    if (this.rect) this.rect = { ...this.rect, x: this.rect.x * ratio, y: this.rect.y * ratio, w: this.rect.w * ratio, h: this.rect.h * ratio };
    this.lastMove = null;
    this.rawVelX = this.velX = this.accX = 0;
  }
}
