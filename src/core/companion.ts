import type { AccessoryId, FishingPrize, TreasureId, WardrobeState } from '../pets/types';
import type { AgentStats } from './agent';

export const FOCUS_BREAK = 25 * 60;

export interface TreasureMeta {
  label: string;
  story: string;
  hint: string;
}

export const TREASURE_META: Record<TreasureId, TreasureMeta> = {
  wetSlipper: {
    label: '湿拖鞋',
    story: '一只湿漉漉的拖鞋，猫猫一脸嫌弃却偷偷留着。',
    hint: '窗沿钓鱼偶遇',
  },
  driftBottle: {
    label: '迷你漂流瓶',
    story: '里面卷着半张小纸条，像是写给摸鱼搭子的悄悄话。',
    hint: '窗沿钓鱼偶遇',
  },
  glowStar: {
    label: '发光星星',
    story: '从桌面水面捞上来的微光小星，晚上会微微发亮。',
    hint: '窗沿钓鱼偶遇',
  },
  octopus: {
    label: '小章鱼',
    story: '软乎乎的粉红小章鱼，被爪子戳一下会轻轻晃触手。',
    hint: '窗沿钓鱼偶遇',
  },
  otherCatTail: {
    label: '神秘猫尾',
    story: '不知道哪只隔壁搭子丢在池塘边的毛绒尾巴……',
    hint: '窗沿钓鱼偶遇',
  },
};

export interface AccessoryMeta {
  label: string;
  hint: string;
  seasonal?: 'night' | 'holiday';
  /** 默认就在衣橱里，随时可以戴 */
  starter?: true;
  goal?: { kind: 'fish' | 'facepaw' | 'star' | 'aiTasks' | 'aiCommits'; target: number };
}

export const ACCESSORY_META: Record<AccessoryId, AccessoryMeta> = {
  christmasHat: {
    label: '圣诞帽',
    hint: '随时可戴 · 平安夜和圣诞节自动戴上',
    starter: true,
  },
  roundGlasses: {
    label: '文艺圆框镜',
    hint: '随时可戴',
    starter: true,
  },
  heartGlasses: {
    label: '爱心眼镜',
    hint: '随时可戴',
    starter: true,
  },
  beret: {
    label: '小贝雷帽',
    hint: '随时可戴',
    starter: true,
  },
  crown: {
    label: '小王冠',
    hint: '随时可戴',
    starter: true,
  },
  flowerCrown: {
    label: '小花环',
    hint: '随时可戴',
    starter: true,
  },
  witchHat: {
    label: '小巫师帽',
    hint: '随时可戴',
    starter: true,
  },
  knitBeanie: {
    label: '毛线帽',
    hint: '随时可戴',
    starter: true,
  },
  reindeerAntlers: {
    label: '小鹿角发箍',
    hint: '随时可戴',
    starter: true,
  },
  halo: {
    label: '天使光环',
    hint: '随时可戴',
    starter: true,
  },
  topHat: {
    label: '绅士礼帽',
    hint: '随时可戴',
    starter: true,
  },
  partyHat: {
    label: '派对尖帽',
    hint: '随时可戴',
    starter: true,
  },
  monocle: {
    label: '单片眼镜',
    hint: '随时可戴',
    starter: true,
  },
  headphones: {
    label: '摸鱼耳机',
    hint: '随时可戴',
    starter: true,
  },
  rubberDuck: {
    label: '头顶小黄鸭',
    hint: '随时可戴',
    starter: true,
  },
  strawHat: {
    label: '小草帽',
    hint: '钓鱼 10 次解锁',
    goal: { kind: 'fish', target: 10 },
  },
  sunglasses: {
    label: '酷墨镜',
    hint: '连按退格捂脸 20 次解锁',
    goal: { kind: 'facepaw', target: 20 },
  },
  starCharm: {
    label: '星星挂件',
    hint: '钓到发光星星解锁',
    goal: { kind: 'star', target: 1 },
  },
  hardHat: {
    label: '小安全帽',
    hint: '陪 AI 干完 10 个活解锁',
    goal: { kind: 'aiTasks', target: 10 },
  },
  workBadge: {
    label: '摸喵工牌',
    hint: '给 AI 的提交盖章 3 次解锁',
    goal: { kind: 'aiCommits', target: 3 },
  },
  sleepCap: {
    label: '小睡帽',
    hint: '凌晨 1–6 点自动戴上',
    seasonal: 'night',
  },
  festivalBow: {
    label: '节日蝴蝶结',
    hint: '节日当天自动出现',
    seasonal: 'holiday',
  },
};

/** 按时段/节日自动戴上的配饰 */
export type AutoAccessory = 'sleepCap' | 'festivalBow' | 'christmasHat';

