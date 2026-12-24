/** 猫窝目录。换新窝：在这里登记一条，再到 pets/sumi/beds.ts 画出窝的后层和前层。 */
export const BEDS = {
  cloud: { name: '云朵绒窝', hint: '软乎乎的一圈，陷进去就不想起' },
  basket: { name: '藤编篮', hint: '垫着小格子布，有晒过太阳的味道' },
  melon: { name: '西瓜窝', hint: '半个大西瓜，夏天睡最凉快' },
  can: { name: '鱼罐头', hint: '梦里全是鱼，醒来发现是空的' },
} as const;

export type BedId = keyof typeof BEDS;
export const BED_IDS = Object.keys(BEDS) as BedId[];
export const DEFAULT_BED: BedId = 'cloud';
export const isBedId = (value: unknown): value is BedId => typeof value === 'string' && (BED_IDS as string[]).includes(value);

/** 进窝的节奏（秒）：窝撑开、跳进去 → 踩奶 → 哈欠 → 趴下 */
export const NEST = {
  land: 0.34,
  knead: [0.62, 2.35],
  yawn: [2.4, 3.6],
  curl: [3.35, 4.6],
  shut: 3.95,
  asleep: 4.75,
  /** 踩奶每一下的间隔 */
  beat: 0.29,
} as const;

/** 窝的半宽和左右留白（舞台像素），挑位置时用 */
export const NEST_ROOM = 116;
