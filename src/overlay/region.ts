import type { GardenOverlayState } from '../platform/types';
import type { OverlayScene } from './view';

/** 画布在特效层窗口里占的那一块（窗口内的逻辑像素） */
export interface Region { x: number; y: number; w: number; h: number }

/** 宽高按这个步长取整：花瓣飘远一点时不必反复换画布大小 */
const STEP = 128;
/** 画布比需要的大这么多倍时才缩回去 */
const SLACK = 2.5;

/** 花圃画出来的东西都落在这个范围里（宁大勿小，画到外面的会被裁掉）。 */
export function gardenBounds(gd: GardenOverlayState): Region | null {
  const s = gd.size ?? 1;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  /** 以 (x, y) 为准，向左右、上、下各伸出多少（花圃自己的尺寸，未乘 size） */
  const add = (x: number, y: number, side: number, up: number, down: number) => {
    x0 = Math.min(x0, x - side * s);
    x1 = Math.max(x1, x + side * s);
    y0 = Math.min(y0, y - up * s);
    y1 = Math.max(y1, y + down * s);
  };
  if (gd.ledge) {
    // 草、积雪、落叶沿着整条窗沿；冰凌和灯笼挂在两个窗角外侧
    add(gd.ledge.x, gd.ledge.y, 60, 60, 90);
    add(gd.ledge.x + gd.ledge.w, gd.ledge.y, 60, 60, 90);
  }
  for (const p of gd.plants) add(p.x, p.y, 90, 110, 20);
  for (const v of gd.vines ?? (gd.vine ? [gd.vine] : [])) {
    const len = v.len ?? 8 + v.leaves * 6;
    add(v.x, v.y, len + 40, 40, len + 50);
  }
  for (const q of gd.particles) add(q.x, q.y, 4 * q.size + 10, 4 * q.size + 10, 4 * q.size + 10);
  for (const f of gd.fireflies ?? []) add(f.x, f.y, 30, 30, 30);
  if (gd.butterfly) add(gd.butterfly.x, gd.butterfly.y, 50, 50, 50);
  if (gd.cloud) add(gd.cloud.x, gd.cloud.y, 130, 90, 90);
  if (gd.seed) add(gd.seed.x, gd.seed.y, 20, 20, 20);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * 这一幕用多大的画布。特效层窗口铺满所有屏幕，画布也铺满时，窗沿上飘一片花瓣就要清空、合成整张桌面。
 * 只有花圃时画布缩到花圃那一块；有激光、道具或双猫演出时仍铺满（返回 null）。
 * `current` 还够用就继续用它，免得每帧换大小。左上角对齐物理像素，画出来和铺满时一致。
 */
export function sceneRegion(scene: OverlayScene, w: number, h: number, dpr: number, current: Region | null): Region | null {
  if (!scene.garden || scene.laser || scene.fish || scene.cup || scene.yarn || scene.heist || scene.handover || scene.visit) return null;
  const b = gardenBounds(scene.garden);
  if (!b) return null;
  const x0 = Math.max(0, b.x), y0 = Math.max(0, b.y);
  const x1 = Math.min(w, b.x + b.w), y1 = Math.min(h, b.y + b.h);
  const need = { w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  if (current && x0 >= current.x && y0 >= current.y && x1 <= current.x + current.w && y1 <= current.y + current.h &&
      current.w * current.h <= SLACK * (need.w + STEP) * (need.h + STEP)) return current;
  // 多出来的余量分在两边，左右飘都不用马上再换
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const fit = (start: number, size: number, full: number) => {
    const length = Math.min(full, Math.ceil(size / STEP + 0.5) * STEP);
    const at = Math.min(full - length, Math.max(0, start - (length - size) / 2));
    return [snap(at), snap(length)] as const;
  };
  const [x, rw] = fit(x0, need.w, w), [y, rh] = fit(y0, need.h, h);
  // 省不下多少时不值得折腾
  return rw * rh > 0.7 * w * h ? null : { x, y, w: rw, h: rh };
}
