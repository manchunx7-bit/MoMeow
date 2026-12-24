import { invoke } from '@tauri-apps/api/core';
import { emitTo, listen } from '@tauri-apps/api/event';
import { getCurrentWindow, PhysicalPosition } from '@tauri-apps/api/window';
import { projectOverlay } from './overlay';
import { linkToOverlay } from './overlay-link';
import type { DesktopWindows, GlobalInput, Hotkey, MenuAction, OverlayState, Platform, Rect, WinInfo } from './types';

/** Tauri 桌面版：透明置顶窗口 + Rust 端全局鼠标/键盘轮询 */
export async function createTauriPlatform(): Promise<Platform> {
  const win = getCurrentWindow();
  const stage = document.getElementById('stage')!;
  // Windows 上猫咪窗口的比例在启动时就固定了，跨到缩放比例不同的屏幕也不变（见 src-tauri/src/dpi_windows.rs）：
  // 坐标换算若跟着屏幕变，窗口会被送回另一块屏幕，来回闪烁。其他平台照旧跟随窗口所在的显示器。
  const fixedScale = await invoke<number | null>('stage_scale').catch(() => null);
  let scale = fixedScale ?? await win.scaleFactor();
  if (fixedScale === null) {
    await win.onScaleChanged(({ payload }) => {
      scale = payload.scaleFactor;
    });
  }

  let lastX = NaN;
  let lastY = NaN;
  let lastOffsetX = NaN, lastOffsetY = NaN;
  let ignoring: boolean | null = null;
  let pendingPosition: PhysicalPosition | null = null;
  let positionInFlight = false;
  // 静止场景只发送一次。特效窗口比主窗口晚就绪或重载时，补发当前快照。
  let latestOverlay: OverlayState | null = null;
  const pushOverlay = () => {
    if (latestOverlay && !overlayLink.send(latestOverlay)) void emitTo('overlay', 'overlay-state', latestOverlay);
  };
  const overlayLink = linkToOverlay(pushOverlay);
  await listen('overlay-ready', pushOverlay);

  // Window movement is sampled at frame rate while a cat is on a ledge. Keep only the
  // newest native position so a slow OS call cannot make the transparent pet window
  // replay stale positions after the app window has already moved on.
  const flushPosition = () => {
    if (positionInFlight || !pendingPosition) return;
    const next = pendingPosition;
    pendingPosition = null;
    positionInFlight = true;
    void win.setPosition(next).catch(() => {
      if (lastX === next.x && lastY === next.y) {
        lastX = NaN;
        lastY = NaN;
      }
    }).finally(() => {
      positionInFlight = false;
      flushPosition();
    });
  };

  return {
    kind: 'tauri',

    async getWindowPos() {
      const p = await win.outerPosition();
      return { x: p.x / scale, y: p.y / scale };
    },

    setWindowPos(x, y) {
      const px = Math.round(x * scale);
      const py = Math.round(y * scale);
      // The native window advances in physical pixels. Draw the remaining fraction inside it so
      // the cat and its footprint advance together on slow steps and high-refresh displays.
      const offsetX = x - px / scale, offsetY = y - py / scale;
      if (offsetX !== lastOffsetX || offsetY !== lastOffsetY) {
        stage.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
        lastOffsetX = offsetX;
        lastOffsetY = offsetY;
      }
      if (px === lastX && py === lastY) return;
      lastX = px;
      lastY = py;
      pendingPosition = new PhysicalPosition(px, py);
      flushPosition();
    },

    async getWorkArea(x, y) {
      const r = await invoke<Rect>('work_area_at', { x: Math.round(x * scale), y: Math.round(y * scale) });
      return { x: r.x / scale, y: r.y / scale, w: r.w / scale, h: r.h / scale };
    },

    swatCursor(point, side) {
      void invoke('cardboard_swat', { x: point.x, y: point.y, right: side > 0 }).catch(() => {});
    },

    setClickThrough(ignore) {
      if (ignore === ignoring) return;
      ignoring = ignore;
      void win.setIgnoreCursorEvents(ignore);
    },

    async getMonitors() {
      const list = await invoke<(Rect & { scale: number })[]>('monitors');
      return list.map((r) => ({
        x: r.x / scale, y: r.y / scale, w: r.w / scale, h: r.h / scale,
        // 比例固定后，缩放比例较低的屏幕上要把猫缩小，才和以前一样大
        ...(fixedScale ? { petScale: r.scale / fixedScale } : {}),
      }));
    },

    onDesktopWindows(cb: (w: DesktopWindows) => void) {
      const conv = (w: WinInfo | null): WinInfo | null =>
        w && { ...w, x: w.x / scale, y: w.y / scale, w: w.w / scale, h: w.h / scale,
          closeButton: w.closeButton && { x: w.closeButton.x / scale, y: w.closeButton.y / scale } };
      void listen<DesktopWindows>('desktop-windows', ({ payload }) =>
        cb({ fg: conv(payload.fg), perch: conv(payload.perch), perchTarget: payload.perchTarget }),
      ).then(() => invoke('refresh_desktop'));
    },

    setPerchTarget(hwnd) {
      void invoke('set_perch_target', { hwnd });
    },

    onGlobalInput(cb: (input: GlobalInput) => void) {
      void listen<Omit<GlobalInput, 'cursorKnown'>>('global-input', ({ payload }) => {
        const c = payload.caret;
        cb({ ...payload, text: payload.text ?? '', cursorKnown: true, x: payload.x / scale, y: payload.y / scale,
          caret: c ? { hwnd: c.hwnd, x: c.x / scale, y: c.y / scale } : null });
      });
    },

    setCursorRate(fps) {
      void invoke('set_cursor_rate', { fps }).catch(() => {});
    },

    onMenuAction(cb: (a: MenuAction) => void) {
      void listen<string>('menu-action', ({ payload }) => cb(payload as MenuAction));
    },

    isPetVisible: () => win.isVisible(),
    // 连同网页一起收起：收起期间主循环不再出帧。
    setPetVisible: (visible) => invoke('set_window_shown', { visible }),
    setPetCaptureExcluded: (enabled) => invoke('set_pet_capture_excluded', { enabled }),

    setOverlay(mode) {
      if (mode === 'off') latestOverlay = null;
      void invoke('overlay_set', { mode });
    },

    sendOverlay(state: OverlayState) {
      // 特效层可能和主窗口不在同一缩放比例的屏幕上：统一用物理像素传
      latestOverlay = projectOverlay(state, scale);
      pushOverlay();
    },

    onOverlayPainted(cb) {
      void listen<string>('overlay-painted', ({ payload }) => cb(payload));
    },

    onHotkey(cb: (k: Hotkey) => void) {
      void listen<string>('hotkey', ({ payload }) => cb(payload as Hotkey));
    },

    quit() {
      void invoke('quit_app');
    },
  };
}
