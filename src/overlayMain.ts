/** Tauri 特效层接收物理像素坐标，画布使用窗口内的逻辑坐标。 */
import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { createOverlaySurface } from './overlay/surface';
import { projectOverlay } from './platform/overlay';
import { linkFromMain } from './platform/overlay-link';
import type { OverlayState } from './platform/types';

async function main() {
  const win = getCurrentWindow();
  let origin = await win.outerPosition();
  // 物理像素 → 网页像素，以网页自己的像素比为准，和画布绘制用的是同一个值。
  // Windows 上特效层不再收到缩放变化事件（见 src-tauri/src/dpi_windows.rs），窗口的 scaleFactor 不会更新。
  const scale = () => window.devicePixelRatio || 1;
  let scene: OverlayState | undefined;
  /** 收到过直连的画面：之后迟到的 Tauri 事件都是旧画面，不再理会 */
  let linked = false;
  let cursor: { x: number; y: number } | undefined;
  const surface = createOverlaySurface(document.querySelector<HTMLCanvasElement>('#fx')!, key => {
    void emitTo('main', 'overlay-painted', key);
  });
  const projectCursor = () => {
    if (cursor) surface.setCursor({ x: (cursor.x - origin.x) / scale(), y: (cursor.y - origin.y) / scale() });
  };
  const projectScene = () => {
    if (scene) surface.setScene(projectOverlay(scene, 1 / scale(), origin));
  };
  await Promise.all([
    win.onMoved(({ payload }) => { origin = payload; projectCursor(); projectScene(); }),
    win.onScaleChanged(() => { projectCursor(); projectScene(); }),
    listen<{ x: number; y: number }>('global-input', ({ payload }) => { cursor = payload; projectCursor(); }),
    listen<OverlayState>('overlay-state', ({ payload }) => { if (!linked) { scene = payload; projectScene(); } }),
  ]);
  linkFromMain((next) => { linked = true; scene = next; projectScene(); });
  // 像素比变化时重新换算：尺寸跟着变会触发 resize；只换像素比、尺寸不变时由媒体查询通知。
  const reproject = () => { projectCursor(); projectScene(); };
  window.addEventListener('resize', reproject);
  const watchRatio = () => matchMedia(`(resolution: ${scale()}dppx)`)
    .addEventListener('change', () => { reproject(); watchRatio(); }, { once: true });
  watchRatio();
  void emitTo('main', 'overlay-ready');
  window.addEventListener('contextmenu', e => {
    e.preventDefault();
    void emitTo('main', 'menu-action', 'toggle-laser');
  });
}

void main();
