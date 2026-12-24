/**
 * 程序化音效积木。所有函数都是 (输出端口, 开始时间, 参数) 的形式，
 * 既能实时播放，也能放进 OfflineAudioContext 离线渲染。
 *
 * 发声原理（简化的"源-滤波器"模型）：
 *   声带 = 锯齿波（带音高曲线和颤音）
 *   口腔 = 几个带通滤波器（共振峰），随时间移动 → 产生 "m-i-a-o-w" 的元音变化
 *   气息 = 滤波后的白噪声
 */

export interface Out {
  ctx: BaseAudioContext;
  dest: AudioNode;
}

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, b);
  }
  return b;
}

function noise(o: Out, t: number, dur: number, loop = false): AudioBufferSourceNode {
  const src = o.ctx.createBufferSource();
  src.buffer = noiseBuffer(o.ctx);
  // 始终循环：随机起点 + 较长时长也不会提前播完而被截断
  src.loop = true;
  src.start(t, Math.random() * 1.9);
  if (!loop) src.stop(t + dur + 0.05);
  return src;
}

function filter(o: Out, type: BiquadFilterType, freq: number, Q = 1): BiquadFilterNode {
  const f = o.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = Q;
  return f;
}

/** 攻击-保持-释放包络 */
function envGain(o: Out, t: number, a: number, hold: number, r: number, peak: number, curve: 'lin' | 'exp' = 'exp'): GainNode {
  const g = o.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + a + hold);
  if (curve === 'exp') g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
  else g.gain.linearRampToValueAtTime(0.0001, t + a + hold + r);
  return g;
}

/** 按 [相对时间 0~1, 值] 关键帧给参数做线性插值自动化 */
function automate(p: AudioParam, t: number, dur: number, keys: [number, number][]) {
  p.setValueAtTime(keys[0][1], t);
  for (const [k, v] of keys.slice(1)) p.linearRampToValueAtTime(v, t + k * dur);
}

const r = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

// ════════════════════════════ 喵 ════════════════════════════

export type MeowContour = 'arch' | 'rise' | 'fall' | 'trill' | 'flat';
export type Vowel = 'i' | 'a' | 'o';

export interface MeowParams {
  /** 基频 Hz（小猫约 550~800） */
  pitch: number;
  dur: number;
  contour: MeowContour;
  vowel?: Vowel;
  /** 气声比例 0~1 */
  breath?: number;
  gain?: number;
  /** 张嘴程度：越大越亮 */
  open?: number;
}

const CONTOURS: Record<MeowContour, [number, number][]> = {
  arch: [[0, 0.82], [0.3, 1.18], [0.6, 1.08], [1, 0.72]],
  rise: [[0, 0.8], [0.55, 1.15], [1, 1.38]],
  fall: [[0, 1.2], [0.2, 1.28], [1, 0.62]],
  trill: [[0, 0.9], [0.5, 1.12], [1, 1.22]],
  flat: [[0, 1], [0.8, 0.98], [1, 0.85]],
};

// [F1, F2, F3] 在 "m(闭口) → 元音 → w(收口)" 三个阶段的共振峰
const VOWELS: Record<Vowel, [number, number, number]> = {
  i: [500, 2300, 3200],
  a: [950, 1550, 2800],
  o: [650, 1100, 2600],
};

