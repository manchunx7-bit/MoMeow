import type { AudioEngine, SampleHandle } from '../../core/audio/engine';
import { ceramicShatter, ceramicTap, clatter, hack, spook, woodblock } from '../../core/audio/synth';
import type { LoopKey, PetVoice, PlayOptions, SoundKey } from '../types';

type Cue = SoundKey | LoopKey;

// Files directly in sounds/ are user replacements. The shipped takes live one level below.
const audioFiles = import.meta.glob('./sounds/{*,bank/*}.{mp3,ogg,wav,m4a,webm}', {
  eager: true, query: '?url&no-inline', import: 'default',
}) as Record<string, string>;
const stock = new Map<string, string[]>();
const overrides = new Map<string, string[]>();
for (const [path, url] of Object.entries(audioFiles)) {
  const key = path.slice(path.lastIndexOf('/') + 1).replace(/(?:[_-]\d+)?\.[^.]+$/, '');
  const library = path.includes('/bank/') ? stock : overrides;
  const files = library.get(key) ?? [];
  files.push(url);
  library.set(key, files);
}

// Gain at normal strength, minimum seconds between requests, and priority on the cat's vocal channel.
// Paws/props are on a separate channel so a landing still lines up with the movement.
interface CueMix { gain: number; gap: number; priority?: number }
const mix: Record<SoundKey, CueMix> = {
  greet:    { gain: 0.90, gap: 1.20, priority: 2 },
  meow:     { gain: 0.79, gap: 0.85, priority: 2 },
  question: { gain: 0.72, gap: 0.58, priority: 2 },
  mrrp:     { gain: 0.61, gap: 3.50, priority: 2 },
  foodCall: { gain: 0.81, gap: 2.40, priority: 2 },
  preyChirp: { gain: 0.65, gap: 2.20, priority: 2 },
  happy:    { gain: 0.72, gap: 0.85, priority: 2 },
  annoyed:  { gain: 0.70, gap: 1.20, priority: 3 },
  complain: { gain: 0.81, gap: 1.40, priority: 3 },
  yowl:     { gain: 0.76, gap: 1.15, priority: 4 },
  hiss:     { gain: 0.62, gap: 1.30, priority: 4 },
  chatter:  { gain: 0.68, gap: 0.90, priority: 2 },
  yawn:     { gain: 0.58, gap: 2.80, priority: 2 },
  snore:    { gain: 0.32, gap: 2.20, priority: 1 },
  babble:   { gain: 0.47, gap: 2.60, priority: 1 },
  jump:     { gain: 0.35, gap: 0.13 },
  land:     { gain: 0.86, gap: 0.11 },
  step:     { gain: 0.33, gap: 0.095 },
  tap:      { gain: 0.25, gap: 0.12 },
  lick:     { gain: 0.41, gap: 0.25 },
  crunch:   { gain: 0.66, gap: 0.22 },
  treatRustle: { gain: 0.52, gap: 0.65 },
  boxRustle:   { gain: 0.53, gap: 0.20 },
  swat:     { gain: 0.58, gap: 0.18 },
  skid:     { gain: 0.46, gap: 0.32 },
  jingle:   { gain: 0.35, gap: 0.65 },
  sparkle:  { gain: 0.41, gap: 0.55 },
  pop:      { gain: 0.52, gap: 0.15 },
  woodfish: { gain: 0.50, gap: 0.08 },
  soul:     { gain: 0.44, gap: 0.90 },
  clatter:  { gain: 0.56, gap: 0.35 },
  hack:     { gain: 0.46, gap: 0.20 },
  cupTap:   { gain: 0.48, gap: 0.14 },
  shatter:  { gain: 0.68, gap: 0.35 },
};

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const between = (a: number, b: number) => a + (b - a) * Math.random();
const PURR_GAIN = 0.66;

export interface VoiceOptions {
  /** 叫声的音调倍率（只影响猫叫，不影响脚步等动作声）。小奶猫约 1.1 */
  pitch?: number;
  /** 没戴铃铛的角色不发铃铛声 */
  bell?: boolean;
}

