import type { Brain } from '../core/brain';
import type { World } from '../core/world';
import { PACE } from '../core/pace';
import { PET_X } from '../core/stage';
import { GAIT_OFFSET, legPose, STRIDE, SUMI_SCALE, type ProfileLeg } from '../pets/sumi/gait';
import { SumiRenderer } from '../pets/sumi/renderer';
import type { PetRenderer, PetState, Vec2 } from '../pets/types';
import { poseContinuity } from './pose-continuity';

type Check = (label: string, pass: boolean, detail?: string) => void;
interface Inspection extends PetRenderer {
  bodySide: number;
  profile: number;
  squash: { value: number };
  g: { legs: ProfileLeg[] };
}

// Zero means that the two segments form one straight line, regardless of scale or facing.
function bendDegrees({ root, knee, joint }: ProfileLeg) {
  const ax = knee.x - root.x, ay = knee.y - root.y;
  const bx = joint.x - knee.x, by = joint.y - knee.y;
  return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * 180 / Math.PI;
}

/** Sample one full stride, including the wrap from the last landing to the first. */
function checkStrideRhythm(check: Check) {
  const samples = 400, landings: number[] = [];
  let peakPawSpeed = 0;
  for (const offset of Object.values(GAIT_OFFSET)) {
    let prev = legPose(0, offset);
    for (let frame = 1; frame <= samples; frame++) {
      const phase = frame / samples;
      const pose = legPose(phase, offset);
      if (prev.swing >= 0 && pose.stance >= 0) landings.push(phase);
      // Body travel plus paw motion, in multiples of cruising speed.
      peakPawSpeed = Math.max(peakPawSpeed, 1 + (pose.dx - prev.dx) * samples / STRIDE);
      prev = pose;
    }
  }
  landings.sort((a, b) => a - b);
  const gaps = landings.map((beat, i) => (landings[i + 1] ?? landings[0] + 1) - beat);
  check('慢走四次落脚间隔均匀，摆爪平顺通过身体下方', gaps.length === 4 && gaps.every(gap => gap > 0.19 && gap < 0.31) && peakPawSpeed < 4.5);
}

function checkGaitHandoffs(base: PetState, check: Check) {
  for (const fps of [30, 60, 120]) {
    const r = new SumiRenderer() as unknown as Inspection;
    const state = { ...base, airborne: 0, skid: 0, spin: false, nuzzle: null, walkStretch: undefined };
    const step = (activity: 'idle' | 'walk' | 'chase', speed: number, seconds: number, sample?: () => void) => {
      state.activity = activity;
      state.moveSpeed = speed;
      state.facing = speed < 0 ? -1 : 1;
      for (let i = 0; i < Math.round(seconds * fps); i++) {
        state.time += 1 / fps;
        state.activityTime = i / fps;
        r.update(1 / fps, state);
        sample?.();
      }
    };
    step('idle', 0, 1);
    step('walk', 0, 1.2);
    const pivot = poseContinuity(r);
    let support = 4, spread = 0, front = 0;
    state.facing = -1;
    for (let i = 0; i < fps; i++) {
      state.time += 1 / fps;
      state.activityTime += 1 / fps;
      r.update(1 / fps, state, 0);
      if (r.profile < 0.55) {
        pivot.sample();
        support = Math.min(support, r.g.legs.filter(l => l.planted).length);
        if (r.profile < 0.10) {
          front++;
          for (const leg of r.g.legs) spread = Math.max(spread, Math.abs(leg.foot.x));
        }
      }
    }
    check(`${fps} fps 原地掉头时收爪换重，保持站立`,
      front > 0 && r.bodySide === -1 && r.sitting === 0 && support >= 2 && spread < 43 && pivot.result.peakDetached < 12,
      `支撑 ${support}，正面最大爪距 ${spread.toFixed(1)}，游离面积 ${pivot.result.peakDetached}`);
    step('idle', 0, 2);
    step('walk', 84, 1.8);
    let reach = 0;
    step('walk', -84, 1.7, () => {
      for (const { root, foot } of r.g.legs) reach = Math.max(reach, Math.hypot(foot.x - root.x, foot.y - root.y));
    });
    step('chase', -425, 1.6);
    let previous = r.g.legs.map(l => l.foot), jump = 0;
    step('walk', -86, 0.3, () => {
      r.g.legs.forEach(({ foot }, i) => { jump = Math.max(jump, Math.hypot(foot.x - previous[i].x, foot.y - previous[i].y)); });
      previous = r.g.legs.map(l => l.foot);
    });
    check(`${fps} fps 掉头时四爪依次换位，奔跑转慢走时接住前一帧的爪位`,
      reach > 60 && reach < 90 && jump < 960 / fps, `最长伸展 ${reach.toFixed(1)}，交接单帧最大位移 ${jump.toFixed(1)}`);
  }
}

