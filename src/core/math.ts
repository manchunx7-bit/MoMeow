export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number) => clamp((v - a) / (b - a), 0, 1);
export const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
export const randInt = (lo: number, hi: number) => Math.floor(rand(lo, hi + 1));
export const chance = (p: number) => Math.random() < p;
export const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];

/**
 * 在 fn 执行期间用固定种子的伪随机数替换 Math.random（xorshift32），执行完恢复。
 * 双猫演出由特效层和主窗口各自模拟一份：同一时刻用同一个种子，眨眼、抖耳朵这些随机小动作两边完全一致，
 * 两个窗口交接时画面才能严丝合缝。
 */
export function withSeed<T>(seed: number, fn: () => T): T {
  const original = Math.random;
  let s = seed >>> 0 || 0x9e3779b9;
  Math.random = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

/** 双猫演出某一时刻的随机种子：演出 id + 演出时间（按 1/600 秒取整，两个窗口收到的是同一个浮点数） */
export function duoSeed(id: number, time: number): number {
  return (Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(Math.round(time * 600) + 7, 0x85ebca6b)) >>> 0;
}

/** 帧率无关的指数趋近：每秒趋近 rate 比例 */
export const damp = (cur: number, target: number, rate: number, dt: number) =>
  lerp(cur, target, 1 - Math.exp(-rate * dt));

export const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** 按权重随机选择 */
export function weightedPick<K extends string>(weights: Partial<Record<K, number>>): K {
  const entries = Object.entries(weights) as [K, number][];
  const total = entries.reduce((s, [, w]) => s + Math.max(0, w), 0);
  let r = Math.random() * total;
  for (const [k, w] of entries) {
    r -= Math.max(0, w);
    if (r <= 0) return k;
  }
  return entries[0][0];
}

/** 轻量 1D 值噪声，用于呼吸、微动等"不机械"的随机摆动 */
export function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const h = (n: number) => {
    const s = Math.sin((n + seed * 101.7) * 127.1) * 43758.5453;
    return s - Math.floor(s);
  };
  const u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u) * 2 - 1;
}

/** 欠阻尼弹簧：带 overshoot 的回弹，让动作有"肉感" */
export class Spring {
  value: number;
  velocity = 0;
  target: number;
  constructor(
    initial = 0,
    public stiffness = 180,
    public damping = 14,
  ) {
    this.value = initial;
    this.target = initial;
  }
  update(dt: number): number {
    // 半隐式欧拉，分步积分防止大 dt 时爆炸
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const a = (this.target - this.value) * this.stiffness - this.velocity * this.damping;
      this.velocity += a * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
  impulse(v: number) {
    this.velocity += v;
  }
  snap(v: number) {
    this.value = this.target = v;
    this.velocity = 0;
  }
}

export class Spring2 {
  x: Spring;
  y: Spring;
  constructor(x = 0, y = 0, stiffness = 180, damping = 14) {
    this.x = new Spring(x, stiffness, damping);
    this.y = new Spring(y, stiffness, damping);
  }
  setTarget(x: number, y: number) {
    this.x.target = x;
    this.y.target = y;
  }
  update(dt: number) {
    this.x.update(dt);
    this.y.update(dt);
  }
}
