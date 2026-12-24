import type { Expression, PetState, SoundKey, TrickId } from '../pets/types';

export const POP_AT = 2.46;
export const PRESS_AT = [1.06, 1.48, 1.86, 2.22, 2.55, 2.86];
export const SQUISH_AT = 3.6;
export const TOSS_AT = 2.22;
/** 三下入定，五下越敲越急，最后一下是偷吃完补的。 */
export const KNOCK_AT = [0.86, 1.4, 1.9, 2.26, 2.54, 2.77, 2.96, 3.13, 5.26];
/** 第八下敲出的「+1」没有飘走，被它一口吃掉。 */
export const SNACK_KNOCK = 7;
export const BITE_AT = 3.98;
export const DEMERIT_AT = 4.36;
/** 灵魂飘到头顶另一侧时被一爪揪住。点一下灵魂，会直接跳到这一刻。 */
export const SNATCH_AT = 3.25;
export const SLURP_AT = 3.98;
export const HICCUP_AT = 4.62;
export const FLIP_AT = 2;
export const CRASH_AT = 2.55;
/** 掀完又默默扶正，拍两下当作没事。 */
export const PAT_AT = [4.52, 4.72];
export const COUGH_AT = [0.55, 1.1, 1.65];
export const SPIT_AT = 2.4;
export const CRACK_AT = 3.1;
/** 签条正对着你的这段时间可以点它重抽，每次重抽都从亮签这一刻再看一遍。 */
export const SHOW_AT = 3.95;
export const SLIP_SPAN = [3.55, 4.82] as const;
export const MAX_REDRAWS = 2;
export const FORTUNES = ['宜摸鱼', '宜干饭', '宜躺平', '忌加班', '宜早睡', '忌开会'];

/** 周五多半宜摸鱼，夜里多半宜早睡。重抽时不会抽到同一条。 */
export function drawFortune(last = -1, now = new Date()): number {
  const hint = now.getHours() >= 22 || now.getHours() < 5 ? 4 : now.getDay() === 5 ? 0 : -1;
  if (hint >= 0 && hint !== last && Math.random() < 0.5) return hint;
  const rest = FORTUNES.map((_, i) => i).filter(i => i !== last);
  return rest[Math.floor(Math.random() * rest.length)];
}

/** 引体向上：前两个的最高点、第三个卡在半路的时段。这段时间点一下猫，就能托它上去。 */
export const PULL_AT = [1.95, 3.2];
export const STUCK_SPAN = [4.2, 5.6] as const;
export const COUNT_AT = STUCK_SPAN[1] + 0.24;
/** 晾猫：两个夹子夹住的时刻，以及可以点夹子的时段。末尾有一个夹子自己崩开。 */
export const CLIP_AT = [1.15, 1.42];
export const DRY_SPAN = [1.7, 5.2] as const;
export const DRY_SHAKE_AT = 7.45;
/** 走钢丝：侧着小步走的时段。走完或者摔下去，都从末尾那一刻接上收场。 */
export const ROPE_SPAN = [0.9, 8.2] as const;

/** 只能在窗沿上表演的动作。身体会垂到窗沿下面，下方也要留出这么多像素。 */
export const LEDGE_TRICKS: ReadonlySet<TrickId> = new Set<TrickId>(['chinUp', 'airDry', 'tightrope']);
export const LEDGE_ROOM = { side: 78, below: 124 } as const;
/** 这一刻猫是不是垂在窗沿下面：从扒住窗沿开始，到爬回来站稳为止。走钢丝只有摔下去才算。 */
export function dangling(trick: { id: TrickId; time: number; fellAt?: number }): boolean {
  const t = trick.time;
  if (trick.id === 'chinUp') return t > 0.3 && t < 7.1;
  if (trick.id === 'airDry') return t > 0.2 && t < 7.4;
  return trick.id === 'tightrope' && trick.fellAt !== undefined && t < 10.35;
}

