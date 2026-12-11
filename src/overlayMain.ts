/** Tauri 特效层接收物理像素坐标，画布使用窗口内的逻辑坐标。 */
import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { createOverlaySurface } from './overlay/surface';
import { projectOverlay } from './platform/overlay';
import type { OverlayState } from './platform/types';

async function main() {
  const win = getCurrentWindow();
  let [scale, origin] = await Promise.all([win.scaleFactor(), win.outerPosition()]);
  let scene: OverlayState | undefined;
  let cursor: { x: number; y: number } | undefined;
  const surface = createOverlaySurface(document.querySelector<HTMLCanvasElement>('#fx')!, key => {
    void emitTo('main', 'overlay-painted', key);
  });
  const projectCursor = () => {
    if (cursor) surface.setCursor({ x: (cursor.x - origin.x) / scale, y: (cursor.y - origin.y) / scale });
  };
  const projectScene = () => {
    if (scene) surface.setScene(projectOverlay(scene, 1 / scale, origin));
  };
  await Promise.all([
    win.onMoved(({ payload }) => { origin = payload; projectCursor(); projectScene(); }),
    win.onScaleChanged(({ payload }) => { scale = payload.scaleFactor; projectCursor(); projectScene(); }),
    listen<{ x: number; y: number }>('global-input', ({ payload }) => { cursor = payload; projectCursor(); }),
    listen<OverlayState>('overlay-state', ({ payload }) => { scene = payload; projectScene(); }),
  ]);
  void emitTo('main', 'overlay-ready');
  window.addEventListener('contextmenu', e => {
    e.preventDefault();
    void emitTo('main', 'menu-action', 'toggle-laser');
  });
}

void main();
