/**
 * Tauri 特效层窗口入口：铺满所有显示器的透明窗口。
 * 坐标统一用物理像素传进来，这里换算成本窗口的逻辑坐标。
 */
import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { duoSeed, withSeed } from './core/math';
import { OverlayView, type OverlayScene } from './overlay/view';
import type { OverlayState } from './platform/types';
import { projectOverlay } from './platform/overlay';

/**
 * 回报给主窗口的画面标识：双猫演出用 `handover:<id>` / `visit:<id>`；
 * 画面完全空了用 `clean`——主窗口等它上屏后才隐藏特效层窗口。
 */
function sceneKey(s: OverlayScene): string | null {
  if (s.handover) return `handover:${s.handover.id}`;
  if (s.visit) return `visit:${s.visit.id}`;
  return !s.laser && !s.fish && !s.cup && !s.yarn && !s.heist && !s.garden ? 'clean' : null;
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
  // 特效层铺满所有显示器，空画面时停止出帧；有新的特效状态或激光时再启动。
  let running = false;
  // 小鱼干、茶杯、双猫演出都由主窗口按帧推送状态；没有新状态时不重画整块铺满桌面的画布，
  // 高刷屏上也不会白白多合成几倍的全屏透明帧。只有激光（跟随光标、余晖渐隐）需要每帧画。
  let dirty = true;
  // 某个画面真正上屏后告诉主窗口：双猫演出的第一帧上屏，主窗口才收起自己的猫；空画面上屏，主窗口才隐藏本窗口。
  // 画完一帧后再等一个动画帧（上一帧已提交给合成器）才回报；窗口隐藏期间画的不算。
  let paintedKey: string | null | undefined;
  let pendingAck: { key: string; frame: number } | null = null;
  let frameNo = 0;
  function paint(dpr: number, w: number, h: number) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const scene = view.scene;
    const duo = scene.handover ?? scene.visit;
    // 与主窗口的演出镜像用同一个种子：两边的随机小动作一致，交接时画面严丝合缝
    if (duo) withSeed(duoSeed(duo.id, duo.time), () => view.draw(ctx, w, h, performance.now() / 1000));
    else view.draw(ctx, w, h, performance.now() / 1000);
    const key = sceneKey(scene);
    if (key !== paintedKey) {
      paintedKey = key;
      pendingAck = key && !document.hidden ? { key, frame: frameNo } : null;
    }
  }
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
  // 重新显示时立刻按当前画面重画（而不是先清空、等下一帧再画），也不会出现一帧空白；
  // 「上屏」回报从可见后的这一帧重新算。主窗口隐藏本窗口前会先等空画面上屏，所以窗口表面不会留着旧画面。
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pendingAck = null;
      return;
    }
    paintedKey = undefined;
    paint(window.devicePixelRatio || 1, window.innerWidth, window.innerHeight);
    dirty = false;
    start();
  });
  // 激光笔模式下右键 = 退出
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    void emitTo('main', 'menu-action', 'toggle-laser');
  });

  function loop() {
    frameNo++;
    // 上一个动画帧画好的画面此时已经提交给合成器：回报主窗口
    if (pendingAck && frameNo > pendingAck.frame && !document.hidden) {
      void emitTo('main', 'overlay-painted', pendingAck.key);
      pendingAck = null;
    }
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      dirty = true;
    }
    if (dirty || view.scene.laser || view.trailing) {
      dirty = false;
      paint(dpr, w, h);
    }
    // 最后一帧已经清空了画布、也回报过了，停下等下一次特效。
    if (view.busy || pendingAck) requestAnimationFrame(loop);
    else {
      running = false;
      // 画面上什么都没有了（连花圃也没有）：交还铺满桌面的画布占用的显存，
      // 4K 屏上单是这一张画布就有三十多 MB。下次有特效时 loop 会按窗口大小重新分配。
      if (!view.scene.garden && !dirty) canvas.width = canvas.height = 0;
    }
  }
  start();
}

void main();