/** 停步坐下：前爪收到胸下，臀部落地后才转正面。举着爪子起身时，前腿仍要撑在地上。 */
/** 动作被打断或直接相接时，姿势要从当前位置接着走，不突跳，也不提前做下一个动作。 */
function checkInterruptions(base: PetState, check: Check) {
  type Pose = Inspection & { bellyRoll: number; legUp: number; blanket: number; blanketAlpha: number; blanketSlide: number; standingTurn: boolean; pawR: { y: { value: number } } };
  for (const fps of [30, 60, 120]) {
    for (const dir of [-1, 1] as const) {
      const r = new SumiRenderer() as unknown as Pose;
      const state: PetState = { ...base, airborne: 0, skid: 0, spin: false, nuzzle: null, walkStretch: undefined, lookAt: null, facing: dir };
      const run = (patch: Partial<PetState>, seconds: number, sample?: () => void) => {
        Object.assign(state, patch);
        for (let i = 0; i < Math.round(seconds * fps); i++) {
          state.time += 1 / fps;
          state.activityTime = i / fps;
          r.update(1 / fps, state);
          sample?.();
        }
      };
      const who = `${fps} fps ${dir > 0 ? '向右' : '向左'}`;
      run({ activity: 'idle', moveSpeed: 0 }, 1);

      run({ activity: 'bellyUp', bellyTrap: { side: dir, roll: 1, phase: 'invite', baiting: false, peekEye: 0, rub: 0, kickT: 0, fakeCursor: null } }, 1);
      const rolled = r.bellyRoll;
      run({ activity: 'idle', bellyTrap: null }, 1 / fps);
      const jerk = (rolled - r.bellyRoll) * fps / 60;
      run({}, 1);
      check(`${who}翻着肚皮被打断时缓缓翻回来`, rolled > 0.95 && jerk < 0.08 && r.bellyRoll < 0.01, `第一帧 ${jerk.toFixed(3)}，收尾 ${r.bellyRoll.toFixed(3)}`);

      run({ activity: 'legLick', legLick: { side: dir, lift: 1, lickTime: 0, freeze: 0 } }, 1);
      let turned = 0;
      run({ activity: 'walk', legLick: null }, 1, () => { if (r.legUp > 0.4) turned = Math.max(turned, r.profile); });
      check(`${who}举着的腿放下来以后才转身起步`, turned < 0.05 && r.profile > 0.9, `腿还举着时转了 ${turned.toFixed(2)}`);

      let early = 0;
      run({ activity: 'walk', moveSpeed: dir * 60 }, 1);
      run({ activity: 'threatClose', moveSpeed: 0, closeThreatTip: { x: 210, y: 300 } }, 2.4, () => { if (r.profile > 0.2) early = Math.max(early, -r.pawR.y.value); });
      check(`${who}走到关闭键旁，转正坐好才抬爪`, early < 14, `侧身时爪子抬到 ${early.toFixed(1)}`);

      run({ activity: 'idle', closeThreatTip: undefined }, 1);
      run({ activity: 'chase', moveSpeed: dir * 500 }, 1);
      let seated = 0, front = 0;
      run({ facing: -dir as 1 | -1, moveSpeed: -dir * 500 }, 0.8, () => { if (r.profile < 0.5) { front++; if (!r.standingTurn) seated++; } });
      check(`${who}全速折返经过正面时仍站着`, front > 0 && seated === 0, `${front} 帧里坐下 ${seated} 帧`);
      let slow = 0;
      run({ moveSpeed: 0, lookAt: { x: PET_X - dir * 200, y: 200 } }, 0.3, () => { slow = Math.max(slow, 1 - r.profile); });
      check(`${who}追逐中稍一停顿不立刻转正`, slow < 0.05, `转了 ${slow.toFixed(2)}`);

      run({ activity: 'sleep', moveSpeed: 0, blanket: { cover: 1, color: 0, tucked: true } }, 2.5);
      let sheer = 0;
      run({ activity: 'yawn', blanket: null }, 0.3, () => { sheer = Math.max(sheer, 1 - r.blanketAlpha); });
      run({}, 0.4);
      check(`${who}掀开的毯子先滑落再消失`, sheer < 0.05 && r.blanketAlpha === 0, `滑落途中透明 ${sheer.toFixed(2)}`);
    }
  }
}

