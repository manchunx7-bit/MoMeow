import type { Expression, SoundKey, TrickId } from '../pets/types';

export const POP_AT = 2.46;
export const PRESS_AT = [1.06, 1.48, 1.86, 2.22, 2.55, 2.86];
export const SQUISH_AT = 3.6;
export const TOSS_AT = 2.22;

interface Routine {
  seconds: number;
  sounds: readonly (readonly [number, SoundKey, number])[];
  expression(t: number): Expression;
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
};
