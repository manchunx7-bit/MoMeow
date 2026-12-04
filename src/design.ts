/**
 * 毛色设计稿：同一套骨架和动作，并排比较不同毛色。
 * http://127.0.0.1:1420/design.html
 */
import { GROUND_Y, PET_X, STAGE_H, STAGE_W } from './core/stage';
import {
  CALICO_COAT,
  LIHUA_COAT,
  ORANGE_TABBY_COAT,
  ORANGE_WHITE_COAT,
  RAGDOLL_BICOLOR_COAT,
  SHORTHAIR_SILVER_COAT,
  TUXEDO_COAT,
} from './pets/sumi/breeds';
import { SIAMESE_KITTEN, SIAMESE_SEAL, SUMI_COAT } from './pets/sumi/coat';
import type { Coat } from './pets/sumi/coat';
import { SumiRenderer } from './pets/sumi/renderer';
import type { Activity, Expression, PetState } from './pets/types';

const params = new URLSearchParams(location.search);
const W = Number(params.get('size') || 200);
const ZOOM = Number(params.get('zoom') || 1);
const H = Math.round((W * STAGE_H) / STAGE_W);
const dpr = window.devicePixelRatio || 1;

const withSeat = (coat: Coat, seat: 'pads' | 'legs' | 'mochi' | 'lines' | 'hug'): Coat => ({ ...coat, build: { ...coat.build, seat } });
// ?seat：两只猫 × 三种坐姿腿部画法对比
const seatRows: { name: string; note: string; coat: Coat; chips: string[] }[] = [
  { name: '墨丸 · 旧画法', note: '底下并排四个爪子', coat: withSeat(SUMI_COAT, 'pads'), chips: [] },
  { name: '墨丸 · A 前腿立柱', note: '两条前腿立在中间<br>后脚缩小退到后面', coat: withSeat(SUMI_COAT, 'legs'), chips: [] },
  { name: '墨丸 · B 团子坐', note: '只露两颗小前爪<br>大腿鼓包暗示后腿', coat: withSeat(SUMI_COAT, 'mochi'), chips: [] },
  { name: '奶团子 · 旧画法', note: '底下并排四个爪子', coat: withSeat(SIAMESE_KITTEN, 'pads'), chips: [] },
  { name: '奶团子 · A 前腿立柱', note: '两条前腿立在中间<br>后脚缩小退到后面', coat: withSeat(SIAMESE_KITTEN, 'legs'), chips: [] },
  { name: '奶团子 · B 团子坐', note: '只露两颗小前爪<br>大腿鼓包暗示后腿', coat: withSeat(SIAMESE_KITTEN, 'mochi'), chips: [] },
  { name: '墨丸 · C 线条腿', note: '参考 KuroCat<br>4 条渐隐线暗示前腿<br>后脚藏在身体后面', coat: withSeat(SUMI_COAT, 'lines'), chips: [] },
  { name: '奶团子 · C 线条腿', note: '参考 KuroCat<br>4 条渐隐线 + 奶茶色手套<br>后脚藏在身体后面', coat: withSeat(SIAMESE_KITTEN, 'lines'), chips: [] },
  { name: '墨丸 · D 环抱', note: '参考 KuroCat 3D<br>手臂从侧腹绕到前爪<br>后脚更大更扁、贴地', coat: withSeat(SUMI_COAT, 'hug'), chips: [] },
  { name: '奶团子 · D 环抱', note: '参考 KuroCat 3D<br>手臂从侧腹绕到前爪<br>后脚更大更扁、贴地', coat: withSeat(SIAMESE_KITTEN, 'hug'), chips: [] },
];
const siameseRows: { name: string; note: string; coat: Coat; chips: string[] }[] = [
  { name: '墨丸（现有）', note: '黑猫 · 琥珀眼<br>红项圈 + 金铃', coat: SUMI_COAT, chips: ['#1d1c26', '#ffcc3d', '#d8394c'] },
  { name: '暹罗 A（上一版）', note: '只换了颜色', coat: SIAMESE_SEAL, chips: ['#f3e6d2', '#4a3228', '#6fc0f4', '#3a72c4'] },
  { name: '暹罗 · 奶团子', note: '大头短身 · 低位大圆眼<br>小淡面罩 · 耳尖染色<br>胸前奶毛 · 呆毛 · 腮红', coat: SIAMESE_KITTEN, chips: ['#f6ead8', '#7a5646', '#62c3f5', '#4a86d6', '#f59fb2'] },
];
const breedRows: { name: string; note: string; coat: Coat; chips: string[] }[] = [
  { name: '墨丸 · 黑猫（现有）', note: '琥珀眼 · 红项圈金铃', coat: SUMI_COAT, chips: ['#1d1c26', '#ffcc3d', '#d8394c'] },
  { name: '奶团子 · 暹罗（现有）', note: '蓝水光眼 · 呆毛 · 蓝领结', coat: SIAMESE_KITTEN, chips: ['#f6ead8', '#7a5646', '#62c3f5', '#4a86d6'] },
  { name: '大橘 · 橘猫', note: '佛系慵懒 · 惬意半眯笑眼<br>宽松圆耳 · 头顶小橘子', coat: ORANGE_TABBY_COAT, chips: ['#f3a74d', '#b85818', '#ff8e1c', '#4ba848'] },
  { name: '虎仔 · 狸花猫', note: '清冷高冷 · 挑角竖瞳翡翠眼<br>冷淡抿嘴 · 红三角巾', coat: LIHUA_COAT, chips: ['#b09166', '#31241b', '#6ed45a', '#d95a46'] },
  { name: '银豆 · 美短', note: '乖巧温润 · 柔光清亮绿眼<br>端正靶心纹 · 条纹围巾', coat: SHORTHAIR_SILVER_COAT, chips: ['#d8dde7', '#343a47', '#9bd446', '#3d5a80'] },
  { name: '花卷 · 三花', note: '精致傲娇 · 睨视俏睫毛<br>偷露小尖牙 · 耳畔粉樱花', coat: CALICO_COAT, chips: ['#fbf7f0', '#f09440', '#302c3a', '#f5c23b'] },
  { name: '奥利奥 · 奶牛猫', note: '纯正呆傻 · 歪头微斗鸡豆眼<br>常驻忘收小粉舌 · 歪红领结', coat: TUXEDO_COAT, chips: ['#1e1d27', '#fcfdfe', '#a8e03c', '#d63649'] },
  { name: '泡芙 · 正八字布偶', note: '仙气软萌 · 温柔微歪头云朵<br>星光蓝眼 · 珍珠宝石项圈', coat: RAGDOLL_BICOLOR_COAT, chips: ['#f8f3eb', '#785e50', '#5cb8ff', '#9882d4'] },
  { name: '布丁 · 加白橘猫', note: '元气奶萌 · 星光水润大眼<br>甜笑ω嘴套 · 小金鱼牌', coat: ORANGE_WHITE_COAT, chips: ['#fcf8f0', '#f39e48', '#e2c54a', '#43a094'] },
];
const coats = params.has('seat') ? seatRows : params.has('siamese') ? siameseRows : breedRows;

