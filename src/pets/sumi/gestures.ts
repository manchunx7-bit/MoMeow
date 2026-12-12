import { chance, damp, invLerp, rand, TAU } from '../../core/math';
import type { PetState } from '../types';

function rise(t: number, a: number, b: number) {
  const k = invLerp(a, b, t);
  return k * k * (3 - 2 * k);
}

function beat(t: number, start: number, peak: number, end: number) {
  return rise(t, start, peak) * (1 - rise(t, peak, end));
}

/** 抖毛从头传到尾。每个部位都从静止开始，最后一摆自然收小。 */
function shakeWave(t: number) {
  if (t <= 0 || t >= 0.53) return 0;
  return Math.sin(TAU * (6.8 - 1.7 * t) * t) * rise(t, 0, 0.065) * (1 - rise(t, 0.1, 0.53));
}

type Gesture = 'resettle' | 'dream' | 'listen' | 'shake';

export class SmallGestures {
  private kind: Gesture | null = null;
  private elapsed = 0;
  private tempo = 1;
  private kick = false;
  private closed = 0;
  side = 1;
  weight = 0;
  step = 0;
  twitch = 0;
  whiskers = 0;
  toes = 0;
  listen = 0;
  head = 0;
  shoulder = 0;
  rump = 0;
  tail = 0;
  rise = 0;
  afterglow = 0;

  get active() { return this.kind !== null; }

  start(kind: Gesture) {
    this.kind = kind;
    this.elapsed = 0;
    this.tempo = rand(0.92, 1.08);
    this.side = chance(0.5) ? -1 : 1;
    this.kick = kind === 'dream' && chance(0.68);
  }

  update(dt: number, s: PetState, sit: number, profile: number, eyeFold: number) {
    const a = s.activity;
    const pet = s.headPet;
    const away = pet?.away ?? 0;
    // 只延续已经闭上的眼睛，轻轻掠过头顶不会引发第二次闭眼。
    if (!pet || !away) this.closed = pet ? eyeFold : 0;
    this.afterglow = away > 0 ? this.closed * (1 - rise(away, 0.39, 0.76)) : 0;

    // 转身的前半段压低肩膀，前爪承重后才抬臀，不改变脚底落点。
    const rising = a === 'walk' && s.walkStretch === undefined && sit > 0 && profile > 0;
    const load = rising ? rise(profile, 0, 0.44) * rise(sit, 0.28, 0.94) : 0;
    this.rise = damp(this.rise, load, 22, dt);

    this.elapsed += dt * this.tempo;
    const t = this.elapsed;
    if (this.kind === 'resettle' && (a !== 'idle' || t >= 1.05 || profile > 0.08)) this.kind = null;
    if (this.kind === 'dream' && (a !== 'sleep' || t >= 1.14)) this.kind = null;
    if (this.kind === 'listen' && (a !== 'walk' || s.walkStretch !== undefined || t >= 1.25)) this.kind = null;
    if (this.kind === 'shake' && (t >= 0.78 || a === 'dragged' || a === 'sleep' || pet)) this.kind = null;

    const shift = this.kind === 'resettle';
    this.weight = damp(this.weight, shift ? beat(t, 0, 0.27, 0.86) - 0.24 * beat(t, 0.59, 0.8, 1.05) : 0, 24, dt);
    this.step = shift ? beat(t, 0.16, 0.39, 0.72) : 0;
    const dream = this.kind === 'dream';
    this.twitch = dream ? beat(t, 0, 0.09, 0.22) - 0.6 * beat(t, 0.15, 0.29, 0.47) : 0;
    this.whiskers = dream ? Math.sin((t - 0.14) * 32) * beat(t, 0.14, 0.32, 0.78) : 0;
    this.toes = dream && this.kick ? beat(t, 0.32, 0.55, 0.89) + 0.35 * beat(t, 0.77, 0.91, 1.14) : 0;
    const hear = this.kind === 'listen' ? beat(t, 0.13, 0.49, 1.25) * (1 - rise(Math.abs(s.moveSpeed), 5, 27)) : 0;
    this.listen = damp(this.listen, hear, 20, dt);
    const shake = this.kind === 'shake';
    this.head = shake ? shakeWave(t) : 0;
    this.shoulder = shake ? shakeWave(t - 0.065) : 0;
    this.rump = shake ? shakeWave(t - 0.135) : 0;
    this.tail = shake ? shakeWave(t - 0.23) : 0;
  }
}
