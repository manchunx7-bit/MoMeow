import type { OverlayState } from '../platform/types';
import { sceneRegion, type Region } from './region';
import type { OverlayView } from './view';

/** Desktop and preview both receive complete scenes. Only the laser flickers between updates. */
export function createOverlaySurface(canvas: HTMLCanvasElement, onPainted: (key: string) => void) {
  let view: OverlayView | undefined;
  let loading = false;
  let visible = true;
  let scene: OverlayState = { laser: false, fish: null, cup: null };
  let cursor = { x: -9999, y: -9999 };
  let dirty = false;
  let frame = 0;
  let paintedKey: string | null | undefined;
  let pendingAck: string | null = null;
  /** 画布当前占的那一块；null 表示铺满整个窗口 */
  let region: Region | null = null;

  function request() {
    if (!frame && visible && !document.hidden) frame = requestAnimationFrame(paint);
  }
  function invalidate() {
    dirty = true;
    request();
  }
  /** 画布挪到这一块。大小和位置在同一帧里连同内容一起换，不会闪。 */
  function place(next: Region | null) {
    if (next === region) return;
    region = next;
    const css = canvas.style;
    css.left = next ? `${next.x}px` : '';
    css.top = next ? `${next.y}px` : '';
    css.right = css.bottom = next ? 'auto' : '';
    css.width = next ? `${next.w}px` : '';
    css.height = next ? `${next.h}px` : '';
  }
  function release() {
    place(null);
    if (canvas.width || canvas.height) {
      canvas.width = 0;
      canvas.height = 0;
    }
    view = undefined;
  }
  function paint(now: number) {
    frame = 0;
    const duo = scene.handover ?? scene.visit;
    const empty = !duo && !scene.laser && !scene.fish && !scene.cup && !scene.yarn && !scene.heist && !scene.garden;
    const key = scene.handover ? `handover:${scene.handover.id}` : scene.visit ? `visit:${scene.visit.id}` : empty ? 'clean' : null;
    // 回报的是上一个已提交的画面。快速切换场景时丢弃过期回报。
    if (pendingAck && pendingAck === key) onPainted(pendingAck);
    pendingAck = null;
    if ((!dirty && !scene.laser) || !visible || document.hidden) return;
    if (empty) {
      release();
    } else {
      if (!view) {
        if (!loading) {
          loading = true;
          void import('./view').then(({ OverlayView }) => {
            loading = false;
            if (!visible || document.hidden) return;
            view = new OverlayView();
            invalidate();
          }, error => { loading = false; console.error('特效层加载失败', error); });
        }
        return;
      }
      const w = window.innerWidth, h = window.innerHeight, dpr = window.devicePixelRatio || 1;
      place(sceneRegion(scene, w, h, dpr, region));
      const left = region?.x ?? 0, top = region?.y ?? 0;
      const width = Math.round((region?.w ?? w) * dpr), height = Math.round((region?.h ?? h) * dpr);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.setTransform(dpr, 0, 0, dpr, -Math.round(left * dpr), -Math.round(top * dpr));
      view.cursor = cursor;
      view.scene = scene;
      view.drawFrame(ctx, now / 1000);
    }
    dirty = false;
    if (key !== paintedKey) {
      paintedKey = key;
      pendingAck = key;
    }
    if (scene.laser || pendingAck) request();
  }
  function visibilityChanged() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    paintedKey = undefined;
    pendingAck = null;
    if (visible && !document.hidden) invalidate();
    else release();
  }
  release();
  window.addEventListener('resize', invalidate);
  document.addEventListener('visibilitychange', visibilityChanged);
  return {
    setScene(value: OverlayState) { scene = value; invalidate(); },
    setCursor(value: { x: number; y: number }) { cursor = value; },
    setVisible(value: boolean) {
      if (visible === value) return;
      visible = value;
      visibilityChanged();
    },
  };
}
