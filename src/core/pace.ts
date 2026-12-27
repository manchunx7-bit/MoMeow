import type { Activity, PetState } from '../pets/types';

/**
 * 画面节奏（帧/秒）。动画都按真实时间推进，降帧只是少画几次，动作的快慢不变。
 * 透明置顶窗口每画一帧都要光栅化并重新合成，平静时少画能明显省电。
 */
export const PACE = {
  lively: 60,
  /** 幅度不大但一直在动：舔毛、吃东西、伸懒腰、敲键盘，以及花草、飘字、小粒子 */
  gentle: 30,
  /** 坐着、揣手发呆，只有呼吸和尾巴尖在动 */
  calm: 20,
  asleep: 15,
} as const;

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
  /** 长时间无人使用（1 小时）：猫咪静默休眠，只保留极低频率的呼吸渲染。 */
  hibernateAfter: 3600,
  hibernate: 5,
} as const;

/** 单帧最大模拟步长（秒）。低帧率时放宽，动作快慢才不随帧率变化；最长 0.1 秒保证物理和插值稳定。 */
export function maxStep(pace: number): number {
  return Math.min(0.1, Math.max(0.05, 1.25 / pace));
}

/** 安静待着。眨眼、甩尾、换姿势时主循环会临时提到满帧，不受这里影响。 */
const CALM: ReadonlySet<Activity> = new Set<Activity>(['idle', 'loaf']);
/** 原地的小动作，30 帧已经足够顺滑。 */
const GENTLE: ReadonlySet<Activity> = new Set<Activity>([
  'groom', 'typing', 'eat', 'sulk', 'yawn', 'stretch', 'angry', 'facepaw', 'peek',
]);

/**
 * `busy`：有人正在和它互动，或者画面上有快速变化（拖动、特效层、光标在猫附近移动、纸箱等），
 * 这时一律用最高帧率。
 */
export function frameRate(state: PetState, busy: boolean, userIdle = 0): number {
  if (busy || state.headPet || state.nuzzle || state.follow?.play) return PACE.lively;
  const base = baseRate(state);
  if (userIdle >= AWAY.hibernateAfter && state.activity === 'sleep') return Math.min(base, AWAY.hibernate);
  if (userIdle >= AWAY.longAfter && base < PACE.lively) return Math.min(base, AWAY.long);
  if (userIdle >= AWAY.after) return Math.min(base, state.activity === 'sleep' ? AWAY.asleep : base < PACE.lively ? AWAY.calm : base);
  return base;
}

function baseRate(state: PetState): number {
  if (state.airborne > 0 || state.moveSpeed !== 0 || state.ledgeSurf || state.ledgeHang || state.airRighting || state.bellyTrap) return PACE.lively;
  if (state.activity === 'sleep') return PACE.asleep;
  // 钓鱼时只有等鱼这一段是浮漂慢慢起伏，其余抛竿、扬竿、飞鱼都要满帧。
  if (state.activity === 'fishing') return state.fishing?.phase === 'wait' && state.fishing.dip < 0.05 ? PACE.gentle : PACE.lively;
  if (CALM.has(state.activity)) return PACE.calm;
  return GENTLE.has(state.activity) ? PACE.gentle : PACE.lively;
}
