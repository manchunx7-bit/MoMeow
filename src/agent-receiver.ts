import { invoke } from '@tauri-apps/api/core';
import { AgentWatch, type AgentEvent, type AgentReaction, type AgentStats } from './core/agent';

interface EventBatch {
  cursor: number;
  events: AgentEvent[];
}

export interface AgentHandlers {
  react(reaction: AgentReaction): void;
  /** 自上次以来新增的打工统计 */
  stats(delta: AgentStats): void;
  /** 每轮轮询都会调用：主窗口借此补发演出期间攒下的反应 */
  poll?(): void;
}

/**
 * 在桌宠主窗口轮询 AI 钩子事件。从启动时的文件末尾开始读，不回放摸喵关着时攒下的旧事件。
 * 没启用任何客户端时事件文件不存在，轮询只是一次廉价的文件查询。
 */
export function startAgentReceiver(handlers: AgentHandlers) {
  const watch = new AgentWatch();
  let cursor: number | null = null;

  async function poll() {
    let delay = 800;
    try {
      const batch = await invoke<EventBatch>('read_agent_events', { cursor });
      const first = cursor === null;
      cursor = batch.cursor;
      if (!first) {
        for (const event of batch.events) {
          if (typeof event?.e !== 'string' || typeof event.c !== 'string' || typeof event.t !== 'number') continue;
          for (const reaction of watch.handle(event)) handlers.react(reaction);
        }
      }
      for (const reaction of watch.tick(Date.now())) handlers.react(reaction);
      const delta = watch.drainStats();
      if (delta) handlers.stats(delta);
      handlers.poll?.();
      // 没有会话在进行时放慢轮询。
      if (!watch.busy) delay = 1500;
    } catch {
      delay = 4000;
    } finally {
      window.setTimeout(poll, delay);
    }
  }
  void poll();
}
