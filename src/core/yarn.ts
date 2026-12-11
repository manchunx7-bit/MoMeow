import type { Vec2 } from '../pets/types';
import type { YarnOverlayState } from '../platform/types';
import { clamp, lerp, rand, TAU } from './math';
import type { World } from './world';

/** 三种毛线配色：主色、暗部 / 缠线纹理、高光。特效层和猫身上缠的线共用。 */
export const YARN_COLORS = [
  { base: '#e8667f', dark: '#a63c55', light: '#ffc0cc' },
  { base: '#f2a93b', dark: '#b8741a', light: '#ffe1a3' },
  { base: '#62aee8', dark: '#2c6fa6', light: '#c4e3ff' },
] as const;

const G = 1800;
const WALL_RESTITUTION = 0.6;
/** 挂在光标下的那段毛线长度 */
const STRING = 64;
const R_FULL = 13;
const R_MIN = 7.5;
/** 滚出多长的线，球就瘦一圈 */
const UNWIND_PER_PX = 1 / 330;
const MAX_TRAIL = 360;

export type YarnPhase = 'held' | 'loose' | 'rest' | 'fade';
export type YarnEvent = 'released' | 'bounce' | 'kicked';

/**
 * 毛线球：先挂在光标下面晃，甩出去或停手后落下；在任务栏 / 窗沿上滚动，边滚边松开，
 * 在地上拖出一条越来越长的线。所有坐标都是屏幕逻辑坐标，和小鱼干一样。
 */
export class YarnBall {
  phase: YarnPhase;
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  spin = 0;
  r = R_FULL;
  grounded = false;
  alpha = 1;
  /** 当前阶段已持续的秒数 */
  t = 0;
  /** 地上的线（扁平 x,y 数组），第一次落地处是线头 */
  trail: number[] = [];
  readonly color: number;
  private unwound = 0;
  private prev = { x: 0, y: 0 };
  private lastDt = 1 / 60;
  private peak = { vx: 0, vy: 0, speed: 0, at: 0 };
  private kickCd = 0;
  private anchor: Vec2 | null = null;

  private constructor(phase: YarnPhase, x: number, y: number) {
    this.phase = phase;
    this.x = x;
    this.y = y;
    this.prev = { x, y };
    this.color = Math.floor(Math.random() * YARN_COLORS.length);
  }

  /** 挂在光标下面 */
  static held(at: Vec2): YarnBall {
    const b = new YarnBall('held', at.x + 6, at.y + STRING);
    b.anchor = { x: at.x, y: at.y + 6 };
    return b;
  }

  /** 从屏幕边上自己滚进来 */
  static rolling(x: number, surfaceY: number, vx: number): YarnBall {
    const b = new YarnBall('loose', x, surfaceY - R_FULL);
    b.vx = vx;
    b.grounded = true;
    b.trail.push(x, surfaceY);
    return b;
  }

  get speed() {
    return Math.hypot(this.vx, this.vy);
  }

  get bottom() {
    return this.y + this.r;
  }

  get active() {
    return this.phase === 'held' || this.phase === 'loose';
  }

  /** 靠近桌面外沿时，爪子可以将球拨回的方向。相邻显示器的接缝允许球通过。 */
  inwardAtWall(world: World): 1 | -1 | 0 {
    if (this.phase !== 'loose') return 0;
    const [left, right] = world.desktopSpan;
    const margin = Math.min(140, (right - left) * 0.22);
    if (this.x - this.r < left + margin) return 1;
    if (this.x + this.r > right - margin) return -1;
    return 0;
  }

  /** 预判球落回支撑面的位置，撞到桌面外壁后按实际回弹速度继续飞。 */
  landingX(world: World, surfaceY: number) {
    const disc = this.vy * this.vy + 2 * G * (surfaceY - this.bottom);
    if (disc < 0) return this.x;
    const t = Math.max(0, (this.vy + Math.sqrt(disc)) / G);
    let x = this.x + this.vx * t;
    const [left, right] = world.desktopSpan;
    const lo = left + this.r, hi = right - this.r;
    if (x < lo) x = lo + (lo - x) * WALL_RESTITUTION;
    else if (x > hi) x = hi - (x - hi) * WALL_RESTITUTION;
    return clamp(x, lo, hi);
  }

  /** 被爪子拍 / 被光标拨。挂着的时候按摆锤处理，松开的时候直接换速度。 */
  hit(vx: number, vy: number) {
    if (this.phase === 'held') {
      this.prev.x -= vx * this.lastDt;
      this.prev.y -= vy * this.lastDt;
      return;
    }
    this.vx = vx;
    this.vy = vy;
    if (vy < 0) this.grounded = false;
  }