export function meow(o: Out, t: number, p: MeowParams) {
  const { ctx } = o;
  const d = p.dur;
  const gain = p.gain ?? 1;
  const open = p.open ?? 1;
  const vowel = VOWELS[p.vowel ?? 'a'];

  // —— 声源：两个略微失谐的锯齿波 ——
  const mix = ctx.createGain();
  mix.gain.value = 1;
  const voices: [OscillatorType, number, number][] = [
    ['sawtooth', 0, 0.38], // 提供共振峰需要的谐波
    ['triangle', 7, 0.75], // 让声音更圆、更"软萌"
  ];
  const oscs = voices.map(([type, detune, level]) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.detune.value = detune + r(-10, 10);
    const lv = ctx.createGain();
    lv.gain.value = level;
    automate(
      osc.frequency,
      t,
      d,
      CONTOURS[p.contour].map(([k, v]) => [k, p.pitch * v * r(0.98, 1.02)] as [number, number]),
    );
    osc.connect(lv).connect(mix);
    osc.start(t);
    osc.stop(t + d + 0.05);
    return osc;
  });
  // 颤音
  const vib = ctx.createOscillator();
  vib.frequency.value = r(5, 7);
  const vibAmt = ctx.createGain();
  vibAmt.gain.value = p.pitch * 0.018;
  vib.connect(vibAmt);
  oscs.forEach((osc) => vibAmt.connect(osc.frequency));
  vib.start(t);
  vib.stop(t + d + 0.05);

  // 颤音 r（"mrrrp"）：开头一段 28Hz 的幅度调制
  let src: AudioNode = mix;
  if (p.contour === 'trill') {
    const am = ctx.createGain();
    am.gain.value = 0.55;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = r(24, 32);
    const lfoAmt = ctx.createGain();
    automate(lfoAmt.gain, t, d, [[0, 0.45], [0.45, 0.45], [0.6, 0]]);
    lfo.connect(lfoAmt).connect(am.gain);
    lfo.start(t);
    lfo.stop(t + d + 0.05);
    mix.connect(am);
    src = am;
  }

  // —— 口腔：三个共振峰并联 ——
  const mouth = ctx.createGain();
  const formants: [number, number, number][] = [
    [0, 7, 1],
    [1, 9, 0.55],
    [2, 11, 0.22],
  ];
  for (const [i, q, g] of formants) {
    const f = filter(o, 'bandpass', 300, q);
    const closed = [320, 1400, 2500][i];
    const end = [420, 800, 2300][i];
    automate(f.frequency, t, d, [
      [0, closed],
      [0.18, vowel[i] * (0.85 + open * 0.15)],
      [0.6, vowel[i]],
      [1, end],
    ]);
    const fg = ctx.createGain();
    fg.gain.value = g * 2.2;
    src.connect(f).connect(fg).connect(mouth);
  }
  // m 开头、w 结尾的嘴唇开合
  const lips = filter(o, 'lowpass', 600, 0.7);
  automate(lips.frequency, t, d, [[0, 500], [0.15, 2600 + open * 1600], [0.7, 2300], [1, 800]]);
  const soft = filter(o, 'lowpass', 4800, 0.5);

  const amp = ctx.createGain();
  automate(amp.gain, t, d, [[0, 0.0001], [0.08, gain * 0.8], [0.25, gain], [0.75, gain * 0.85], [1, 0.0001]]);
  mouth.connect(lips).connect(soft).connect(amp).connect(o.dest);

  // —— 气息 ——
  const breath = p.breath ?? 0.15;
  if (breath > 0) {
    const n = noise(o, t, d);
    const bf = filter(o, 'bandpass', 1500, 0.9);
    const bg = ctx.createGain();
    automate(bg.gain, t, d, [[0, 0.0001], [0.15, breath * gain * 0.35], [0.8, breath * gain * 0.25], [1, 0.0001]]);
    n.connect(bf).connect(bg).connect(o.dest);
  }
}

// ════════════════════════════ 呼噜（循环） ════════════════════════════

export interface PurrHandle {
  setLevel(level: number): void;
  stop(): void;
}

/** 呼噜声：低通噪声被 ~26Hz 的脉冲调制，再叠加吸气/呼气的慢周期 */
export function purr(o: Out, opts: { rate?: number; gain?: number } = {}): PurrHandle {
  const { ctx } = o;
  const t = ctx.currentTime;
  const rate = opts.rate ?? 26;
  const n = noise(o, t, 0, true);
  const lp = filter(o, 'lowpass', 650, 0.8);
  const body = filter(o, 'peaking', 140, 1.2);
  body.gain.value = 8;

  // 幅度调制：gain 在 0.1~1 之间以 rate 频率跳动
  const am = ctx.createGain();
  am.gain.value = 0.55;
  const lfo = ctx.createOscillator();
  lfo.type = 'triangle';
  lfo.frequency.value = rate;
  const lfoAmt = ctx.createGain();
  lfoAmt.gain.value = 0.45;
  lfo.connect(lfoAmt).connect(am.gain);

  // 呼吸：呼气更响、频率略高；吸气更轻
  const breathLfo = ctx.createOscillator();
  breathLfo.frequency.value = 0.42;
  const breathAmt = ctx.createGain();
  breathAmt.gain.value = 0.3;
  const breathGain = ctx.createGain();
  breathGain.gain.value = 0.7;
  breathLfo.connect(breathAmt).connect(breathGain.gain);
  const rateAmt = ctx.createGain();
  rateAmt.gain.value = 2.5;
  breathLfo.connect(rateAmt).connect(lfo.frequency);

  const out = ctx.createGain();
  out.gain.value = 0;
  n.connect(lp).connect(body).connect(am).connect(breathGain).connect(out).connect(o.dest);
  lfo.start(t);
  breathLfo.start(t);

  const max = opts.gain ?? 0.9;
  return {
    setLevel(level: number) {
      out.gain.setTargetAtTime(level * max, ctx.currentTime, 0.25);
    },
    stop() {
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      const end = ctx.currentTime + 1.2;
      n.stop(end);
      lfo.stop(end);
      breathLfo.stop(end);
    },
  };
}

