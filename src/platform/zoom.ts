import { GROUND_Y, PET_X } from '../core/stage';
import { projectOverlay } from './overlay';
import type { DesktopWindows, Platform, Rect, WinInfo } from './types';

/** 可选的桌宠大小（相对原画的倍数）。 */
export const SIZE_MIN = 0.45;
export const SIZE_MAX = 1;

/**
 * 系统替用户选的初始大小：让猫大约占屏幕工作区高度的 10%，
 * 1080p 上约 110px 高，不会一出场就是很大一只；大屏会相应大一点。
 */
export function autoSize(workAreaHeight: number) {
  const CAT_HEIGHT = 170; // 原画里坐姿猫从脚到耳尖的高度
  const z = (workAreaHeight * 0.1) / CAT_HEIGHT;
  return Math.round(Math.min(0.85, Math.max(0.5, z)) * 20) / 20;
}

/**
 * 给平台加一层缩放：桌宠的大脑与物理仍在原尺寸的「虚拟桌面」里运行，
 * 这里把真实屏幕坐标统一除以 zoom 交给它们，移动窗口时再换算回去。
 * 于是步幅、速度、跳跃高度都按比例缩小，脚步不会打滑，大脑代码也不用改。
 *
 * 透明窗口保持原尺寸，猫以脚底（PET_X, GROUND_Y）为中心缩放绘制，
 * 所以脚底在窗口里的位置永远不变（弹出菜单靠它定位）。
 */
export function withZoom(base: Platform, initial: number) {
  let z = initial;
  let anchor = { x: PET_X * (z - 1), y: GROUND_Y * (z - 1) };
  const rect = <T extends Rect>(r: T): T => ({ ...r, x: r.x / z, y: r.y / z, w: r.w / z, h: r.h / z });
  const win = (w: WinInfo | null): WinInfo | null => {
    if (!w) return null;
    // 自绘标题栏有时只提供边框。估算使用屏幕逻辑像素，按钮尺寸独立于桌宠大小。
    const button = w.closeButton ?? { x: w.x + w.w - 23, y: w.y + 16 };
    return { ...rect(w), closeButton: { x: button.x / z, y: button.y / z } };
  };

  const platform: Platform = {
    ...base,
    async getWindowPos() {
      const p = await base.getWindowPos();
      return { x: (p.x - anchor.x) / z, y: (p.y - anchor.y) / z };
    },
    setWindowPos(x, y) {
      base.setWindowPos(x * z + anchor.x, y * z + anchor.y);
    },
    async getWorkArea(x, y) {
      return rect(await base.getWorkArea(x * z, y * z));
    },
    async getMonitors() {
      return (await base.getMonitors()).map(rect);
    },
    onDesktopWindows(cb) {
      base.onDesktopWindows((w: DesktopWindows) => cb({ ...w, fg: win(w.fg), perch: win(w.perch) }));
    },
    onGlobalInput(cb) {
      base.onGlobalInput((i) =>
        cb({
          ...i,
          x: i.x / z,
          y: i.y / z,
          caret: i.caret && { ...i.caret, x: i.caret.x / z, y: i.caret.y / z },
        }),
      );
    },
    sendOverlay(state) {
      base.sendOverlay(projectOverlay(state, z));
    },
  };

  return {
    platform,
    get zoom() {
      return z;
    },
    /** 换算舞台坐标 → 窗口内的真实像素（以脚底为中心缩放）。 */
    toWindow(p: { x: number; y: number }) {
      return { x: (p.x - PET_X) * z + PET_X, y: (p.y - GROUND_Y) * z + GROUND_Y };
    },
    /** 窗口内的真实像素 → 舞台坐标。 */
    toStage(p: { x: number; y: number }) {
      return { x: (p.x - PET_X) / z + PET_X, y: (p.y - GROUND_Y) / z + GROUND_Y };
    },
    /** 改变大小；返回新旧虚拟坐标的比例，调用方用它把世界里已有的坐标一起换算。 */
    setZoom(next: number) {
      const ratio = z / next;
      z = next;
      anchor = { x: PET_X * (z - 1), y: GROUND_Y * (z - 1) };
      return ratio;
    },
  };
}
