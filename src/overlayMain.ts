/**
 * Tauri 特效层窗口入口：铺满所有显示器的透明窗口。
 * 坐标统一用物理像素传进来，这里换算成本窗口的逻辑坐标。
 */
import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { OverlayView } from './overlay/view';

interface PhysState {
  laser: boolean;
  fish: { x: number; y: number; rot: number; size?: number } | null;
}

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

  await listen<{ x: number; y: number }>('global-input', ({ payload }) => {
    view.cursor = toLocal(payload.x, payload.y);
  });
  await listen<PhysState>('overlay-state', ({ payload }) => {
    const f = payload.fish;
    view.scene = { laser: payload.laser, fish: f && { ...toLocal(f.x, f.y), rot: f.rot, size: f.size } };
  });
  // 激光笔模式下右键 = 退出
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    void emitTo('main', 'menu-action', 'toggle-laser');
  });

  const loop = () => {
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view.draw(ctx, w, h, performance.now() / 1000);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void main();
