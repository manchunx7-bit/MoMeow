/**
 * AI 陪写代码：把各 AI 客户端钩子发来的事件整理成猫该做的反应和每周打工统计。
 * 纯逻辑，不碰渲染；同时跟踪多个会话（同一时间可能开着好几个 AI 对话）。
 */

/** 钩子进程写入 ~/.momeow/agent/events.jsonl 的一行（见 src-tauri/src/agent_hooks.rs） */
export interface AgentEvent {
  /** 毫秒时间戳 */
  t: number;
  /** 客户端：claude / codex / workbuddy */
  c: string;
  /** 钩子事件名 */
  e: string;
  /** 会话号 */
  s?: string;
  /** 同一次工具调用的标识，只用于配对请求与完成事件。 */
  id?: string;
  tool?: string;
  /** 工具类别：agent / shell / edit / web / read / other */
  k?: string;
  /** 命令类别：commit / push / test / build / install */
  x?: string;
  /** 命令成败（只对命令类工具有意义；判断不出来时没有这个字段） */
  ok?: boolean;
  /** Notification 的类型，如 permission_prompt、idle_prompt */
  n?: string;
  /** 子代理编号 */
  a?: string;
  /** 提交任务那一刻的前台窗口（仅 Windows） */
  w?: number;
}

export type AgentReaction =
  /** 你刚交给 AI 一个任务：跳上那个窗口盯着 */
  | { kind: 'start'; client: string; hwnd?: number }
  /** AI 停下来等你批准；level 3 是"再不理就推杯子" */
  | { kind: 'waiting'; client: string; key: string; level: 1 | 2 | 3 }
  /** 你批准了，AI 接着干 */
  | { kind: 'resume'; client: string; key: string }
  | { kind: 'cancelFishing'; client: string }
  /** 一个任务干得够久了：猫在窗沿坐下钓鱼，等它干完再收竿 */
  | { kind: 'longTask'; client: string }
  /** AI 干完这一轮。failed：最后一条命令是失败的；fishing：之前触发过 longTask */
  | { kind: 'done'; client: string; seconds: number; failed: boolean; fishing: boolean }
  /** AI 正在改代码 */
  | { kind: 'editing'; client: string }
  /** AI 在装依赖或编译，一时半会儿完不了 */
  | { kind: 'install'; client: string }
  /** 命令失败；streak 是这一轮连续失败的次数 */
  | { kind: 'fail'; client: string; streak: number; test: boolean }
  /** 连续失败之后终于跑通了 */
  | { kind: 'recover'; client: string; after: number }
  /** git commit / git push 成功 */
  | { kind: 'commit'; client: string; push: boolean }
  /** AI 开了子代理：叫个帮手来一起盯 */
  | { kind: 'helperIn'; client: string }
  /** 子代理都结束了：帮手回去 */
  | { kind: 'helperOut'; client: string }
  /** AI 在压缩上下文 */
  | { kind: 'compact'; client: string };

/** 自上次读取以来新增的打工统计，由主窗口并入每周记录 */
export interface AgentStats {
  tasks: number;
  workSeconds: number;
  waitSeconds: number;
  longestSeconds: number;
  toolCalls: number;
  fixes: number;
  commits: number;
}

export const emptyAgentStats = (): AgentStats => ({
  tasks: 0, workSeconds: 0, waitSeconds: 0, longestSeconds: 0, toolCalls: 0, fixes: 0, commits: 0,
});

interface Session {
  key: string;
  client: string;
  state: 'working' | 'waiting' | 'idle';
  /** 本轮任务开始的时间 */
  since: number;
  /** 最近一次事件时间，用来清理早就不动的会话 */
  seen: number;
  /** 这次等批准从什么时候开始、已经提醒到第几级 */
  waitSince: number;
  waitId?: string;
  waitTool?: string;
  confirmedAt: number;
  paused: number;
  ended: boolean;
  failureClass?: string;
  completed: Set<string>;
  level: 0 | 1 | 2 | 3;
  /** 这一轮连续失败几次、最后一条命令是否失败 */
  fails: number;
  lastFailed: boolean;
  /** 这一轮是否已经触发过钓鱼 */
  long: boolean;
  /** 这个会话里还没结束的子代理 */
  helpers: Set<string>;
}

/** 少于这么久的问答不值得伸懒腰庆祝 */
export const DONE_MIN_SECONDS = 20;
/** 干到这么久，猫就坐下钓鱼等它 */
export const LONG_TASK_MS = 180_000;
/** 等你批准：第二次提醒、第三次（推杯子）的时间 */
export const WAITING_REPEAT_MS = 60_000;
export const WAITING_NAG_MS = 120_000;
const START_GAP_MS = 8_000;
const EDIT_GAP_MS = 25_000;
const INSTALL_GAP_MS = 90_000;
const COMPACT_GAP_MS = 300_000;
/** 子代理没有报结束时，最多陪这么久 */
const HELPER_TTL_MS = 15 * 60_000;
const SESSION_TTL_MS = 30 * 60_000;
/** 只有干了这么久的回合才算一个"活" */
const TASK_MIN_SECONDS = 5;

