import { clamp } from './math';

/**
 * 窗沿上积着的那层东西（冬天是雪，秋天是落叶）
 * ------------------------------------------------------------
 * 沿窗沿每 COVER_CELL 像素记一个厚度，0~3 对应三层。位置从窗口左端量起，
 * 所以拖窗口、拉右边框时，雪都老老实实待在原来的地方。
 *
 * 所有方法返回「画面有没有变」：不变就不用惊动全屏特效层。
 */
export const COVER_CELL = 6;
export const COVER_MAX = 3;
/** 一层有多高（逻辑像素） */
export const COVER_PX = 3.2;
/** 一次至少攒这么厚才往上加：约 0.1 像素，看不出跳变，又不用每帧重画 */
const STEP = 0.04;

export interface CoverPiece {
  /** 到窗口左端的距离 */
  off: number;
  depth: number;
}

const covered = (i: number, span: readonly [number, number] | null) =>
  !!span && (i + 1) * COVER_CELL > span[0] && i * COVER_CELL < span[1];

export class LedgeCover {
  depth: number[] = [];
  private pending = 0;

  get mean(): number {
    return this.depth.length ? this.depth.reduce((a, b) => a + b, 0) / this.depth.length : 0;
  }

  get empty(): boolean {
    return !this.depth.some((d) => d > 0.05);
  }

  clear() {
    this.depth = [];
    this.pending = 0;
  }

  resize(width: number): boolean {
    const n = Math.max(1, Math.ceil(width / COVER_CELL));
    if (n === this.depth.length) return false;
    // 刚拉宽出来的那段窗沿还是空的，等下一阵再积上
    while (this.depth.length < n) this.depth.push(0);
    this.depth.length = n;
    return true;
  }

  at(off: number): number {
    return this.depth[Math.floor(off / COVER_CELL)] ?? 0;
  }

  /** 除了猫正压着的那一段，还有没有不到 `level` 厚的地方 */
  thinner(level: number, skip: readonly [number, number] | null): boolean {
    return this.depth.some((d, i) => d < level - 0.03 && !covered(i, skip));
  }

  /** 均匀地积起来，坑洼处填得快些。`top` 是这一回最多积到多厚；`skip` 是猫正压着的那一段。 */
  fall(amount: number, top = COVER_MAX, skip: readonly [number, number] | null = null): boolean {
    this.pending += amount;
    if (this.pending < STEP) return false;
    const add = this.pending;
    this.pending = 0;
    const mean = this.mean;
    let changed = false;
    for (let i = 0; i < this.depth.length; i++) {
      const d = this.depth[i];
      if (d >= top || covered(i, skip)) continue;
      this.depth[i] = Math.min(top, d + add * clamp(1 + (mean - d) * 0.8, 0.4, 2.2));
      changed = true;
    }
    return changed;
  }

  /** 一片雪花、一片叶子落在这里 */
  land(off: number, amount: number): boolean {
    const i = Math.floor(off / COVER_CELL);
    if (i < 0 || i >= this.depth.length) return false;
    for (const [j, k] of [[i - 1, 0.5], [i, 1], [i + 1, 0.5]] as const) {
      if (j >= 0 && j < this.depth.length) this.depth[j] = Math.min(COVER_MAX, this.depth[j] + amount * k);
    }
    return true;
  }

  /** 一个脚印 */
  print(off: number): boolean {
    const i = Math.floor(off / COVER_CELL);
    if (!(this.depth[i] > 0.25)) return false;
    this.depth[i] *= 0.42;
    return true;
  }

  /** 身子压着的地方慢慢陷下去，两边挤出一道矮矮的边 */
  press(off: number, half: number, floor: number, dt: number): boolean {
    let changed = false;
    const from = Math.max(0, Math.floor((off - half) / COVER_CELL));
    const to = Math.min(this.depth.length - 1, Math.floor((off + half) / COVER_CELL));
    for (let i = from; i <= to; i++) {
      const u = Math.abs((i + 0.5) * COVER_CELL - off) / half;
      const deep = floor + (COVER_MAX - floor) * clamp((u - 0.72) / 0.28, 0, 1);
      if (this.depth[i] <= deep + 0.01) continue;
      this.depth[i] = Math.max(deep, this.depth[i] - 1.4 * dt);
      changed = true;
    }
    return changed;
  }

  /** 取走一段（像素范围），返回掉下来的一块块 */
  take(from: number, to: number): CoverPiece[] {
    const a = Math.max(0, Math.floor(from / COVER_CELL));
    const b = Math.min(this.depth.length, Math.ceil(to / COVER_CELL));
    const pieces: CoverPiece[] = [];
    for (let i = a; i < b; i += 4) {
      let sum = 0;
      for (let j = i; j < Math.min(b, i + 4); j++) {
        sum += this.depth[j];
        this.depth[j] = 0;
      }
      if (sum > 0.3) pieces.push({ off: (Math.min(b, i + 4) + i) * COVER_CELL / 2, depth: Math.min(COVER_MAX, sum / 3) });
    }
    return pieces;
  }

  /** 滑落一小段：优先从迎风那一头松动，只滑掉最上面的，留薄薄一层 */
  slip(at: number, cells = 4): CoverPiece | null {
    const start = clamp(Math.floor(at / COVER_CELL), 0, Math.max(0, this.depth.length - cells));
    let sum = 0;
    for (let i = start; i < Math.min(this.depth.length, start + cells); i++) {
      const loose = Math.max(0, this.depth[i] - 0.35);
      sum += loose;
      this.depth[i] -= loose;
    }
    return sum > 0.4 ? { off: (start + cells / 2) * COVER_CELL, depth: Math.min(COVER_MAX, sum / cells + 0.4) } : null;
  }

  /** 传给特效层的精简版：0~30 的整数 */
  get packed(): number[] {
    return this.depth.map((d) => Math.round(d * 10));
  }
}
