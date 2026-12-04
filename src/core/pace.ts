import type { Activity, PetState } from '../pets/types';

/**
 * 画面节奏（帧/秒）。动画都按真实时间推进，降帧只是少画几次，动作的快慢不变。
 * 透明置顶窗口每画一帧都要光栅化并重新合成，平静时少画能明显省电。
 */
export const PACE = { lively: 60, calm: 30, asleep: 20 } as const;

/** 身体基本不动、只有呼吸和小动作的状态，30 帧已经足够顺滑。 */
const CALM: ReadonlySet<Activity> = new Set<Activity>([
  'idle', 'loaf', 'groom', 'typing', 'eat', 'sulk', 'yawn', 'stretch', 'angry', 'facepaw', 'peek',
]);

/**
 * `busy`：有人正在和它互动，或者画面上有快速变化（拖动、特效层、光标在猫附近移动、纸箱等），
 * 这时一律用最高帧率。
 */
export function frameRate(state: PetState, busy: boolean): number {
  if (busy || state.airborne > 0 || state.moveSpeed !== 0 || state.headPet || state.nuzzle) return PACE.lively;
  if (state.activity === 'sleep') return PACE.asleep;
  // 钓鱼时只有等鱼这一段是浮漂慢慢起伏，其余抛竿、扬竿、飞鱼都要满帧。
  if (state.activity === 'fishing') return state.fishing?.phase === 'wait' && state.fishing.dip < 0.05 ? PACE.calm : PACE.lively;
  return CALM.has(state.activity) ? PACE.calm : PACE.lively;
}
