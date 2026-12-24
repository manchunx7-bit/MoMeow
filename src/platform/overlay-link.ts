import type { OverlayState } from './types';

/**
 * 主窗口到特效层的直连。经 Tauri 事件转发时，每帧画面都要序列化后绕道原生程序再注入另一个网页，
 * 飘雪、飘花瓣时这一趟比画画本身还费 CPU；两个网页同源，可以直接互发。
 * 只有对方应答过才走直连（有的系统不许两个网页互通），否则仍用 Tauri 事件。
 */
const NAME = 'momeow-overlay';
type Message = { type: 'hello' | 'ready' } | { type: 'scene'; scene: OverlayState };

const open = () => typeof BroadcastChannel === 'function' ? new BroadcastChannel(NAME) : null;

/** 主窗口这头。`onReady`：直连可用了（特效层刚就绪或重载过），应补发当前画面。 */
export function linkToOverlay(onReady: () => void) {
  const channel = open();
  let ready = false;
  if (channel) {
    channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.type !== 'ready') return;
      ready = true;
      onReady();
    };
    channel.postMessage({ type: 'hello' } satisfies Message);
  }
  return {
    /** 发出去了返回 true；直连还不可用时返回 false，由调用方走 Tauri 事件 */
    send(scene: OverlayState): boolean {
      if (!ready) return false;
      channel!.postMessage({ type: 'scene', scene } satisfies Message);
      return true;
    },
  };
}

/** 特效层这头。画面监听都装好以后再调用。 */
export function linkFromMain(onScene: (scene: OverlayState) => void) {
  const channel = open();
  if (!channel) return;
  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if (data.type === 'hello') channel.postMessage({ type: 'ready' } satisfies Message);
    else if (data.type === 'scene') onScene(data.scene);
  };
  channel.postMessage({ type: 'ready' } satisfies Message);
}
