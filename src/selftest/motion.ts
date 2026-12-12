import type { PetState } from '../pets/types';
import { SumiRenderer } from '../pets/sumi/renderer';
import { GROUND_Y, PET_X } from '../core/stage';
import { withSeed } from '../core/math';
import type { SmallGestures } from '../pets/sumi/gestures';

/** 固定时间步重放轻放、重落、急停和打字，覆盖没有恰好踩到接触时刻的帧。 */
export function checkMotion(base: PetState, check: (label: string, pass: boolean, detail?: string) => void) {
  for (const fps of [30, 60, 120]) {
    const r = new SumiRenderer();
    const s: PetState = { ...base, activity: 'idle', expression: 'neutral', facing: 1,
      moveSpeed: 0, airborne: 0, windowSlip: null, lookAt: null, skid: 0, spin: false };
    const step = () => {
      s.time += 1 / fps;
      s.activityTime += 1 / fps;
      r.update(1 / fps, s);
    };
    const advance = (seconds: number) => {
      for (let i = 0; i < Math.round(seconds * fps); i++) step();
    };
    const pose = r as unknown as {
      gestures: SmallGestures; eyeFold: number; tailFacing: number; turn: { value: number };
      pupil: { x: { value: number } }; earR: { value: number }; earL: { value: number };
    };
    const g = pose.gestures;
    s.workGaze = null;
    s.lookAt = { x: PET_X + 260, y: GROUND_Y - 100 };
    advance(1);
    s.facing = -1;
    s.lookAt.x = PET_X - 260;
    advance(0.1);
    const eyesFirst = pose.pupil.x.value < 0 && pose.turn.value > 0;
    advance(0.1);
    const listening = pose.earL.value > pose.earR.value;
    advance(0.6);
    check(`${fps} fps 换边注视时眼睛先动，耳朵跟随，尾根不换边`,
      eyesFirst && listening && pose.turn.value < 0 && pose.tailFacing > 0.99);
    s.lookAt = null;
    s.facing = 1;
    r.trigger('resettle');
    advance(0.32);
    check(`${fps} fps 挪爪时重心偏向支撑侧`, g.weight > 0.7 && g.step > 0.4);
    s.activity = 'walk';
    advance(0.23);
    check(`${fps} fps 起身接过挪爪动作，肩膀先下压`, g.step === 0 && g.rise > 0.6);
    advance(1);
    r.trigger('listen');
    advance(0.5);
    const heard = g.listen > 0.8;
    s.moveSpeed = 80;
    advance(0.25);
    check(`${fps} fps 停步侧耳，迈步收势`, heard && g.listen < 0.02);
    s.moveSpeed = 0;
    s.activity = 'sleep';
    s.expression = 'asleep';
    advance(2);
    withSeed(123, () => r.trigger('dream'));
    advance(0.1);
    const twitch = g.twitch;
    advance(0.48);
    const kicked = g.toes > 0.8 && pose.eyeFold > 0.95;
    s.activity = 'idle';
    s.expression = 'neutral';
    step();
    check(`${fps} fps 梦中抖耳蹬爪，醒来立即停止`, twitch > 0.75 && kicked && !g.active && g.toes === 0);
    advance(1.3);
    s.activity = 'petted';
    s.headPet = { settle: 1, side: 0.5, sweep: 0, push: 0, rub: 0 };
    advance(0.8);
    s.headPet.settle = 0.2;
    s.headPet.away = 0.35;
    advance(0.25);
    const lingering = pose.eyeFold > 0.94;
    s.headPet.away = 0.78;
    advance(0.5);
    check(`${fps} fps 松手后先眯眼再睁开`, lingering && pose.eyeFold < 0.05);
    s.headPet = null;
    s.activity = 'idle';
    r.trigger('shake');
    const parts = ['head', 'shoulder', 'rump', 'tail'] as const;
    const onset = parts.map(() => -1);
    for (let frame = 0; frame < fps; frame++) {
      step();
      parts.forEach((part, i) => { if (onset[i] < 0 && Math.abs(g[part]) > 0.08) onset[i] = frame; });
    }
    check(`${fps} fps 抖毛依次传过头肩臀尾`, !g.active && onset.every((frame, i) => frame > (onset[i - 1] ?? -1)));
    const drop = (speed: number) => {
      s.activity = 'falling';
      for (let i = fps; i > 0; i--) { s.touchdownIn = i / fps; step(); }
      const start = r.anchors.head.y;
      s.activity = 'idle';
      s.touchdownIn = undefined;
      r.trigger('land', speed);
      step();
      const first = r.anchors.head.y - start;
      let depth = first;
      for (let i = 0; i < fps / 2; i++) {
        step();
        depth = Math.max(depth, r.anchors.head.y - start);
      }
      return { first, depth };
    };
    const light = drop(180), heavy = drop(1600);
    check(`${fps} fps 落地逐渐卸力，重落比轻放沉得深`,
      heavy.first < heavy.depth && heavy.first < 600 / fps && heavy.depth > light.depth + 4 && heavy.depth < 24,
      `轻放 ${light.depth.toFixed(1)} px，重落 ${heavy.depth.toFixed(1)} px`);

    s.activity = 'chase';
    s.moveSpeed = 425;
    advance(1.5);
    s.activity = 'idle';
    s.moveSpeed = 0;
    advance(0.2);
    const braced = r.sitting < 0.01;
    advance(1);
    check(`${fps} fps 急停先撑住再坐回`, braced && r.sitting === 1);

    s.activity = 'typing';
    for (const side of [-1, 1] as const) {
      s.facing = side;
      const fly = { x: PET_X + side * 55, y: GROUND_Y - 85 };
      r.swat(fly.x, fly.y, fly);
      let taps = 0, stamps = 0, error = 0;
      for (let i = 0; i < fps; i++) {
        fly.y -= 25 / fps;
        if (i === Math.round(0.4 * fps)) r.trigger('stamp');
        step();
        const hit = r.pawContact;
        if (!hit) continue;
        if (hit.kind === 'swat') {
          taps++;
          error = Math.max(error, Math.hypot(hit.x - fly.x, hit.y - fly.y));
        } else {
          stamps++;
          error = Math.max(error, Math.hypot(hit.x - PET_X - side * 26, hit.y - GROUND_Y + 10));
        }
      }
      check(`${fps} fps ${side > 0 ? '右' : '左'}爪命中移动目标并盖章，各触发一次`,
        taps === 1 && stamps === 1 && error < 0.5, `最大误差 ${error.toFixed(2)} px`);
    }
  }
}
