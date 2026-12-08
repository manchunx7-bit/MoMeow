/** A playing sample. Levels are linear gains relative to the master volume. */
export interface SampleHandle {
  setLevel(level: number): void;
  /** 只对循环音有效：0 原声，1 更沉更暖（压低音调、滤掉高频）。 */
  setWarmth?(warmth: number): void;
  stop(release?: number): void;
}

interface SampleOptions {
  gain: number;
  rate?: number;
  loop?: boolean;
  delay?: number;
  onEnded?: () => void;
}

/** Shared output, decoded recordings and playback lifecycle for one pet/window. */
export class AudioEngine {
  ctx: BaseAudioContext | null;
  private master: GainNode | null = null;
  private samples = new Map<string, Promise<AudioBuffer | null>>();
  private playing = new Set<SampleHandle>();
  private enabled = true;
  private hidden = false;
  private volume = 0.65;
  /** 安静一阵后由我们自己挂起（不是浏览器的自动播放锁）；下次要出声时自动恢复。 */
  private napping = false;
  /** 正在从自动挂起中恢复：这期间排好的声音会在恢复后立刻播放。 */
  private waking = false;
  private lastUse = 0;
  private napTimer = 0;
  // A pending decode from before mute/hide must never play after returning.
  private generation = 0;

  constructor(ctx?: BaseAudioContext) {
    this.ctx = ctx ?? null;
    if (ctx) this.buildGraph(ctx);
  }

  private ensure(): BaseAudioContext | null {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext({ latencyHint: 'interactive' });
        this.buildGraph(this.ctx);
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  private buildGraph(ctx: BaseAudioContext) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 8;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.13;
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? this.volume : 0;
    this.master.connect(comp).connect(ctx.destination);
  }

  out(): { ctx: BaseAudioContext; dest: AudioNode; t: number } | null {
    if (!this.enabled || this.hidden) return null;
    const ctx = this.ensure();
    if (!ctx || !this.master) return null;
    this.touch(ctx);
    return { ctx, dest: this.master, t: ctx.currentTime };
  }

  /**
   * 能否马上排声音：正在运行，或是我们自己挂起后正在恢复。
   * 浏览器自动播放锁住时仍然返回 false，免得第一次点击时一下子冒出一串积压的声音。
   */
  canPlay(ctx: BaseAudioContext): boolean {
    return !(ctx instanceof AudioContext) || ctx.state === 'running' || this.waking;
  }

  /**
   * 音频上下文开着时，哪怕没声音，系统音频线程也会每 10ms 左右醒一次、声卡也进不了省电状态。
   * 所以没有声音在播、又安静了几秒，就把它挂起；要出声时再恢复。
   */
  private touch(ctx: BaseAudioContext) {
    this.lastUse = performance.now();
    if (!(ctx instanceof AudioContext)) return;
    if (this.napping) {
      this.napping = false;
      this.waking = true;
      void ctx.resume().catch(() => {}).finally(() => { this.waking = false; });
    }
    this.scheduleNap();
  }

  private scheduleNap() {
    if (this.napTimer || typeof window === 'undefined') return;
    this.napTimer = window.setTimeout(() => {
      this.napTimer = 0;
      const ctx = this.ctx;
      if (!(ctx instanceof AudioContext) || this.hidden || this.napping) return;
      if (this.playing.size > 0 || this.waking || performance.now() - this.lastUse < AudioEngine.NAP_AFTER) {
        this.scheduleNap();
        return;
      }
      if (ctx.state !== 'running') return;
      this.napping = true;
      void ctx.suspend().catch(() => {});
    }, AudioEngine.NAP_AFTER);
  }

  /** 最后一次出声后安静多久（毫秒）挂起音频；合成音效最长约 2 秒，留足余量。 */
  private static readonly NAP_AFTER = 5000;

  get now() { return this.ctx?.currentTime ?? 0; }
  get epoch() { return this.generation; }