/** 不出声时，掀桌像在发脾气，咳毛球像不舒服，所以只在点播时表演。 */
export const ASKED_ONLY: ReadonlySet<TrickId> = new Set<TrickId>(['tableFlip', 'hairballFortune']);
/** 戳破泡泡、点到灵魂后，直接接上的时刻。 */
export const POKED_TO: Partial<Record<TrickId, number>> = {
  bubblegum: POP_AT, soulOut: SNATCH_AT, chinUp: STUCK_SPAN[1], airDry: DRY_SPAN[1],
};

interface Routine {
  seconds: number;
  sounds: readonly (readonly [number, SoundKey, number])[];
  expression(t: number, trick?: PetState['trick']): Expression;
}

export const TRICKS: Record<TrickId, Routine> = {
  bubblegum: {
    seconds: 4.12,
    sounds: [[POP_AT, 'pop', 0.58]],
    expression: t => t < 0.4 ? 'neutral' : t < 2.1 ? 'hunt' : t < POP_AT ? 'attentive'
      : t < 3.08 ? 'surprised' : t < 3.72 ? 'happy' : 'neutral',
  },
  knead: {
    seconds: 4.9,
    sounds: [...PRESS_AT.map(t => [t, 'tap', 0.22] as const), [SQUISH_AT, 'tap', 0.46]],
    expression: t => t < 1.1 ? 'attentive' : t < 3 ? 'blissful' : t < 3.35 ? 'hunt'
      : t < 3.86 ? 'happy' : t < 4.25 ? 'surprised' : t < 4.62 ? 'happy' : 'neutral',
  },
  groove: {
    seconds: 4.36,
    sounds: [[0.56, 'jingle', 0.28], [3.04, 'jingle', 0.32]],
    expression: t => t < 0.45 ? 'neutral' : t < 1.66 ? 'happy' : t < 2.12 ? 'smug'
      : t < 3.18 ? 'happy' : t < 3.69 ? 'surprised' : 'neutral',
  },
  starMagic: {
    seconds: 4.7,
    sounds: [[0.76, 'sparkle', 0.32], [TOSS_AT, 'sparkle', 0.6]],
    expression: t => t < 1.34 ? 'attentive' : t < 1.94 ? 'smug' : t < 2.3 ? 'happy'
      : t < 3.54 ? 'hunt' : t < 4.22 ? 'happy' : 'neutral',
  },
  woodenFish: {
    seconds: 5.96,
    sounds: [
      [0.14, 'pop', 0.3],
      ...KNOCK_AT.map((t, i) => [t, 'woodfish', i < 3 ? 0.5 : i <= SNACK_KNOCK ? 0.4 + 0.05 * i : 0.45] as const),
      [BITE_AT, 'crunch', 0.5],
      [DEMERIT_AT + 0.08, 'question', 0.4],
    ],
    expression: t => t < 0.36 ? 'neutral' : t < 2.3 ? 'asleep' : t < 3.2 ? 'happy' : t < BITE_AT - 0.04 ? 'hunt'
      : t < DEMERIT_AT ? 'blissful' : t < 4.84 ? 'surprised' : t < 5.1 ? 'smug' : t < 5.64 ? 'asleep' : 'neutral',
  },
  soulOut: {
    seconds: 5.4,
    sounds: [
      [1, 'yawn', 0.35], [1.35, 'soul', 0.45], [2.55, 'sparkle', 0.25], [SNATCH_AT, 'jingle', 0.3],
      [3.42, 'swat', 0.35], [3.74, 'swat', 0.4], [SLURP_AT + 0.02, 'lick', 0.55], [4.18, 'pop', 0.35],
      [HICCUP_AT + 0.02, 'question', 0.35],
    ],
    expression: t => t < 0.95 ? 'neutral' : t < SNATCH_AT ? 'sleepy' : t < 4.18 ? 'hunt' : t < 4.58 ? 'surprised'
      : t < 4.95 ? 'smug' : t < 5.15 ? 'happy' : 'neutral',
  },
  tableFlip: {
    seconds: 5.5,
    sounds: [
      [0.4, 'pop', 0.25], [1.25, 'annoyed', 0.4], [FLIP_AT, 'swat', 0.6], [FLIP_AT + 0.02, 'yowl', 0.35],
      [CRASH_AT, 'clatter', 0.7], [3.9, 'tap', 0.3], [4.05, 'skid', 0.15],
      ...PAT_AT.map(t => [t, 'tap', 0.25] as const), [4.85, 'mrrp', 0.35],
    ],
    expression: t => t < 0.7 ? 'neutral' : t < 1.2 ? 'attentive' : t < 1.4 ? 'hunt' : t < FLIP_AT ? 'angry'
      : t < 2.95 ? 'surprised' : t < 3.4 ? 'neutral' : t < 4.4 ? 'attentive' : t < 5 ? 'happy' : 'neutral',
  },
  hairballFortune: {
    seconds: 5.9,
    sounds: [
      ...COUGH_AT.map((t, i) => [t, 'hack', 0.3 + 0.15 * i] as const), [SPIT_AT, 'hack', 0.9], [SPIT_AT + 0.02, 'pop', 0.5],
      [2.72, 'tap', 0.3], [2.86, 'tap', 0.15], [CRACK_AT + 0.02, 'pop', 0.3], [3.32, 'sparkle', 0.55],
      [SHOW_AT + 0.1, 'mrrp', 0.4], [5.2, 'pop', 0.25],
    ],
    expression: t => t < 0.45 ? 'neutral' : t < 0.9 ? 'surprised' : t < 1.95 ? 'sad' : t < 2.7 ? 'surprised'
      : t < 3.3 ? 'curious' : t < SHOW_AT ? 'attentive' : t < 4.85 ? 'smug' : t < 5.4 ? 'happy' : 'neutral',
  },
  chinUp: {
    seconds: 8.5,
    sounds: [
      [0.5, 'tap', 0.2], [0.62, 'tap', 0.2], ...PULL_AT.map(t => [t, 'pop', 0.35] as const),
      [4.35, 'annoyed', 0.3], [COUNT_AT, 'pop', 0.45], [7.02, 'land', 0.2], [7.4, 'mrrp', 0.4],
    ],
    expression: (t, trick) => t < 0.5 ? 'neutral' : t < 1.35 ? 'attentive' : t < 3.95 ? 'hunt' : t < 4.95 ? 'angry'
      : t < STUCK_SPAN[1] ? 'attentive' : t < 6.4 ? (trick?.poppedAt === undefined ? 'smug' : 'happy')
      : t < 7.1 ? 'attentive' : t < 8.2 ? 'smug' : 'neutral',
  },
  airDry: {
    seconds: 9.1,
    sounds: [
      ...CLIP_AT.map(t => [t, 'cupTap', 0.4] as const), [2, 'yawn', 0.25],
      [DRY_SPAN[1], 'pop', 0.5], [DRY_SPAN[1] + 0.12, 'question', 0.4], [6.5, 'tap', 0.3], [7.3, 'land', 0.2], [8.2, 'sparkle', 0.35],
    ],
    expression: t => t < 0.4 ? 'neutral' : t < 1.55 ? 'attentive' : t < 2.2 ? 'sleepy' : t < DRY_SPAN[1] ? 'blissful'
      : t < 6.2 ? 'surprised' : t < 7.3 ? 'attentive' : t < 8.8 ? 'happy' : 'neutral',
  },
  tightrope: {
    seconds: 11,
    sounds: [[0.42, 'pop', 0.3]],
    expression: (t, trick) => {
      if (t < 0.4) return 'neutral';
      if (t < ROPE_SPAN[1]) return Math.abs(trick?.sway ?? 0) > 0.24 ? 'surprised' : 'attentive';
      if (trick?.fellAt !== undefined) return t < 9.3 ? 'surprised' : t < 9.8 ? 'sad' : t < 10.3 ? 'attentive' : 'smug';
      return t < 10.6 ? 'happy' : 'neutral';
    },
  },
};
