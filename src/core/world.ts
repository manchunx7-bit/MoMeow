import type { DesktopWindows, Platform, Rect, WinInfo } from '../platform';
import { clamp, lerp } from './math';
import { GROUND_Y, PET_X, STAGE_H, STAGE_W } from './stage';

const GRAVITY = 2600;
const SLIP_GRAVITY = 2100;
/** 窗沿消失那一刻就给的下落速度：第一帧便看得出往下掉，不会先在半空愣一下。 */
const SLIP_KICK = 240;
// 原生心跳间隔 250ms。漏报时主动复核，恢复动画后也给活着的窗口一次应答机会。
const RECHECK_PERCH = 0.4;
const PERCH_REPLY_TIMEOUT = 0.6;

/** 跟随时整块桌面都能落脚；平常只有任务栏和窗沿。 */
export type Surface = { kind: 'ground'; mon: number } | { kind: 'ledge'; hwnd: number } | { kind: 'desktop' };

/** 从窗口上掉下来的原因 */
export type KnockReason = 'shake' | 'gone' | 'edge' | 'launch';

/** 走到头时前方是什么 */
export type EdgeKind = 'screen' | 'stepUp' | 'ledgeEnd';

/**
 * 世界 = 整个桌面。负责移动透明窗口：
 *  · 散步（可以跨屏）、被拎、被扔、重力下落、撞墙反弹
 *  · 落脚面：每块屏幕的任务栏 + 应用窗口的顶边
 *  · 站在窗口上时跟着窗口移动；窗口被猛甩 / 关闭 / 最大化时掉下来
 * 坐标全部是逻辑像素（屏幕坐标），(x, y) 是透明窗口的左上角。
 */
export class World {
  x = 0;
  y = 0;
  monitors: Rect[] = [{ x: 0, y: 0, w: 1920, h: 1080 }];
  /** 当前所在（或脚下）的显示器 */
  mon = 0;
  surface: Surface = { kind: 'ground', mon: 0 };
  /** 正站着的窗口 */
  ledge: WinInfo | null = null;
  /** 最新的前台窗口 */
  fg: WinInfo | null = null;
  /** 站着的窗口是否仍是前台窗口 */
  perchIsForeground = true;
  /** 爪子或夹子牢牢抓着窗沿：窗口急停时身体会晃，脚下不打滑 */
  gripped = false;
  /** 脚下窗口累计横移了多少像素 */
  ledgeTravel = 0;
  /** 探头时允许宠物中心越出屏幕边缘的距离（大脑控制） */
  peekOut = 0;

  falling = false;
  dragging = false;
  private vx = 0;
  private vy = 0;
  private leapTarget: WinInfo | null = null;
  private leapLaunchSpeed = 0;
  private leapGroundY = 0;
  private leaping = false;
  private foregroundLanding = false;
  private watchedHwnd: number | null = null;
  private watchConfirmedAt = 0;
  private watchProbeAt: number | null = null;
  private slipFromY: number | null = null;
  private lastSlipStepAt = 0;
  private grab = { x: 0, y: 0 };
  /** 平滑后的拖拽速度，用于身体摆荡和"扔出去" */
  dragVel = { x: 0, y: 0 };
  /** 落脚窗口的移动速度（平滑），用于判断"猛甩" */
  private ledgeVel = { x: 0, y: 0 };
  private ledgeT = 0;
  private lastFlipT = -9;
  private lastVxSign = 0;
  private simTime = 0;
  private ledgeSimT = 0;
  private lastLedgeMoveSimT = -9;
  private lastFlipSimT = -9;
  private surfVel = 0;
  private surfLean = 0;
  private hang: {
    side: 1 | -1;
    time: number;
    duration: number;
    calm: boolean;
    rescueMoveX: number;
    rescueMoveY: number;
    climbing: boolean;
    climbT: number;
  } | null = null;
  private righting: { elapsed: number; duration: number; dir: 1 | -1 } | null = null;

  onLand: ((impact: number, surface: Surface) => void) | null = null;
  onKnocked: ((reason: KnockReason) => void) | null = null;
  onMonitorChange: ((from: number, to: number) => void) | null = null;
  onHangStart: ((side: 1 | -1) => void) | null = null;
  onHangRescued: ((side: 1 | -1) => void) | null = null;
  /** 前台换了窗口，或脚下的窗沿没了：主循环可能正在低帧率休眠，需要立刻出帧。 */
  onWindowsChanged: (() => void) | null = null;

  constructor(
    private platform: Pick<Platform, 'onDesktopWindows' | 'setPerchTarget' | 'getWindowPos' | 'getMonitors' | 'setWindowPos'>,
    private now = () => performance.now() / 1000,
  ) {
    platform.onDesktopWindows((w) => this.onDesktop(w));
  }

  async init(savedX: number | null) {
    const p = await this.platform.getWindowPos();
    await this.refreshMonitors();
    const px = savedX !== null ? savedX + PET_X : p.x + STAGE_W / 2;
    this.mon = this.monitorIndexAt(px, p.y + STAGE_H / 2);
    const a = this.area;
    this.x = clamp(savedX ?? a.x + a.w - STAGE_W - 60, a.x - PET_X + 50, a.x + a.w - PET_X - 50);
    this.surface = { kind: 'ground', mon: this.mon };
    this.y = this.groundY;
    this.flush();
    // 显示器插拔 / 分辨率变化
    setInterval(() => void this.refreshMonitors(), 10_000);
  }

