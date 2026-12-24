/**
 * 开发用画廊：把宠物的各种行为/表情并排渲染，方便设计和调试新 IP。
 * 打开 http://localhost:1420/gallery.html  （可加 ?pet=sumi&light&wear=christmasHat；?wardrobe 看全部配饰）
 */
import { GROUND_Y, PET_X, STAGE_H, STAGE_W } from './core/stage';
import { OverlayView } from './overlay/view';
import { getCustomProfile, getPet, PETS } from './pets/registry';
import { CUSTOM_PET_ID } from './pets/custom/definition';
import type { AccessoryId, Activity, Expression, PetState, TrickId, WardrobeState } from './pets/types';
import { ACCESSORY_META } from './core/companion';
import { BED_IDS, isBedId, NEST, type BedId } from './core/bed';
import { ROPE_SPAN, TRICKS } from './core/tricks';

const params = new URLSearchParams(location.search);
if (params.has('light')) document.body.classList.add('light');
const pet = getPet(params.get('pet'));
const W = Number(params.get("size") || 220);
const H = Math.round((W * STAGE_H) / STAGE_W);

const cases: [string, Activity, Expression, Partial<PetState>?][] = [
  ['发呆 neutral', 'idle', 'neutral'],
  ['泡泡糖 bubblegum', 'trick', 'neutral', { trick: { id: 'bubblegum', time: 0 } }],
  ['揉面团 knead', 'trick', 'neutral', { trick: { id: 'knead', time: 0 } }],
  ['猫猫摇 groove', 'trick', 'neutral', { trick: { id: 'groove', time: 0 } }],
  ['藏星星 starMagic', 'trick', 'neutral', { trick: { id: 'starMagic', time: 0 } }],
  ['电子木鱼 woodenFish', 'trick', 'neutral', { trick: { id: 'woodenFish', time: 0 } }],
  ['灵魂出窍 soulOut', 'trick', 'neutral', { trick: { id: 'soulOut', time: 0 } }],
  ['掀桌 tableFlip', 'trick', 'neutral', { trick: { id: 'tableFlip', time: 0 } }],
  ['毛球签 hairballFortune', 'trick', 'neutral', { trick: { id: 'hairballFortune', time: 0 } }],
  ['引体向上 chinUp', 'trick', 'neutral', { ledge: true, facing: 1, trick: { id: 'chinUp', time: 0 } }],
  ['晾猫 airDry', 'trick', 'neutral', { ledge: true, facing: 1, trick: { id: 'airDry', time: 0 } }],
  ['走钢丝 tightrope', 'trick', 'neutral', { ledge: true, facing: 1, trick: { id: 'tightrope', time: 0, sway: 0, step: 0, heading: 1 } }],
  ['好奇 curious', 'idle', 'curious', { lookAt: { x: 260, y: 60 } }],
  ['开心 happy', 'idle', 'happy'],
  ['被撸 petted', 'petted', 'blissful', { purring: true, blush: 0.8 }],
  ['假装路过蹭一下 nuzzle', 'nuzzle', 'blissful', { nuzzle: { press: 1, turn: 0 }, lookAt: { x: PET_X - 58, y: GROUND_Y - 89 }, blush: 0.65, purring: true }],
  ['爱心 love', 'idle', 'love', { blush: 0.6 }],
  ['困 sleepy', 'idle', 'sleepy'],
  ['睡觉 sleep', 'sleep', 'asleep'],
  ['窝里睡 nest', 'sleep', 'asleep', { nest: { bed: 'cloud', side: 1, phase: 'asleep', time: 0 } }],
  ['揣手 loaf', 'loaf', 'smug'],
  ['散步 walk', 'walk', 'neutral', { moveSpeed: 62, facing: 1 }],
  ['狩猎 hunt', 'hunt', 'hunt', { lookAt: { x: 40, y: 200 }, facing: -1 }],
  ['扑 pounce', 'pounce', 'hunt', { airborne: 50, facing: 1 }],
  ['受惊 startled', 'startled', 'surprised'],
  ['生气 angry', 'angry', 'angry'],
  ['赌气 sulk', 'sulk', 'smug', { facing: 1 }],
  ['委屈 sad', 'idle', 'sad'],
  ['被拎 dragged', 'dragged', 'surprised', { dragVelocity: { x: 500, y: 0 } }],
  ['下落 falling', 'falling', 'surprised'],
  ['洗脸 groom', 'groom', 'blissful'],
  ['伸懒腰 stretch', 'stretch', 'happy'],
  ['哈欠 yawn', 'yawn', 'sleepy'],
  ['打字 typing', 'typing', 'curious', { lookAt: { x: 150, y: 330 } }],
  ['吃 eat', 'eat', 'happy'],
  ['蓄力起跳 prepLeap', 'prepLeap', 'hunt', { lookAt: { x: 260, y: 40 }, facing: 1 }],
  ['跳跃中 leap', 'leap', 'curious', { facing: 1 }],
  ['窗口上发呆 ledge', 'idle', 'neutral', { ledge: true, lookAt: { x: 120, y: 340 } }],
  ['窗口上睡觉 ledge', 'sleep', 'asleep', { ledge: true }],
  ['窗沿推水杯 cupPush', 'cupPush', 'smug', { ledge: true, facing: 1, lookAt: { x: 40, y: 180 }, ledgePrank: { phase: 'push2', progress: 0.55, paw: 1, tip: { x: 204, y: 270 }, peek: 0 } }],
  ['举爪威胁关闭键 threatClose', 'threatClose', 'smug', { ledge: true, facing: 1, activityTime: 2.0, closeThreatTip: { x: PET_X + 49, y: GROUND_Y + 7 }, lookAt: { x: PET_X - 22, y: GROUND_Y - 140 } }],
  ['右边缘探头 peek', 'peek', 'curious', { peek: 1, facing: -1, lookAt: { x: 40, y: 200 } }],
  ['追红点冲刺 chase', 'chase', 'hunt', { moveSpeed: 520, facing: 1, lookAt: { x: 290, y: 270 } }],
  ['急刹滑铲 skid', 'chase', 'hunt', { moveSpeed: 260, skid: 1, facing: 1, lookAt: { x: 60, y: 270 } }],
  ['凌空接鱼 catch', 'chase', 'happy', { moveSpeed: 120, airborne: 60, facing: 1, lookAt: { x: 200, y: 60 } }],
  ['原地转圈 spin', 'chase', 'hunt', { spin: true, facing: 1 }],
  ['打字打瞌睡 doze', 'typing', 'neutral', { doze: 0.9 }],
  ['瞌睡到底 dozeDeep', 'typing', 'neutral', { doze: 1 }],
  ['狂按退格捂脸 facepaw', 'facepaw', 'sad'],
];

