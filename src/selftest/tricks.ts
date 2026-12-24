import type { Brain } from '../core/brain';
import { GROUND_Y, PET_X, STAGE_H, STAGE_W } from '../core/stage';
import { ASKED_ONLY, CRASH_AT, drawFortune, FLIP_AT, FORTUNES, KNOCK_AT, LEDGE_TRICKS, MAX_REDRAWS, PAT_AT, POP_AT, SHOW_AT, SNATCH_AT, TRICKS } from '../core/tricks';
import { PETS } from '../pets/registry';
import type { PetRenderer, PetState, TrickId, Vec2 } from '../pets/types';
import { FISH, MALLET, malletTip, SLIP, TABLE, trickPose } from '../pets/sumi/tricks';
import { SUMI_SCALE } from '../pets/sumi/gait';

type Check = (name: string, ok: boolean, details?: string) => void;
/** 窗沿动作要先跳上窗口，单独在 ledge-tricks 里检查。 */
const ids = (Object.keys(TRICKS) as TrickId[]).filter(id => !LEDGE_TRICKS.has(id));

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

  // 在舞台上找到第一处能点中的位置，和真实鼠标走同一条命中路径。
  const find = (want: string): Vec2 | null => {
    for (let py = 60; py < GROUND_Y; py += 4) for (let px = 4; px < STAGE_W; px += 4) if (renderer.hitTest(px, py) === want) return { x: px, y: py };
    return null;
  };
  brain.trickNow('soulOut');
  while (s.trick && s.trick.time < 1.2) tick(1 / 60);
  const early = find('soul');
  while (s.trick && s.trick.time < 2.2) tick(1 / 60);
  const ghost = find('soul');
  if (ghost) brain.poke('soul');
  tick(1 / 60);
  check('点中飘出来的灵魂，立刻被揪住，不再拦截鼠标', !early && !!ghost && s.trick?.poppedAt !== undefined &&
    s.trick.time >= SNATCH_AT && s.trick.time < SNATCH_AT + 0.1 && !find('soul'));
  advance(3);

  const before = brain.settings.size;
  const measure = (size: number) => {
    brain.settings.size = size;
    brain.trickNow('tableFlip');
    const { wall, room } = s.trick!;
    advance(TRICKS.tableFlip.seconds + 1);
    return [wall, room].join();
  };
  check('猫缩小以后，离墙和窗沿的距离不重复换算', measure(1) === measure(0.5));
  brain.settings.size = before;

  brain.trickNow('hairballFortune');
  while (s.trick && s.trick.time < 3) tick(1 / 60);
  const hidden = find('slip');
  while (s.trick && s.trick.time < 4.6) tick(1 / 60);
  let redraws = 0;
  let fresh = s.trick?.fortune !== undefined;
  while (redraws < 9 && find('slip')) {
    const last = s.trick!.fortune;
    brain.poke('slip');
    redraws++;
    if (s.trick!.fortune === last || s.trick!.time > SHOW_AT) fresh = false;
    advance(0.5);
  }
  check('签条露出来才能点，每次重抽都是新签并重新亮一遍，抽满次数就点不动', !hidden && fresh && redraws === MAX_REDRAWS, `重抽 ${redraws} 次`);
  advance(3);
  check('重抽之后照常收尾', s.activity === 'idle' && !s.trick);
  const friday = new Date(2026, 0, 2, 12), midnight = new Date(2026, 0, 5, 23);
  const share = (date: Date, want: number) => Array.from({ length: 900 }, () => drawFortune(-1, date)).filter(v => v === want).length / 900;
  check('周五偏向宜摸鱼，深夜偏向宜早睡', share(friday, 0) > 0.45 && share(midnight, FORTUNES.indexOf('宜早睡')) > 0.45 &&
    Array.from({ length: 200 }, () => drawFortune(0, friday)).every(v => v > 0 && v < FORTUNES.length));
  check('掀桌和毛球签只在点播时表演', ASKED_ONLY.has('tableFlip') && ASKED_ONLY.has('hairballFortune') && ASKED_ONLY.size < ids.length);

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

  // 槌头到鱼面的距离：敲到的那一刻正好贴住，其余时间不能陷进木鱼里。
  const gap = (time: number, side: number) => {
    const p = trickPose({ id: 'woodenFish', time }, side, 1);
    const tip = malletTip(side > 0 ? p.right : p.left, side, p.mallet);
    let near = Infinity;
    for (let a = 0; a < Math.PI * 2; a += 0.002) {
      near = Math.min(near, Math.hypot(tip.x - FISH.rx * Math.cos(a), tip.y - FISH.y - FISH.ry * Math.sin(a)));
    }
    return ((tip.x / FISH.rx) ** 2 + ((tip.y - FISH.y) / FISH.ry) ** 2 < 1 ? -near : near) - MALLET.head;
  };
  const touching = [-1, 1].every(side => KNOCK_AT.every(at => Math.abs(gap(at, side)) < 0.05));
  let clear = true;
  for (const side of [-1, 1]) for (let i = 0; i < 590; i += 2) if (gap(i / 100, side) < -0.05) clear = false;
  check('木鱼每一下都敲实，槌头不会陷进鱼身', touching && clear);

  // 桌子的四个角在任何时刻都不能插进地面，两次落地要刚好贴地，爪子拍下去要碰到桌面。
  let floor = true, landed = true, patted = true;
  for (const side of [-1, 1]) for (const room of [undefined, 90]) {
    const lowest = (time: number) => {
      const p = trickPose({ id: 'tableFlip', time, room }, side, 1);
      return p.tableY + Math.abs(Math.cos(p.tableA)) * TABLE.half + Math.abs(Math.sin(p.tableA)) * TABLE.width;
    };
    for (let i = 60; i < 500; i++) if (lowest(i / 100) > 0.01) floor = false;
    for (const time of [FLIP_AT, CRASH_AT, 3.2, 4.6]) if (Math.abs(lowest(time)) > 0.6) landed = false;
    for (const at of PAT_AT) {
      const p = trickPose({ id: 'tableFlip', time: at }, side, 1), paw = side > 0 ? p.right : p.left;
      if (Math.abs(paw.y + 7 - (p.tableY - TABLE.half)) > 4 || Math.abs(paw.x - p.tableX) > TABLE.width) patted = false;
    }
    const spot = trickPose({ id: 'tableFlip', time: 3, room }, side, 1);
    if (room && Math.abs(spot.tableX) + TABLE.width > room / SUMI_SCALE + 0.5) landed = false;
  }
  check('桌子不插进地面，窗沿窄时也落在窗沿上，拍桌时爪子碰到桌面', floor && landed && patted, `${floor} ${landed} ${patted}`);
  const slip = trickPose({ id: 'hairballFortune', time: 4.4 }, 1, 1);
  check('签条亮出来时完全在脸颊外侧', slip.slipX - SLIP.w / 2 > 66 && slip.slip === 1 && Math.abs(slip.slipFlip) === 1);
}
