import { DEFAULT_BED, NEST, type BedId } from '../../core/bed';
import { clamp, damp, easeInOut, invLerp, lerp, Spring } from '../../core/math';
import type { PetState, Vec2 } from '../types';
import { BED_HALF, rimAt } from './beds';

const approach = (v: number, to: number, step: number) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
const ramp = (a: number, b: number, v: number) => easeInOut(clamp(invLerp(a, b, v), 0, 1));

/** 一只爪子搭上窝沿：先从沿后抬起来，再翻过沿落下。over 之后要画在窝沿前面。 */
export interface RimPaw extends Vec2 { over: boolean; show: number }

/** 窝里的姿势：窝撑开、踩奶、蜷下、翻身、起身，全部连续变化，随时可以被打断。 */
export class NestPose {
  bed: BedId = DEFAULT_BED;
  /** 窝撑开的程度 */
  pop = new Spring(0, 210, 17);
  /** 窝被压扁的程度 */
  squish = new Spring(0, 260, 15);
  /** 0 坐在窝里，1 完全蜷下 */
  curl = 0;
  /** 1 头在左、身子在右；翻身时经过 0 */
  side = 1;
  yawn = 0;
  /** 左右爪往下踩的深度 */
  press = { l: 0, r: 0 };
  /** 踩在软垫上，比地面高一点 */
  lift = 0;
  /** 鼻涕泡大小 */
  bubble = 0;
  private c = 0;
  private turn = 1;
  private turnTo = 1;
  private paws = 0;
  private foot = 0;
  private burst = 1;
  private inside = false;
  private landed = true;

  /** 猫还在窝里（含正在起身） */
  get holding() { return this.inside; }
  get visible() { return this.inside || this.pop.value > 0.02; }
  get moving() {
    return this.visible && ((this.c > 0 && this.c < 1) || Math.abs(this.turn - this.turnTo) > 0.001 || !this.inside ||
      Math.abs(this.pop.velocity) > 0.05 || Math.abs(this.squish.velocity) > 0.05 || (this.paws > 0 && this.paws < 1) ||
      this.press.l > 0.01 || this.press.r > 0.01 || this.yawn > 0 || (this.burst > 0 && this.burst < 1) || (this.bubble > 0 && this.c < 1));
  }

  /** 返回 true：这一帧猫离开了窝，让身体跟着蹦一下 */
  update(dt: number, s: PetState, breath: number): boolean {
    const n = s.nest;
    if (!n && !this.visible) return false;
    const time = n?.phase === 'enter' ? n.time : Infinity;
    if (n) {
      if (!this.inside) {
        this.inside = true;
        this.turn = this.turnTo = n.side;
        this.landed = false;
      }
      // 睡着时换窝：新窝从身下弹一下撑开。
      if (this.bed !== n.bed && this.pop.value > 0.5) this.pop.value = 0.86;
      this.bed = n.bed;
      this.turnTo = n.side;
    }
    const down = n?.phase === 'asleep' || (n?.phase === 'enter' && time > NEST.curl[0]);
    // 哄睡、醒来慢慢来；被拎起或受惊时一下子弹起来。
    const rate = down && n ? 1 / (NEST.curl[1] - NEST.curl[0]) : n ? 1 / 0.85 : 1 / 0.17;
    const before = this.c;
    this.c = approach(this.c, down && n ? 1 : 0, dt * rate);
    if (before < 0.7 && this.c >= 0.7) this.squish.impulse(1.5);
    this.turn = approach(this.turn, this.turnTo, dt * 2 / 1.5);
    this.side = Math.sin(this.turn * Math.PI / 2);
    // 翻身翻到一半，头和身子略微撑起来。
    this.curl = easeInOut(this.c) * (1 - 0.24 * (1 - Math.abs(this.side)));

    if (!this.landed && time > NEST.land) {
      this.landed = true;
      this.squish.impulse(2.6);
    }
    const [k0, k1] = NEST.knead;
    const kneading = time > k0 && time < k1;
    const beat = (time - k0) / NEST.beat;
    const stroke = kneading ? Math.sin(Math.PI * (beat % 1)) ** 2 : 0;
    const left = Math.floor(beat) % 2 === 0;
    this.press.l = damp(this.press.l, left ? stroke : 0, 26, dt);
    this.press.r = damp(this.press.r, left ? 0 : stroke, 26, dt);
    this.yawn = time < Infinity ? Math.sin(Math.PI * clamp(invLerp(NEST.yawn[0], NEST.yawn[1], time), 0, 1)) ** 2 : 0;

    this.paws = approach(this.paws, n && time > NEST.land + 0.05 ? 1 : 0, dt / (n ? 0.3 : 0.12));
    this.foot = approach(this.foot, n && this.c > 0.62 ? 1 : 0, dt / (n ? 0.4 : 0.12));
    this.lift = damp(this.lift, n ? 7 : 0, n ? 14 : 20, dt);

    let left_ = false;
    if (!n && this.inside && this.c <= 0) {
      this.inside = false;
      left_ = true;
    }
    // 被打断时不等身子完全展开，窝就开始收。
    this.pop.target = n || (this.inside && this.c > 0.5) ? 1 : 0;
    this.pop.stiffness = n ? 210 : 330;
    this.pop.damping = n ? 17 : 34;
    this.pop.update(dt);
    this.squish.target = 0.35 * this.curl + 0.55 * Math.max(this.press.l, this.press.r);
    this.squish.update(dt);

    // 睡熟后偶尔冒个鼻涕泡，跟着呼吸一鼓一缩；醒来那一下啵地破掉。
    const deep = n?.phase === 'asleep' && this.c >= 1 && Math.abs(this.side) > 0.98;
    if (deep) {
      const cycle = (n.time + 5) % 17;
      const show = ramp(3, 5, cycle) * (1 - ramp(15.2, 15.5, cycle));
      this.bubble = show * (0.62 + 0.38 * Math.sin(breath));
      this.burst = this.bubble > 0.25 ? 0 : 1;
    } else if (this.burst < 1) this.burst = Math.min(1, this.burst + dt / 0.26);
    else this.bubble = 0;
    return left_;
  }