const grid = document.getElementById('grid')!;
grid.style.gridTemplateColumns = `repeat(auto-fill, ${W}px)`;
const dpr = window.devicePixelRatio || 1;
// ?only=hunt,falling：只看名称里包含这些词的动作（中文或英文都行）
const only = params.has('tricks') ? Object.keys(TRICKS) as TrickId[] : params.get('only')?.split(',').filter(Boolean);
const picked = only ? cases.filter(([label]) => only.some((word) => label.includes(word))) : cases;
const animatedCases = params.has('walk') || params.has('overlay') || params.has('wardrobe') || params.has('nest') ? [] : picked;
const items = animatedCases.map(([label, activity, expression, extra]) => {
  const cell = document.createElement('div');
  cell.className = 'cell';
  const canvas = document.createElement('canvas');
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  cell.appendChild(canvas);
  cell.appendChild(document.createTextNode(label));
  grid.appendChild(cell);
  const r = pet.createRenderer();
  const state: PetState = {
    time: 0, activity, activityTime: 0.8, expression, facing: -1, lookAt: null, moveSpeed: 0,
    airborne: 0, dragVelocity: { x: 0, y: 0 }, purring: false, blush: 0, headPet: null, nuzzle: null, ledge: false, windowSlip: null, ledgePrank: null, fishing: null, peek: 0, skid: 0, spin: false, doze: 0, workGaze: null,
    wardrobe: { item: (params.get('wear') as WardrobeState['item']) ?? null }, ...extra,
  };
  if (activity === 'typing') setInterval(() => r.trigger('tap'), 180);
  return { canvas, r, state };
});

