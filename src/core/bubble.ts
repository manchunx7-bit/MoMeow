import { STAGE_W } from './stage';
import type { Vec2 } from '../pets/types';

/** 对话气泡：打字机效果 + 弹性出现 + 跟随头顶 */
export class Bubble {
  private el: HTMLElement;
  private textEl: HTMLElement;
  private full = '';
  private shown = 0;
  private hideAt = 0;
  private visible = false;
  private now = 0;
  /** 静音模式：只用粒子表达，不说话 */
  muted = false;
  /** 一句话只在第一个说出口的字上轻声回应。 */
  onReply: (() => void) | null = null;
  private replyAt = -1;
  // 只在内容或位置变化时读写 DOM：读尺寸会强制排版，逐帧重复写同样的样式也没有意义。
  private size: { w: number; h: number } | null = null;
  private placed = '';

  constructor() {
    this.el = document.getElementById('bubble')!;
    this.textEl = this.el.querySelector('.bubble-text')!;
  }

  get isShowing() {
    return this.visible;
  }

  say(text: string, opts: { priority?: boolean; duration?: number; replySound?: boolean } = {}) {
    if (this.muted && !opts.priority) return;
    if (this.visible && !opts.priority && this.shown < this.full.length) return;
    this.full = text;
    this.shown = 0;
    // 用等长空格跳过动作旁白，保留原句的打字位置。
    const spoken = text.replace(/[（(][^）)]*(?:[）)]|$)/g, part => ' '.repeat(part.length));
    this.replyAt = opts.replySound === false || /^\s*z{2,}[\s.…。]*$/i.test(spoken) ? -1 : spoken.search(/[\p{L}\p{N}]/u);
    this.hideAt = this.now + (opts.duration ?? 1.6 + text.length * 0.12);
    this.textEl.textContent = '';
    this.size = null;
    this.el.classList.remove('hidden', 'pop');
    void this.el.offsetWidth; // 重启 CSS 动画
    this.el.classList.add('pop');
    this.visible = true;
  }

  hide() {
    this.visible = false;
    this.el.classList.add('hidden');
  }

  update(dt: number, anchor: Vec2) {
    this.now += dt;
    if (!this.visible) return;
    if (this.shown < this.full.length) {
      this.shown = Math.min(this.full.length, this.shown + dt * 22);
      if (this.replyAt >= 0 && this.replyAt < Math.ceil(this.shown)) {
        this.replyAt = -1;
        this.onReply?.();
      }
      const text = this.full.slice(0, Math.ceil(this.shown));
      if (this.textEl.textContent !== text) {
        this.textEl.textContent = text;
        this.size = null;
      }
    }
    if (this.now > this.hideAt) this.hide();
    this.size ??= { w: this.el.offsetWidth, h: this.el.offsetHeight };
    const { w, h } = this.size;
    const x = Math.round(Math.max(4, Math.min(STAGE_W - w - 4, anchor.x - w / 2)) * 4) / 4;
    const y = Math.round((anchor.y - h - 12) * 4) / 4;
    const tail = Math.max(14, Math.min(w - 14, anchor.x - x));
    const placed = `${x},${y},${tail.toFixed(1)}`;
    if (placed === this.placed) return;
    this.placed = placed;
    this.el.style.transform = `translate(${x}px, ${y}px)`;
    this.el.style.setProperty('--tail-x', `${tail.toFixed(1)}px`);
  }
}