// ════════════════════════════ 其他发声 ════════════════════════════

/** 哈气：高频嘶声，开头带一下"喷" */
export function hiss(o: Out, t: number, dur = 0.7, gain = 0.6) {
  const n = noise(o, t, dur + 0.3);
  const hp = filter(o, 'highpass', 2200, 0.7);
  const pk = filter(o, 'peaking', 5500, 1.5);
  pk.gain.value = 9;
  const env = envGain(o, t, 0.025, dur * 0.6, dur * 0.5, gain);
  n.connect(hp).connect(pk).connect(env).connect(o.dest);
  // 喷气爆破
  const n2 = noise(o, t, 0.08);
  const bp = filter(o, 'bandpass', 1500, 1);
  n2.connect(bp).connect(envGain(o, t, 0.004, 0.01, 0.06, gain * 0.9)).connect(o.dest);
}

/** 低吼 / 不满的咕噜 */
export function growl(o: Out, t: number, dur = 0.55, pitch = 120, gain = 0.5) {
  const { ctx } = o;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  automate(osc.frequency, t, dur, [[0, pitch * 0.9], [0.4, pitch * 1.1], [1, pitch * 0.85]]);
  const am = ctx.createGain();
  am.gain.value = 0.6;
  const lfo = ctx.createOscillator();
  lfo.type = 'square';
  lfo.frequency.value = r(16, 22);
  const lfoAmt = ctx.createGain();
  lfoAmt.gain.value = 0.4;
  lfo.connect(lfoAmt).connect(am.gain);
  const f1 = filter(o, 'bandpass', 500, 3);
  const f2 = filter(o, 'lowpass', 1100, 0.7);
  const env = envGain(o, t, 0.05, dur * 0.6, dur * 0.4, gain);
  osc.connect(am).connect(f1).connect(f2).connect(env).connect(o.dest);
  osc.start(t);
  lfo.start(t);
  osc.stop(t + dur + 0.1);
  lfo.stop(t + dur + 0.1);
}

/** 猫看到猎物时下巴打颤的 "咔咔咔"（chatter） */
export function chatter(o: Out, t: number, pitch = 1500, count = 7, gain = 0.4) {
  let tt = t;
  for (let i = 0; i < count; i++) {
    const osc = o.ctx.createOscillator();
    osc.type = 'triangle';
    const f0 = pitch * r(0.92, 1.1);
    osc.frequency.setValueAtTime(f0, tt);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.62, tt + 0.045);
    const bp = filter(o, 'bandpass', f0, 2);
    osc.connect(bp).connect(envGain(o, tt, 0.004, 0.01, 0.045, gain * r(0.7, 1))).connect(o.dest);
    osc.start(tt);
    osc.stop(tt + 0.08);
    tt += r(0.062, 0.085);
  }
}

/** 落地 / 跳下的"咚" */
export function thump(o: Out, t: number, intensity = 0.6) {
  const osc = o.ctx.createOscillator();
  osc.frequency.setValueAtTime(150 + intensity * 40, t);
  osc.frequency.exponentialRampToValueAtTime(45, t + 0.14);
  osc.connect(envGain(o, t, 0.003, 0.02, 0.14, 0.35 + intensity * 0.5)).connect(o.dest);
  osc.start(t);
  osc.stop(t + 0.2);
  const n = noise(o, t, 0.1);
  n.connect(filter(o, 'lowpass', 380 + intensity * 400, 0.7))
    .connect(envGain(o, t, 0.002, 0.01, 0.07, 0.25 + intensity * 0.4))
    .connect(o.dest);
}

