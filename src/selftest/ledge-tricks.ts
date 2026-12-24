import { Balance } from '../core/balance';
import type { Brain } from '../core/brain';
import { GROUND_Y, PET_X, STAGE_W } from '../core/stage';
import { DRY_SPAN, LEDGE_TRICKS, ROPE_SPAN, STUCK_SPAN, TRICKS } from '../core/tricks';
import type { World } from '../core/world';
import type { WinInfo } from '../platform';
import { GRIP } from '../pets/sumi/tricks';
import { SUMI_SCALE } from '../pets/sumi/gait';
import type { PetRenderer, TrickId, Vec2 } from '../pets/types';

type Check = (name: string, ok: boolean, details?: string) => void;
interface Desktop {
  win: WinInfo & { hidden: boolean };
  move(x: number, y: number): void;
  setHidden(hidden: boolean): void;
}
interface Inside {
  sag: { drop: number; swing: number; pivot: number };
  squash: { value: number };
  pawL: { x: { value: number }; y: { value: number } };
  pawR: { x: { value: number }; y: { value: number } };
}

export function checkLedgeTricks(brain: Brain, world: World, renderer: PetRenderer, tick: (dt: number) => void, fake: Desktop, check: Check) {
  const s = brain.state, inside = renderer as unknown as Inside;
  const advance = (seconds: number, each?: () => void) => {
    for (let i = 0; i < seconds * 60; i++) { tick(1 / 60); each?.(); }
  };
  const until = (done: () => boolean, seconds: number) => {
    for (let i = 0; i < seconds * 60 && !done(); i++) tick(1 / 60);
    return done();
  };
  const at = (time: number) => until(() => !s.trick || s.trick.time >= time, 14);
  /** 爪心换算回窗沿坐标。身体怎么摆，它都应该待在原地。 */
  const onEdge = (paw: Inside['pawL']): Vec2 => {
    const { drop, swing, pivot } = inside.sag, sq = inside.squash.value;
    const x = paw.x.value / Math.sqrt(sq) - pivot, y = paw.y.value * sq + drop;
    return { x: x * Math.cos(swing) - y * Math.sin(swing) + pivot, y: x * Math.sin(swing) + y * Math.cos(swing) };
  };
  const held = (reach: number, sides: readonly (1 | -1)[] = [-1, 1]) => sides.every(d => {
    const p = onEdge(d < 0 ? inside.pawL : inside.pawR);
    return Math.hypot(p.x - d * reach, p.y - GRIP.y) < 0.5;
  });
  const find = (want: string, right?: boolean): Vec2 | null => {
    for (let y = 60; y < 396; y += 4) for (let x = 4; x < STAGE_W; x += 4) {
      if ((right === undefined || (x > PET_X) === right) && renderer.hitTest(x, y) === want) return { x, y };
    }
    return null;
  };

  brain.settings.sound = false;
  brain.settings.roam = false;
  brain.settings.quiet = false;
  fake.setHidden(false);
  fake.win.w = 620;
  fake.win.h = 360;
  fake.move(240, 380);
  world.setPetX(fake.win.x + fake.win.w + 160);
  advance(0.5);

  for (const id of LEDGE_TRICKS) {
    world.setPetX(world.onLedge ? fake.win.x + 40 : world.petScreenX);
    const started = brain.trickNow(id);
    const began = until(() => s.trick?.id === id && s.trick.time > 0.2, 20);
    const px = world.petScreenX;
    check(`${id} 会自己找到窗沿上够宽的位置再开始`, started && began && world.onLedge &&
      px >= fake.win.x + 60 && px <= fake.win.x + fake.win.w - 60, `离窗边 ${(px - fake.win.x).toFixed(0)}px`);
    check(`${id} 演完坐回窗沿，身体收回原位`, until(() => !s.trick, TRICKS[id].seconds + 2) && s.activity === 'idle' && world.onLedge);
    advance(0.6);
    check(`${id} 结束后没有残留的下垂和歪斜`, inside.sag.drop === 0 && inside.sag.swing === 0);
  }

  brain.trickNow('chinUp');
  at(1.3);
  let gripped = true;
  const early = find('lift');
  while (s.trick && s.trick.time < STUCK_SPAN[0] + 0.4) { tick(1 / 60); if (!held(GRIP.pull)) gripped = false; }
  const low = inside.sag.drop, spot = find('lift');
  if (spot) brain.poke('lift', spot);
  advance(0.4);
  check('引体向上：爪子一直扣在窗沿上', gripped);
  check('引体向上：卡住时点一下，立刻被托上去', !early && !!spot && s.trick?.poppedAt !== undefined && inside.sag.drop < low - 15 && !find('lift'),
    `${low.toFixed(0)} → ${inside.sag.drop.toFixed(0)}`);
  until(() => !s.trick, 5);

  brain.trickNow('airDry');
  at(DRY_SPAN[0] + 0.5);
  const offset = world.petScreenX - fake.win.x;
  let peak = 0, pinned = true;
  for (let i = 0; i < 14; i++) {
    fake.move(fake.win.x + 13, fake.win.y);
    tick(1 / 60); tick(1 / 60);
    peak = Math.max(peak, s.trick?.sway ?? 0);
    if (!held(GRIP.dry)) pinned = false;
  }
  check('晾猫：拖窗口时身体落在后面荡起来，夹住的爪子不动、不打滑', !!s.trick && peak > 0.15 && pinned &&
    Math.abs(world.petScreenX - fake.win.x - offset) < 0.5, `最大摆角 ${peak.toFixed(2)}`);
  const pin = find('pin', true);
  if (pin) brain.poke('pin', pin);
  advance(0.5);
  check('晾猫：点右边的夹子，右边松开，左边还夹着', !!pin && s.trick?.pin === 1 && !held(GRIP.dry, [1]) && held(GRIP.dry, [-1]) && !find('pin'));
  until(() => !s.trick, 6);
  fake.move(240, 380);
  advance(0.5);

  brain.trickNow('tightrope');
  at(ROPE_SPAN[0] + 0.1);
  const from = world.petScreenX;
  until(() => s.trick?.fellAt !== undefined, 8);
  const walked = Math.abs(world.petScreenX - from);
  advance(0.5);
  check('走钢丝：没人扶，走着走着摔下来，扒住窗沿', s.trick?.fellAt !== undefined && world.onLedge && walked > 25 && held(GRIP.pull),
    `走了 ${walked.toFixed(0)}px`);
  until(() => !s.trick, 5);

  const nudge = (want: 'help' | 'none') => {
    brain.trickNow('tightrope');
    at(ROPE_SPAN[0]);
    let wait = 0;
    while (s.trick && s.trick.time < ROPE_SPAN[1] && s.trick.fellAt === undefined) {
      const sway = s.trick.sway ?? 0;
      wait -= 1 / 60;
      if (want === 'help' && Math.abs(sway) > 0.1 && wait <= 0) {
        // 和真人一样，往它歪的那边拖窗口。
        fake.move(fake.win.x + Math.sign(sway) * 6, fake.win.y);
        wait = 1 / 30;
      }
      tick(1 / 60);
    }
    return !!s.trick && s.trick.fellAt === undefined;
  };
  check('走钢丝：往它歪的那边拖窗口，就能走完全程', nudge('help'));
  until(() => !s.trick, 5);
  fake.move(240, 380);
  advance(0.5);

  brain.trickNow('tightrope');
  at(ROPE_SPAN[0] + 0.5);
  const right = find('nudge', true), before = s.trick?.sway ?? 0;
  if (right) brain.poke('nudge', right);
  advance(0.15);
  check('走钢丝：点右半边，身体往左回', !!right && (s.trick?.sway ?? 0) < before);
  brain.startDrag();
  tick(1 / 60);
  const cleared = !s.trick && s.activity === 'dragged';
  brain.cancelDeskPlay();
  brain.dropFromSky();
  check('半路拎走，表演立刻结束，身体收正', cleared);
  until(() => s.activity === 'idle', 6);

  if (!world.onLedge) brain.perchNow();
  until(() => world.onLedge && s.activity === 'idle', 12);
  brain.trickNow('chinUp');
  at(2.3);
  fake.setHidden(true);
  advance(0.1);
  check('挂着的时候窗口关了，照常掉下来', !s.trick && !world.onLedge);
  until(() => world.onGround && s.activity === 'idle', 8);

  check('没有窗口时不表演', !brain.trickNow('airDry') && s.activity === 'idle');
  fake.setHidden(false);
  fake.win.h = 90;
  fake.move(240, 380);
  advance(0.2);
  check('窗口太矮，身子垂不下去，也不表演', !brain.trickNow('airDry'));
  fake.win.h = 360;
  fake.move(240, 380);

  let topples = 0, falls = 0;
  for (let run = 0; run < 200; run++) for (const steady of [true, false]) {
    const rope = new Balance(steady);
    for (let i = 0; i < 7.3 * 60 && !rope.toppled; i++) rope.step(1 / 60);
    if (rope.toppled) steady ? topples++ : falls++;
  }
  check('自己玩时从不摔，点播时要靠人扶', topples === 0 && falls > 170, `自己玩摔 ${topples}/200，点播没人扶摔 ${falls}/200`);
  check('时间表里的窗沿动作都有时长', [...LEDGE_TRICKS].every((id: TrickId) => TRICKS[id].seconds > ROPE_SPAN[0]) && GROUND_Y + (105 + 12) * SUMI_SCALE < 400);
}
