/**
 * 开发用自检：自动走一遍主要行为，任何异常都会打印出来。
 * 浏览器打开 http://127.0.0.1:1420/selftest.html ，看控制台输出。
 *   ?scenario=audio   真实录音、并发触发、静音恢复与呼噜强弱
 *   ?scenario=basic   戳、生气、喂食、睡觉、拎起扔出（默认）
 *   ?scenario=walk    起步、途中停稳、恢复、坐回，检查左右落脚与收腿轮廓
 *   ?scenario=nuzzle  停留触发、左右颊接触、转身、移开、戳破、边缘与原地模式
 *   ?scenario=perch   跳上窗口 → 跟随移动 → 被甩下来 → 窗口最小化掉下来
 *   ?scenario=peek    走到屏幕边缘 → 躲起来 → 探头 → 光标靠近后的反应
 *   ?scenario=screens&screens=2   从低的屏幕跳到高的屏幕
 *   ?scenario=quiet   工作时保持安静：键鼠活动、停手散步或跳窗，以及恢复操作时安全收住
 *   ?scenario=work-company / work-edges   长时间打字的散步频率，以及切窗、鼠标和开关的边界
 *   ?scenario=laser   激光笔：冲刺、急刹、转圈、扑、玩累了自动结束
 *   ?scenario=treat   扔小鱼干：近处凌空接住 / 远处掉地上走过去吃
 *   ?scenario=typing  打字陪伴：萤火虫、回车盖章、退格捂脸、停顿歪头、打瞌睡、惊醒
 *   &end=perch / &end=peek  结束时停在某个状态，方便截图
 */
import type { Brain } from './core/brain';
import { sprintProbe } from './selftest/sprint';
import { checkAudio } from './selftest/audio';
import { checkWalking } from './selftest/walking';
import { poseContinuity } from './selftest/pose-continuity';
import { checkWorkCompany } from './selftest/work-company';
import type { World } from './core/world';
import type { PetRenderer } from './pets/types';
import type { WinInfo } from './platform';

