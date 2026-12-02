import type { Brain } from '../core/brain';
import type { World } from '../core/world';
import { SUMI_SCALE, type ProfileLeg } from '../pets/sumi/gait';
import type { PetRenderer, Vec2 } from '../pets/types';
import { poseContinuity } from './pose-continuity';

type Check = (label: string, pass: boolean, detail?: string) => void;

/** The walking regression covers a lookout pause. This one follows the actual reaching paws in world space. */
export function checkWalkStretch(brain: Brain, world: World, renderer: unknown, tick: (dt: number) => void, check: Check) {
  const r = renderer as PetRenderer & { squash: { value: number }; bodySide: number; mouthOpen: number; g: { legs: ProfileLeg[] } };
  const c = brain as unknown as { go(a: 'idle' | 'walk'): void; duration: number; presetWalk: number; nextWalkPause: number; nextWalkStretchAt: number };
  const s = brain.state;
  Object.assign(brain.settings, { quiet: false, roam: true, perch: false, sound: false });
  const [lo, hi] = world.localWalkSpan;
  const start = (lo + hi) / 2;
  const route = Math.min(300, (hi - lo) * 0.42);

  function prepare(dir: number, dt: number) {
    world.setPetX(start);
    c.go('idle'); c.duration = 100;
    for (let i = 0; i < 1.5 / dt; i++) tick(dt);
    c.presetWalk = start + dir * route;
    c.nextWalkStretchAt = 0;
    c.go('walk'); c.nextWalkPause = 1.4;
    // Choose the stretch at the real pause opportunity, without depending on an unlucky random draw.
    const random = Math.random;
    try {
      Math.random = () => 0.25;
      for (let i = 0; i < 2 / dt && s.walkStretch === undefined; i++) tick(dt);
    } finally { Math.random = random; }
  }

  for (const dir of [-1, 1]) {
    const dt = dir < 0 ? 1 / 30 : 1 / 120;
    prepare(dir, dt);
    const label = dir < 0 ? '向左' : '向右';
    check(`${label}从散步减速进入伸展`, (s.walkStretch ?? 1) < 0 && s.facing === dir && dir * s.moveSpeed > 22);
    const marks = new Map<number, Vec2>();
    const picture = poseContinuity(r);
    const headBefore = r.anchors.head.y;
    let stopX = NaN, drift = 0, slip = 0, floorError = 0, support = 4;
    let deep = false, resumed = false, lift = '', lowFor = 0;
    const peak = { reach: -Infinity, drop: -Infinity, head: -Infinity, mouth: -Infinity };
    for (let i = 0; i < 12 / dt && s.activity === 'walk'; i++) {
      tick(dt);
      const t = s.walkStretch;
      if (t === undefined) {
        resumed ||= s.facing === dir && dir * s.moveSpeed > 25 && dir * (world.petScreenX - stopX) > 15;
        continue;
      }
      picture.sample();
      if (t < 0) continue;
      if (!Number.isFinite(stopX)) stopX = world.petScreenX;
      drift = Math.max(drift, Math.abs(world.petScreenX - stopX));
      const legs = r.g.legs;
      const planted = legs.filter(leg => leg.planted).length;
      if (planted < support) lift = `t=${t.toFixed(3)} 悬空 ${legs.map((leg, id) => leg.planted ? '' : `${leg.fore ? '前' : '后'}${id}`).join('')}`;
      support = Math.min(support, planted);
      if (planted < 3) lowFor += dt;
      const sq = r.squash.value;
      legs.forEach((leg, id) => {
        if (!leg.planted) { marks.delete(id); return; }
        const here = { x: world.petScreenX + r.bodySide * leg.foot.x * SUMI_SCALE / Math.sqrt(sq), y: (leg.foot.y * sq - 4) * SUMI_SCALE };
        floorError = Math.max(floorError, here.y);
        const prev = marks.get(id);
        if (prev) slip = Math.max(slip, Math.hypot(here.x - prev.x, here.y - prev.y));
        else marks.set(id, here);
      });
      if (t > 1.6 && t < 2.2) {
        const front = legs.filter(leg => leg.fore), hind = legs.filter(leg => !leg.fore);
        if (front.length === 2 && hind.length === 2) {
          peak.reach = Math.max(peak.reach, Math.min(...front.map(leg => leg.foot.x)));
          peak.drop = Math.max(peak.drop, Math.min(...front.map(leg => leg.root.y)) - hind[0].root.y);
        }
        peak.head = Math.max(peak.head, r.anchors.head.y - headBefore);
        peak.mouth = Math.max(peak.mouth, r.mouthOpen);
        deep ||= front.length === 2 && hind.length === 2 && legs.every(leg => leg.planted) &&
          front.every(leg => leg.foot.x >= 79 && leg.root.y > hind[0].root.y + 30) &&
          r.anchors.head.y - headBefore > 30 && r.mouthOpen > 0.8;
      }
    }
    check(`${label}后脚承重，前爪依次探出，低头后张嘴`, deep && support >= 3,
      `前爪 ${peak.reach.toFixed(1)} · 肩低 ${peak.drop.toFixed(1)} · 低头 ${peak.head.toFixed(1)} · 张嘴 ${peak.mouth.toFixed(2)} · 支撑 ${support} ${lift} 持续 ${(lowFor * 1000).toFixed(0)}ms`);
    check(`${label}按住地面时脚掌不滑、不穿地`, drift < 0.01 && slip < 0.05 && floorError < 0.1, `滑移 ${slip.toFixed(3)} px`);
    check(`${label}身体轮廓连续`, picture.result.frames > 60 && picture.result.peakDetached < 12 && picture.result.peakChange < 0.16,
      `逐帧最大变化 ${(picture.result.peakChange * 100).toFixed(1)}%，游离面积 ${picture.result.peakDetached}`);
    check(`${label}沿原路线走到目的地`, resumed && Math.abs(world.petScreenX - (start + dir * route)) < 9 && s.activity === 'idle');
  }

  prepare(1, 1 / 60);
  for (let i = 0; i < 190 && (s.walkStretch ?? 99) < 1.8; i++) tick(1 / 60);
  const before = r.g.legs.map(leg => ({ ...leg.foot }));
  brain.startDrag();
  tick(1 / 60);
  const jump = Math.max(...r.g.legs.map((leg, i) => Math.hypot(leg.foot.x - before[i].x, leg.foot.y - before[i].y)));
  check('伸到一半被拎起，四爪从当前姿势接过去', before.length === 4 && r.g.legs.length === 4 && jump < 4 && s.walkStretch === undefined && s.activity === 'dragged', `首帧最大位移 ${jump.toFixed(2)}`);
}
