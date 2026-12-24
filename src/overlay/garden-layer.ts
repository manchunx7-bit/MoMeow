import type { GardenOverlayState } from '../platform';
import { baseKey, drawGardenAir, drawGardenBase } from './garden-draw';

/** 画布比这还大（铺满桌面时）就不另存一份，省下的绘制抵不过占用的显存 */
const MAX_PIXELS = 2_500_000;

/**
 * 花圃的绘制。飘雪、飘花瓣、蝴蝶路过时花草多半没动：把花草那一层存下来，每帧只重画飘着的东西。
 * 花草连着两帧没变才存，随风摇摆时照常逐帧画，不多花力气。
 */
export class GardenLayer {
  private key = '';
  private layer: HTMLCanvasElement | null = null;
  private stored = false;

  draw(ctx: CanvasRenderingContext2D, gd: GardenOverlayState, now: number) {
    const { width, height } = ctx.canvas;
    if (width * height > MAX_PIXELS) {
      this.clear();
      drawGardenBase(ctx, gd);
    } else {
      const m = ctx.getTransform();
      const key = `${width},${height},${m.a},${m.e},${m.f},${baseKey(gd)}`;
      if (key !== this.key) {
        this.key = key;
        this.stored = false;
        drawGardenBase(ctx, gd);
      } else {
        if (!this.stored) this.store(m, gd, width, height);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(this.layer!, 0, 0);
        ctx.restore();
      }
    }
    drawGardenAir(ctx, gd, now);
  }

  clear() {
    this.key = '';
    this.stored = false;
    // 画布内存归零，不等垃圾回收
    if (this.layer) this.layer.width = this.layer.height = 0;
    this.layer = null;
  }

  private store(m: DOMMatrix, gd: GardenOverlayState, width: number, height: number) {
    const layer = this.layer ??= document.createElement('canvas');
    // 设尺寸会连同画面和变换一起清空
    layer.width = width;
    layer.height = height;
    const ctx = layer.getContext('2d')!;
    ctx.setTransform(m);
    drawGardenBase(ctx, gd);
    this.stored = true;
  }
}