const errors: string[] = [];
window.addEventListener('error', (e) => errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const params = new URLSearchParams(location.search);
const scenario = params.get('scenario') ?? 'basic';

interface Pet {
  brain: Brain;
  world: World;
  renderer: unknown;
  tick: (dt: number) => void;
}
interface FakeDesktop {
  win: WinInfo & { hidden: boolean };
  move(x: number, y: number): void;
  setHidden(h: boolean): void;
}

async function run() {
  while (!('__pet' in window)) await sleep(50);
  await sleep(100);
  const { brain, world, tick, renderer } = (window as unknown as { __pet: Pet }).__pet;
  const fake = (window as unknown as { __fakeDesktop: FakeDesktop }).__fakeDesktop;
  // 自己推进时间（无头浏览器里 requestAnimationFrame 不一定会触发）
  const wait = async (ms: number) => {
    for (let i = 0; i < ms / (1000 / 60); i++) tick(1 / 60);
    await sleep(0);
  };
  /** 一直推进，直到条件成立（最多 maxMs） */
  const until = async (cond: () => boolean, maxMs: number) => {
    for (let t = 0; t < maxMs; t += 100) {
      if (cond()) return true;
      await wait(100);
    }
    return cond();
  };
  const log: string[] = [];
  const where = () =>
    `${brain.state.activity}/${brain.state.expression} · ${world.onLedge ? '在窗口上' : world.inFlight ? '空中' : `地面(屏${world.mon})`}`;
  const check = (name: string, ok: boolean, extra = '') => log.push(`${ok ? '✓' : '✗'} ${name} → ${where()} ${extra}`);
  const step = async (name: string, fn: () => void, ms = 1200) => {
    fn();
    await wait(ms);
    log.push(`  ${name} → ${where()}  (大脑时钟 ${brain.state.time.toFixed(1)}s)`);
  };

  if (scenario === 'work-company' || scenario === 'work-edges' || scenario === 'work-gaze') {
    checkWorkCompany(scenario, (name, ok, details = '') => log.push(`${ok ? '✓' : '✗'} ${name} ${details}`));
  }

  if (scenario === 'audio') await checkAudio(check);

  if (scenario === 'walk') checkWalking(brain, world, renderer, tick, check);

  if (scenario === 'basic') {
    await wait(1000); // 打招呼
    await step('戳一下', () => brain.poke('head'), 600);
    await step('连戳', () => [1, 2, 3, 4, 5].forEach(() => brain.poke('body')), 2500);
    await step('喂鱼', () => brain.feed(), 4000);
    await step('哄睡', () => brain.forceSleep(), 2500);
    await step('叫醒', () => brain.wake(), 4500);
    await step('拎起', () => {
      world.beginDrag(world.x + 150, world.y + 150);
      world.dragging = false; // 无头环境没有真实鼠标，只测状态不移动窗口
      brain.startDrag();
    }, 1500);
    await step('扔出', () => {
      world.dragging = true;
      world.endDrag();
      brain.endDrag();
    }, 5000);
    await step('碰尾巴', () => brain.poke('tail'), 2500);
  }

  if (scenario === 'perch') {
    brain.settings.quiet = false;
    fake.move(fake.win.x, fake.win.y); // 让世界拿到前台窗口
    // 固定起点：放在窗口右下方附近（不受上次运行存档位置的影响）
    world.setPetX(fake.win.x + fake.win.w + 150);
    await wait(300);
    brain.perchNow();
    check('跳上窗口', await until(() => world.onLedge && brain.state.activity === 'idle', 8000), `脚底 y=${world.petScreenY.toFixed(0)} 窗口顶 y=${fake.win.y}`);

    const offset = world.petScreenX - fake.win.x;
    for (let i = 1; i <= 30; i++) {
      fake.move(fake.win.x + 4, fake.win.y + 1);
      await wait(33);
    }
    const drift = Math.abs(world.petScreenX - fake.win.x - offset);
    check('窗口慢慢拖动，猫跟着走', world.onLedge && drift < 2 && Math.abs(world.petScreenY - fake.win.y) < 1, `相对位置偏差 ${drift.toFixed(1)}px`);

    const x0 = fake.win.x;
    for (let i = 0; i < 8; i++) {
      fake.move(x0 + (i % 2 ? 140 : -140), fake.win.y);
      await wait(33);
    }
    fake.move(x0, fake.win.y);
    const fell = !world.onLedge;
    check('猛甩窗口，被甩下来', fell);
    check('落回任务栏', await until(() => world.onGround && !world.onLedge && brain.state.activity !== 'falling', 6000));

    (brain as unknown as { perchCooldown: number }).perchCooldown = 0;
    brain.perchNow();
    check('再跳上去（离得远会先走到窗口下面）', await until(() => world.onLedge, 30000));
    fake.setHidden(true);
    await wait(100);
    check('窗口最小化 → 掉下来', !world.onLedge);
    check('落回任务栏', await until(() => world.onGround && brain.state.activity !== 'falling', 6000));
    fake.setHidden(false);

    if (params.get('end') === 'perch') {
      fake.move(fake.win.x, fake.win.y);
      await wait(200);
      brain.perchNow();
      await until(() => world.onLedge && brain.state.activity === 'idle', 8000);
      await wait(1500);
    }
  }

  if (scenario === 'peek') {
    brain.settings.quiet = false;
    check('开始去边缘', brain.peekNow());
    const phase = () => (brain as unknown as { peekPhase: string }).peekPhase;
    check('走到边缘并躲起来', await until(() => brain.state.activity === 'peek' && phase() === 'hidden', 30000), `phase=${phase()}`);
    check('探出头来', await until(() => phase() === 'watch', 10000), `宠物中心距屏幕边 ${(world.petScreenX - world.screenEdgeX(1)).toFixed(0)}px`);
    if (params.get('end') !== 'peek') {
      // 光标凑到它的头旁边
      const head = { x: world.x + 120, y: world.y + 170 };
      window.dispatchEvent(new PointerEvent('pointermove', { clientX: head.x, clientY: head.y }));
      await sleep(60);
      await wait(400);
      check('被发现后的反应（缩回去或跳出来吓你）', phase() === 'retreat' || phase() === 'hidden' || brain.state.activity !== 'peek', `phase=${phase()}`);
      await until(() => brain.state.activity !== 'peek', 20000);
      const inside = () => world.petScreenX > world.screenEdgeX(-1) + 30 && world.petScreenX < world.screenEdgeX(1) - 30;
      check('最后走回屏幕里', await until(inside, 20000), `宠物中心 x=${world.petScreenX.toFixed(0)}`);
    }
  }

  /** 把光标移到页面坐标 (x, y)，并让模拟的全局输入轮询送出去 */
  const pointer = async (x: number, y: number) => {
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y }));
    await sleep(20);
  };
  const key = async (k: string) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
    await sleep(20);
  };
  /** 逐帧推进 ms 毫秒，每帧回调一次 */
  const watch = async (ms: number, fn: () => void) => {
    for (let t = 0; t < ms; t += 1000 / 60) {
      tick(1 / 60);
      fn();
    }
    await sleep(0);
  };
  const ground = () => world.supportY;

  if (scenario === 'quiet') {
    brain.settings.quiet = true;
    brain.settings.roam = brain.settings.perch = true;
    brain.settings.idleBeforeRoam = 15;
    brain.needs.energy = 85;
    const resting = () => brain.state.activity === 'idle' || brain.state.activity === 'loaf';
    const mid = world.area.x + world.area.w / 2;
    world.setPetX(mid);
    fake.setHidden(true);

    // 在原来被当成逗猫的范围内移动，跨过整个空闲门槛。
    let calm = true;
    const observe = () => { calm &&= brain.working && resting() && Math.abs(world.petScreenX - mid) < 0.1; };
    for (let i = 0; i < 20; i++) {
      await pointer(mid + (i % 2 ? 100 : 110), ground() - 70);
      await watch(900, observe);
    }
    check('只在猫旁动鼠标，持续原地安静', calm && brain.userIdleSeconds < 1.1);

    const r = renderer as PetRenderer;
    const triggers: string[] = [];
    const trigger = r.trigger.bind(r);
    r.trigger = action => { triggers.push(action); trigger(action); };
    calm = true;
    for (const k of [...'abcdefghijklmnop', 'Enter', ...Array<string>(8).fill('Backspace')]) {
      await key(k);
      await watch(180, observe);
    }
    r.trigger = trigger;
    check('只打字、回车、连按退格，也安静待着', calm && !triggers.some(t => ['nod', 'tap', 'stamp', 'hop'].includes(t)));

    let early = false;
    await watch(13000, () => { early ||= !brain.working || !resting(); });
    check('短暂停顿还会等你', !early);
    check('停手满 15 秒，没有窗口就开始散步', await until(() => brain.state.activity === 'walk', 3500) && brain.userIdleSeconds >= 15);
    await wait(400);
    await pointer(mid + 98, ground() - 70);
    await wait(100);
    const stoppedAt = world.petScreenX;
    await wait(700);
    check('散步中再轻移鼠标，就地坐下', brain.working && resting() && world.petScreenX === stoppedAt);

    fake.setHidden(false);
    world.setPetX(fake.win.x + fake.win.w / 2);
    check('停手后自己选中窗口、准备起跳', await until(() => brain.state.activity === 'prepLeap', 16000));
    await key('a');
    await wait(1200);
    check('还没起跳时敲键，撤销跳窗', brain.working && resting() && !world.onLedge && !world.inFlight);
    check('再次停手会自主起跳', await until(() => world.inFlight, 17500));
    await pointer(20, 20);
    check('半空中动鼠标，先稳稳落到窗口上', await until(() => world.onLedge && resting(), 2600) && brain.working);
    world.perchIsForeground = false;
    const perchedAt = world.petScreenX;
    await wait(8000);
    check('工作时切到其他窗口，仍安坐原处', world.onLedge && world.petScreenX === perchedAt && resting());

    fake.setHidden(true);
    await wait(3500);
    check('落脚窗口消失时仍能安全落地', !world.onLedge && !world.inFlight);
    fake.setHidden(false);
    await key('a');
    await wait(100);
    const requested = brain.perchNow();
    await key('Enter');
    check('工作时主动让它跳窗，仍会跳', requested && await until(() => world.onLedge && resting(), 3500));
  }

  if (scenario === 'nuzzle') {
    const r = renderer as PetRenderer;
    const b = brain as unknown as { go(a: 'idle'): void; duration: number };
    const mid = world.area.x + world.area.w / 2;
    const ready = async (x: number, roam = true) => {
      brain.settings.quiet = true;
      brain.settings.roam = roam;
      await pointer(20, 20);
      await wait(150);
      world.setPetX(x);
      b.go('idle');
      b.duration = 60;
      await wait(9000); // 离开上次光标位置，经过一次冷却
    };
    const invite = async (side: number) => {
      const p = { x: Math.round(world.petScreenX + side * 52), y: Math.round(world.y + r.anchors.head.y + 12) };
      // 从同一高度、脸外侧靠近，绕开已有的「猛甩鼠标会吓一跳」。
      await pointer(p.x + side * 170, p.y);
      await wait(750);
      await pointer(p.x, p.y);
      return p;
    };
    for (const side of [1, -1]) {
      await ready(mid);
      const p = await invite(side);
      const picture = poseContinuity(r);
      const cheeks: number[] = [];
      const samples = new Map<number, number>();
      let crossed = false;
      let touched = false;
      let visits = 0;
      let wasVisiting = false;
      await watch(7400, () => {
        picture.sample();
        const s = brain.state;
        if (s.nuzzle && !wasVisiting) visits++;
        wasVisiting = !!s.nuzzle;
        if (s.activity !== 'nuzzle') return;
        crossed ||= (world.petScreenX - p.x) * side > 60;
        if (!s.purring) return;
        const cheek = r.nuzzle!.cheek;
        const local = world.toLocal(p.x, p.y);
        if (Math.hypot(local.x - cheek.x, local.y - cheek.y) <= 7 && r.hitTest(local.x, local.y) === 'head') {
          if (!cheeks.includes(s.facing)) cheeks.push(s.facing);
          samples.set(s.facing, (samples.get(s.facing) ?? 0) + 1);
          touched ||= s.expression === 'blissful';
        }
      });
      check(`从${side > 0 ? '右' : '左'}侧来，走过光标再转身换脸`, crossed && cheeks.join() === [side, -side].join());
      const { peakChange, peakDetached } = picture.result;
      check('起身、回头和坐下时身体连续，尾巴连着躯干', peakChange < 0.25 && peakDetached < 24,
        `最大轮廓变化 ${(peakChange * 100).toFixed(1)}%，游离像素 ${peakDetached}`);
      check('两次都贴到可戳的脸颊并眯眼呼噜', touched && [side, -side].every(d => (samples.get(d) ?? 0) >= 25), JSON.stringify([...samples]));
      b.duration = 30;
      await watch(9500, () => { if (brain.state.nuzzle) visits++; });
      check('继续停着，冷却过后也不反复讨蹭', visits === 1 && !brain.state.nuzzle);
    }

    await ready(mid);
    await invite(1);
    check('脸边停稳才凑上来', !brain.state.nuzzle && await until(() => brain.state.purring, 2200));
    await pointer(30, 30);
    await wait(200);
    check('鼠标移开，收住、停步、停呼噜', !brain.state.nuzzle && !brain.state.purring && brain.state.moveSpeed === 0);

    await ready(mid);
    const spot = await invite(1);
    const passing = await until(() => world.petScreenX > spot.x && brain.state.moveSpeed > 10, 4400);
    const interrupted = poseContinuity(r);
    interrupted.sample();
    b.go('idle'); // 同一次模拟时钟内取消，逐帧检查回坐。真实鼠标移开已在上面覆盖。
    await watch(1000, interrupted.sample);
    check('迈步中断也顺着当前姿势坐回去', passing && !brain.state.nuzzle &&
      interrupted.result.peakChange < 0.25 && interrupted.result.peakDetached < 24,
      JSON.stringify(interrupted.result));

    await ready(mid);
    await invite(-1);
    const during = await until(() => brain.state.purring, 2200);
    brain.poke('head');
    await wait(500);
    check('戳穿时嘴硬', during && !brain.state.nuzzle && document.querySelector('.bubble-text')?.textContent === '怎么又是你？');

    for (const [x, roam] of [[world.area.x + world.area.w - 66, true], [mid, false]] as const) {
      await ready(x, roam);
      await invite(1);
      let rubbed = false;
      let maxMove = 0;
      await watch(4000, () => { rubbed ||= brain.state.purring; maxMove = Math.max(maxMove, Math.abs(world.petScreenX - x)); });
      check(roam ? '靠近屏幕边缘，只蹭一次' : '关闭散步，原地蹭脸', rubbed && !brain.state.nuzzle && maxMove < 1);
    }
  }

  if (scenario === 'laser') {
    brain.settings.quiet = true;
    // 为向右的两次指针移动留出跑道，避免在普通宽度窗口中撞到屏幕边缘。
    world.setPetX(world.area.x + Math.max(60, (world.area.w - 850) / 2));
    await wait(300);
    brain.setLaser(true);
    check('打开激光笔：进入追逐、特效层接管鼠标', brain.state.activity === 'chase' && brain.overlayMode === 'laser');

    const x0 = world.petScreenX;
    await pointer(x0 + 500, ground() - 20);
    let maxSpeed = 0;
    const sprint = sprintProbe(renderer);
    await watch(1500, () => {
      maxSpeed = Math.max(maxSpeed, Math.abs(brain.state.moveSpeed));
      sprint.sample();
    });
    sprint.verify(check);
    check('红点在右边：加速冲过去', world.petScreenX - x0 > 250 && maxSpeed > 350, `最高速度 ${maxSpeed.toFixed(0)}px/s，跑了 ${(world.petScreenX - x0).toFixed(0)}px`);

    await pointer(world.petScreenX + 300, ground() - 20);
    await watch(300, () => {});
    await pointer(world.petScreenX - 450, ground() - 20);
    let skidded = false;
    await watch(1200, () => (skidded ||= brain.state.skid > 0));
    check('红点突然反向：急刹滑铲', skidded);

    // 红点绕着猫转圈
    let spun = false;
    for (let i = 0; i < 40; i++) {
      const a = i * 0.45;
      await pointer(world.petScreenX + Math.cos(a) * 100, ground() - 60 + Math.sin(a) * 60);
      await watch(40, () => (spun ||= brain.state.spin));
    }
    check('红点绕着它转：原地转圈', spun);

    // 红点停在地上不动
    await pointer(world.petScreenX + 110, ground() - 15);
    const acts = new Set<string>();
    await watch(3000, () => acts.add(brain.state.activity));
    check('红点停在地上：压低身子扑上去', acts.has('hunt') && acts.has('pounce'), [...acts].join(' → '));

    (brain as unknown as { laser: { t: number } }).laser.t = 89.5;
    await watch(1500, () => {});
    check('玩够了：累趴下，激光笔自动关闭', !brain.laserOn && brain.overlayMode === 'off' && brain.state.activity === 'loaf');
  }

  if (scenario === 'treat') {
    brain.settings.quiet = true;
    const fishOf = () => (brain as unknown as { fish: { phase: string } | null }).fish;
    world.setPetX(world.area.x + world.area.w / 2);
    await wait(300);

    // 1) 在猫斜上方松手：跑过去凌空接住
    await pointer(world.petScreenX + 14, ground() - 380);
    await wait(200);
    brain.feed();
    check('鱼挂在光标上', fishOf()?.phase === 'held' && brain.overlayMode === 'passive');
    const phases1 = new Set<string>();
    let hopped = false;
    await watch(4000, () => {
      phases1.add(fishOf()?.phase ?? '没了');
      hopped ||= brain.state.airborne > 10;
    });
    check('光标停住 → 鱼落下 → 凌空接住', phases1.has('flying') && !phases1.has('landed') && hopped, `鱼的状态：${[...phases1].join(' → ')}`);
    check('接住后开始吃', brain.state.activity === 'eat' || brain.state.activity === 'idle');
    await wait(5000);

    // 2) 在很远的地方低处松手：来不及，掉地上，若无其事走过去吃
    world.setPetX(world.area.x + world.area.w - 150);
    await wait(300);
    await pointer(world.area.x + 200, ground() - 90);
    await wait(200);
    brain.feed();
    const phases2 = new Set<string>();
    let ate = false;
    const trace: string[] = [];
    let frame = 0;
    await watch(20000, () => {
      phases2.add(fishOf()?.phase ?? '没了');
      ate ||= brain.state.activity === 'eat';
      const f = (brain as unknown as { fish: { x: number } | null }).fish;
      if (frame++ % 120 === 0) trace.push(`${world.petScreenX.toFixed(0)}/${f ? f.x.toFixed(0) : '-'}`);
    });
    check('太远没接住 → 掉在地上 → 走过去吃', phases2.has('landed') && ate, `鱼的状态：${[...phases2].join(' → ')}；猫x/鱼x：${trace.slice(0, 6).join(' ')}`);
  }

  if (scenario === 'typing') {
    brain.settings.quiet = false; // 关闭工作安静时才使用完整的打字陪伴动作。
    const r = renderer as unknown as { stampT: number; swatT: number };
    const b = brain as unknown as { concernShown: boolean; fx: { fireflies: unknown[]; spawnFirefly(x: number, y: number): void } };
    // 正常速度打字 8 秒（每秒约 3.3 下）
    let maxFlies = 0;
    let swatted = false;
    for (let i = 0; i < 26; i++) {
      await key('a');
      await watch(300, () => {
        maxFlies = Math.max(maxFlies, b.fx.fireflies.length);
        swatted ||= r.swatT >= 0;
      });
    }
    check('正常打字：进入陪伴状态', brain.state.activity === 'typing');
    check('打得顺手：飘出按键萤火虫', maxFlies > 0, `最多同时 ${maxFlies} 只`);
    // 自然生成已在上一步验证。把一只放进爪子的范围，单独验证拍击动作。
    b.fx.spawnFirefly(150 + brain.state.facing * 14, 284 - 70);
    await watch(300, () => (swatted ||= r.swatT >= 0));
    check('伸爪拍够得到的萤火虫', swatted);

    await key('Enter');
    let stamped = false;
    await watch(300, () => (stamped ||= r.stampT >= 0));
    check('回车：抬爪盖章', stamped);

    for (let i = 0; i < 7; i++) {
      await key('Backspace');
      await watch(60, () => {});
    }
    check('狂按退格：双爪捂脸', brain.state.activity === 'facepaw');
    await watch(2500, () => {});

    // 先连续打 20 下，再停下来想事情
    for (let i = 0; i < 20; i++) {
      await key('a');
      await watch(250, () => {});
    }
    await watch(6000, () => {});
    check('打着打着停下来：抬头歪头看你', b.concernShown);
    let dozed = 0;
    await watch(8000, () => (dozed = Math.max(dozed, brain.state.doze)));
    check('停很久：坐着打瞌睡', dozed > 0.5, `瞌睡程度 ${dozed.toFixed(2)}`);
    await key('a');
    await watch(100, () => {});
    check('一敲键盘：惊醒', brain.state.doze === 0 && brain.state.expression === 'surprised');
  }

  if (scenario === 'screens') {
    brain.settings.quiet = false; // 这个场景测的是跨屏，不测"工作时安静"
    check('检测到两块屏幕', world.monitors.length === 2, JSON.stringify(world.monitors.map((m) => m.y + m.h)));
    // 放到左屏（较低的那块），让它往右屏溜达
    world.mon = 0;
    world.surface = { kind: 'ground', mon: 0 };
    world.setPetX(world.monitors[0].x + world.monitors[0].w - 200);
    await wait(100);
    const b = brain as unknown as { presetWalk: number | null; go(a: string): void };
    b.presetWalk = world.monitors[1].x + 300;
    b.go('walk');
    check('走到屏幕交界处，起跳', await until(() => brain.state.activity === 'prepLeap' || brain.state.activity === 'leap', 15000));
    check('跳到右屏（更高的任务栏）', await until(() => world.mon === 1 && world.onGround, 6000), `脚底 y=${world.petScreenY.toFixed(0)} 右屏底 ${world.monitors[1].y + world.monitors[1].h}`);
    // 再往回走：右屏更高，左屏更低 → 直接走下去
    b.presetWalk = world.monitors[0].x + world.monitors[0].w - 250;
    b.go('walk');
    check('从高屏走回低屏（直接掉下去）', await until(() => world.mon === 0 && world.onGround, 15000), `脚底 y=${world.petScreenY.toFixed(0)}`);
  }

  console.log(`SELFTEST [${scenario}]:\n` + log.join('\n'));
  const failed = log.filter((l) => l.startsWith('✗'));
  console.log(errors.length || failed.length ? `SELFTEST FAIL: ${failed.length} 项未通过 ${errors.join('\n')}` : 'SELFTEST OK');
}
void run();
