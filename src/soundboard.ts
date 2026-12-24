/**
 * 开发用音效板：试听宠物的每一个音效，并离线渲染出波形 + 频谱图。
 * 打开 http://127.0.0.1:1420/sounds.html （可加 ?pet=sumi）
 */
import { AudioEngine } from './core/audio/engine';
import { getPet } from './pets/registry';
import type { SoundKey } from './pets/types';

const params = new URLSearchParams(location.search);
const pet = getPet(params.get('pet'));

const KEYS: [SoundKey | 'purr', string, number][] = [
  ['treatRustle', '拆开小鱼干的袋子', 0.7],
  ['foodCall', '盯着小鱼干催一声', 1.8],
  ['mrrp', '摸到脑门 · 嗯噜？', 1.2],
  ['preyChirp', '发现猎物的短啾', 1.2],
  ['boxRustle', '钻进纸箱，盖子弹回来', 0.65],
  ['greet', '打招呼', 1.2],
  ['meow', '喵', 1],
  ['question', '戳一下 · 嗯？', 0.9],
  ['happy', '开心的颤音', 1.5],
  ['complain', '被拎起的抗议', 1.85],
  ['yowl', '受惊短叫', 1.0],
  ['annoyed', '不满的低吼', 1.15],
  ['hiss', '哈气', 1.3],
  ['chatter', '盯猎物咔咔', 1],
  ['yawn', '哈欠', 1.6],
  ['snore', '睡觉呼吸', 1.8],
  ['purr', '呼噜（循环）', 3],
  ['babble', '气泡轻声应答', 0.9],
  ['jump', '起跳', 0.5],
  ['land', '肉垫落地', 0.8],
  ['step', '肉垫脚步', 0.5],
  ['tap', '拍爪', 0.3],
  ['lick', '舔毛', 0.4],
  ['crunch', '咬小鱼干', 0.5],
  ['swat', '甩爪一拍', 0.4],
  ['skid', '急刹滑铲', 0.5],
  ['jingle', '铃铛', 0.8],
  ['sparkle', '叮～', 0.9],
  ['pop', '啵', 0.3],
  ['woodfish', '敲木鱼', 0.3],
  ['soul', '灵魂飘走', 1.1],
  ['clatter', '桌子落地', 0.4],
  ['hack', '咳毛球', 0.3],
];

const live = new AudioEngine();
const liveVoice = pet.createVoice(live);
let audition = 0;
let stopLoopTimer: number | undefined;
const grid = document.getElementById('grid')!;
document.getElementById('title')!.textContent = `${pet.name} 的音效板`;

const SR = 44100;
const W = 360;
const H = 170;

for (const [key, label, dur] of KEYS) {
  const card = document.createElement('div');
  card.className = 'card';
  const head = document.createElement('div');
  head.className = 'head';
  const btn = document.createElement('button');
  btn.textContent = `▶ ${label}`;
  const name = document.createElement('code');
  name.textContent = key;
  const stats = document.createElement('span');
  stats.className = 'stats';
  head.append(btn, name, stats);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  card.append(head, canvas);
  grid.appendChild(card);

  btn.onclick = async () => {
    const current = ++audition;
    window.clearTimeout(stopLoopTimer);
    live.stopAll();
    await live.resume();
    if (current !== audition) return;
    if (key === 'purr') {
      await liveVoice.setLoop('purr', 1);
      if (current === audition) stopLoopTimer = window.setTimeout(() => liveVoice.setLoop('purr', 0), 3000);
    } else {
      await liveVoice.play(key, { intensity: 0.7 });
    }
  };

  void renderOffline(key, dur).then((buf) => {
    const data = buf.getChannelData(0);
    let peak = 0;
    let sum = 0;
    for (const v of data) {
      peak = Math.max(peak, Math.abs(v));
      sum += v * v;
    }
    const db = (x: number) => (x > 0 ? (20 * Math.log10(x)).toFixed(1) : '-∞');
    stats.textContent = `峰值 ${db(peak)} dB · RMS ${db(Math.sqrt(sum / data.length))} dB`;
    if (peak < 0.01) stats.classList.add('bad');
    draw(canvas, data, dur);
  });
}

async function renderOffline(key: SoundKey | 'purr', dur: number): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.ceil(SR * dur), SR);
  const engine = new AudioEngine(ctx);
  const voice = pet.createVoice(engine);
  if (key === 'purr') await voice.setLoop('purr', 1);
  else await voice.play(key, { intensity: 0.7 });
  return ctx.startRendering();
}

/** 上方波形，下方 0~11kHz 频谱图 */
function draw(canvas: HTMLCanvasElement, data: Float32Array, dur: number) {
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#14121c';
  g.fillRect(0, 0, W, H);
  const waveH = 40;

  // 波形
  g.strokeStyle = '#8fd3ff';
  g.beginPath();
  const step = data.length / W;
  for (let x = 0; x < W; x++) {
    let mn = 0;
    let mx = 0;
    for (let i = Math.floor(x * step); i < Math.floor((x + 1) * step); i++) {
      mn = Math.min(mn, data[i]);
      mx = Math.max(mx, data[i]);
    }
    g.moveTo(x + 0.5, waveH / 2 - mx * (waveH / 2));
    g.lineTo(x + 0.5, waveH / 2 - mn * (waveH / 2) + 0.5);
  }
  g.stroke();

  // 频谱图
  const N = 1024;
  const maxHz = 11000;
  const bins = Math.floor((maxHz / (SR / 2)) * (N / 2));
  const specH = H - waveH - 2;
  const img = g.createImageData(W, specH);
  const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  for (let x = 0; x < W; x++) {
    const start = Math.floor((x / W) * (data.length - N));
    const re = new Float32Array(N);
    const im = new Float32Array(N);
    for (let i = 0; i < N; i++) re[i] = (data[start + i] ?? 0) * win[i];
    fft(re, im);
    for (let y = 0; y < specH; y++) {
      const bin = Math.floor(((specH - 1 - y) / specH) * bins);
      const mag = Math.hypot(re[bin], im[bin]) / (N / 4);
      const db = 20 * Math.log10(mag + 1e-9);
      const v = Math.max(0, Math.min(1, (db + 65) / 65));
      const [r, gg, b] = heat(v);
      const o = (y * W + x) * 4;
      img.data[o] = r;
      img.data[o + 1] = gg;
      img.data[o + 2] = b;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, waveH + 2);
  g.fillStyle = 'rgba(255,255,255,0.5)';
  g.font = '10px sans-serif';
  for (const hz of [1000, 2000, 4000, 8000]) {
    const y = waveH + 2 + specH - (hz / maxHz) * specH;
    g.fillText(`${hz / 1000}k`, 2, y + 3);
  }
  g.fillText(`${dur}s`, W - 24, H - 4);
}

function heat(v: number): [number, number, number] {
  const r = Math.min(255, v * 3 * 255);
  const g = Math.min(255, Math.max(0, (v * 3 - 1) * 255));
  const b = Math.min(255, Math.max(0, (v * 3 - 2) * 255) + v * 60);
  return [r, g, b];
}

function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const ar = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi;
        const ai = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr;
        re[i + k + len / 2] = re[i + k] - ar;
        im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar;
        im[i + k] += ai;
      }
    }
  }
}