type Pose = [string, Activity, Expression, Partial<PetState>?];
const poses: Pose[] = [
  ['正面坐姿', 'idle', 'neutral', { lookAt: { x: PET_X + 30, y: GROUND_Y - 60 } }],
  ['被撸的笑脸', 'petted', 'blissful', { purring: true, blush: 0.7 }],
  ['好奇歪头', 'idle', 'curious', { lookAt: { x: 260, y: 60 } }],
  ['散步侧身', 'walk', 'neutral', { moveSpeed: 62, facing: 1, lookAt: { x: 300, y: 120 } }],
  ['生气哈气', 'angry', 'angry'],
  ['揣手', 'loaf', 'smug'],
  // 以下只在 ?poses= 指定时显示：检查前腿跟着爪子动
  ['洗脸', 'groom', 'blissful'],
  ['打字', 'typing', 'curious', { lookAt: { x: 150, y: 330 } }],
  ['被拎', 'dragged', 'surprised', { dragVelocity: { x: 500, y: 0 } }],
  ['扑', 'pounce', 'hunt', { airborne: 50, facing: 1 }],
  ['下落', 'falling', 'surprised'],
  ['伸懒腰', 'stretch', 'happy'],
  ['困', 'idle', 'sleepy'],
  ['赌气', 'sulk', 'smug', { facing: 1 }],
  ['打瞌睡', 'typing', 'neutral', { doze: 0.9 }],
  ['捂脸', 'facepaw', 'sad'],
  ['追红点冲刺', 'chase', 'hunt', { moveSpeed: 520, facing: 1, lookAt: { x: 290, y: 270 } }],
];