export class AgentWatch {
  private readonly sessions = new Map<string, Session>();
  private readonly last: Record<string, number> = {};
  private stats = emptyAgentStats();
  private helperSince = 0;

  /** 当前有几个会话在干活或等你 */
  get busy(): number {
    let n = 0;
    for (const s of this.sessions.values()) if (s.state !== 'idle') n++;
    return n;
  }

  get waiting(): boolean {
    for (const s of this.sessions.values()) if (s.state === 'waiting') return true;
    return false;
  }

  get helpers(): number {
    let n = 0;
    for (const s of this.sessions.values()) n += s.helpers.size;
    return n;
  }

  /** 取走自上次以来的统计增量 */
  drainStats(): AgentStats | null {
    const s = this.stats;
    if (!s.tasks && !s.toolCalls && !s.waitSeconds && !s.commits && !s.fixes) return null;
    this.stats = emptyAgentStats();
    return s;
  }

  handle(ev: AgentEvent): AgentReaction[] {
    const out: AgentReaction[] = [];
    const key = `${ev.c}:${ev.s ?? ''}`;
    let s = this.sessions.get(key);
    if (!s) {
      s = {
        key, client: ev.c, state: 'idle', since: ev.t, seen: ev.t, waitSince: 0, level: 0,
        paused: 0, confirmedAt: 0, ended: false, completed: new Set(),
        fails: 0, lastFailed: false, long: false, helpers: new Set(),
      };
      this.sessions.set(key, s);
    }
    if (s.ended && ev.e !== 'UserPromptSubmit') return out;
    if (ev.t < s.since) return out;
    if (ev.id && ev.e !== 'UserPromptSubmit' && s.completed.has(ev.id)) return out;
    s.seen = Math.max(s.seen, ev.t);
    const client = ev.c;
    const helpersBefore = this.helpers;

    switch (ev.e) {
      case 'UserPromptSubmit':
        this.cancel(s, out);
        s.completed.clear();
        s.ended = false;
        s.paused = 0;
        s.failureClass = undefined;
        s.state = 'working';
        s.since = ev.t;
        s.fails = 0;
        s.lastFailed = false;
        s.long = false;
        // 连续追问或几个会话同时开工时，只跳一次。
        if (this.gap('start', ev.t, START_GAP_MS)) out.push({ kind: 'start', client, hwnd: ev.w });
        break;
      case 'PreToolUse':
        this.claim(s, ev, out);
        if (ev.k === 'edit' && this.gap('edit', ev.t, EDIT_GAP_MS)) out.push({ kind: 'editing', client });
        if ((ev.x === 'install' || ev.x === 'build') && this.gap('install', ev.t, INSTALL_GAP_MS)) {
          out.push({ kind: 'install', client });
        }
        break;
      case 'PostToolUse':
      case 'PostToolUseFailure':
        this.claim(s, ev, out);
        if (ev.id) {
          s.completed.add(ev.id);
          if (s.completed.size > 512) s.completed.delete(s.completed.values().next().value!);
        }
        this.stats.toolCalls++;
        if (ev.ok === false && ev.x) {
          if (s.failureClass !== ev.x) s.fails = 0;
          s.failureClass = ev.x;
          s.fails++;
          s.lastFailed = true;
          out.push({ kind: 'fail', client, streak: s.fails, test: ev.x === 'test' });
        } else if (ev.ok === true && ev.x && ev.x === s.failureClass) {
          if (s.fails >= 2 || ev.x === 'test') {
            out.push({ kind: 'recover', client, after: s.fails });
            this.stats.fixes++;
          }
          s.fails = 0;
          s.lastFailed = false;
          s.failureClass = undefined;
        }
        if (ev.e === 'PostToolUse' && ev.ok === true && (ev.x === 'commit' || ev.x === 'push')) {
          out.push({ kind: 'commit', client, push: ev.x === 'push' });
          if (ev.x === 'commit') this.stats.commits++;
        }
        break;
      case 'PermissionRequest':
        this.nudge(s, ev, out);
        break;
      case 'Notification':
        if (ev.n === 'permission_prompt') this.nudge(s, ev, out);
        if (ev.n === 'idle_prompt') this.cancel(s, out);
        break;
      case 'SessionEnd':
        this.cancel(s, out);
        break;
      case 'Stop': {
        const was = s.state;
        this.endWait(s, ev.t, out);
        s.state = 'idle';
        s.ended = true;
        s.helpers.clear();
        if (was === 'idle') break;
        const seconds = Math.max(0, Math.round((ev.t - s.since - s.paused) / 1000));
        if (seconds >= TASK_MIN_SECONDS) {
          this.stats.tasks++;
          this.stats.workSeconds += seconds;
          this.stats.longestSeconds = Math.max(this.stats.longestSeconds, seconds);
        }
        if (seconds >= DONE_MIN_SECONDS || s.long) {
          out.push({ kind: 'done', client, seconds, failed: s.lastFailed, fishing: s.long });
        }
        s.long = false;
        break;
      }
      case 'SubagentStart':
        this.claim(s, ev, out);
        s.helpers.add(ev.a ?? `${ev.t}`);
        break;
      case 'SubagentStop':
        if (ev.a) s.helpers.delete(ev.a);
        else s.helpers.clear();
        break;
      case 'PreCompact':
        if (this.gap('compact', ev.t, COMPACT_GAP_MS)) out.push({ kind: 'compact', client });
        break;
    }
    this.helperEdge(helpersBefore, ev.t, client, out);
    return out;
  }

