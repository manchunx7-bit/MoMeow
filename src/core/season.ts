/**
 * 季节：窗沿小花圃的「换装」规则
 * ------------------------------------------------------------
 * 种下的植株永远不变，变的只是它这一季看起来是什么：春夏是花；秋天换成小菊花、小南瓜、枫树苗；
 * 冬天换成雪猫、蜡梅、冬青。开春以后，原来的花照旧开回来。
 *
 * 季节按电脑日期判断（3、6、9、12 月换季），也可以在菜单里指定；不联网查天气。
 */

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
/** auto：跟随日期 */
export type SeasonSetting = Season | 'auto';
export type Festival = 'christmas' | 'lunarNewYear';

export const SEASON_CHOICES: readonly (readonly [SeasonSetting, string, string])[] = [
  ['auto', '自动', '按日期换季'],
  ['spring', '春', '嫩草、落花瓣和蝴蝶'],
  ['summer', '夏', '深草、雷阵雨和萤火虫'],
  ['autumn', '秋', '落叶、小南瓜和红蜻蜓'],
  ['winter', '冬', '积雪、雪猫和小山雀'],
];

export function isSeasonSetting(value: unknown): value is SeasonSetting {
  return SEASON_CHOICES.some(([id]) => id === value);
}

export function seasonOf(at: Date): Season {
  const m = at.getMonth() + 1;
  return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter';
}

let lunar: Intl.DateTimeFormat | null | undefined;
/** 农历月、日；系统不支持农历时返回 null */
function lunarDay(at: Date): { month: number; day: number } | null {
  try {
    lunar ??= new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' });
    const parts = lunar.formatToParts(at);
    // 闰月写作 "6bis"，过年只看腊月和正月，按数字部分取就行
    const month = parseInt(parts.find((p) => p.type === 'month')?.value ?? '', 10);
    const day = parseInt(parts.find((p) => p.type === 'day')?.value ?? '', 10);
    return month > 0 && day > 0 ? { month, day } : null;
  } catch {
    lunar = null;
    return null;
  }
}

/** 圣诞：12 月 20 ~ 26 日；过年：腊月二十三到正月十五 */
export function festivalOf(at: Date): Festival | null {
  const m = at.getMonth() + 1, d = at.getDate();
  if (m === 12 && d >= 20 && d <= 26) return 'christmas';
  if (m > 3) return null;
  const l = lunarDay(at);
  return l && ((l.month === 12 && l.day >= 23) || (l.month === 1 && l.day <= 15)) ? 'lunarNewYear' : null;
}

/** 当下要用的季节和节日。手动选了别的季节时，不在夏天的窗沿上挂圣诞灯。 */
export function resolveSeason(setting: SeasonSetting | undefined, at: Date): { season: Season; festival: Festival | null } {
  const season = setting && setting !== 'auto' ? setting : seasonOf(at);
  const day = festivalOf(at);
  const fits = day === 'christmas' ? season === 'winter' : season === 'winter' || season === 'spring';
  return { season, festival: day && fits ? day : null };
}

/** 秋冬的窗沿上会积东西：秋天落叶，冬天雪 */
export const hasCover = (season: Season) => season === 'winter' || season === 'autumn';

export type PlantLook = 'flower' | 'mum' | 'pumpkin' | 'maple' | 'snowcat' | 'wintersweet' | 'holly';

/** 一株植物这一季的样子。只看编号，所以重启、换季回来都是同一副模样；冬天每隔一只雪猫夹一枝蜡梅或一丛红果。 */
export function lookOf(season: Season, id: number): PlantLook {
  if (season === 'winter') return id % 2 ? 'snowcat' : id % 4 === 2 ? 'wintersweet' : 'holly';
  if (season === 'autumn') return (['maple', 'mum', 'pumpkin'] as const)[id % 3];
  return 'flower';
}

/** 能别到耳边的：雪猫拆不得，小南瓜太沉 */
export const pickable = (look: PlantLook) => look !== 'snowcat' && look !== 'pumpkin';

/** 秋冬植株的全高和颜色；`petal` 是飘下来的碎片的颜色 */
export const LOOK_META: Record<Exclude<PlantLook, 'flower'>, { name: string; height: number; petal: string; center: string }> = {
  mum: { name: '小菊花', height: 31, petal: '#f2b632', center: '#c97f1c' },
  pumpkin: { name: '小南瓜', height: 19, petal: '#e8842c', center: '#6f8a3c' },
  maple: { name: '枫树苗', height: 41, petal: '#dc5a34', center: '#8b5a45' },
  snowcat: { name: '小雪猫', height: 32, petal: '#ffffff', center: '#cfe0f2' },
  wintersweet: { name: '蜡梅', height: 38, petal: '#f7d04a', center: '#a5472f' },
  holly: { name: '冬青红果', height: 25, petal: '#d9313a', center: '#2f6b46' },
};

export const isLook = (name: string): name is keyof typeof LOOK_META => Object.prototype.hasOwnProperty.call(LOOK_META, name);

const unit = (v: number) => Math.min(1, Math.max(0, v));

/** 秋冬植株长到这个程度时的高度。蜻蜓、山雀落脚和摘花都按它找位置。 */
export function lookHeight(look: Exclude<PlantLook, 'flower'>, growth: number): number {
  const full = LOOK_META[look].height;
  // 雪猫分段长：雪堆 → 两个雪球 → 长出耳朵
  if (look === 'snowcat') return 5 + 5 * unit(growth) + 14 * unit(growth - 1) + 8 * unit((growth - 2) / 0.85);
  return 7 + (full - 7) * unit(growth / 2.6);
}

/** 雪猫和南瓜沉甸甸的，拖窗、路过时只晃花草的三成 */
export const lookSway = (look: PlantLook) => (look === 'snowcat' || look === 'pumpkin' ? 0.3 : look === 'holly' ? 0.6 : 1);