export interface WeekStats {
  keysPeak: number;
  facepawCount: number;
  cupsPushed: number;
  yarnBalls: number;
  /** 本周开出的花朵数和品种 */
  flowersBloomed: number;
  bloomSpecies: string[];
  bugsCaught: number;
  fishTrips: number;
  latestCompanionAt: number | null;
  focusRounds: number;
  visits: number;
  /** AI 陪写代码：本周干完的活、干活与等你批准的秒数、最长一单、工具调用、修好的失败、提交 */
  aiTasks: number;
  aiWorkSeconds: number;
  aiWaitSeconds: number;
  aiLongestSeconds: number;
  aiToolCalls: number;
  aiFixes: number;
  aiCommits: number;
}

export interface CompanionTotals {
  fishTrips: number;
  facepawCount: number;
  aiTasks: number;
  aiCommits: number;
}

export interface CompanionSave {
  weekKey: string;
  week: WeekStats;
  totals: CompanionTotals;
  treasureCounts: Record<TreasureId, number>;
  unlockedAccessories: AccessoryId[];
  equippedAccessory: AccessoryId | null;
  displayedTreasure: TreasureId | null;
}

export interface CompanionPanelState {
  weekKey: string;
  week: WeekStats;
  totals: CompanionTotals;
  treasureCounts: Record<TreasureId, number>;
  unlockedAccessories: AccessoryId[];
  availableAccessories: AccessoryId[];
  equippedAccessory: AccessoryId | null;
  autoAccessory: AutoAccessory | null;
  seasonalDismissed: boolean;
  displayedTreasure: TreasureId | null;
}

const TREASURES = Object.keys(TREASURE_META) as TreasureId[];
const ACCESSORIES = Object.keys(ACCESSORY_META) as AccessoryId[];

function dayStamp(at: Date): string {
  return [
    at.getFullYear(),
    String(at.getMonth() + 1).padStart(2, '0'),
    String(at.getDate()).padStart(2, '0'),
  ].join('-');
}

function weekKey(at: Date): string {
  const day = at.getDay() || 7;
  const monday = new Date(at.getFullYear(), at.getMonth(), at.getDate() - day + 1);
  return dayStamp(monday);
}

function blankWeek(): WeekStats {
  return {
    keysPeak: 0,
    facepawCount: 0,
    cupsPushed: 0,
    yarnBalls: 0,
    flowersBloomed: 0,
    bloomSpecies: [],
    bugsCaught: 0,
    fishTrips: 0,
    latestCompanionAt: null,
    focusRounds: 0,
    visits: 0,
    aiTasks: 0,
    aiWorkSeconds: 0,
    aiWaitSeconds: 0,
    aiLongestSeconds: 0,
    aiToolCalls: 0,
    aiFixes: 0,
    aiCommits: 0,
  };
}

function normalizedWeek(value?: Partial<WeekStats>): WeekStats {
  const blank = blankWeek();
  const number = (candidate: number | undefined, fallback: number) =>
    Number.isFinite(candidate) ? candidate! : fallback;
  return {
    keysPeak: Math.max(0, number(value?.keysPeak, blank.keysPeak)),
    facepawCount: Math.max(0, Math.round(number(value?.facepawCount, blank.facepawCount))),
    cupsPushed: Math.max(0, Math.round(number(value?.cupsPushed, blank.cupsPushed))),
    yarnBalls: Math.max(0, Math.round(number(value?.yarnBalls, blank.yarnBalls))),
    flowersBloomed: Math.max(0, Math.round(number(value?.flowersBloomed, blank.flowersBloomed))),
    bloomSpecies: Array.isArray(value?.bloomSpecies) ? value!.bloomSpecies.filter((x) => typeof x === 'string').slice(0, 9) : [],
    bugsCaught: Math.max(0, Math.round(number(value?.bugsCaught, blank.bugsCaught))),
    fishTrips: Math.max(0, Math.round(number(value?.fishTrips, blank.fishTrips))),
    latestCompanionAt: Number.isFinite(value?.latestCompanionAt)
      ? value!.latestCompanionAt!
      : blank.latestCompanionAt,
    focusRounds: Math.max(0, Math.round(number(value?.focusRounds, blank.focusRounds))),
    visits: Math.max(0, Math.round(number(value?.visits, blank.visits))),
    aiTasks: Math.max(0, Math.round(number(value?.aiTasks, 0))),
    aiWorkSeconds: Math.max(0, Math.round(number(value?.aiWorkSeconds, 0))),
    aiWaitSeconds: Math.max(0, Math.round(number(value?.aiWaitSeconds, 0))),
    aiLongestSeconds: Math.max(0, Math.round(number(value?.aiLongestSeconds, 0))),
    aiToolCalls: Math.max(0, Math.round(number(value?.aiToolCalls, 0))),
    aiFixes: Math.max(0, Math.round(number(value?.aiFixes, 0))),
    aiCommits: Math.max(0, Math.round(number(value?.aiCommits, 0))),
  };
}