  /** 定时调用：等批准升级提醒、长任务开始钓鱼、清理早就不动的会话和子代理。 */
  tick(now: number): AgentReaction[] {
    const out: AgentReaction[] = [];
    const helpersBefore = this.helpers;
    let fishing = false;
    for (const s of this.sessions.values()) fishing ||= s.long && s.state !== 'idle';
    for (const [key, s] of this.sessions) {
      if (now - s.seen > SESSION_TTL_MS) {
        this.cancel(s, out);
        this.sessions.delete(key);
        continue;
      }
      if (s.helpers.size && now - this.helperSince > HELPER_TTL_MS) s.helpers.clear();
      if (s.state === 'waiting') {
        const waited = now - s.waitSince;
        // 沉默也可能是获批后的长命令。只有新通知确认仍在等待时才能升级。
        const confirmed = s.confirmedAt - s.waitSince;
        const level = confirmed >= WAITING_NAG_MS ? 3 : confirmed >= WAITING_REPEAT_MS ? 2 : 1;
        if (level > s.level && now - s.confirmedAt < 5000) {
          s.level = level;
          out.push({ kind: 'waiting', client: s.client, key, level });
        } else if (waited > 0 && now - s.confirmedAt > 5 * 60_000) {
          this.cancel(s, out);
        }
      }
      // 同一时间只钓一竿。
      if (!fishing && s.state === 'working' && !s.long && now - s.since - s.paused >= LONG_TASK_MS) {
        s.long = true;
        fishing = true;
        out.push({ kind: 'longTask', client: s.client });
      }
    }
    this.helperEdge(helpersBefore, now, '', out);
    return out;
  }

  /** 工具事件说明会话在干活：批准后继续，或认领摸喵启动前就开始的会话。 */
  private claim(s: Session, ev: AgentEvent, out: AgentReaction[]) {
    if (s.state === 'waiting') {
      if (ev.e === 'SubagentStart' || ev.e === 'PreToolUse') return;
      if (s.waitId ? s.waitId !== ev.id : s.waitTool && s.waitTool !== ev.tool) return;
      this.endWait(s, ev.t, out);
    }
    if (s.state === 'idle') s.since = ev.t;
    s.state = 'working';
  }

  private nudge(s: Session, ev: AgentEvent, out: AgentReaction[]) {
    // 同一次停顿里 PermissionRequest 和 Notification 往往前后脚到，只叫一声。
    if (s.state === 'waiting' && !(s.waitId && ev.id && s.waitId !== ev.id)) {
      s.confirmedAt = Math.max(ev.t, s.confirmedAt);
      s.waitId ??= ev.id;
      s.waitTool ??= ev.tool;
      return;
    }
    this.endWait(s, ev.t, out);
    s.state = 'waiting';
    s.waitSince = s.confirmedAt = ev.t;
    s.waitId = ev.id;
    s.waitTool = ev.tool;
    s.level = 1;
    out.push({ kind: 'waiting', key: s.key, client: s.client, level: 1 });
  }

  private endWait(s: Session, t: number, out: AgentReaction[]) {
    if (s.state !== 'waiting') return;
    // 客户端通常没有批准时间。只计两次明确的等待通知之间的时间。
    const elapsed = Math.max(0, Math.min(t, s.confirmedAt) - s.waitSince);
    s.paused += elapsed;
    this.stats.waitSeconds += Math.round(elapsed / 1000);
    out.push({ kind: 'resume', key: s.key, client: s.client });
    s.level = 0;
  }

  private cancel(s: Session, out: AgentReaction[]) {
    this.endWait(s, s.seen, out);
    if (s.long) out.push({ kind: 'cancelFishing', client: s.client });
    s.long = false;
    s.ended = true;
    s.state = 'idle';
    s.helpers.clear();
  }

  private helperEdge(before: number, t: number, client: string, out: AgentReaction[]) {
    const after = this.helpers;
    if (!before && after) {
      this.helperSince = t;
      out.push({ kind: 'helperIn', client });
    } else if (before && !after) {
      out.push({ kind: 'helperOut', client });
    }
  }

  private gap(key: string, t: number, ms: number): boolean {
    if (t - (this.last[key] ?? -Infinity) < ms) return false;
    this.last[key] = t;
    return true;
  }
}
