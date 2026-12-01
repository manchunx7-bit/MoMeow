/** A playing sample. Levels are linear gains relative to the master volume. */
export interface SampleHandle {
  setLevel(level: number): void;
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
    return { ctx, dest: this.master, t: ctx.currentTime };
  }

  get now() { return this.ctx?.currentTime ?? 0; }
  get epoch() { return this.generation; }

  resume() {
    this.hidden = false;
    if (!this.enabled) return;
    const ctx = this.ensure();
    if (ctx instanceof AudioContext && ctx.state === 'suspended') return ctx.resume().catch(() => {});
  }

  suspend() {
    this.hidden = true;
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
    if (ctx instanceof AudioContext && ctx.state !== 'running') return null;
    const src = ctx.createBufferSource();
    const amp = ctx.createGain();
    const start = t + (opts.delay ?? 0);
    src.buffer = buffer;
    src.loop = opts.loop ?? false;
    src.playbackRate.value = opts.rate ?? 1;
    amp.gain.value = src.loop ? 0 : opts.gain;
    if (src.loop) amp.gain.setTargetAtTime(opts.gain, start, 0.085);
    src.connect(amp).connect(dest);
    let stopping = false;
    const handle: SampleHandle = {
      setLevel(level) {
        if (!stopping) amp.gain.setTargetAtTime(level, ctx.currentTime, 0.09);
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
      amp.disconnect();
      opts.onEnded?.();
    };
    src.start(start);
    return handle;
  }
}