// 预热，让弹簧到位
for (const it of items) for (let i = 0; i < 90; i++) it.r.update(1 / 60, it.state);

const render = (dt: number) => {
  for (const it of items) {
    it.state.time += dt;
    if (it.state.trick) {
      const tr = it.state.trick;
      const routine = TRICKS[tr.id];
      tr.time = Math.max(0, (it.state.time % (routine.seconds + 0.55)) - 0.55);
      if (tr.id === 'tightrope') {
        const walked = Math.min(Math.max(0, tr.time - ROPE_SPAN[0]), ROPE_SPAN[1] - ROPE_SPAN[0]);
        tr.step = walked * 1.2;
        tr.sway = 0.03 * walked * Math.sin(walked * 1.7) * Math.max(0, 1 - Math.max(0, tr.time - ROPE_SPAN[1]) * 5);
      }
      it.state.expression = routine.expression(tr.time, tr);
    }
    it.r.update(dt, it.state);
    const ctx = it.canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, it.canvas.width, it.canvas.height);
    const k = (dpr * W) / STAGE_W;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    if (it.state.ledge) {
      // 示意：猫脚下是一个应用窗口的标题栏
      ctx.fillStyle = '#e6e0d4';
      ctx.fillRect(PET_X - 130, GROUND_Y, 260, 30);
      ctx.fillStyle = '#f7f4ee';
      ctx.fillRect(PET_X - 130, GROUND_Y + 30, 260, 100);
      if (it.state.activity === 'threatClose') {
        const bx = PET_X + 49, by = GROUND_Y + 15;
        ctx.strokeStyle = '#7b4f4f';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(bx - 4.5, by - 4.5);
        ctx.lineTo(bx + 4.5, by + 4.5);
        ctx.moveTo(bx + 4.5, by - 4.5);
        ctx.lineTo(bx - 4.5, by + 4.5);
        ctx.stroke();
      }
    }
    it.r.draw(ctx);
    if (it.state.peek) {
      // 屏幕外的部分实际上看不见：用半透明遮罩表示
      const edgeX = PET_X - it.state.peek * 38;
      ctx.fillStyle = 'rgba(30,28,44,0.82)';
      ctx.fillRect(it.state.peek > 0 ? edgeX : 0, 0, it.state.peek > 0 ? STAGE_W - edgeX : edgeX, STAGE_H);
    }
  }
};
render(0);

let last = performance.now();
const loop = (now: number) => {
  render(Math.min(0.05, (now - last) / 1000));
  last = now;
  requestAnimationFrame(loop);
};
if (items.length) requestAnimationFrame(loop);

// ───── 走路分解：?walk[&frames=12&speed=62] 把一个完整步态周期拆成 N 帧并排展示 ─────
if (params.has('walk')) {
  grid.innerHTML = '';
  const frames = Math.max(1, Math.min(96, Math.round(Number(params.get('frames')) || 12)));
  const speedParam = Number(params.get('speed') ?? pet.personality.walkSpeed);
  const speed = Number.isFinite(speedParam) ? Math.abs(speedParam) : pet.personality.walkSpeed;
  const facing = params.get('facing') === 'left' || speedParam < 0 ? -1 : 1;
  const r = pet.createRenderer();
  const state: PetState = {
    time: 0, activity: (params.get('act') as PetState['activity']) || 'walk', activityTime: 1, expression: 'neutral', facing, lookAt: { x: PET_X + facing * 200, y: GROUND_Y - 120 }, moveSpeed: speed * facing,
    airborne: 0, dragVelocity: { x: 0, y: 0 }, purring: false, blush: 0, headPet: null, nuzzle: null, ledge: false, windowSlip: null, ledgePrank: null, fishing: null, peek: 0, skid: 0, spin: false, doze: 0, workGaze: null,
  };
  const fullCycle = pet.stridePixels(state.activity, speed) / (speed || pet.personality.walkSpeed);
  const cycle = Number(params.get('cycle')) || fullCycle;
  for (let i = 0; i < 180; i++) r.update(1 / 60, state); // 进入稳定步态
  for (let f = 0; f < frames; f++) {
    const cell = document.createElement('div');
    cell.className = 'cell';
    const canvas = document.createElement('canvas');
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    cell.appendChild(canvas);
    cell.appendChild(document.createTextNode(`#${f}  t=${((f * cycle) / frames).toFixed(3)}s`));
    grid.appendChild(cell);
    const ctx = canvas.getContext('2d')!;
    const k = (dpr * W) / STAGE_W;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    // 地面刻度：看脚掌有没有打滑
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(STAGE_W, GROUND_Y);
    ctx.stroke();
    r.draw(ctx);
    const steps = 6;
    for (let i = 0; i < steps; i++) r.update(cycle / frames / steps, state);
  }
}

