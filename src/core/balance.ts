import { clamp } from './math';

/** 歪过这个角度（弧度）就站不住了。 */
export const TOPPLE = 0.52;
/** 窗口横移 1 像素，等于把脚下挪走多少弧度。 */
const PER_PIXEL = 0.0062;

/**
 * 走钢丝：一根倒立的摆。猫自己会往回扳，但越走越累，扳不住的部分要靠你帮忙。
 * angle 向右歪为正。窗口往它歪的那边拖，脚就重新回到身体下面，和用手指顶扫帚一样。
 */
export class Balance {
  angle = 0;
  private vel = 0;
  private time = 0;
  private slide = 0;
  private gustAt = 0.7;

  /** steady：自己玩的时候只晃不摔。 */
  constructor(private readonly steady: boolean, private readonly random: () => number = Math.random) {}

  get toppled() { return Math.abs(this.angle) >= TOPPLE; }

  /** 窗口这一帧横移了多少像素 */
  shift(dx: number) { this.slide += dx; }

  /** 从 side 这一侧推一把，身体往另一侧回 */
  nudge(side: 1 | -1) { this.vel -= side * 1.2; }

  step(dt: number) {
    this.time += dt;
    const moved = this.slide * (1 - Math.exp(-16 * dt));
    this.slide -= moved;
    this.angle -= moved * PER_PIXEL;
    if (this.time >= this.gustAt) {
      // 朝已经歪着的那边多晃一点，摔之前总看得出要往哪边倒。
      const side = this.random() < 0.5 + Math.sign(this.angle) * 0.2 ? 1 : -1;
      this.vel += side * (0.32 + 0.24 * this.random());
      this.gustAt = this.time + 0.9 + 0.7 * this.random();
    }
    const tired = this.steady ? 0 : clamp((this.time - 0.8) / 2.6, 0, 1);
    const pull = 7.5 * (1.7 - 1.0 * tired);
    this.vel += (7.5 * Math.sin(this.angle) - pull * this.angle - (2.2 - 0.7 * tired) * this.vel) * dt;
    this.angle = clamp(this.angle + this.vel * dt, -0.62, 0.62);
    if (this.steady && Math.abs(this.angle) > 0.3) {
      this.angle = Math.sign(this.angle) * 0.3;
      this.vel *= -0.2;
    }
  }
}

/** 晾在窗沿上的猫：窗口一动，身体就落在后面，再慢慢荡回来。 */
export class Pendulum {
  angle = 0;
  private vel = 0;

  shift(dx: number) { this.vel += dx * 0.022; }

  step(dt: number) {
    this.vel += (-24 * this.angle - 1.5 * this.vel) * dt;
    this.angle = clamp(this.angle + this.vel * dt, -0.6, 0.6);
  }
}
