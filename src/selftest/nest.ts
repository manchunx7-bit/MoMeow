import { BED_IDS, NEST, NEST_ROOM } from '../core/bed';
import type { Brain } from '../core/brain';
import { GROUND_Y, PET_X } from '../core/stage';
import type { World } from '../core/world';
import type { WinInfo } from '../platform';
import type { NestPose } from '../pets/sumi/nest';
import type { PetRenderer } from '../pets/types';

type Check = (name: string, ok: boolean, details?: string) => void;
interface Desktop {
  win: WinInfo & { hidden: boolean };
  move(x: number, y: number): void;
  setHidden(hidden: boolean): void;
}
interface Inside {
  nest: NestPose;
  g: { headX: number; headY: number; tailPts: { x: number; y: number }[] };
}

/** 猫窝：进窝、睡稳、翻身、换窝、抚摸、叫醒和各种打断。整段过程头和尾巴逐帧连续。 */
export function checkNest(brain: Brain, world: World, renderer: PetRenderer, tick: (dt: number) => void, fake: Desktop, pace: () => number, check: Check) {
  const s = brain.state, inside = renderer as unknown as Inside, dt = 1 / 60;
  let head = 0, tail = 0;
  const step = () => {
    const g = inside.g, h = { x: g.headX, y: g.headY }, tip = g.tailPts.length ? { ...g.tailPts[g.tailPts.length - 1] } : null;
    tick(dt);
    head = Math.max(head, Math.hypot(g.headX - h.x, g.headY - h.y));
    const now = g.tailPts[g.tailPts.length - 1];
    if (tip) tail = Math.max(tail, Math.hypot(now.x - tip.x, now.y - tip.y));
  };
  const smooth = () => {
    const report = `头 ${head.toFixed(1)}，尾尖 ${tail.toFixed(1)} 每帧`;
    const ok = head < 7 && tail < 14;
    head = tail = 0;
    return [ok, report] as const;
  };
  const advance = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) step(); };
  const until = (done: () => boolean, seconds: number) => {
    for (let i = 0; i < seconds * 60 && !done(); i++) step();
    return done();
  };
  const settle = () => { until(() => s.activity === 'idle' && !inside.nest.visible, 12); head = tail = 0; };

  brain.settings.sound = false;
  brain.settings.roam = false;
  brain.settings.quiet = false;
  fake.setHidden(true);
  brain.needs.energy = 20;
  world.setPetX(world.area.x + world.area.w / 2);
  advance(0.6);
  brain.state.facing = -1;

  // —— 进窝 ——
  brain.wake();
  settle();
  check('在原地铺窝', brain.nestNow() && s.activity === 'nest' && s.nest?.phase === 'enter');
  step();
  check('铺窝时按满帧画', pace() >= 60, `${pace()} 帧`);
  let kneads = 0, was = 0;
  for (let i = 0; i < NEST.asleep * 60 + 6; i++) {
    step();
    const press = Math.max(inside.nest.press.l, inside.nest.press.r);
    if (press > 0.5 && was <= 0.5) kneads++;
    was = press;
  }
  check('踩了几下奶才趴下', kneads >= 4, `${kneads} 下`);
  check('蜷进窝里睡着', s.activity === 'sleep' && s.nest?.phase === 'asleep' && s.expression === 'asleep');
  advance(1.5);
  check('下巴搁稳，身子完全蜷下', inside.nest.curl > 0.99);
  check('进窝全程连续', ...smooth());
  const area = brain.state.nest!;
  check('窝和身子都摸得到、拎得起', renderer.hitTest(PET_X, GROUND_Y - 12) === 'body' && renderer.hitTest(PET_X + 60 * area.side, GROUND_Y - 34) === 'body');
  check('窝外面不挡鼠标', renderer.hitTest(PET_X - 128, GROUND_Y - 20) === null && renderer.hitTest(PET_X + 60 * area.side, GROUND_Y - 130) === null);
  check('窝里不拉小毯子', renderer.blanketReach?.({ x: PET_X, y: GROUND_Y - 10 }) == null);

  // —— 睡相 ——
  let side = area.side, turns = 0, dream = 0, awake = 0;
  for (let i = 0; i < 100 * 60; i++) {
    if (s.nest && s.nest.side !== side) { side = s.nest.side; turns++; }
    if (inside.nest.bubble > 0.6) dream++;
    if (s.activity !== 'sleep') awake++;
    step();
  }
  check('睡久了会翻身', turns > 0 && awake === 0, `100 秒 ${turns} 次`);
  check('睡熟了冒鼻涕泡', dream > 60);
  check('翻身时头和尾巴连续换边', ...smooth());
  const before = s.nest!.bed;
  brain.setBed(BED_IDS.find(id => id !== before)!);
  advance(0.8);
  check('睡着时换窝不吵醒它', s.activity === 'sleep' && inside.nest.bed !== before && Math.abs(inside.nest.pop.value - 1) < 0.03, inside.nest.bed);

  // —— 叫醒 ——
  smooth();
  brain.wake();
  advance(0.9);
  check('先在窝里坐起来打哈欠', s.activity === 'yawn' && s.nest?.phase === 'wake' && inside.nest.holding);
  until(() => s.activity === 'yawn' && s.activityTime > 1.6, 4);
  const upright = inside.nest.curl < 0.02;
  until(() => s.activity === 'stretch', 4);
  check('哈欠打完坐直了才跨出来', upright && !s.nest && s.activity === 'stretch');
  advance(0.7);
  check('窝收起来，不留残影', !inside.nest.visible);
  check('起身过程连续', ...smooth());
  settle();

  // —— 打断：哪一步被拎走都不留窝 ——
  for (const when of [0.2, 1.2, 3.9, 8]) {
    brain.nestNow();
    advance(when);
    brain.state.nest && brain.dropFromSky();
    advance(0.4);
    check(`进窝 ${when} 秒时被打断，窝立刻收走`, !s.nest && !inside.nest.visible && !inside.nest.holding);
    settle();
  }

  // —— 位置 ——
  brain.settings.roam = true;
  world.setPetX(world.area.x + 46);
  advance(0.2);
  const walked = brain.nestNow() && s.activity === 'walk';
  check('贴着屏幕边会先走进来再铺窝', walked && until(() => s.activity === 'nest', 8) && world.petScreenX >= world.area.x + NEST_ROOM - 12,
    `离屏幕边 ${(world.petScreenX - world.area.x).toFixed(0)}px`);
  until(() => s.activity === 'sleep', 8);
  brain.wake();
  settle();
  brain.settings.roam = false;

  fake.setHidden(false);
  fake.win.w = 620;
  fake.win.h = 360;
  fake.move(240, 380);
  world.setPetX(fake.win.x + 200);
  advance(0.3);
  brain.perchNow();
  until(() => world.onLedge && s.activity === 'idle', 8);
  check('窗沿够宽，也能铺窝睡', world.onLedge && brain.nestNow() && until(() => s.activity === 'sleep', 14) && world.onLedge && !!s.nest);
  fake.setHidden(true);
  until(() => !world.onLedge, 2);
  advance(0.5);
  check('窗口关了照样掉下来，窝不跟着飞', !s.nest && !inside.nest.visible);
}