/** 桌面可读性：浅色标题栏、深色壁纸、Win11 默认蓝 */
const backdrops: [string, string][] = [['白色标题栏', '#ffffff'], ['深色壁纸', '#1f2230'], ['默认壁纸蓝', '#3d6fb6']];

function render(coat: Coat, pose: Pose, bg?: string) {
  const [, activity, expression, extra] = pose;
  // 侧身走路连尾巴很宽：画布加宽、少放大一点
  const wide = activity === 'walk' ? 1.45 : 1;
  const zoom = activity === 'walk' ? Math.max(1, ZOOM * 0.8) : ZOOM;
  const canvas = document.createElement('canvas');
  canvas.width = W * wide * dpr;
  canvas.height = H * dpr;
  canvas.style.width = `${W * wide}px`;
  canvas.style.height = `${H}px`;
  canvas.style.background = bg ?? 'rgba(255,255,255,0.45)';
  const r = new SumiRenderer(coat);
  const state: PetState = {
    time: 0, activity, activityTime: 0.8, expression, facing: -1, lookAt: null, moveSpeed: 0,
    airborne: 0, dragVelocity: { x: 0, y: 0 }, purring: false, blush: 0, headPet: null, nuzzle: null, ledge: false, windowSlip: null, ledgePrank: null, fishing: null, peek: 0, skid: 0, spin: false, doze: 0, workGaze: null, ...extra,
  };
  // 固定随机数，保证每一版都停在同一帧（不会有人刚好在眨眼）
  let seed = 7;
  const random = Math.random;
  Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 100; i++) { state.time += 1 / 60; r.update(1 / 60, state); }
  Math.random = random;
  const ctx = canvas.getContext('2d')!;
  const k = (dpr * W) / STAGE_W;
  // zoom：以猫的胸口为中心放大
  const cx = PET_X - (wide > 1 ? 20 : 0), cy = GROUND_Y - (wide > 1 ? 95 : 75);
  ctx.setTransform(k * zoom, 0, 0, k * zoom, k * (STAGE_W * wide / 2 - cx * zoom), k * (STAGE_H / 2 - cy * zoom));
  r.draw(ctx);
  return canvas;
}

const sheet = document.getElementById('sheet')!;
sheet.innerHTML = params.has('seat')
  ? '<h1>坐姿腿部画法对比</h1><div class="sub">墨丸与奶团子的 5 种坐姿腿部方案</div>'
  : params.has('siamese')
    ? '<h1>新 IP · 暹罗猫 毛色设计稿</h1><div class="sub">与墨丸共用同一副骨架和全部动作，以下均为真实渲染器输出</div>'
    : '<h1>摸鱼搭子 · 猫咪品种预览图</h1><div class="sub">现有 2 只 + 新增 7 个品种（真实 Canvas 渲染器输出）</div>';

function row(title: string, note: string, chips: string[], cells: [string, HTMLCanvasElement][]) {
  const el = document.createElement('div');
  el.className = 'row';
  el.innerHTML = `<div class="label"><b>${title}</b><span>${note}</span><div class="chips">${chips.map(c => `<i style="background:${c}"></i>`).join('')}</div></div>`;
  for (const [label, canvas] of cells) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    cell.appendChild(canvas);
    cell.appendChild(document.createTextNode(label));
    el.appendChild(cell);
  }
  sheet.appendChild(el);
}

const only = params.get('only');
const shown = only ? only.split(',').map(Number).map(i => coats[i]) : coats;
const poseSel = params.get('poses');
const shownPoses = poseSel ? poseSel.split(',').map(Number).map(i => poses[i]) : poses.slice(0, 6);
if (!params.has('onlyread')) {
  for (const c of shown) row(c.name, c.note, c.chips, shownPoses.map(p => [p[0], render(c.coat, p)]));
}

if (!params.has('noread')) {
  const readTargets = params.has('siamese') ? coats.slice(2) : breedRows.slice(2);
  for (const c of readTargets) {
    row(`${c.name} · 可读性`, '白色标题栏 / 深色 / 蓝壁纸', c.chips, backdrops.map(([label, bg]) => [label, render(c.coat, poses[0], bg)]));
  }
}