/** 呼——的风声（起跳、扑击、甩爪） */
export function whoosh(o: Out, t: number, dur = 0.28, gain = 0.35) {
  const n = noise(o, t, dur);
  const bp = filter(o, 'bandpass', 500, 1.6);
  automate(bp.frequency, t, dur, [[0, 450], [0.45, 2600], [1, 700]]);
  n.connect(bp).connect(envGain(o, t, dur * 0.4, 0, dur * 0.6, gain, 'lin')).connect(o.dest);
}

/** 金属小铃铛：非谐波泛音 + 快速多次敲击 = "叮铃" */
export function bell(o: Out, t: number, opts: { freq?: number; strikes?: number; gain?: number } = {}) {
  const base = opts.freq ?? 2350;
  const strikes = opts.strikes ?? 2;
  const gain = opts.gain ?? 0.18;
  const partials: [number, number, number][] = [
    [1, 1, 0.55],
    [2.43, 0.5, 0.32],
    [4.07, 0.28, 0.18],
    [5.92, 0.14, 0.1],
  ];
  let tt = t;
  for (let s = 0; s < strikes; s++) {
    const f = base * r(0.97, 1.03);
    const g = gain * (s === 0 ? 1 : r(0.4, 0.7));
    for (const [ratio, amp, decay] of partials) {
      const osc = o.ctx.createOscillator();
      osc.frequency.value = f * ratio;
      osc.connect(envGain(o, tt, 0.002, 0, decay, g * amp)).connect(o.dest);
      osc.start(tt);
      osc.stop(tt + decay + 0.05);
    }
    tt += r(0.035, 0.08);
  }
}

/** 咔嚓咔嚓：吃小鱼干 */
export function crunch(o: Out, t: number, gain = 0.4) {
  let tt = t;
  const grains = 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < grains; i++) {
    const n = noise(o, tt, 0.05);
    n.connect(filter(o, 'bandpass', r(1500, 4200), 2.2))
      .connect(envGain(o, tt, 0.001, 0.004, r(0.015, 0.035), gain * r(0.6, 1)))
      .connect(o.dest);
    tt += r(0.018, 0.045);
  }
}

/** 舔毛的湿润"嗒" */
export function lick(o: Out, t: number, gain = 0.22) {
  for (let i = 0; i < 2; i++) {
    const tt = t + i * r(0.07, 0.11);
    const n = noise(o, tt, 0.06);
    const bp = filter(o, 'bandpass', 1300, 3.5);
    bp.frequency.setValueAtTime(900, tt);
    bp.frequency.linearRampToValueAtTime(1800, tt + 0.04);
    n.connect(bp).connect(envGain(o, tt, 0.004, 0.01, 0.04, gain)).connect(o.dest);
  }
}

/** 肉垫轻拍 */
export function pat(o: Out, t: number, gain = 0.25) {
  const osc = o.ctx.createOscillator();
  osc.frequency.setValueAtTime(r(170, 210), t);
  osc.frequency.exponentialRampToValueAtTime(80, t + 0.05);
  osc.connect(envGain(o, t, 0.002, 0.005, 0.05, gain)).connect(o.dest);
  osc.start(t);
  osc.stop(t + 0.08);
  const n = noise(o, t, 0.04);
  n.connect(filter(o, 'lowpass', 900, 0.7)).connect(envGain(o, t, 0.001, 0.003, 0.025, gain * 0.6)).connect(o.dest);
}

/** 急刹：爪子在地板上"吱——"地滑一下（带点橡胶摩擦的音高） */
export function skid(o: Out, t: number, dur = 0.32, gain = 0.3) {
  const n = noise(o, t, dur);
  const bp = filter(o, 'bandpass', 2400, 4);
  automate(bp.frequency, t, dur, [[0, 2600], [1, 1300]]);
  n.connect(bp).connect(envGain(o, t, 0.01, dur * 0.5, dur * 0.5, gain, 'lin')).connect(o.dest);
  const osc = o.ctx.createOscillator();
  osc.type = 'triangle';
  automate(osc.frequency, t, dur, [[0, 1500], [1, 900]]);
  osc.connect(filter(o, 'bandpass', 1300, 6)).connect(envGain(o, t, 0.01, dur * 0.4, dur * 0.5, gain * 0.35, 'lin')).connect(o.dest);
  osc.start(t);
  osc.stop(t + dur + 0.1);
}