// ───── 特效层预览：?overlay —— 激光红点（模拟光标划过留下余晖）+ 飞行中的小鱼干 ─────
if (params.has('overlay')) {
  {
    grid.innerHTML = '';
    const canvas = document.createElement('canvas');
    const CW = 600;
    const CH = 260;
    canvas.width = CW * dpr;
    canvas.height = CH * dpr;
    canvas.style.width = `${CW}px`;
    canvas.style.height = `${CH}px`;
    canvas.style.background = '#2d2a3a';
    grid.appendChild(canvas);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const v = new OverlayView();
    v.scene = { laser: true, fish: { x: 470, y: 90, rot: 0.6 }, cup: null };
    // 光标沿一条弧线快速划过：余晖拖尾
    for (let i = 0; i <= 12; i++) {
      v.cursor = { x: 80 + i * 22, y: 170 - Math.sin(i / 4) * 60 };
      ctx.clearRect(0, 0, CW, CH);
      v.draw(ctx, i * 0.016);
    }
  }
}

// ───── 猫窝预览：?nest —— 每只猫 × 每个窝；?nest=frames[&bed=melon][&frames=12] 把进窝过程拆开看 ─────
if (params.has('nest')) {
  grid.innerHTML = '';
  const only = params.get('pets')?.split(',');
  const wanted = params.get('bed');
  const beds = isBedId(wanted) ? [wanted] : BED_IDS;
  const side = params.get('side') === '-1' ? -1 : 1;
  const frames = params.get('nest') === 'frames' ? Math.max(2, Number(params.get('frames')) || 12) : 0;
  const ids = only ?? Object.keys(PETS);
  grid.style.gridTemplateColumns = `repeat(${frames ? Math.floor(1330 / (W + 10)) : beds.length}, ${W}px)`;
  const base = (bed: BedId): PetState => ({
    time: 0, activity: 'idle', activityTime: 0.8, expression: 'neutral', facing: -1, lookAt: null, moveSpeed: 0,
    airborne: 0, dragVelocity: { x: 0, y: 0 }, purring: false, blush: 0, headPet: null, nuzzle: null, ledge: false, windowSlip: null, ledgePrank: null, fishing: null, peek: 0, skid: 0, spin: false, doze: 0, workGaze: null,
    nest: { bed, side, phase: 'asleep', time: 0 },
  });
  const shoot = (draw: (ctx: CanvasRenderingContext2D) => void, label: string) => {
    const cell = document.createElement('div');
    cell.className = 'cell';
    const canvas = document.createElement('canvas');
    const tall = frames ? 0.8 : 0.62;
    const h = Math.round(W * tall);
    canvas.width = W * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${h}px`;
    cell.append(canvas, label);
    grid.appendChild(cell);
    const ctx = canvas.getContext('2d')!, k = (dpr * W) / 250;
    ctx.setTransform(k, 0, 0, k, -25 * k, -(GROUND_Y + 9 - 250 * tall) * k);
    draw(ctx);
  };
  for (const id of ids) {
    for (const bed of frames ? beds.slice(0, 1) : beds) {
      const r = getPet(id).createRenderer(), state = base(bed);
      const run = (seconds: number) => {
        for (let i = 0; i < Math.round(seconds * 60); i++) {
          state.time += 1 / 60;
          state.activityTime += 1 / 60;
          if (state.nest) state.nest.time += 1 / 60;
          r.update(1 / 60, state);
        }
      };
      if (!frames) {
        Object.assign(state, { activity: 'sleep', expression: 'asleep' });
        run(Number(params.get('at')) || 12);
        shoot(ctx => r.draw(ctx), `${id} · ${bed}`);
        continue;
      }
      state.nest = undefined;
      run(1);
      const from = Number(params.get('from')) || 0, to = Number(params.get('to')) || NEST.asleep + 0.4;
      Object.assign(state, { activity: 'nest', activityTime: 0, nest: { bed, side, phase: 'enter', time: 0 } });
      r.trigger('hop');
      const step = (to - from) / (frames - 1);
      let t = 0;
      for (let f = 0; f < frames; f++) {
        const goal = from + f * step;
        while (t < goal - 1e-6) {
          run(1 / 60);
          t += 1 / 60;
          state.expression = t > NEST.shut ? 'asleep' : t > NEST.yawn[0] ? 'sleepy' : t > NEST.knead[0] ? 'blissful' : 'happy';
          if (t > NEST.asleep) state.activity = 'sleep';
        }
        shoot(ctx => r.draw(ctx), `${id} ${t.toFixed(2)}s`);
      }
    }
  }
}

// ───── 衣橱预览：?wardrobe[&items=strawHat,sunglasses][&look=600][&zoom=2][&fy=150][&fx=-10] —— 每只猫 × 每件配饰 ─────
if (params.has('wardrobe')) {
  grid.innerHTML = '';
  const itemsParam = params.get('items')?.split(',').filter(Boolean);
  const all: (WardrobeState['item'])[] = [null, ...(Object.keys(ACCESSORY_META) as AccessoryId[]), 'focusGlasses'];
  const wardrobeItems = itemsParam ? all.filter((id) => id && itemsParam.includes(id)) : all;
  const zoom = Number(params.get('zoom')) || 1;
  /** 放大时对准的高度（离地多少），看头顶配饰可调大 */
  const focusUp = Number(params.get('fy')) || 95;
  const focusDx = Number(params.get('fx')) || 0;
  const lookX = Number(params.get('look') ?? NaN);
  const expr = (params.get('expr') as Expression) || 'neutral';
  const ids = params.get('pets')?.split(',') ?? [...Object.keys(PETS), ...(getCustomProfile() ? [CUSTOM_PET_ID] : [])];
  const pets = ids.flatMap((id) => {
    const pet = getPet(id);
    return pet.id === id ? [pet] : [];
  });
  grid.style.gridTemplateColumns = `repeat(${wardrobeItems.length}, ${W}px)`;
  for (const p of pets) {
    for (const item of wardrobeItems) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      const canvas = document.createElement('canvas');
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      cell.appendChild(canvas);
      cell.appendChild(document.createTextNode(`${p.id} · ${item ?? '无'}`));
      grid.appendChild(cell);
      const r = p.createRenderer();
      const state: PetState = {
        time: 0, activity: 'idle', activityTime: 0.8, expression: expr, facing: -1,
        lookAt: Number.isFinite(lookX) ? { x: lookX, y: GROUND_Y - 90 } : null, moveSpeed: 0,
        airborne: 0, dragVelocity: { x: 0, y: 0 }, purring: false, blush: 0, headPet: null, nuzzle: null, ledge: false, windowSlip: null, ledgePrank: null, fishing: null, peek: 0, skid: 0, spin: false, doze: 0, workGaze: null,
        wardrobe: { item },
      };
      for (let i = 0; i < 120; i++) r.update(1 / 60, state);
      const ctx = canvas.getContext('2d')!;
      const k = (dpr * W) / STAGE_W;
      ctx.setTransform(k * zoom, 0, 0, k * zoom, -(zoom - 1) * (PET_X + focusDx) * k, -(zoom - 1) * (GROUND_Y - focusUp) * k);
      r.draw(ctx);
    }
  }
}