export function createSumiVoice(engine: AudioEngine, opts: VoiceOptions = {}): PetVoice {
  const pitch = opts.pitch ?? 1;
  const bell = opts.bell ?? true;
  const bags = new Map<string[], { last?: string; left: string[] }>();
  const nextAllowed = new Map<SoundKey, number>();
  let epoch = engine.epoch;
  type VoiceSlot = { priority: number; handle?: SampleHandle };
  let activeVocal: VoiceSlot | null = null;
  let purr: SampleHandle | null = null;
  let purrPending: Promise<void> | undefined;
  let purrTicket = 0;
  let purrLevel = 0;
  let purrWarmth = 0;
  let retryPurrAt = 0;

  function refreshEpoch() {
    if (epoch === engine.epoch) return;
    epoch = engine.epoch;
    nextAllowed.clear();
    activeVocal = null;
    purrTicket++;
    purr = null;
    purrPending = undefined;
    purrLevel = 0;
    retryPurrAt = 0;
  }

  function take(files: string[]): string {
    const bag = bags.get(files) ?? { left: [], last: undefined };
    if (!bag.left.length) {
      bag.left = [...files];
      for (let i = bag.left.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag.left[i], bag.left[j]] = [bag.left[j], bag.left[i]];
      }
      const end = bag.left.length - 1;
      if (end > 0 && bag.left[end] === bag.last) [bag.left[0], bag.left[end]] = [bag.left[end], bag.left[0]];
      bags.set(files, bag);
    }
    bag.last = bag.left.pop()!;
    return bag.last;
  }

  async function load(key: Cue) {
    const custom = overrides.get(key);
    if (custom) {
      const buffer = await engine.loadSample(take(custom));
      if (buffer) return buffer;
    }
    const files = stock.get(key);
    return files ? engine.loadSample(take(files)) : null;
  }

  async function oneShot(key: SoundKey, intensity: number, delay = 0) {
    refreshEpoch();
    if (!engine.out() || (key === 'babble' && purrLevel > 0)) return;
    const started = engine.now;
    const generation = epoch;
    const cue = mix[key];
    if (started < (nextAllowed.get(key) ?? 0)) return;
    let slot: VoiceSlot | null = null;
    if (cue.priority) {
      if (activeVocal && activeVocal.priority >= cue.priority) return;
      activeVocal?.handle?.stop();
      slot = { priority: cue.priority };
      activeVocal = slot; // Reserve while decoding as well as during the actual recording.
    }
    nextAllowed.set(key, started + cue.gap);
    const buffer = await load(key);
    const release = () => { if (slot && activeVocal === slot) activeVocal = null; };
    if (generation !== engine.epoch || (slot && slot !== activeVocal) || engine.now - started > (slot ? 0.55 : 0.24)) {
      release();
      return;
    }
    const strength = key === 'land' ? 0.24 + 0.85 * intensity
      : key === 'step' ? 0.40 + 0.68 * intensity : 0.83 + 0.30 * intensity;
    if (!buffer) {
      if (key === 'cupTap' || key === 'shatter' || key === 'woodfish' || key === 'soul' || key === 'clatter' || key === 'hack') {
        const out = engine.out();
        if (out && engine.canPlay(out.ctx)) {
          const gain = cue.gain * strength;
          if (key === 'cupTap') ceramicTap(out, out.t + delay, gain * 0.55);
          else if (key === 'woodfish') woodblock(out, out.t + delay, gain * 0.6);
          else if (key === 'soul') spook(out, out.t + delay, gain * 0.36);
          else if (key === 'clatter') clatter(out, out.t + delay, gain * 0.6);
          else if (key === 'hack') hack(out, out.t + delay, gain * 0.55);
          else ceramicShatter(out, out.t + delay, gain * 0.72);
        }
      }
      release();
      return;
    }
    const handle = engine.startSample(buffer, {
      gain: cue.gain * strength * between(0.96, 1.03),
      rate: cue.priority ? pitch * between(0.986, 1.015) : between(0.955, 1.045), delay, onEnded: release,
    });
    if (!handle) release();
    else if (slot) slot.handle = handle;
  }

  return {
    get vocalizing() { return epoch === engine.epoch && activeVocal !== null; },

    async play(key, opts: PlayOptions = {}) {
      if (key === 'jingle' && !bell) return;
      const force = clamp(opts.intensity ?? 0.5);
      const hit = oneShot(key, force);
      if (key === 'land' && force >= 0.72 && bell) await oneShot('jingle', force * 0.5, 0.065);
      await hit;
    },

    setLoop(_key, level, warmth = 0) {
      refreshEpoch();
      level = clamp(level);
      warmth = clamp(warmth);
      if (warmth !== purrWarmth) {
        purrWarmth = warmth;
        purr?.setWarmth?.(warmth);
      }
      const changed = level !== purrLevel;
      purrLevel = level;
      if (level === 0) {
        if (changed) {
          purrTicket++;
          purr?.stop(0.23);
          purr = null;
          purrPending = undefined;
          retryPurrAt = 0;
        }
        return;
      }
      if (purr) {
        if (changed) purr.setLevel(PURR_GAIN * level);
        return;
      }
      if (purrPending || engine.now < retryPurrAt || !engine.out()) return purrPending;
      const ticket = ++purrTicket;
      const generation = epoch;
      purrPending = load('purr').then(buffer => {
        if (ticket !== purrTicket || generation !== engine.epoch) return;
        purrPending = undefined;
        purr = buffer && engine.startSample(buffer, { loop: true, gain: PURR_GAIN * purrLevel });
        if (!purr) retryPurrAt = engine.now + 1;
        else if (purrWarmth > 0) purr.setWarmth?.(purrWarmth);
      });
      return purrPending;
    },
  };
}
