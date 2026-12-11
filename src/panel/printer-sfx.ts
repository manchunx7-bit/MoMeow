let audioCtx: AudioContext | null = null;
let closeTimer = 0;

function getCtx(): AudioContext | null {
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) audioCtx = new Ctor();
    if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => {});
    clearTimeout(closeTimer);
    // Allow the full paper feed and its stamp to share one output, then release the device.
    closeTimer = window.setTimeout(() => {
      const finished = audioCtx;
      audioCtx = null;
      void finished?.close().catch(() => {});
    }, 1800);
    return audioCtx;
  } catch {
    return null;
  }
}

function noiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** 轻量程序化小票机音效：出纸步进咔嗒、盖章闷响+清脆铃音、撕纸沙沙声。 */
export function playPrinterSfx(kind: 'feed' | 'stamp' | 'tear', enabled: boolean, volume: number) {
  if (!enabled || volume <= 0.01) return;
  const ctx = getCtx();
  if (!ctx) return;

  const gainScale = Math.min(1, Math.max(0, volume)) * 0.28;
  const now = ctx.currentTime;

  if (kind === 'feed') {
    const buf = noiseBuffer(ctx, 0.032);
    for (let i = 0; i < 8; i++) {
      const t = now + i * 0.115;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 2600 + (i % 3) * 320;
      filter.Q.value = 2.4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gainScale * (i % 2 === 0 ? 0.42 : 0.3), t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      src.connect(filter).connect(g).connect(ctx.destination);
      src.start(t);
    }
    return;
  }

  if (kind === 'stamp') {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.exponentialRampToValueAtTime(56, now + 0.09);
    const thump = ctx.createGain();
    thump.gain.setValueAtTime(gainScale * 0.9, now);
    thump.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(thump).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);

    // 盖章清脆余韵双音
    for (const [freq, delay, amp] of [[1046.5, 0.025, 0.24], [1318.5, 0.065, 0.22]] as const) {
      const bell = ctx.createOscillator();
      bell.type = 'triangle';
      bell.frequency.setValueAtTime(freq, now + delay);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, now + delay);
      bg.gain.exponentialRampToValueAtTime(gainScale * amp, now + delay + 0.01);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.24);
      bell.connect(bg).connect(ctx.destination);
      bell.start(now + delay);
      bell.stop(now + delay + 0.26);
    }
    return;
  }

  // tear: 清脆撕纸声
  const buf = noiseBuffer(ctx, 0.17);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(1800, now);
  filter.frequency.exponentialRampToValueAtTime(4200, now + 0.15);
  filter.Q.value = 1.6;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(gainScale * 0.55, now + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(now);
}