/** 啪！一巴掌 */
export function slap(o: Out, t: number, gain = 0.45) {
  whoosh(o, t, 0.12, gain * 0.5);
  const n = noise(o, t + 0.1, 0.05);
  n.connect(filter(o, 'highpass', 1200, 0.7)).connect(envGain(o, t + 0.1, 0.001, 0.006, 0.04, gain)).connect(o.dest);
}

/** 叮～的闪光音效（大三和弦琶音） */
export function chime(o: Out, t: number, root = 1318.5, gain = 0.14) {
  [1, 1.26, 1.5, 2].forEach((ratio, i) => {
    const tt = t + i * 0.055;
    const osc = o.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = root * ratio;
    osc.connect(envGain(o, tt, 0.004, 0.02, 0.45, gain * (1 - i * 0.12))).connect(o.dest);
    osc.start(tt);
    osc.stop(tt + 0.55);
  });
}

/** 气泡弹出的"啵" */
export function pop(o: Out, t: number, gain = 0.15) {
  const osc = o.ctx.createOscillator();
  osc.frequency.setValueAtTime(480, t);
  osc.frequency.exponentialRampToValueAtTime(1150, t + 0.045);
  osc.connect(envGain(o, t, 0.003, 0.01, 0.06, gain)).connect(o.dest);
  osc.start(t);
  osc.stop(t + 0.1);
}

/** 睡觉时的呼吸 / 小鼾声 */
export function snore(o: Out, t: number, gain = 0.18) {
  const dur = 1.6;
  const n = noise(o, t, dur);
  const lp = filter(o, 'lowpass', 500, 0.7);
  const bp = filter(o, 'peaking', 260, 2);
  bp.gain.value = 10;
  const g = o.ctx.createGain();
  automate(g.gain, t, dur, [[0, 0.0001], [0.4, gain], [0.55, gain * 0.7], [1, 0.0001]]);
  n.connect(lp).connect(bp).connect(g).connect(o.dest);
}

/** 敲木鱼的「笃」：空腔的低音先沉一下，叠一层很短的木头泛音和槌头触面的脆响 */
export function woodblock(o: Out, t: number, gain = 0.3) {
  const root = 415 * r(0.985, 1.015);
  const partials: [number, number, number][] = [
    [1, 1, 0.15],
    [2.38, 0.34, 0.06],
    [4.15, 0.13, 0.025],
  ];
  for (const [ratio, amp, decay] of partials) {
    const osc = o.ctx.createOscillator();
    osc.frequency.setValueAtTime(root * ratio * 1.16, t);
    osc.frequency.exponentialRampToValueAtTime(root * ratio, t + 0.018);
    osc.connect(envGain(o, t, 0.0015, 0.004, decay, gain * amp)).connect(o.dest);
    osc.start(t);
    osc.stop(t + decay + 0.03);
  }
  const n = noise(o, t, 0.03);
  n.connect(filter(o, 'bandpass', 1900, 1.4)).connect(envGain(o, t, 0.0008, 0.002, 0.014, gain * 0.5)).connect(o.dest);
}

/** 灵魂飘出来：一声往上滑、微微发颤的「呜～」，裹着一点气声 */
export function spook(o: Out, t: number, gain = 0.2) {
  const dur = 0.95;
  const out = envGain(o, t, 0.14, dur * 0.35, dur * 0.52, gain, 'lin');
  out.connect(o.dest);
  const wobble = o.ctx.createOscillator();
  wobble.frequency.value = 6;
  wobble.start(t);
  wobble.stop(t + dur + 0.1);
  for (const [ratio, amp] of [[1, 0.8], [2.01, 0.16]]) {
    const osc = o.ctx.createOscillator();
    automate(osc.frequency, t, dur, [[0, 520 * ratio], [0.55, 1120 * ratio], [1, 1250 * ratio]]);
    const depth = o.ctx.createGain();
    depth.gain.value = 26 * ratio;
    wobble.connect(depth).connect(osc.frequency);
    const g = o.ctx.createGain();
    g.gain.value = amp;
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur + 0.1);
  }
  const breath = o.ctx.createGain();
  breath.gain.value = 0.3;
  noise(o, t, dur).connect(filter(o, 'bandpass', 1500, 1.6)).connect(breath).connect(out);
}