  /** 抱着玩累了：球停在爪子前面 */
  rest(x: number, surfaceY: number) {
    this.phase = 'rest';
    this.t = 0;
    this.x = x;
    this.y = surfaceY - this.r;
    this.vx = this.vy = 0;
    this.grounded = true;
    this.anchor = null;
  }

  fade() {
    if (this.phase === 'fade') return;
    this.phase = 'fade';
    this.t = 0;
    this.anchor = null;
  }

  /** 缠住猫：线和球一起被卷向猫身上。k 为本帧收线的比例。 */
  reel(to: Vec2, k: number) {
    this.x = lerp(this.x, to.x, k);
    this.y = lerp(this.y, to.y, k);
    for (let i = 0; i < this.trail.length; i += 2) {
      this.trail[i] = lerp(this.trail[i], to.x, k * 0.8);
      this.trail[i + 1] = lerp(this.trail[i + 1], to.y + 18, k * 0.5);
    }
    this.vx = this.vy = 0;
  }

  rescale(ratio: number) {
    this.x *= ratio;
    this.y *= ratio;
    this.vx *= ratio;
    this.vy *= ratio;
    this.prev.x *= ratio;
    this.prev.y *= ratio;
    for (let i = 0; i < this.trail.length; i++) this.trail[i] *= ratio;
    if (this.anchor) this.anchor = { x: this.anchor.x * ratio, y: this.anchor.y * ratio };
  }

  get overlay(): YarnOverlayState {
    return {
      x: this.x,
      y: this.y,
      r: this.r,
      rot: this.spin,
      color: this.color,
      alpha: this.alpha,
      trail: this.trail,
      anchor: this.anchor,
    };
  }

  /**
   * cursor：光标的屏幕位置（未知时为 null）；cursorVel：光标速度；idle：光标停了多久。
   * now：大脑时钟，用来记录甩动峰值。
   */
  step(dt: number, world: World, cursor: Vec2 | null, cursorVel: Vec2, idle: number, now: number): YarnEvent | undefined {
    this.t += dt;
    this.kickCd -= dt;
    if (this.phase === 'fade') {
      this.alpha = Math.max(0, this.alpha - dt / 0.9);
      return;
    }
    if (this.phase === 'rest') return;
    if (this.phase === 'held') return this.stepHeld(dt, world, cursor, cursorVel, idle, now);
    return this.stepLoose(dt, world, cursor, cursorVel);
  }

  private stepHeld(dt: number, world: World, cursor: Vec2 | null, v: Vec2, idle: number, now: number): YarnEvent | undefined {
    if (cursor) this.anchor = { x: cursor.x, y: cursor.y + 6 };
    const a = this.anchor!;
    // 位置积分（Verlet）：光标甩动时，绳子把球拽着走，速度自然就有了。
    const h = Math.max(dt, 1 / 240);
    const keep = Math.exp(-0.7 * h);
    const nx = this.x + (this.x - this.prev.x) * keep;
    const ny = this.y + (this.y - this.prev.y) * keep + G * h * h;
    this.prev = { x: this.x, y: this.y };
    this.x = nx;
    this.y = ny;
    // 绳子只能拉不能推：超出长度才收回
    const dx = this.x - a.x, dy = this.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d > STRING) {
      this.x = a.x + (dx / d) * STRING;
      this.y = a.y + (dy / d) * STRING;
    }
    const ground = world.landingYAt(this.x, this.prev.y + this.r - 1);
    if (this.y + this.r > ground) {
      this.y = ground - this.r;
      this.prev.y = this.y;
    }
    this.lastDt = h;
    const vx = (this.x - this.prev.x) / h;
    this.spin += clamp(vx / this.r, -30, 30) * h * 0.4;

