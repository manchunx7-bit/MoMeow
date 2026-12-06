import type { TypingStatus } from './brain';
import type { Vec2 } from '../pets/types';

/** 打字陪伴的小型输入浮层，显示最近输入的字符片段。 */
export class TypingHud {
  private readonly el: HTMLElement;
  private readonly preview: HTMLElement;
  private placed = '';
  private shown = false;

  constructor() {
    this.el = document.getElementById('typing-hud')!;
    this.preview = this.el.querySelector('.typing-preview')!;
  }

  update(now: number, status: TypingStatus, anchor: Vec2, active: boolean) {
    const age = status.lastInputAt > -Infinity ? now - status.lastInputAt : Infinity;
    const text = status.recent.replace(/\s/g, '·');
    const visible = active && age < 4.5 && text.length > 0;
    if (visible !== this.shown) {
      this.shown = visible;
      this.el.classList.toggle('hidden', !visible);
    }
    if (!visible) return;

    this.preview.textContent = text;
    const x = Math.round(Math.max(6, Math.min(294 - this.el.offsetWidth, anchor.x + 38)) * 4) / 4;
    const y = Math.round(Math.max(8, anchor.y - 30) * 4) / 4;
    const placed = `${x},${y},${text}`;
    if (placed === this.placed) return;
    this.placed = placed;
    this.el.style.transform = `translate(${x}px, ${y}px)`;
  }
}