  /** 鼻涕泡破掉的进度，0 还鼓着，1 已经没了 */
  get burstAt() { return this.burst; }

  /** 蜷好时头心的位置，下巴正好搁在窝沿上 */
  headRest(chin: number): Vec2 {
    const x = -27 * this.side;
    const rise = 13 * (1 - Math.abs(this.side));
    return { x, y: rimAt(x) + 8 + 2 * this.squish.value - chin - rise };
  }

  private over(x: number, show: number, sink: number): RimPaw {
    // 前半程在沿后往上抬，后半程翻过来落下。
    const rim = rimAt(x) + 2 * this.squish.value;
    const y = show < 0.5 ? lerp(rim + 14, rim - 13, easeInOut(show * 2)) : lerp(rim - 13, rim + sink, easeInOut(show * 2 - 1));
    return { x, y, over: show >= 0.5, show };
  }

  /** 左右前爪：坐着时并排踩在窝沿上，趴下后一只露在脸旁边，一只垫在下巴底下 */
  forePaws(): [RimPaw, RimPaw] {
    const c = this.curl, head = -27 * this.side;
    const place = (sign: 1 | -1, press: number) => {
      const near = sign * this.side; // >0 是靠身子那只
      const rest = head + sign * lerp(36, 45, (near + 1) / 2);
      const p = this.over(lerp(sign * 19, rest, c), this.paws, 4 + 5.5 * press);
      return p;
    };
    return [place(-1, this.press.l), place(1, this.press.r)];
  }

  /** 从窝沿伸出来、露着肉垫的后脚 */
  hindPaw(): RimPaw | null {
    if (this.foot <= 0 || Math.abs(this.side) < 0.5) return null;
    const turnIn = clamp((Math.abs(this.side) - 0.5) / 0.4, 0, 1);
    return this.over(60 * Math.sign(this.side), Math.min(this.foot, turnIn), -4);
  }

  /** 尾巴搭在窝沿外的样子；k 从尾根到尾尖 */
  tailAt(k: number, sway: number): Vec2 {
    const m = 1 - k, d = this.side;
    const bez = (a: number, b: number, c: number, e: number) => m ** 3 * a + 3 * m * m * k * b + 3 * m * k * k * c + k ** 3 * e;
    // 翻身时整条尾巴先抬起来，换到另一边再放下。
    const up = 30 * (1 - Math.abs(d));
    return {
      x: d * bez(56, 84, BED_HALF + 14, BED_HALF - 16) + sway * k * k * 5,
      y: bez(-46, -96, -52, -8) - up * k - Math.abs(sway) * k * 1.2,
    };
  }
}