    const speed = Math.hypot(v.x, v.y);
    if (speed > this.peak.speed || now - this.peak.at > 0.2) this.peak = { vx: v.x, vy: v.y, speed, at: now };
    const flung = this.t > 0.35 && this.peak.speed > 900 && speed < this.peak.speed * 0.45;
    const rested = this.t > 1.2 && idle > 1.1;
    if (!flung && !rested && this.t < 7) return;
    // 松手：沿用摆锤此刻的速度，甩出去时再借一点光标的劲
    this.vx = clamp(vx + (flung ? this.peak.vx * 0.35 : 0), -1500, 1500);
    this.vy = clamp((this.y - this.prev.y) / h + (flung ? this.peak.vy * 0.35 : 0), -1400, 900);
    this.phase = 'loose';
    this.t = 0;
    this.anchor = null;
    return 'released';
  }

  private stepLoose(dt: number, world: World, cursor: Vec2 | null, v: Vec2): YarnEvent | undefined {
    let event: YarnEvent | undefined;
    // 光标从球上快速划过：把它拨出去
    if (cursor && this.kickCd <= 0) {
      const speed = Math.hypot(v.x, v.y);
      if (speed > 300 && Math.hypot(cursor.x - this.x, cursor.y - this.y) < this.r + 16) {
        this.kickCd = 0.35;
        this.vx = clamp(this.vx * 0.3 + v.x * 0.55, -900, 900);
        this.vy = Math.min(this.vy, -120 - Math.abs(v.y) * 0.25);
        this.grounded = false;
        event = 'kicked';
      }
    }
    const prevBottom = this.bottom;
    this.vy += G * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const [left, right] = world.desktopSpan;
    if (this.x < left + this.r) {
      this.x = left + this.r;
      this.vx = Math.abs(this.vx) * WALL_RESTITUTION;
    } else if (this.x > right - this.r) {
      this.x = right - this.r;
      this.vx = -Math.abs(this.vx) * WALL_RESTITUTION;
    }
    const ground = world.landingYAt(this.x, prevBottom - 1);
    this.grounded = false;
    if (this.vy >= 0 && this.bottom >= ground) {
      this.y = ground - this.r;
      if (this.vy > 220) {
        this.vy = -this.vy * 0.42;
        this.vx *= 0.88;
        event ??= 'bounce';
      } else {
        this.vy = 0;
        this.grounded = true;
      }
      if (!this.trail.length) this.trail.push(this.x, ground);
    }
    if (this.grounded) {
      // 滚动摩擦：慢下来的最后一段更"黏"
      const slow = (60 + 0.9 * Math.abs(this.vx)) * dt;
      this.vx -= Math.sign(this.vx) * Math.min(Math.abs(this.vx), slow);
      this.spin += (this.vx / this.r) * dt;
      this.layThread(ground);
    } else {
      this.spin += (this.vx / this.r) * dt * 0.5;
    }
    return event;
  }

  /** 滚过的地方留下线，球随之变小 */
  private layThread(ground: number) {
    const n = this.trail.length;
    if (!n) return;
    const lx = this.trail[n - 2], ly = this.trail[n - 1];
    const d = Math.hypot(this.x - lx, ground - ly);
    if (d < 6) return;
    this.trail.push(this.x, ground - rand(0, 1.4));
    this.unwound += d;
    this.r = Math.max(R_MIN, R_FULL - this.unwound * UNWIND_PER_PX);
    if (this.trail.length > MAX_TRAIL * 2) {
      // 太长时把较旧的一半抽稀，线头保持不动
      const keep: number[] = [];
      const half = this.trail.length / 2;
      for (let i = 0; i < this.trail.length; i += 2) {
        if (i < half && (i / 2) % 2 === 1) continue;
        keep.push(this.trail[i], this.trail[i + 1]);
      }
      this.trail = keep;
    }
  }
}

/** 缠在猫身上的几圈毛线（舞台坐标），由 Fx 画在猫的前面。 */
export interface YarnWrap {
  color: number;
  /** 身体中心与半径 */
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** 0~1：缠上去的进度 */
  amount: number;
  /** 抖毛甩掉时向下滑落的距离；0 表示还缠着 */
  drop: number;
  alpha: number;
}

export function drawYarnWrap(ctx: CanvasRenderingContext2D, w: YarnWrap, time: number) {
  if (w.amount <= 0 || w.alpha <= 0) return;
  const c = YARN_COLORS[w.color] ?? YARN_COLORS[0];
  const loops = [
    { tilt: -0.35, sx: 1.0, sy: 0.42, dy: -0.15 },
    { tilt: 0.28, sx: 1.05, sy: 0.36, dy: 0.25 },
    { tilt: -0.08, sx: 0.92, sy: 0.3, dy: 0.55 },
    { tilt: 0.55, sx: 0.7, sy: 0.22, dy: -0.75 },
  ];
  ctx.save();
  ctx.globalAlpha = w.alpha;
  ctx.lineCap = 'round';
  loops.forEach((l, i) => {
    const k = clamp(w.amount * loops.length - i, 0, 1);
    if (k <= 0) return;
    const wob = Math.sin(time * 9 + i * 1.7) * 0.03;
    const x = w.cx;
    const y = w.cy + l.dy * w.ry + w.drop * (1 + i * 0.25);
    for (const [color, width] of [[c.dark, 3.2], [c.base, 2]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.ellipse(x, y, w.rx * l.sx, w.ry * l.sy, l.tilt + wob, -0.4, -0.4 + TAU * k);
      ctx.stroke();
    }
  });
  // 垂下来的线头
  if (w.amount > 0.6) {
    const k = clamp((w.amount - 0.6) / 0.4, 0, 1);
    const sx = w.cx + w.rx * 0.8, sy = w.cy + w.ry * 0.2 + w.drop;
    ctx.strokeStyle = c.base;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + 10, sy + 14 * k, sx + 4 + Math.sin(time * 5) * 3, sy + 26 * k);
    ctx.stroke();
  }
  ctx.restore();
}