function validTreasure(id: unknown): id is TreasureId {
  return typeof id === 'string' && TREASURES.includes(id as TreasureId);
}

function validAccessory(id: unknown): id is AccessoryId {
  return typeof id === 'string' && ACCESSORIES.includes(id as AccessoryId);
}

function isChristmas(at: Date): boolean {
  return at.getMonth() === 11 && (at.getDate() === 24 || at.getDate() === 25);
}

function isHoliday(at: Date): boolean {
  const month = at.getMonth() + 1;
  const day = at.getDate();
  return (
    (month === 1 && day === 1) ||
    (month === 2 && day === 14) ||
    (month === 5 && day === 1) ||
    (month === 10 && day === 31) ||
    (month === 12 && (day === 24 || day === 25 || day === 31))
  );
}

export class CompanionBook {
  private data: CompanionSave;
  private dismissedAutoKey: string | null = null;

  constructor(saved?: Partial<CompanionSave>) {
    const now = new Date();
    const currentWeek = weekKey(now);
    const storedWeek = saved?.weekKey === currentWeek ? normalizedWeek(saved.week) : blankWeek();
    const unlocked = Array.from(
      new Set((saved?.unlockedAccessories ?? []).filter((id) => validAccessory(id) && id !== 'sleepCap' && id !== 'festivalBow')),
    );
    const totals = {
      fishTrips: Math.max(
        0,
        Math.round(Number.isFinite(saved?.totals?.fishTrips) ? saved!.totals!.fishTrips! : saved?.week?.fishTrips ?? 0),
      ),
      facepawCount: Math.max(
        0,
        Math.round(
          Number.isFinite(saved?.totals?.facepawCount) ? saved!.totals!.facepawCount! : saved?.week?.facepawCount ?? 0,
        ),
      ),
      aiTasks: Math.max(0, Math.round(Number.isFinite(saved?.totals?.aiTasks) ? saved!.totals!.aiTasks! : 0)),
      aiCommits: Math.max(0, Math.round(Number.isFinite(saved?.totals?.aiCommits) ? saved!.totals!.aiCommits! : 0)),
    };
    const treasureCounts = Object.fromEntries(
      TREASURES.map((id) => [
        id,
        Number.isFinite(saved?.treasureCounts?.[id]) ? Math.max(0, Math.round(saved!.treasureCounts![id]!)) : 0,
      ]),
    ) as Record<TreasureId, number>;
    const equipped = validAccessory(saved?.equippedAccessory) && (unlocked as AccessoryId[]).includes(saved.equippedAccessory)
      ? saved.equippedAccessory
      : null;
    const displayed =
      validTreasure(saved?.displayedTreasure) && treasureCounts[saved.displayedTreasure] > 0
        ? saved.displayedTreasure
        : null;
    this.data = {
      weekKey: currentWeek,
      week: storedWeek,
      totals,
      treasureCounts,
      unlockedAccessories: unlocked,
      equippedAccessory: equipped,
      displayedTreasure: displayed,
    };
    this.ensureUnlocks();
  }

  private autoKey(at: Date): { item: AutoAccessory; key: string } | null {
    const h = at.getHours();
    if (h >= 1 && h < 6) return { item: 'sleepCap', key: `night:${dayStamp(at)}` };
    if (isChristmas(at)) return { item: 'christmasHat', key: `holiday:${dayStamp(at)}` };
    if (isHoliday(at)) return { item: 'festivalBow', key: `holiday:${dayStamp(at)}` };
    return null;
  }

  currentAutoAccessory(at: Date): AutoAccessory | null {
    return this.autoKey(at)?.item ?? null;
  }

  get snapshot(): CompanionSave {
    return {
      weekKey: this.data.weekKey,
      week: { ...this.data.week },
      totals: { ...this.data.totals },
      treasureCounts: { ...this.data.treasureCounts },
      unlockedAccessories: [...this.data.unlockedAccessories],
      equippedAccessory: this.data.equippedAccessory,
      displayedTreasure: this.data.displayedTreasure,
    };
  }

  get panelState(): CompanionPanelState {
    const now = new Date();
    const auto = this.autoKey(now);
    const available: AccessoryId[] = [...this.data.unlockedAccessories];
    if (auto && !available.includes(auto.item)) available.push(auto.item);
    return {
      weekKey: this.data.weekKey,
      week: { ...this.data.week },
      totals: { ...this.data.totals },
      treasureCounts: { ...this.data.treasureCounts },
      unlockedAccessories: [...this.data.unlockedAccessories],
      availableAccessories: available,
      equippedAccessory: this.data.equippedAccessory,
      autoAccessory: auto?.item ?? null,
      seasonalDismissed: !!(auto && this.dismissedAutoKey === auto.key),
      displayedTreasure: this.data.displayedTreasure,
    };
  }