  async refreshMonitors() {
    const list = await this.platform.getMonitors();
    if (list.length) this.monitors = list;
    this.mon = Math.min(this.mon, this.monitors.length - 1);
  }

  // ───────────────────────────── 查询 ─────────────────────────────

  get area(): Rect {
    return this.monitors[this.mon] ?? this.monitors[0];
  }
  get onLedge() {
    return this.surface.kind === 'ledge' && !this.falling && !this.dragging;
  }
  get onGround() {
    return !this.falling && !this.dragging;
  }
  /** 竖直速度（逻辑像素/秒，向下为正），渲染跳跃姿态用 */
  get velY() {
    return this.vy;
  }

  /** 起跳为 1，最高点为 0，脚即将碰到落点为 -1。上下窗沿两段路程往往很不一样。 */
  get leapRise() {
    if (this.vy <= 0) return clamp(-this.vy / Math.max(1, this.leapLaunchSpeed), 0, 1);
    const remaining = Math.max(0, (this.leapTarget?.y ?? this.leapGroundY) - this.petScreenY);
    return -this.vy / Math.sqrt(this.vy * this.vy + 2 * GRAVITY * remaining);
  }

  get inFlight() {
    return this.falling;
  }

  get hanging() {
    return this.hang !== null;
  }

  get ledgeSurf(): { lean: number; slip: number } | null {
    if (!this.onLedge || this.hang !== null) return null;
    const slip = clamp((Math.abs(this.surfVel) - 25) / 480, 0, 1);
    if (Math.abs(this.surfLean) < 0.04 && slip < 0.03) return null;
    return { lean: clamp(this.surfLean, -1, 1), slip };
  }

  get ledgeHang(): { side: 1 | -1; time: number; urgency: number; calm: boolean; climb: number } | null {
    if (!this.hang) return null;
    return {
      side: this.hang.side,
      time: this.hang.time,
      urgency: clamp(this.hang.time / this.hang.duration, 0, 1),
      calm: this.hang.calm,
      climb: this.hang.climbing ? clamp(this.hang.climbT, 0, 1) : 0,
    };
  }

  get airRighting(): { progress: number; dir: 1 | -1; phase: 'invert' | 'twist' | 'brace' } | null {
    if (!this.falling || !this.righting) return null;
    const progress = clamp(this.righting.elapsed / this.righting.duration, 0, 1);
    const phase = progress < 0.3 ? 'invert' : progress < 0.78 ? 'twist' : 'brace';
    return { progress, dir: this.righting.dir, phase };
  }

  setHangCalm(calm: boolean) {
    if (!this.hang) return;
    this.hang.calm = calm;
    this.hang.duration = calm ? 2.8 : 2.4;
  }

  rescueHang(): boolean {
    if (!this.hang || this.hang.climbing) return false;
    this.hang.climbing = true;
    this.hang.climbT = 0;
    this.surfVel = 0;
    this.surfLean = 0;
    return true;
  }

  /** 拖放后预测前爪还要多久碰到支撑面，只用于摆姿势，落点仍由实际碰撞决定。 */
  get dropTimeLeft() {
    if (!this.falling || this.vy <= 0 || this.leaping || this.slipFromY !== null) return Infinity;
    const timeTo = (y: number, left: number, right: number) => {
      const dy = y - this.petScreenY;
      if (dy < 0) return Infinity;
      const t = (Math.sqrt(this.vy ** 2 + 2 * GRAVITY * dy) - this.vy) / GRAVITY;
      const x = this.petScreenX + this.vx * (1 - Math.exp(-0.8 * t)) / 0.8;
      return x >= left && x < right ? t : Infinity;
    };
    const w = this.fg;
    let left = this.perchable(w) ? timeTo(w.y, w.x + 24, w.x + w.w - 24) : Infinity;
    for (const m of this.monitors) left = Math.min(left, timeTo(m.y + m.h, m.x, m.x + m.w));
    return left;
  }

  /** 窗沿踩空的动作进度：把下落距离换算回用时占比，动作节奏均匀。 */
  get windowSlip(): number | null {
    if (this.slipFromY === null) return null;
    const height = Math.max(1, this.area.y + this.area.h - this.slipFromY);
    const timeTo = (d: number) => Math.sqrt(SLIP_KICK ** 2 + 2 * SLIP_GRAVITY * d) - SLIP_KICK;
    return timeTo(clamp(this.petScreenY - this.slipFromY, 0, height)) / timeTo(height);
  }
  /** 脚下支撑线的屏幕 y */
  get supportY() {
    if (this.surface.kind === 'desktop') return this.petScreenY;
    if (this.surface.kind === 'ledge' && this.ledge) return this.ledge.y;
    const a = this.area;
    return a.y + a.h;
  }
  /** 站在当前支撑面上时窗口的 y */
  get groundY() {
    return this.supportY - GROUND_Y;
  }
  get petScreenX() {
    return this.x + PET_X;
  }
  get petScreenY() {
    return this.y + GROUND_Y;
  }

