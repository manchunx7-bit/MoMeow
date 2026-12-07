/**
 * Tauri 特效层窗口入口：铺满所有显示器的透明窗口。
 * 坐标统一用物理像素传进来，这里换算成本窗口的逻辑坐标。
 */
import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { OverlayView } from './overlay/view';
import type { OverlayState } from './platform/types';
import { projectOverlay } from './platform/overlay';

async function main() {
  const win = getCurrentWindow();
  let scale = await win.scaleFactor();
  let origin = await win.outerPosition();
  await win.onMoved(({ payload }) => (origin = payload));
  await win.onScaleChanged(({ payload }) => (scale = payload.scaleFactor));

  const canvas = document.getElementById('fx') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const view = new OverlayView();
  const toLocal = (x: number, y: number) => ({ x: (x - origin.x) / scale, y: (y - origin.y) / scale });
  // 特效层铺满所有显示器，空画面时停止出帧；有新的特效状态或激光时再启动。
  let running = false;
  // 小鱼干、茶杯、双猫演出都由主窗口按帧推送状态；没有新状态时不重画整块铺满桌面的画布，
  // 高刷屏上也不会白白多合成几倍的全屏透明帧。只有激光（跟随光标、余晖渐隐）需要每帧画。
  let dirty = true;
  // 双猫演出的第一帧真正上屏后告诉主窗口，主窗口这时才收起自己的猫。
  let paintedKey: string | null = null;
  let paintedFrames = 0;
  function start() {
    if (running) return;
    running = true;
    requestAnimationFrame(loop);
  }

  await listen<{ x: number; y: number }>('global-input', ({ payload }) => {
    view.cursor = toLocal(payload.x, payload.y);
    if (view.scene.laser) start();
  });
  await listen<OverlayState>('overlay-state', ({ payload }) => {
    view.scene = projectOverlay(payload, 1 / scale, origin);
    dirty = true;
    start();
  });
  // 隐藏期间不出帧，画布上可能还留着上一次的激光。重新显示时先清空，避免闪一下旧画面。
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    dirty = true;
    start();
  });
  // 激光笔模式下右键 = 退出
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    void emitTo('main', 'menu-action', 'toggle-laser');
  });

  function loop() {
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      dirty = true;
    }
    const scene = view.scene;
    if (dirty || scene.laser || view.trailing) {
      dirty = false;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      view.draw(ctx, w, h, performance.now() / 1000);
      const key = scene.handover ? `handover:${scene.handover.id}` : scene.visit ? `visit:${scene.visit.id}` : null;
      if (key !== paintedKey) {
        paintedKey = key;
        paintedFrames = 0;
      }
      // 第二次绘制时上一帧已经提交给合成器，这时再回报，主窗口不会抢先清空。
      if (key && ++paintedFrames === 2) void emitTo('main', 'overlay-painted', key);
    }
    // 最后一帧已经清空了画布，停下等下一次特效。
    if (view.busy) requestAnimationFrame(loop);
    else running = false;
  }
  start();
}

void main();
