import { drawFishShape } from '../core/fx';
import { TAU } from '../core/math';

/** 特效层场景（本窗口的逻辑坐标） */
export interface OverlayScene {
  laser: boolean;
  fish: { x: number; y: number; rot: number; size?: number } | null;
}

/**
 * 全屏特效层的绘制：激光红点（带余晖拖尾）、飞行中的小鱼干。
 * Tauri 的特效层窗口和浏览器预览共用这一份代码。
 */
export class OverlayView {
  scene: OverlayScene = { laser: false, fish: null };
  cursor = { x: -9999, y: -9999 };
  private trail: { x: number; y: number; t: number }[] = [];

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, now: number) {
    ctx.clearRect(0, 0, w, h);
    const fish = this.scene.fish;
    if (fish) drawFishShape(ctx, fish.x, fish.y, fish.rot, 1.15 * (fish.size ?? 1));
    if (this.scene.laser) this.drawLaser(ctx, now);
    else this.trail.length = 0;
  }

  private drawLaser(ctx: CanvasRenderingContext2D, now: number) {
    const { x, y } = this.cursor;
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - x, last.y - y) > 0.5) this.trail.push({ x, y, t: now });
    while (this.trail.length && now - this.trail[0].t > 0.22) this.trail.shift();

    // 余晖：越旧越细越淡
    ctx.lineCap = 'round';
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1];
      const b = this.trail[i];
      const k = 1 - (now - b.t) / 0.22;
      ctx.strokeStyle = `rgba(255, 40, 40, ${0.45 * k})`;
      ctx.lineWidth = 2 + 5 * k;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    // 光晕 + 亮芯，带一点点闪烁
    const flicker = 0.9 + Math.sin(now * 37) * 0.05 + Math.sin(now * 13) * 0.05;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 22);
    glow.addColorStop(0, `rgba(255, 60, 60, ${0.55 * flicker})`);
    glow.addColorStop(0.4, `rgba(255, 30, 30, ${0.22 * flicker})`);
    glow.addColorStop(1, 'rgba(255, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ff2b2b';
    ctx.beginPath();
    ctx.arc(x, y, 4.6, 0, TAU);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 235, 235, ${flicker})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.9, 0, TAU);
    ctx.fill();
  }
}