  monitorIndexAt(x: number, y?: number): number {
    let best = 0;
    let bestD = Infinity;
    this.monitors.forEach((m, i) => {
      const dx = x < m.x ? m.x - x : x > m.x + m.w ? x - m.x - m.w : 0;
      const dy = y === undefined ? 0 : y < m.y ? m.y - y : y > m.y + m.h ? y - m.y - m.h : 0;
      const d = dx + dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /** 当前屏幕在 dir 方向上紧挨着的另一块屏幕 */
  neighbor(dir: number): number {
    const a = this.area;
    const edge = dir > 0 ? a.x + a.w : a.x;
    return this.monitors.findIndex(
      (m, i) =>
        i !== this.mon &&
        Math.abs((dir > 0 ? m.x : m.x + m.w) - edge) < 6 &&
        m.y < a.y + a.h &&
        m.y + m.h > a.y,
    );
  }

  /** 当前屏幕在 dir 方向的边缘 x */
  screenEdgeX(dir: number) {
    const a = this.area;
    return dir > 0 ? a.x + a.w : a.x;
  }

  /** 宠物中心可以活动的范围 */
  private span(ledge = this.surface.kind === 'ledge' ? this.ledge : null): [number, number] {
    if (ledge) {
      return [ledge.x + 34, ledge.x + ledge.w - 34];
    }
    const a = this.area;
    const lo = this.neighbor(-1) >= 0 ? a.x - 1 : a.x + 40 - this.peekOut;
    const hi = this.neighbor(1) >= 0 ? a.x + a.w + 1 : a.x + a.w - 40 + this.peekOut;
    return [lo, hi];
  }

  /** 短距离互动在当前落脚面上挪步，在屏幕交界处也留出回身的空间。 */
  get localWalkSpan(): [number, number] {
    return this.visibleWalkSpan();
  }

  /** 给定窗沿时可在起跳前检查落点和可走的长度。 */
  visibleWalkSpan(ledge?: WinInfo, area = this.area): [number, number] {
    const [lo, hi] = this.span(ledge);
    return [Math.max(lo, area.x + 40), Math.min(hi, area.x + area.w - 40)];
  }

  /** 找到离想去的位置最近、在某块屏幕上留得下整只猫的窗沿。 */
  visiblePerchX(ledge: WinInfo, preferred: number): number | null {
    let nearest: number | null = null;
    for (const area of this.monitors) {
      if (ledge.y < area.y + 190 || ledge.y >= area.y + area.h - 80) continue;
      const [lo, hi] = this.visibleWalkSpan(ledge, area);
      if (lo > hi) continue;
      const x = clamp(preferred, lo, hi);
      if (nearest === null || Math.abs(x - preferred) < Math.abs(nearest - preferred)) nearest = x;
    }
    return nearest;
  }

  /** 往 dir 方向走是否已经到头，以及前面是什么 */
  edge(dir: number): { blocked: boolean; kind: EdgeKind } {
    if (this.surface.kind === 'ledge') {
      const [lo, hi] = this.span();
      return { blocked: dir > 0 ? this.petScreenX >= hi - 1 : this.petScreenX <= lo + 1, kind: 'ledgeEnd' };
    }
    const n = this.neighbor(dir);
    if (n >= 0) {
      const higher = this.monitors[n].y + this.monitors[n].h < this.supportY - 8;
      const atBoundary = Math.abs(this.petScreenX - this.screenEdgeX(dir)) < 2;
      return { blocked: higher && atBoundary, kind: 'stepUp' };
    }
    const [lo, hi] = this.span();
    return { blocked: dir > 0 ? this.petScreenX >= hi - 1 : this.petScreenX <= lo + 1, kind: 'screen' };
  }

  /** 这个窗口能不能站：没最大化、够宽、顶边上方留得下一只猫 */
  perchable(w: WinInfo | null): w is WinInfo {
    if (!w || w.maximized || w.w < 260) return false;
    const m = this.monitors[this.monitorIndexAt(w.x + w.w / 2, w.y)];
    return w.y - m.y >= 190 && w.y < m.y + m.h - 80;
  }

  /** 可以跳上去的窗口（不包括正站着的那个） */
  perchCandidate(): WinInfo | null {
    const w = this.fg;
    if (!this.perchable(w)) return null;
    if (this.surface.kind === 'ledge' && this.surface.hwnd === w.hwnd) return null;
    return w;
  }

  /** 从 (x, fromY) 往下掉的东西（比如小鱼干）会落在哪条线上：猫正站着的窗口顶，或者 x 处屏幕的任务栏 */
  landingYAt(x: number, fromY: number): number {
    const L = this.onLedge ? this.ledge : null;
    if (L && x > L.x + 10 && x < L.x + L.w - 10 && fromY <= L.y + 2) return L.y;
    return this.taskbarYAt(x, fromY);
  }

  /** 投影到落点所在显示器的任务栏，忽略脚下窗沿。 */
  taskbarYAt(x: number, fromY: number): number {
    const under = this.monitors.filter((m) => x >= m.x && x < m.x + m.w && m.y + m.h >= fromY);
    if (under.length) return Math.min(...under.map((m) => m.y + m.h));
    const m = this.monitors[this.monitorIndexAt(x, fromY)];
    return m.y + m.h;
  }

  /** 整个桌面的左右边界 */
  get desktopSpan(): [number, number] {
    return [Math.min(...this.monitors.map((m) => m.x)), Math.max(...this.monitors.map((m) => m.x + m.w))];
  }

  toLocal(sx: number, sy: number) {
    return { x: sx - this.x, y: sy - this.y };
  }

  // ───────────────────────────── 移动 ─────────────────────────────

  /** 从窗沿直接迈到桌面。先解除窗口监听，旧窗沿移动或消失不再把猫带走。 */
  enterDesktop() {
    this.leaveSurface();
    this.surface = { kind: 'desktop' };
    this.peekOut = 0;
    this.vx = this.vy = 0;
  }

  moveOnDesktop(x: number, y: number) {
    this.x = x - PET_X;
    this.y = y - GROUND_Y;
    this.mon = this.monitorIndexAt(x, y);
  }

  /** 关闭跟随后在当前位置松开支撑，沿用拖放的碰撞检测落到下方窗沿或任务栏。 */
  leaveDesktop() {
    if (this.surface.kind !== 'desktop') return;
    // 刚好在显示器空隙中关闭时，先退到最近工作区，避免穿过所有落脚面。
    const a = this.area;
    const floor = a.y + a.h;
    if (this.petScreenX < a.x || this.petScreenX >= a.x + a.w || this.petScreenY > floor || this.petScreenY < a.y) {
      const inset = Math.min(94, a.w / 2);
      this.x = clamp(this.petScreenX, a.x + inset, a.x + a.w - inset) - PET_X;
      this.y = clamp(this.petScreenY, Math.min(a.y + 178, floor), floor) - GROUND_Y;
    }
    this.leaveSurface();
    this.falling = true;
    this.vx = this.vy = 0;
  }

  /** 沿支撑面水平移动（会处理跨屏），返回实际移动量 */
  moveX(dx: number): number {
    const before = this.x;
    const [lo, hi] = this.span();
    let px = clamp(this.petScreenX + dx, lo, hi);

    if (this.surface.kind === 'ground') {
      const dir = Math.sign(dx);
      const edgeX = this.screenEdgeX(dir);
      const crossed = dir > 0 ? px > edgeX : px < edgeX;
      const n = crossed ? this.neighbor(dir) : -1;
      if (n >= 0) {
        const m = this.monitors[n];
        const drop = m.y + m.h - this.supportY;
        if (drop < -8) {
          px = edgeX - dir * 1; // 隔壁屏更高：走不过去，得跳
        } else {
          const from = this.mon;
          this.mon = n;
          this.surface = { kind: 'ground', mon: n };
          if (drop > 8) {
            // 隔壁屏更低：直接走下去
            this.falling = true;
            this.leaping = false;
            this.vx = dir * 90;
            this.vy = 0;
          }
          this.onMonitorChange?.(from, n);
        }
      }
    }
    this.x = px - PET_X;
    return this.x - before;
  }

  /** 无视边界直接设置宠物中心 x（探头时用） */
  setPetX(px: number) {
    this.x = px - PET_X;
  }

  /**
   * 纵身一跃：抛物线飞到目标落脚点。
   * target = 窗口（跳上去）或 null（跳到 groundMon 号屏幕 / x 处屏幕的任务栏）。返回飞行时间。
   */
  leapTo(targetX: number, target: WinInfo | null, groundMon?: number, foregroundOnly = false): number {
    const sx = this.petScreenX;
    const sy = this.petScreenY;
    const tm = this.monitors[groundMon ?? this.monitorIndexAt(targetX, target ? target.y : sy)];
    const ty = target ? target.y : tm.y + tm.h;
    // 下窗时只需轻轻蹬离边沿，上窗或平跳才需要给身体留出越过落点的高度。
    const clearance = ty > sy + 20 ? 14 : 42;
    const apex = Math.min(sy, ty) - clearance - Math.min(28, Math.abs(targetX - sx) * 0.06);
    const h1 = sy - apex;
    const h2 = ty - apex;
    const t1 = Math.sqrt((2 * h1) / GRAVITY);
    const t2 = Math.sqrt((2 * h2) / GRAVITY);
    this.leaveSurface();
    this.leapLaunchSpeed = GRAVITY * t1;
    this.leapGroundY = tm.y + tm.h;
    this.vy = -this.leapLaunchSpeed;
    this.vx = (targetX - sx) / (t1 + t2);
    this.leapTarget = target;
    this.foregroundLanding = foregroundOnly;
    this.leaping = true;
    this.falling = true;
    this.watchWindow(target?.hwnd ?? null);
    return t1 + t2;
  }

  beginDrag(cursorX: number, cursorY: number) {
    this.leaveSurface();
    this.dragging = true;
    this.falling = false;
    this.grab = { x: cursorX - this.x, y: cursorY - this.y };
    this.dragVel = { x: 0, y: 0 };
  }

  dragTo(cursorX: number, cursorY: number, dt: number) {
    const nx = cursorX - this.grab.x;
    const ny = cursorY - this.grab.y;
    if (dt > 0) {
      const k = 1 - Math.exp(-18 * dt);
      this.dragVel.x += ((nx - this.x) / dt - this.dragVel.x) * k;
      this.dragVel.y += ((ny - this.y) / dt - this.dragVel.y) * k;
    }
    this.x = nx;
    this.y = ny;
  }

  /** 松手：带着速度被扔出去（可以扔到另一块屏幕、或者扔到窗口顶上） */
  endDrag() {
    this.dragging = false;
    this.vx = clamp(this.dragVel.x * 0.6, -2400, 2400);
    this.vy = clamp(this.dragVel.y * 0.6, -2000, 2000);
    this.falling = true;
    this.leaping = false;
    this.leapTarget = null;
    void this.refreshMonitors();
  }

  async resetPosition() {
    await this.refreshMonitors();
    this.leaveSurface();
    this.mon = 0;
    const a = this.area;
    this.x = a.x + a.w - STAGE_W - 60;
    this.y = a.y - GROUND_Y;
    this.vx = this.vy = 0;
    this.falling = true;
    this.leaping = false;
  }

  private watchWindow(hwnd: number | null) {
    if (this.watchedHwnd === hwnd) return;
    this.watchedHwnd = hwnd;
    this.watchConfirmedAt = this.now();
    this.watchProbeAt = null;
    this.platform.setPerchTarget(hwnd);
  }

  private leaveSurface() {
    this.ledge = null;
    this.surface = { kind: 'ground', mon: this.mon };
    this.slipFromY = null;
    this.surfVel = 0;
    this.surfLean = 0;
    this.hang = null;
    this.righting = null;
    this.watchWindow(null);
  }

  private startRighting(dir: 1 | -1) {
    const w = this.fg, x = this.petScreenX, y = this.petScreenY;
    // 窗口还在脚下时会落回窗沿，来不及翻完，头会倒着插进窗口。
    const over = this.perchable(w) && x >= w.x + 24 && x < w.x + w.w - 24 && w.y >= y - 2;
    const dy = Math.max(0, (over ? w.y : this.area.y + this.area.h) - y);
    const tFlight = (-this.vy + Math.sqrt(Math.max(0, this.vy * this.vy + 2 * GRAVITY * dy))) / GRAVITY;
    if (tFlight >= 0.45) {
      this.righting = { elapsed: 0, duration: clamp(tFlight * 0.74, 0.34, 0.76), dir };
    }
  }

  private enterHang(side: 1 | -1) {
    if (!this.ledge) return;
    const edgeX = side < 0 ? this.ledge.x + 8 : this.ledge.x + this.ledge.w - 8;
    this.x = edgeX - PET_X;
    this.y = this.ledge.y - GROUND_Y;
    this.flush();
    this.surfVel = 0;
    this.surfLean = 0;
    this.hang = {
      side,
      time: 0,
      duration: 2.4,
      calm: false,
      rescueMoveX: 0,
      rescueMoveY: 0,
      climbing: false,
      climbT: 0,
    };
    this.onHangStart?.(side);
  }

  private knock(reason: KnockReason, extra?: { vx?: number; vy?: number; dir?: 1 | -1 }) {
    const v = { ...this.ledgeVel };
    const sv = this.surfVel;
    const hangSide = this.hang?.side;
    const alreadyAirborne = this.falling;
    if (reason === 'gone' && this.fg?.hwnd === this.watchedHwnd) this.fg = null;
    this.leaveSurface();
    if (reason === 'gone') {
      this.slipFromY = this.petScreenY;
      this.lastSlipStepAt = this.now();
    }
    this.falling = true;
    this.leaping = false;
    this.leapTarget = null;
    if (reason === 'launch') {
      this.vx = clamp(v.x * 0.45 + sv * 0.35, -700, 700);
      this.vy = clamp(v.y * 0.72, -1350, -780);
      this.startRighting((Math.abs(this.vx) > 40 ? Math.sign(this.vx) : 1) as 1 | -1);
    } else if (reason === 'shake') {
      this.vx = clamp(v.x * 0.5, -1500, 1500);
      this.vy = Math.min(v.y * 0.5, -380);
      this.startRighting((Math.abs(this.vx) > 40 ? Math.sign(this.vx) : 1) as 1 | -1);
    } else if (reason === 'edge') {
      if (extra || hangSide) {
        this.vx = extra?.vx ?? (hangSide ?? 1) * 115;
        this.vy = extra?.vy ?? -130;
        this.startRighting(extra?.dir ?? hangSide ?? 1);
      } else if (!alreadyAirborne) {
        this.vx = 0;
        this.vy = 0;
      }
    } else if (!alreadyAirborne) {
      this.vx = 0;
      this.vy = SLIP_KICK;
    }
    this.onKnocked?.(reason);
  }

  // ───────────────────────────── 窗口事件 ─────────────────────────────

  private onDesktop(w: DesktopWindows) {
    const fg = this.fg?.hwnd;
    const slipping = this.slipFromY !== null;
    this.followWindows(w);
    if (this.fg?.hwnd !== fg || (this.slipFromY !== null) !== slipping) this.onWindowsChanged?.();
  }

  private followWindows(w: DesktopWindows) {
    this.fg = w.fg;
    const hwnd = this.watchedHwnd;
    if (hwnd === null || w.perchTarget !== hwnd) return;
    this.watchConfirmedAt = this.now();
    this.watchProbeAt = null;
    const p = w.perch;
    if (!p || p.hwnd !== hwnd || p.maximized) {
      this.knock('gone');
      return;
    }
    if (this.leaping && this.leapTarget) {
      if (this.foregroundLanding && w.fg?.hwnd !== hwnd) {
        this.leapTarget = null;
        this.watchWindow(null);
      } else {
        this.leapTarget = p;
      }
      return;
    }
    if (!this.onLedge || !this.ledge) return;
    // 以原始窗沿的位置差带着猫走，保留它自己横向迈出的步子。
    const now = this.now();
    const dt = Math.max(1 / 120, now - this.ledgeT, this.simTime - this.ledgeSimT);
    this.ledgeT = now;
    this.ledgeSimT = this.simTime;
    const dx = p.x - this.ledge.x;
    const dy = p.y - this.ledge.y;
    const px = this.petScreenX + dx;
    const mon = this.monitorIndexAt(px, p.y);
    const area = this.monitors[mon];
    // 有些应用关闭到托盘时把 HWND 移出桌面。从最后看得见的位置掉下来。
    if (px < area.x || px >= area.x + area.w || p.y < area.y || p.y >= area.y + area.h) {
      this.knock('gone');
      return;
    }
    const prevVx = this.ledgeVel.x;
    const k = 1 - Math.exp(-dt / 0.06);
    this.ledgeVel.x += (dx / dt - this.ledgeVel.x) * k;
    this.ledgeVel.y += (dy / dt - this.ledgeVel.y) * k;
    if (dx !== 0 || dy !== 0) this.lastLedgeMoveSimT = this.simTime;

    if (this.hang) {
      this.ledge = p;
      this.mon = mon;
      this.perchIsForeground = w.fg?.hwnd === p.hwnd;
      const targetEdgeX = this.hang.side < 0 ? p.x + 8 : p.x + p.w - 8;
      if (!this.hang.climbing) {
        this.x = targetEdgeX - PET_X;
        this.y = p.y - GROUND_Y;
        this.flush();
        if (this.ledgeVel.x * this.hang.side < -950 || Math.hypot(this.ledgeVel.x, this.ledgeVel.y) > 2600) {
          const side = this.hang.side;
          this.knock('edge', { vx: side * 140, vy: -140, dir: side });
          return;
        }
        if (dx * this.hang.side > 0) this.hang.rescueMoveX += dx * this.hang.side;
        if (dy < 0) this.hang.rescueMoveY += -dy;
        if (this.hang.rescueMoveX >= 42 || this.hang.rescueMoveY >= 48) {
          this.rescueHang();
        }
      } else {
        this.x += dx;
        this.y = p.y - GROUND_Y;
        this.flush();
      }
      return;
    }

    this.x += dx;
    this.ledgeTravel += dx;
    this.y = p.y - GROUND_Y;
    this.mon = mon;
    this.ledge = p;
    // 整块画好的透明窗口可以立即平移，和猫自身动画的帧率相互独立。
    if (dx || dy) this.flush();
    this.perchIsForeground = w.fg?.hwnd === p.hwnd;

    // 纵向上抛：窗口蹦床，触发空中翻正反射
    if (this.ledgeVel.y < -1100 && Math.abs(this.ledgeVel.y) > Math.abs(this.ledgeVel.x) * 1.15) {
      this.knock('launch');
      return;
    }

    // 猛甩：速度过快，或者快速来回反向
    const speed = Math.hypot(this.ledgeVel.x, this.ledgeVel.y);
    const sign = Math.sign(this.ledgeVel.x);
    if (Math.abs(this.ledgeVel.x) > 900 && sign !== 0 && sign !== this.lastVxSign) {
      if (now - this.lastFlipT < 0.35 || this.simTime - this.lastFlipSimT < 0.35) {
        this.knock('shake');
        return;
      }
      this.lastFlipT = now;
      this.lastFlipSimT = this.simTime;
      this.lastVxSign = sign;
    }
    if (speed > 2600) {
      this.knock('shake');
      return;
    }

    // 冲浪惯性（保留静摩擦死区，慢速拖动不漂移）
    const accX = (this.ledgeVel.x - prevVx) / dt;
    if (dx === 0 && Math.abs(prevVx) > 320) {
      this.surfVel = clamp(this.surfVel + prevVx * 0.85, -950, 950);
    } else if (Math.abs(this.ledgeVel.x) > 320 && Math.abs(accX) > 2400) {
      this.surfVel = clamp(this.surfVel - clamp(accX * dt * 0.18, -180, 180), -950, 950);
    }

    if (this.gripped) this.surfVel = 0;

    if (this.petScreenX < p.x + 8 || this.petScreenX > p.x + p.w - 8) {
      if (Math.abs(this.surfVel) > 60 || Math.abs(this.ledgeVel.x) > 260) {
        const side: 1 | -1 = this.petScreenX < p.x + p.w / 2 ? -1 : 1;
        this.enterHang(side);
      } else {
        this.knock('edge');
      }
    }
  }

  // ───────────────────────────── 每帧 ─────────────────────────────

  update(dt: number) {
    this.simTime += dt;
    if (this.watchedHwnd !== null) {
      const now = this.now();
      if (this.watchProbeAt !== null) {
        if (now - this.watchProbeAt >= PERCH_REPLY_TIMEOUT) this.knock('gone');
      } else if (now - this.watchConfirmedAt >= RECHECK_PERCH) {
        this.watchProbeAt = now;
        this.platform.setPerchTarget(this.watchedHwnd);
      }
    }
    if (this.falling && !this.dragging) {
      if (this.slipFromY === null) this.integrate(dt);
      else {
        // WebView 暂停绘制后，用真实经过的下落时间补上物理步，脚不会悬在旧位置。
        const now = this.now();
        const elapsed = Math.min(2, Math.max(dt, now - this.lastSlipStepAt));
        this.lastSlipStepAt = now;
        for (let left = elapsed; left > 0 && this.falling; left -= 1 / 60) this.integrate(Math.min(left, 1 / 60));
      }
    } else if (!this.dragging) {
      this.y = this.groundY;
      this.dragVel.x *= Math.exp(-6 * dt);
      this.dragVel.y *= Math.exp(-6 * dt);
      if (this.surface.kind === 'ledge' && this.ledge) {
        if (this.hang) {
          if (this.hang.climbing) {
            this.hang.climbT = Math.min(1, this.hang.climbT + dt / 0.42);
            const edgeX = this.hang.side < 0 ? this.ledge.x + 8 : this.ledge.x + this.ledge.w - 8;
            const safeX = clamp(edgeX - this.hang.side * 32, this.ledge.x + 34, this.ledge.x + this.ledge.w - 34);
            this.x = lerp(edgeX, safeX, this.hang.climbT) - PET_X;
            this.flush();
            if (this.hang.climbT >= 1) {
              const side = this.hang.side;
              this.hang = null;
              this.ledgeVel = { x: 0, y: 0 };
              this.onHangRescued?.(side);
            }
          } else {
            this.hang.time += dt;
            const decay = Math.exp(-4 * dt);
            this.ledgeVel.x *= decay;
            this.ledgeVel.y *= decay;
            if (this.hang.time >= this.hang.duration) {
              const side = this.hang.side;
              this.knock('edge', { vx: side * 115, vy: -130, dir: side });
            }
          }
        } else {
          // 骤停惯性滑出
          if (Math.abs(this.ledgeVel.x) > 320 && this.simTime - this.lastLedgeMoveSimT > 0.045) {
            this.surfVel = clamp(this.surfVel + this.ledgeVel.x * 0.85, -950, 950);
            this.ledgeVel.x *= 0.2;
          }
          if (this.gripped) this.surfVel = 0;
          if (Math.abs(this.surfVel) > 4) {
            const nextX = this.petScreenX + this.surfVel * dt;
            const leftLim = this.ledge.x + 20;
            const rightLim = this.ledge.x + this.ledge.w - 20;
            if (nextX <= leftLim && this.surfVel < -90) {
              this.enterHang(-1);
            } else if (nextX >= rightLim && this.surfVel > 90) {
              this.enterHang(1);
            } else {
              this.x = clamp(nextX, leftLim, rightLim) - PET_X;
              this.flush();
            }
            this.surfVel *= Math.exp(-3.8 * dt);
            if (Math.abs(this.surfVel) < 4) this.surfVel = 0;
          }
          const activeSurf = Math.abs(this.ledgeVel.x) > 220 || Math.abs(this.surfVel) > 22;
          const targetLean = activeSurf ? clamp(-this.ledgeVel.x / 950 - this.surfVel / 650, -1, 1) : 0;
          this.surfLean += (targetLean - this.surfLean) * (1 - Math.exp(-12 * dt));
          if (Math.abs(this.surfLean) < 0.01 && targetLean === 0) this.surfLean = 0;
          const decay = Math.exp(-4 * dt);
          this.ledgeVel.x *= decay;
          this.ledgeVel.y *= decay;
        }
      }
    }
  }

  private integrate(dt: number) {
    if (this.righting) this.righting.elapsed += dt;
    const prevFeet = this.petScreenY;
    const prevVy = this.vy;
    const acceleration = this.slipFromY === null ? GRAVITY : SLIP_GRAVITY;
    this.vy += acceleration * dt;
    this.x += this.vx * dt;
    // 主动跳跃用与起跳规划相同的恒加速度解，帧率不改变弧顶和落点。
    this.y += (this.leaping ? (prevVy + this.vy) / 2 : this.vy) * dt;
    if (!this.leaping) this.vx *= Math.exp(-0.8 * dt);

    // 整个桌面的左右墙：撞墙反弹
    const left = Math.min(...this.monitors.map((m) => m.x)) + 40;
    const right = Math.max(...this.monitors.map((m) => m.x + m.w)) - 40;
    const px = this.petScreenX;
    if (px < left || px > right) {
      this.x = clamp(px, left, right) - PET_X;
      this.vx *= -0.45;
      this.leaping = false;
    }
    const top = Math.min(...this.monitors.map((m) => m.y));
    if (this.petScreenY < top - 200 && this.vy < 0) this.vy *= 0.3;

    if (this.vy <= 0) return;
    const feet = this.petScreenY;
    const cx = this.petScreenX;
    type Contact = { x: number; y: number; win?: WinInfo; mon?: number };
    let best: Contact | null = null;
    const consider = (y: number, left: number, right: number, extra: { win?: WinInfo; mon?: number }) => {
      if (prevFeet > y + 1 || feet < y || (best && y >= best.y)) return;
      let x = cx;
      if (this.leaping) {
        // 一帧可能跨过落点，用脚碰到支撑面的时刻判断是否踩在它的边界内。
        const impactSpeed = Math.sqrt(Math.max(0, this.vy * this.vy - 2 * GRAVITY * (feet - y)));
        x -= this.vx * clamp((this.vy - impactSpeed) / GRAVITY, 0, dt);
      }
      if (x >= left && x < right) best = { x, y, ...extra };
    };
    // 窗口顶：跳跃目标，或者被扔过去时正好落在前台窗口上
    // 脚下窗沿消失后，这一整次下落都落到任务栏，穿过重叠窗口的同高顶边。
    const w = this.leaping ? this.leapTarget : this.fg;
    if (this.slipFromY === null && this.perchable(w)) {
      consider(w.y, w.x + 24, w.x + w.w - 24, { win: w });
    }
    this.monitors.forEach((m, i) => {
      consider(m.y + m.h, m.x, m.x + m.w, { mon: i });
    });

    const hit = best as Contact | null;
    if (hit) {
      const impact = this.vy;
      this.x = hit.x - PET_X;
      this.y = hit.y - GROUND_Y;
      this.vx = this.vy = 0;
      this.falling = false;
      this.leaping = false;
      this.leapTarget = null;
      this.slipFromY = null;
      this.righting = null;
      this.surfVel = 0;
      this.surfLean = 0;
      this.hang = null;
      if (hit.win) {
        this.ledge = hit.win;
        this.surface = { kind: 'ledge', hwnd: hit.win.hwnd };
        this.ledgeVel = { x: 0, y: 0 };
        this.ledgeT = this.now();
        this.ledgeSimT = this.simTime;
        this.lastFlipT = -Infinity;
        this.lastFlipSimT = -9;
        this.lastVxSign = 0;
        this.perchIsForeground = this.fg?.hwnd === hit.win.hwnd;
        this.mon = this.monitorIndexAt(hit.x, hit.y);
      } else {
        const from = this.mon;
        this.mon = hit.mon!;
        this.surface = { kind: 'ground', mon: this.mon };
        if (from !== this.mon) this.onMonitorChange?.(from, this.mon);
      }
      this.watchWindow(hit.win?.hwnd ?? null);
      // 浏览器平台可在注册时同步报告窗口刚消失，届时已经开始新一次下落。
      if (!this.falling) this.onLand?.(impact, this.surface);
      return;
    }
    // 掉进了屏幕之间的缝隙：放到最近的屏幕上
    const bottom = Math.max(...this.monitors.map((m) => m.y + m.h));
    if (feet > bottom + 400) {
      this.mon = this.monitorIndexAt(cx);
      const a = this.area;
      this.x = clamp(cx, a.x + 60, a.x + a.w - 60) - PET_X;
      this.y = a.y - GROUND_Y;
      this.vx = 0;
      this.vy = 0;
    }
  }

  /**
   * 桌宠大小改变：整个虚拟桌面按 ratio 等比换算（见 platform/zoom.ts），
   * 脚底在真实屏幕上的位置保持不动，正在站的窗沿、飞行速度也一起换算。
   */
  rescale(ratio: number) {
    const r = ratio;
    const scaled = <T extends Rect>(m: T): T => ({ ...m, x: m.x * r, y: m.y * r, w: m.w * r, h: m.h * r });
    this.x = (this.x + PET_X) * r - PET_X;
    this.y = (this.y + GROUND_Y) * r - GROUND_Y;
    this.monitors = this.monitors.map(scaled);
    const scaleWindow = (w: WinInfo): WinInfo => ({ ...scaled(w),
      closeButton: w.closeButton && { x: w.closeButton.x * r, y: w.closeButton.y * r },
    });
    if (this.ledge) this.ledge = scaleWindow(this.ledge);
    if (this.fg) this.fg = scaleWindow(this.fg);
    if (this.leapTarget) this.leapTarget = scaleWindow(this.leapTarget);
    this.leapLaunchSpeed *= r;
    this.leapGroundY *= r;
    if (this.slipFromY !== null) this.slipFromY *= r;
    this.vx *= r;
    this.vy *= r;
    this.dragVel = { x: this.dragVel.x * r, y: this.dragVel.y * r };
    this.ledgeVel = { x: this.ledgeVel.x * r, y: this.ledgeVel.y * r };
    this.surfVel *= r;
    if (this.hang) {
      this.hang.rescueMoveX *= r;
      this.hang.rescueMoveY *= r;
    }
    this.grab = { x: this.grab.x * r + PET_X * (1 - r), y: this.grab.y * r + GROUND_Y * (1 - r) };
    this.flush();
    void this.refreshMonitors();
  }

  flush() {
    this.platform.setWindowPos(this.x, this.y);
  }
}