  resume() {
    this.hidden = false;
    if (!this.enabled) return;
    const ctx = this.ensure();
    this.napping = false;
    this.lastUse = performance.now();
    this.scheduleNap();
    if (ctx instanceof AudioContext && ctx.state === 'suspended') return ctx.resume().catch(() => {});
  }

  suspend() {
    this.hidden = true;
    this.napping = false;
    this.stopAll();
    if (this.ctx instanceof AudioContext) void this.ctx.suspend().catch(() => {});
  }

  stopAll() {
    this.generation++;
    for (const sound of this.playing) sound.stop(0);
  }

  setEnabled(on: boolean) {
    if (on === this.enabled) return;
    this.enabled = on;
    if (!on) this.stopAll();
    else if (!this.hidden) this.resume();
    this.applyGain();
  }

  setVolume(v: number) {
    this.volume = Math.min(1, Math.max(0, v));
    this.applyGain();
  }

  private applyGain() {
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.035);
  }

  loadSample(url: string): Promise<AudioBuffer | null> {
    const ctx = this.ensure();
    if (!ctx) return Promise.resolve(null);
    const cached = this.samples.get(url);
    if (cached) return cached;
    const loading = fetch(url)
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      .then(bytes => ctx.decodeAudioData(bytes))
      .catch((error: unknown) => {
        this.samples.delete(url);
        console.warn('音效载入失败', url, error);
        return null;
      });
    this.samples.set(url, loading);
    return loading;
  }

  startSample(buffer: AudioBuffer, opts: SampleOptions): SampleHandle | null {
    const out = this.out();
    if (!out) return null;
    const { ctx, dest, t } = out;
    // An autoplay-locked tab must not queue up a chorus for the first click.
    if (!this.canPlay(ctx)) return null;
    const src = ctx.createBufferSource();
    const amp = ctx.createGain();
    const start = t + (opts.delay ?? 0);
    src.buffer = buffer;
    src.loop = opts.loop ?? false;
    const rate = opts.rate ?? 1;
    src.playbackRate.value = rate;
    amp.gain.value = src.loop ? 0 : opts.gain;
    if (src.loop) amp.gain.setTargetAtTime(opts.gain, start, 0.085);
    // 循环音多串一个低通，方便把呼噜调得更闷更暖；一次性音效保持原样。
    const tone = src.loop ? ctx.createBiquadFilter() : null;
    if (tone) {
      tone.type = 'lowpass';
      tone.frequency.value = 18000;
      tone.Q.value = 0.5;
      src.connect(tone).connect(amp).connect(dest);
    } else src.connect(amp).connect(dest);
    let stopping = false;
    const handle: SampleHandle = {
      setLevel(level) {
        if (!stopping) amp.gain.setTargetAtTime(level, ctx.currentTime, 0.09);
      },
      setWarmth(warmth) {
        if (stopping || !tone) return;
        const w = Math.min(1, Math.max(0, warmth));
        // 截止频率按对数从 18k 落到约 850Hz，音调最多降 12%，过渡约半秒。
        tone.frequency.setTargetAtTime(18000 * Math.pow(850 / 18000, w), ctx.currentTime, 0.18);
        src.playbackRate.setTargetAtTime(rate * (1 - 0.12 * w), ctx.currentTime, 0.18);
      },
      stop(release = 0.035) {
        if (stopping && release > 0) return;
        stopping = true;
        const now = ctx.currentTime;
        if (release > 0) amp.gain.setTargetAtTime(0, now, release / 5);
        else amp.gain.setValueAtTime(0, now);
        src.stop(now + release);
      },
    };
    this.playing.add(handle);
    src.onended = () => {
      this.playing.delete(handle);
      src.disconnect();
      tone?.disconnect();
      amp.disconnect();
      opts.onEnded?.();
    };
    src.start(start);
    return handle;
  }
}
