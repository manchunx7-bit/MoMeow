import type { Brain } from '../core/brain';
import type { World } from '../core/world';
import type { WinInfo } from '../platform';

export async function checkChaseEdges(
  brain: Brain, world: World, tick: (dt: number) => void,
  pointer: (x: number, y: number) => Promise<void>,
  fake: { win: WinInfo; move(x: number, y: number): void; setHidden(value: boolean): void },
  check: (label: string, ok: boolean, details?: string) => void,
) {
  brain.settings.quiet = true;
  const inner = brain as unknown as { fish: { phase: string; x: number; y: number; vx: number; vy: number } | null };
  const advance = (seconds: number, sample?: () => void) => {
    for (let i = 0; i < seconds * 60; i++) {
      tick(1 / 60);
      sample?.();
    }
  };
  // 让鱼从最后一帧空中状态真正落地，排除随机甩动和凌空接鱼。
  const dropAt = (x: number, y: number) => {
    brain.feed();
    if (!inner.fish) throw Error('喂鱼未开始');
    Object.assign(inner.fish, { phase: 'flying', x, y: y - 1, vx: 0, vy: 90 });
    tick(1 / 60);
  };

  const eatFromEdge = (label: string, edge: number, side: number, margin: number) => {
    brain.prepareForHandover();
    world.setPetX(edge - side * margin);
    const fishX = edge - side * (margin + 12);
    dropAt(fishX, world.supportY);
    let ateFacingFish = false;
    let crossings = 0;
    let previous = Math.sign(world.petScreenX - fishX);
    advance(3, () => {
      const current = Math.sign(world.petScreenX - fishX);
      if (current !== 0 && current !== previous) { crossings++; previous = current; }
      ateFacingFish ||= brain.state.activity === 'eat' && brain.state.facing === side;
    });
    check(label, ateFacingFish && !inner.fish && crossings === 1, `绕过鱼 ${crossings} 次，猫离边缘 ${Math.abs(edge - world.petScreenX).toFixed(0)}px`);
  };

  for (const side of [-1, 1]) eatFromEdge(`${side < 0 ? '左' : '右'}屏边从可到达的一侧吃鱼`, world.screenEdgeX(side), side, 40);

  brain.prepareForHandover();
  world.setPetX(world.area.x + world.area.w / 2);
  const center = world.petScreenX;
  for (const height of [20, 210]) {
    brain.prepareForHandover();
    world.setPetX(center);
    await pointer(center + 10, world.supportY - height);
    brain.setLaser(true);
    const attacks = (seconds: number) => {
      let count = 0;
      let offGround = brain.state.airborne > 1;
      advance(seconds, () => {
        const airborne = brain.state.airborne > 1;
        if (airborne && !offGround) count++;
        offGround = airborne;
      });
      return count;
    };
    const first = attacks(9);
    await pointer(center + 12, world.supportY - height + 1);
    const jitter = attacks(3);
    await pointer(center + 118, world.supportY - height);
    const second = attacks(6);
    check(`${height < 90 ? '地面扑击' : '抬爪跳拍'}只在红点移开后再触发`, first === 1 && jitter === 0 && second === 1,
      `静止 ${first} 次，轻微抖动 ${jitter} 次，移开后 ${second} 次`);
  }

  brain.prepareForHandover();
  fake.setHidden(false);
  fake.move(220, 302);
  world.leapTo(fake.win.x + 70, fake.win);
  advance(2);
  eatFromEdge('左窗沿换边吃鱼', fake.win.x, -1, 34);
  eatFromEdge('右窗沿换边吃鱼', fake.win.x + fake.win.w, 1, 34);
  brain.prepareForHandover();
  world.setPetX(fake.win.x + 70);
  const offset = fake.win.w - 70;
  dropAt(fake.win.x + offset, fake.win.y);
  fake.move(fake.win.x + 12, fake.win.y + 6);
  tick(1 / 60);
  const f = inner.fish;
  check('窗沿移动时小鱼干跟随落点', !!f && f.phase === 'landed' && f.x === fake.win.x + offset && f.y === fake.win.y);
  fake.setHidden(true);
  advance(0.2);
  check('窗沿收起后小鱼干重新下落', inner.fish?.phase === 'flying' && inner.fish.y > fake.win.y + 4);
  let ate = false;
  advance(8, () => { ate ||= brain.state.activity === 'eat'; });
  check('猫落地后能找到掉下来的鱼', ate);

  for (const side of [-1, 1]) {
    brain.prepareForHandover();
    const edge = world.screenEdgeX(side);
    const start = side < 0 ? edge + 10 : edge - fake.win.w - 10;
    fake.move(start, 302);
    fake.setHidden(false);
    const catX = start + (side < 0 ? fake.win.w - 70 : 70);
    world.leapTo(catX, fake.win);
    advance(2);
    brain.prepareForHandover();
    dropAt(start + (side < 0 ? 32 : fake.win.w - 32), fake.win.y);
    const fish = inner.fish!;
    let fell = false, catStayedVisible = true, reachAtMeal = Infinity;
    const sample = () => {
      tick(1 / 60);
      fell ||= fish.phase === 'flying' && fish.y > fake.win.y + 4;
      catStayedVisible &&= (edge - world.petScreenX) * side >= 0;
      if (brain.state.activity === 'eat' && !Number.isFinite(reachAtMeal)) reachAtMeal = Math.abs(world.petScreenX - fish.x);
    };
    for (let i = 1; i <= 36; i++) {
      fake.move(start + side * i * 3, fake.win.y);
      sample();
    }
    for (let i = 0; i < 420; i++) sample();
    check(`窗沿带着鱼移出${side < 0 ? '左' : '右'}屏边时，猫追到掉落的鱼才吃`,
      fell && catStayedVisible && reachAtMeal < 46, `开吃时猫与鱼相距 ${reachAtMeal.toFixed(0)}px`);
    fake.setHidden(true);
    advance(2);
  }
}
