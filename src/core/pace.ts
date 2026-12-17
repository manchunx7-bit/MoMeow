import type { Activity, PetState } from '../pets/types';

/**
 * 画面节奏（帧/秒）。动画都按真实时间推进，降帧只是少画几次，动作的快慢不变。
 * 透明置顶窗口每画一帧都要光栅化并重新合成，平静时少画能明显省电。
 */
export const PACE = { lively: 60, calm: 30, asleep: 15 } as const;

/**
 * 没人在看时（键鼠长时间没动）进一步降帧：挂一整夜也不必按平时的节奏画。
 * 一有输入，主循环立即回到正常帧率。
 */
export const AWAY = {
  /** 键鼠空闲多少秒算是离开了座位。 */
  after: 120,
  calm: 20,
  asleep: 10,
  /** 空闲更久（多半是人走了或锁屏了）：安静的状态都只画一点点；跑跳中仍然满帧，免得大步长出错。 */
  longAfter: 600,
  long: 10,
} as const;

/** 单帧最大模拟步长（秒）。低帧率时放宽，动作快慢才不随帧率变化；最长 0.1 秒保证物理和插值稳定。 */
export function maxStep(pace: number): number {
  return Math.min(0.1, Math.max(0.05, 1.25 / pace));
}

/** 身体基本不动、只有呼吸和小动作的状态，30 帧已经足够顺滑。 */
const CALM: ReadonlySet<Activity> = new Set<Activity>([
  'idle', 'loaf', 'groom', 'typing', 'eat', 'sulk', 'yawn', 'stretch', 'angry', 'facepaw', 'peek',
]);

/**
 * `busy`：有人正在和它互动，或者画面上有快速变化（拖动、特效层、光标在猫附近移动、纸箱等），
 * 这时一律用最高帧率。
 */
export function frameRate(state: PetState, busy: boolean, userIdle = 0): number {
  if (busy || state.headPet || state.nuzzle) return PACE.lively;
  const base = baseRate(state);
  if (userIdle >= AWAY.longAfter && base < PACE.lively) return Math.min(base, AWAY.long);
  if (userIdle >= AWAY.after) return Math.min(base, state.activity === 'sleep' ? AWAY.asleep : base === PACE.calm ? AWAY.calm : base);
  return base;
}

function baseRate(state: PetState): number {
  if (state.airborne > 0 || state.moveSpeed !== 0 || state.ledgeSurf || state.ledgeHang || state.airRighting || state.bellyTrap) return PACE.lively;
  if (state.activity === 'sleep') return PACE.asleep;
  // 钓鱼时只有等鱼这一段是浮漂慢慢起伏，其余抛竿、扬竿、飞鱼都要满帧。
  if (state.activity === 'fishing') return state.fishing?.phase === 'wait' && state.fishing.dip < 0.05 ? PACE.calm : PACE.lively;
  return CALM.has(state.activity) ? PACE.calm : PACE.lively;
}