/** 小木桌砸在地上：闷响之后，桌腿磕出三下短促的木头声 */
export function clatter(o: Out, t: number, gain = 0.4) {
  thump(o, t, gain * 1.1);
  [0, 0.075, 0.17].forEach((delay, i) => {
    const at = t + delay, level = gain * (1 - i * 0.27);
    const osc = o.ctx.createOscillator();
    const root = [760, 930, 705][i] * r(0.97, 1.03);
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(root * 1.12, at);
    osc.frequency.exponentialRampToValueAtTime(root, at + 0.02);
    osc.connect(envGain(o, at, 0.001, 0.004, 0.07, level * 0.6)).connect(o.dest);
    osc.start(at);
    osc.stop(at + 0.12);
    noise(o, at, 0.05).connect(filter(o, 'bandpass', 1300, 1.1)).connect(envGain(o, at, 0.001, 0.004, 0.035, level * 0.7)).connect(o.dest);
  });
}

/** 咳毛球：喉咙里短短一声「咔」 */
export function hack(o: Out, t: number, gain = 0.3) {
  noise(o, t, 0.1).connect(filter(o, 'bandpass', 900, 3)).connect(envGain(o, t, 0.004, 0.03, 0.05, gain * 1.6)).connect(o.dest);
  const osc = o.ctx.createOscillator();
  osc.type = 'triangle';
  automate(osc.frequency, t, 0.09, [[0, 210], [1, 140]]);
  osc.connect(envGain(o, t, 0.003, 0.025, 0.06, gain * 0.8)).connect(o.dest);
  osc.start(t);
  osc.stop(t + 0.13);
}

/** 轻推陶瓷杯：一声清脆短敲 + 极轻的杯底摩擦声 */
export function ceramicTap(o: Out, t: number, gain = 0.24) {
  const partials: [number, number, number][] = [
    [1880 * r(0.95, 1.05), 0.7, 0.045],
    [3240 * r(0.95, 1.05), 0.45, 0.032],
  ];
  for (const [freq, amp, decay] of partials) {
    const osc = o.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    osc.connect(envGain(o, t, 0.001, 0.002, decay, gain * amp)).connect(o.dest);
    osc.start(t);
    osc.stop(t + decay + 0.02);
  }
  const n = noise(o, t + 0.015, 0.11);
  n.connect(filter(o, 'bandpass', 1450, 1.8))
    .connect(envGain(o, t + 0.015, 0.008, 0.03, 0.06, gain * 0.28))
    .connect(o.dest);
}

/** 水杯摔在任务栏上的"啪嚓"脆响：爆裂瞬态 + 几片瓷片错落清响 */
export function ceramicShatter(o: Out, t: number, gain = 0.48) {
  const crack = noise(o, t, 0.12);
  crack.connect(filter(o, 'highpass', 1800, 0.8))
    .connect(envGain(o, t, 0.001, 0.008, 0.09, gain * 0.85))
    .connect(o.dest);

  const ring: [number, number, number][] = [
    [2140, 0.52, 0.14],
    [2980, 0.48, 0.12],
    [4050, 0.36, 0.09],
    [5180, 0.24, 0.07],
  ];
  for (const [freq, amp, decay] of ring) {
    const osc = o.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = freq * r(0.96, 1.04);
    osc.connect(envGain(o, t, 0.001, 0.002, decay, gain * amp)).connect(o.dest);
    osc.start(t);
    osc.stop(t + decay + 0.02);
  }

  for (let i = 0; i < 5; i++) {
    const tt = t + 0.04 + i * r(0.045, 0.07);
    const f = r(2400, 5400);
    const decay = r(0.035, 0.07);
    const osc = o.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = f;
    osc.connect(envGain(o, tt, 0.001, 0.001, decay, gain * r(0.16, 0.34))).connect(o.dest);
    osc.start(tt);
    osc.stop(tt + decay + 0.02);
  }
}