function checkSettling(base: PetState, check: Check) {
  for (const fps of [30, 60, 120]) {
    const r = new SumiRenderer() as unknown as Inspection;
    const state = { ...base, airborne: 0, skid: 0, spin: false, nuzzle: null, walkStretch: undefined, lookAt: null };
    const step = (activity: PetState['activity'], speed: number, facing: 1 | -1, seconds: number, sample?: () => void) => {
      Object.assign(state, { activity, facing });
      for (let i = 0; i < Math.round(seconds * fps); i++) {
        state.moveSpeed = (r.sitting ?? 0) > 0 && speed ? 0 : speed;
        state.time += 1 / fps;
        state.activityTime = i / fps;
        r.update(1 / fps, state);
        sample?.();
      }
    };
    for (const dir of [-1, 1] as const) {
      step('idle', 0, dir, 1);
      let reach = 0, early = 0;
      // 从步态的不同相位停下，收脚的起点各不相同。
      for (const seconds of [1.6, 1.75, 1.9, 2.05]) {
        step('walk', dir * 62, dir, seconds);
        step('idle', 0, dir, 1.6, () => {
          const sit = r.sitting ?? 0;
          if (sit < 0.7) early = Math.max(early, 1 - r.profile);
          if (sit > 0.6 && r.profile > 0.3) for (const leg of r.g.legs) if (leg.fore) reach = Math.max(reach, leg.foot.x - leg.root.x);
        });
      }
      check(`${fps} fps ${dir > 0 ? '向右' : '向左'}停步先收爪坐稳再转正，前爪不往前劈`, early < 0.1 && reach < 14 && r.profile === 0,
        `坐稳前转身 ${early.toFixed(2)}，前爪最远伸出 ${reach.toFixed(1)}`);
      step('facepaw', 0, dir, 1.2);
      let lift = 0;
      step('walk', dir * 62, dir, 1, () => {
        const front = r.g.legs.filter(leg => leg.fore);
        if (r.profile > 0.4 && (r.sitting ?? 0) > 0.25 && front.length) lift = Math.max(lift, Math.min(...front.map(leg => -leg.foot.y)));
      });
      check(`${fps} fps ${dir > 0 ? '向右' : '向左'}放下捂脸的爪子起身，至少一条前腿撑地`, lift < 4, `离地 ${lift.toFixed(1)}`);
    }
  }
}

function checkTailFlick(base: PetState, check: Check) {
  const r = new SumiRenderer();
  const state: PetState = { ...base, activity: 'idle', expression: 'neutral', facing: -1, moveSpeed: 0 };
  const { tailPts } = (r as unknown as { g: { tailPts: Vec2[] } }).g;
  const tip = tailPts[tailPts.length - 1];
  const step = () => {
    state.time += 1 / 60;
    state.activityTime += 1 / 60;
    r.update(1 / 60, state);
  };
  for (let i = 0; i < 45; i++) step();
  r.trigger('tailFlick');
  let speed = 0, peak = 0, change = 0, lively = 0;
  for (let i = 0; i < 60; i++) {
    const { x, y } = tip;
    step();
    const next = Math.hypot(tip.x - x, tip.y - y);
    peak = Math.max(peak, next);
    change = Math.max(change, Math.abs(next - speed));
    speed = next;
    if (r.gestureInMotion) lively++;
  }
  check('甩尾有抬速和收势，结束后恢复静息', peak > 2 && change < 5 && lively >= 40 && !r.gestureInMotion,
    `尾尖相邻帧位移差最大 ${change.toFixed(2)}`);
}

