import type { Brain } from '../core/brain';
import { GROUND_Y, PET_X, STAGE_H, STAGE_W } from '../core/stage';
import { POP_AT, TRICKS } from '../core/tricks';
import { PETS } from '../pets/registry';
import type { PetRenderer, PetState, TrickId, Vec2 } from '../pets/types';
import { trickPose } from '../pets/sumi/tricks';

type Check = (name: string, ok: boolean, details?: string) => void;
const ids = Object.keys(TRICKS) as TrickId[];

export function checkTricks(brain: Brain, renderer: PetRenderer, tick: (dt: number) => void, check: Check) {
  const s = brain.state;
  brain.settings.sound = false;
  brain.settings.roam = false;
  const advance = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) tick(1 / 60);
  };
  advance(1);
  for (const id of ids) {
    const started = brain.trickNow(id);
    advance(1);
    check(id + ' 点播后正常起拍，不能叠放第二段', started && s.trick?.id === id && s.trick.time > 0 && !brain.trickNow(id));
    advance(TRICKS[id].seconds + 0.2);
    check(id + ' 收爪后回到待机，清掉表演状态', s.activity === 'idle' && !s.trick);
  }

  brain.trickNow('bubblegum');
  advance(1.33);
  const { x, y } = renderer.anchors.mouth;
  const zone = renderer.hitTest(x + 6 * s.facing, y + 12);
  if (zone) brain.poke(zone);
  tick(1 / 60);
  check('点破小泡泡，碎片不再拦截鼠标', zone === 'gum' && !!s.trick?.poppedAt &&
    s.trick.time >= POP_AT && renderer.hitTest(x + 6 * s.facing, y + 12) !== 'gum');
  advance(2);
  brain.trickNow('knead');
  advance(1.8);
  brain.startDrag();
  check('被拎起立即收起道具，禁止空中表演', s.activity === 'dragged' && !s.trick && !brain.trickNow('groove'));

  // 逐帧更新真实渲染器。每半秒抽取透明图检查边界，并对比上一帧的头心和前爪。
  const canvas = document.createElement('canvas');
  canvas.width = STAGE_W;
  canvas.height = STAGE_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const bad = new Set<string>();
  const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
  for (const pet of Object.values(PETS)) for (const facing of [-1, 1] as const) {
    const r = pet.createRenderer();
    const state: PetState = { ...s, facing, activity: 'idle', expression: 'neutral', activityTime: 0,
      lookAt: null, dragVelocity: { x: 0, y: 0 }, wardrobe: { item: facing > 0 ? 'witchHat' : null } };
    const fps = facing > 0 ? 60 : 20;
    const dt = 1 / fps;
    for (let i = 0; i < fps; i++) r.update(dt, state);
    for (const id of ids) {
      const routine = TRICKS[id];
      state.activity = 'trick';
      const tr = state.trick = { id, time: 0, headroom: facing > 0 ? 190 : 280 };
      const label = pet.id + '/' + id + '/' + fps;
      let prev = r.anchors.head;
      for (let i = 0; i <= routine.seconds * fps; i++) {
        state.time += dt;
        tr.time = state.activityTime = i * dt;
        state.expression = routine.expression(tr.time);
        r.update(dt, state);
        const head = r.anchors.head;
        if (!(distance(head, prev) <= 215 * dt && distance(head, { x: PET_X, y: GROUND_Y - 96 }) < 47)) bad.add(label + '/头');
        prev = head;
        if (i % (fps / 2)) continue;
        ctx.clearRect(0, 0, STAGE_W, STAGE_H);
        r.draw(ctx);
        const edge = (x: number, y: number, w: number, h: number) =>
          ctx.getImageData(x, y, w, h).data.some((v, n) => n % 4 === 3 && v > 15);
        if (!edge(head.x, head.y, 1, 1) || edge(0, 0, STAGE_W, 1) || edge(0, 0, 1, STAGE_H) ||
            edge(STAGE_W - 1, 0, 1, STAGE_H) || edge(0, STAGE_H - 1, STAGE_W, 1)) bad.add(label + '/裁剪');
      }
    }
  }
  check('所有花色左右朝向，头心连续，画面有像素且边缘未截断', !bad.size, [...bad].join(' '));

  let contact = true;
  for (const scale of [0.94, 1, 1.14]) for (let i = 0; i < 490; i++) {
    const p = trickPose({ id: 'knead', time: i / 100 }, 1, scale);
    for (const [hand, dent] of [[p.left, p.pressL], [p.right, p.pressR]] as const) {
      if (dent > 0 && Math.abs(hand.y + 7 * scale - (dent - 23)) > 0.01) contact = false;
    }
  }
  check('三种爪宽，面团只在爪底压到时凹下', contact);
}