  observe(at: number, active: boolean) {
    if (!active) return;
    this.data.week.latestCompanionAt = at;
  }

  recordKeys(peak: number) {
    if (Number.isFinite(peak)) this.data.week.keysPeak = Math.max(this.data.week.keysPeak, peak);
    this.ensureUnlocks();
  }

  recordFishingTrip() {
    this.data.week.fishTrips += 1;
    this.data.totals.fishTrips += 1;
    this.ensureUnlocks();
  }

  recordFacepaw() {
    this.data.week.facepawCount += 1;
    this.data.totals.facepawCount += 1;
    this.ensureUnlocks();
  }

  recordCupPush() {
    this.data.week.cupsPushed += 1;
  }

  recordBloom(species: string) {
    this.data.week.flowersBloomed += 1;
    if (!this.data.week.bloomSpecies.includes(species)) this.data.week.bloomSpecies.push(species);
  }

  recordYarn() {
    this.data.week.yarnBalls += 1;
  }

  recordBug() {
    this.data.week.bugsCaught += 1;
  }

  recordFocusRound() {
    this.data.week.focusRounds += 1;
  }

  recordVisit() {
    this.data.week.visits += 1;
  }

  /** AI 陪写代码的打工统计。返回这次新解锁的配饰，由大脑负责宣布。 */
  recordAgent(delta: AgentStats): AccessoryId[] {
    const w = this.data.week;
    const n = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
    w.aiTasks += n(delta.tasks);
    w.aiWorkSeconds += n(delta.workSeconds);
    w.aiWaitSeconds += n(delta.waitSeconds);
    w.aiLongestSeconds = Math.max(w.aiLongestSeconds, n(delta.longestSeconds));
    w.aiToolCalls += n(delta.toolCalls);
    w.aiFixes += n(delta.fixes);
    w.aiCommits += n(delta.commits);
    this.data.totals.aiTasks += n(delta.tasks);
    this.data.totals.aiCommits += n(delta.commits);
    return this.ensureUnlocks();
  }

  recordTreasure(prize: FishingPrize) {
    if (!validTreasure(prize)) return;
    const firstFind = this.data.treasureCounts[prize] === 0;
    this.data.treasureCounts[prize] += 1;
    if (this.data.displayedTreasure === null || firstFind) {
      this.data.displayedTreasure = prize;
    }
    this.ensureUnlocks();
  }

  setDisplayedTreasure(id: TreasureId | null): boolean {
    if (id === null) {
      this.data.displayedTreasure = null;
      return true;
    }
    if (!validTreasure(id) || this.data.treasureCounts[id] <= 0) return false;
    this.data.displayedTreasure = id;
    return true;
  }

  equip(id: AccessoryId | null): boolean {
    const auto = this.autoKey(new Date());
    if (id === null) {
      this.data.equippedAccessory = null;
      if (auto) this.dismissedAutoKey = auto.key;
      return true;
    }
    if (auto && id === auto.item) {
      this.dismissedAutoKey = null;
      this.data.equippedAccessory = null;
      return true;
    }
    if (!this.data.unlockedAccessories.includes(id)) return false;
    this.data.equippedAccessory = id;
    this.dismissedAutoKey = null;
    return true;
  }

  wardrobe(at: Date, focusMode: boolean): WardrobeState {
    if (focusMode) return { item: 'focusGlasses' };
    if (this.data.equippedAccessory) return { item: this.data.equippedAccessory };
    const auto = this.autoKey(at);
    if (auto && this.dismissedAutoKey !== auto.key) return { item: auto.item };
    return { item: null };
  }

  private ensureUnlocks(): AccessoryId[] {
    const fresh: AccessoryId[] = [];
    const unlock = (id: AccessoryId, condition: boolean) => {
      if (condition && !this.data.unlockedAccessories.includes(id)) {
        this.data.unlockedAccessories.push(id);
        fresh.push(id);
      }
    };
    for (const id of ACCESSORIES) unlock(id, !!ACCESSORY_META[id].starter);
    unlock('strawHat', this.data.totals.fishTrips >= 10);
    unlock('sunglasses', this.data.totals.facepawCount >= 20);
    unlock('starCharm', this.data.treasureCounts.glowStar > 0);
    unlock('hardHat', this.data.totals.aiTasks >= 10);
    unlock('workBadge', this.data.totals.aiCommits >= 3);
    return fresh;
  }
}

export function formatCompanionTime(at: number | null): string {
  if (!at) return '还没熬过夜';
  const date = new Date(at);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