/** Watch the real controller, window position and final rendered legs on the same tick. */
export function checkWalking(brain: Brain, world: World, renderer: unknown, tick: (dt: number) => void, check: Check, pace: () => number) {
  checkStrideRhythm(check);
  checkTailFlick(brain.state, check);
  checkGaitHandoffs(brain.state, check);
  checkSettling(brain.state, check);
  checkInterruptions(brain.state, check);
  const r = renderer as Inspection;
  const controller = brain as unknown as { go(a: 'walk' | 'idle'): void; duration: number; presetWalk: number; nextWalkPause: number; walkPause: number };
  Object.assign(brain.settings, { quiet: false, roam: true, perch: false, sound: false });
  const distance = (a: Vec2, b: Vec2) => Math.hypot(b.x - a.x, b.y - a.y);
  for (const dir of [-1, 1]) {
    const [lo, hi] = world.localWalkSpan;
    const start = (lo + hi) / 2;
    world.setPetX(start);
    controller.go('idle'); controller.duration = 100;
    for (let i = 0; i < 120; i++) tick(1 / 60);
    controller.presetWalk = start + dir * Math.min(280, (hi - lo) * 0.42);
    controller.go('walk'); controller.nextWalkPause = 100;
    const marks = new Map<number, Vec2>();
    const lifted = new Set<number>();
    let peakElbow = 0, peakStifle = 0;
    const picture = poseContinuity(r);
    let slip = 0, checkedFrames = 0, minSupport = 4;
    let paused = false, resumed = false, landings = 0;
    let settlingFrames = 0, slowSettlingFrames = 0, calmFrames = 0;
    // Use two frame cadences so sampling a phase boundary is not required for a planted foot.
    const dt = dir < 0 ? 1 / 30 : 1 / 120;
    for (let i = 0; i < 11 / dt; i++) {
      if (i === Math.round(2 / dt)) controller.walkPause = 1.5;
      if (brain.state.activity === 'idle') controller.duration = 100;
      tick(dt);
      // 坐定后偶尔眨眼、甩尾会短暂升帧，不能只采最后一帧。
      if (i * dt > 10 && brain.state.activity === 'idle' && r.profile === 0 && pace() <= PACE.calm) calmFrames++;
      if (brain.state.activity === 'idle' && r.profile > 0.02) {
        settlingFrames++;
        if (pace() < PACE.lively) slowSettlingFrames++;
      }
      if (!r.g.legs.length) continue;
      checkedFrames++;
      const side = r.bodySide, sq = r.squash.value;
      let planted = 0;
      for (const leg of r.g.legs) {
        const id = Number(leg.fore) + 2 * Number(leg.near === (side > 0));
        if (leg.planted) {
          planted++;
          const here = { x: world.petScreenX + side * leg.foot.x * SUMI_SCALE / Math.sqrt(sq), y: world.petScreenY + leg.foot.y * SUMI_SCALE * sq };
          const mark = marks.get(id);
          if (mark) slip = Math.max(slip, distance(mark, here));
          else { marks.set(id, here); landings++; }
        } else marks.delete(id);
        if (r.profile > 0.95 && !(r.sitting ?? 0)) {
          const bend = bendDegrees(leg);
          if (leg.fore) peakElbow = Math.max(peakElbow, bend);
          else peakStifle = Math.max(peakStifle, bend);
          if (!leg.planted && leg.foot.y < -5) lifted.add(id);
        }
      }
      // 坐着时臀部着地承重；只在站立时要求至少两只脚踩住。
      if (!(r.sitting ?? 0)) minSupport = Math.min(minSupport, planted);
      if (brain.state.activity === 'walk' && i * dt > 2.6 && i * dt < 3.5 && Math.abs(brain.state.moveSpeed) < 3 && planted === 4) paused = true;
      if (paused && Math.abs(brain.state.moveSpeed) > 24) resumed = true;
      if (r.profile < 0.99) picture.sample();
    }
    const label = dir > 0 ? '向右' : '向左';
    check(`${label}停步后收爪坐定才降帧`, settlingFrames > 5 && slowSettlingFrames === 0 && calmFrames > 0);
    check(`${label}起停和坐回时，承重脚留在落点`, checkedFrames > 80 && landings >= 8 && minSupport >= 2 && slip < 0.05, `最大偏移 ${slip.toFixed(3)} px · 落脚 ${landings} · 最少支撑 ${minSupport} · 帧 ${checkedFrames}`);
    // Bounds from the preferred side-view cycle, sampled at pickup, passing and push-off.
    check(`${label}四爪轮流抬起，前肘舒展、后膝有弧度`, lifted.size === 4 && peakElbow > 20 && peakElbow < 38 && peakStifle > 55 && peakStifle < 92,
      `前肘最大转角 ${peakElbow.toFixed(1)}°，后膝 ${peakStifle.toFixed(1)}°`);
    check(`${label}途中停稳，重新迈步后坐定`, paused && resumed && brain.state.activity === 'idle' && r.profile === 0 && r.g.legs.length === 0);
    check(`${label}起身和坐下时爪子连着身体`, picture.result.frames > 10 && picture.result.peakDetached < 12, `最大游离面积 ${picture.result.peakDetached} 个采样像素`);
  }
}
