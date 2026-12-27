/**
 * 开发用自检：自动走一遍主要行为，任何异常都会打印出来。
 * 浏览器打开 http://127.0.0.1:1420/selftest.html ，看控制台输出。
 *   ?scenario=audio   真实录音、并发触发、静音恢复与呼噜强弱
 *   ?scenario=basic   戳、生气、喂食、睡觉、拎起扔出（默认）
 *   ?scenario=tricks  八段小表演、戳泡泡、点灵魂、重抽签条、拖动打断、花色与接触点检查
 *   ?scenario=nest  猫窝：进窝、睡稳、翻身、换窝、叫醒、打断、走位和窗沿
 *   ?scenario=ledge-tricks  引体向上、晾猫、走钢丝：找位置、扣住窗沿、拖窗口互动、摔下和打断
 *   ?scenario=agent   AI 多会话、授权、修复统计、长任务与钓鱼
 *   ?scenario=walk    起步、途中停稳、恢复、坐回，检查左右落脚与收腿轮廓
 *   ?scenario=walk-stretch  散步中伸懒腰：前爪伸展、脚底接触、收爪接步
 *   ?scenario=nuzzle  停留触发、左右颊接触、转身、移开、戳破、边缘与原地模式
 *   ?scenario=perch   跳上窗口 → 跟随移动 → 被甩下来 → 窗口最小化掉下来
 *   ?scenario=ledge-thrill  窗沿惊魂：冲浪配平 → 急停挂边急救 → 连救3次淡定信任彩蛋 → 滑落空中翻正 → 窗口蹦床上抛翻正
 *   ?scenario=close-threat  跳到窗口右上角举爪威胁关闭键，鼠标靠近后收爪舔毛
 *   ?scenario=cupPush  窗沿出现水杯、三次推杯、坠落碎裂和探头收尾
 *   ?scenario=cup-resize / garden-clipped / fishing-resize  道具够不到时收爪、收竿，跳过屏外花株
 *   ?scenario=cardboardBox  纸箱掉落、嗅闻、跃入暗算、连拍三次与装死收尾
 *   ?scenario=fishing  窗沿钓鱼：走到窗口角坐下、双爪捧竿、三种结局、点浮漂捉弄、逐帧不脱节、被打断时收竿或淡出
 *   ?scenario=handover  摸鱼换班：切猫时按性格触发拍尾抢班 / 小鱼干贿赂 / 击掌交接并就地热切换（含窗沿换班）
 *   ?scenario=peek    走到屏幕边缘 → 躲起来 → 探头 → 光标靠近后的反应
 *   ?scenario=screens&screens=2   从低的屏幕跳到高的屏幕
 *   ?scenario=chase-screens&screens=2 / chase-edges   跨屏追逐、屏边和窗沿的目标
 *   ?scenario=follow   桌面跟随、纵向步态、停步、跨屏、拖放和画风切换
 *   ?scenario=quiet   工作时保持安静：键鼠活动、停手散步或跳窗，以及恢复操作时安全收住
 *   ?scenario=work-company / work-edges   长时间打字的散步频率，以及切窗、鼠标和开关的边界
 *   ?scenario=laser   激光笔：冲刺、急刹、转圈、扑、玩累了自动结束
 *   ?scenario=treat   扔小鱼干：近处凌空接住 / 远处掉地上走过去吃
 *   ?scenario=yarn    毛线球：挂着跳起来拍、落地滚出线、追着拍，缠成一团 / 抱球趴下两种收尾
 *   ?scenario=yarn-edges  左右屏边的毛线球：停在墙边、撞墙滚回，以及猫把球拨回空处
 *   ?scenario=blanket 盖小毛毯：伸手不吵醒、拉一半滑回去、从身下拉到下巴盖好、呼噜、按键醒来收走
 *   ?scenario=legLick 举腿舔毛：举腿舔、自己放下；光标凑近僵住盯人、一直看着就嘴硬放下；光标走开继续舔
 *   ?scenario=belly-trap 肚皮陷阱：翻肚皮诱惑 → 挠肚皮抱光标替身兔子蹬 → 舔毛装无辜 → 反钓鱼执法（睁眼偷瞄/蹭近/摸头识破）
 *   ?scenario=heist   偷光标（隐藏）：潜行张望、叼走假光标拖去角落、一晃鼠标就吐出来舔毛；太高不偷；得手前被发现就作罢；没人管就放下
 *   ?scenario=heist-edges / roam-edges   缩窗或移窗打断偷光标，散步中途失去目标与可见窗沿
 *   ?scenario=garden  窗沿小花圃：种花演出、混搭花园、开花、静止不重画、光标拂花、拖窗摇摆、摘花别耳边、浇水、陪学开花、存档、蝴蝶、蒲公英
 *   ?scenario=seasons 四季窗沿：换季规则、积雪与脚印、扫雪甩雪、雪猫、秋风落叶、雷阵雨、山雀蜻蜓萤火虫、节日（自检默认固定在春天，其余场景可加 &season=winter 看别的季节）
 *   ?scenario=typing  打字陪伴：萤火虫、回车盖章、退格捂脸、停顿歪头、打瞌睡、惊醒
 *   &end=perch / &end=peek  结束时停在某个状态，方便截图
 */
import type { Brain } from './core/brain';
import { AgentWatch, type AgentEvent } from './core/agent';
import { sprintProbe } from './selftest/sprint';
import { checkChaseEdges } from './selftest/chase-edges';
import { checkMouseFollow } from './selftest/mouse-follow';
import { checkAudio } from './selftest/audio';
import { checkWalking } from './selftest/walking';
import { checkMotion } from './selftest/motion';
import { checkTricks } from './selftest/tricks';
import { checkLedgeTricks } from './selftest/ledge-tricks';
import { checkNest } from './selftest/nest';
import { checkDeskPlay } from './selftest/desk-play';
import { checkSeasons } from './selftest/seasons';
import { checkWalkStretch } from './selftest/walk-stretch';
import { poseContinuity } from './selftest/pose-continuity';
import { checkWorkCompany } from './selftest/work-company';
import { projectOverlay } from './platform/overlay';
import { lerp, withSeed } from './core/math';
import { GROUND_Y, PET_X } from './core/stage';
import type { World } from './core/world';
import type { PetDefinition, PetRenderer } from './pets/types';
import type { WinInfo } from './platform';

const errors: string[] = [];
window.addEventListener('error', (e) => errors.push(String(e.message)));
window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const params = new URLSearchParams(location.search);
const scenario = params.get('scenario') ?? 'basic';

interface Pet {
  pet: PetDefinition;
  brain: Brain;
  world: World;
  renderer: unknown;
  tick: (dt: number) => void;
  pace: () => number;
  switchPet: (id: string, style?: 'tailPoke' | 'fishBribe' | 'highFive') => void;
  isHandover: () => boolean;
}
interface FakeDesktop {
  win: WinInfo & { hidden: boolean };
  move(x: number, y: number): void;
  setHidden(h: boolean): void;
}

async function run() {
  while (!('__pet' in window)) await sleep(50);
  await sleep(100);
  const api = (window as unknown as { __pet: Pet }).__pet;
  const { pet, brain, world, tick, renderer } = api;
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
    `${brain.state.activity}/${brain.state.expression} · ${world.onLedge ? '在窗口上' : world.inFlight ? '空中' : world.surface.kind === 'desktop' ? '跟随' : `地面(屏${world.mon})`}`;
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

  if (scenario === 'cup-resize' || scenario === 'garden-clipped' || scenario === 'fishing-resize' || scenario === 'close-threat-seam') {
    brain.settings.quiet = false;
    brain.settings.roam = brain.settings.perch = true;
    Object.assign(brain, { nextCupPrank: 1e9, nextFishing: 1e9, nextHeistAt: 1e9, nextYarnAt: 1e9, nextGardenAt: 1e9 });
    const clipped = scenario === 'garden-clipped';
    fake.win.w = clipped ? 730 : 420;
    fake.move(clipped ? -250 : 230, 304);
    world.setPetX(clipped ? 180 : 420);
    await wait(300);
    brain.perchNow();
    check('在可见窗沿落脚', await until(() => world.onLedge && brain.state.activity === 'idle', 6000));

    if (scenario === 'close-threat-seam') {
      world.monitors = [{ x: 0, y: 0, w: 640, h: 800 }, { x: 640, y: 0, w: 640, h: 690 }];
      world.mon = 0;
      world.setPetX(598);
      fake.win.w = 800;
      fake.move(fake.win.x, fake.win.y);
      brain.threatCloseNow();
      let gap = 0;
      for (let i = 0; i < 360; i++) {
        tick(1 / 60);
        if (brain.state.activity === 'threatClose') gap = Math.max(gap, Math.abs(world.petScreenX - fake.win.closeButton!.x));
      }
      check('关闭键在另一块屏时只在爪子能碰到的位置举爪', gap < 100, `举爪距离 ${gap.toFixed(0)}px`);
    }
    if (scenario === 'cup-resize') {
      world.setPetX(420);
      check('第一爪刚伸出', brain.cupPushNow() && await until(() => brain.state.ledgePrank?.phase === 'push1', 8000));
      fake.win.w += 180;
      fake.move(fake.win.x, fake.win.y);
      tick(1 / 60);
      const cup = brain.overlayState.cup;
      const gap = cup ? Math.abs(cup.x - world.petScreenX) : 0;
      check('杯子挪远时先收爪', brain.state.ledgePrank?.phase === 'walk' && !brain.state.ledgePrank.tip, `杯距 ${gap.toFixed(0)}px`);
      check('走回杯边再推落', await until(() => brain.overlayState.cup?.phase === 'fall', 10000));
      check('能结束这次推杯', await until(() => !brain.overlayState.cup && brain.state.activity === 'idle', 12000));
    }
    if (scenario === 'garden-clipped') {
      const hiddenFlower = { id: 1, species: 'sakura' as const, u: 0.12, growth: 3 };
      brain.restoreGarden({ plants: [hiddenFlower], layout: 'clumps' });
      const result = brain.gardenNow('pick');
      await until(() => brain.state.activity !== 'garden', 12000);
      check('屏外盛开的花保留在原株上', result === 'cramped' && brain.gardenSave.plants[0].growth >= 2.85, result);
      const visibleFlower = { id: 2, species: 'lily' as const, u: 0.85, growth: 3 };
      brain.restoreGarden({ plants: [hiddenFlower, visibleFlower], layout: 'clumps' });
      check('可见窗沿上的花照常摘到', brain.gardenNow('pick') === 'ok' &&
        await until(() => brain.state.earFlower === 'lily', 12000) && brain.gardenSave.plants[0].growth >= 2.85);
      await until(() => brain.state.activity === 'idle', 3000);
      const cloudX = () => brain.overlayState.garden?.cloud?.x;
      check('在可见花株旁唤出雨云', brain.gardenNow('water') === 'ok' && await until(() => cloudX() !== undefined, 10000));
      const before = cloudX();
      fake.move(fake.win.x + 18, fake.win.y);
      tick(1 / 60);
      check('拖动花窗时云与花一起走', before !== undefined && Math.abs((cloudX() ?? -1e4) - before - 18) < 2);
    }
    if (scenario === 'fishing-resize') {
      world.setPetX(566);
      const before = brain.companionSnapshot.treasureCounts.glowStar;
      check('走到右角放下浮漂', brain.fishingNow('glowStar') && await until(() => brain.state.fishing?.phase === 'wait', 6000));
      fake.win.w += 180;
      fake.move(fake.win.x, fake.win.y);
      check('窗口变宽，收竿离开', await until(() => brain.state.activity === 'idle', 3000));
      check('中途收竿没有打捞到宝物', brain.companionSnapshot.treasureCounts.glowStar === before);
    }
  }

  if (scenario === 'walk') checkWalking(brain, world, renderer, tick, check, api.pace);
  if (scenario === 'walk-stretch') checkWalkStretch(brain, world, renderer, tick, check);
  if (scenario === 'tricks') withSeed(129, () => checkTricks(brain, renderer as PetRenderer, tick, check));
  if (scenario === 'nest') withSeed(77, () => checkNest(brain, world, renderer as PetRenderer, tick, fake, api.pace, check));
  if (scenario === 'ledge-tricks') withSeed(57, () => checkLedgeTricks(brain, world, renderer as PetRenderer, tick, fake, check));
  if (scenario === 'seasons') withSeed(Number(params.get('seed')) || 1224, () => checkSeasons(brain, world, tick, fake, check));
  if (scenario === 'desk-play') withSeed(482, () => checkDeskPlay(check));

  if (scenario === 'basic') {
    withSeed(1212, () => checkMotion(brain.state, check));
    await wait(1000); // 打招呼
    const canvas = document.getElementById('pet-canvas') as HTMLCanvasElement;
    const hasPet = () => canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      .data.some((value, i) => i % 4 === 3 && value > 100);
    const painted = hasPet();
    window.dispatchEvent(new Event('resize'));
    check('两次出帧之间收到窗口尺寸通知仍保留猫咪', painted && hasPet());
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

  if (scenario === 'ledge-thrill') {
    brain.settings.quiet = false;
    brain.settings.roam = brain.settings.perch = true;
    const suppressRandomPranks = () => Object.assign(brain, { nextCupPrank: 1e9, nextFishing: 1e9, nextHeistAt: 1e9, nextYarnAt: 1e9, nextGardenAt: 1e9 });
    suppressRandomPranks();
    fake.setHidden(false);
    fake.win.w = 560;
    fake.move(260, 420);
    world.setPetX(fake.win.x + fake.win.w + 120);
    await wait(250);
    brain.perchNow();
    check('跳上窗沿准备惊魂测试', await until(() => world.onLedge && brain.state.activity === 'idle', 8000));
    suppressRandomPranks();

    // 1. 慢速拖动不打滑
    const slowOffset = world.petScreenX - fake.win.x;
    for (let i = 0; i < 16; i++) {
      fake.move(fake.win.x + 4, fake.win.y);
      await wait(33);
    }
    const slowDrift = Math.abs(world.petScreenX - fake.win.x - slowOffset);
    check('慢速拖窗保持稳站不打滑', world.onLedge && slowDrift < 2 && world.ledgeSurf === null, `偏移 ${slowDrift.toFixed(1)}px`);

    // 2. 快速拖窗触发冲浪配平
    let surfSeen = false;
    let peakLean = 0;
    for (let i = 0; i < 10; i++) {
      fake.move(fake.win.x + 26, fake.win.y);
      await wait(33);
      if (brain.state.ledgeSurf) {
        surfSeen = true;
        peakLean = Math.max(peakLean, Math.abs(brain.state.ledgeSurf.lean));
      }
    }
    check('快速拖窗触发冲浪配平', surfSeen && peakLean > 0.15, `peakLean=${peakLean.toFixed(2)}`);
    await wait(500);

    // Helper: 从右边缘附近急停甩出挂边
    const triggerRightHang = async () => {
      suppressRandomPranks();
      fake.move(260, 420);
      await wait(120);
      world.setPetX(fake.win.x + fake.win.w - 38);
      for (let i = 0; i < 7; i++) {
        fake.move(fake.win.x + 28, fake.win.y);
        await wait(33);
      }
      await wait(180);
    };

    // 3. 急停挂边 + 拖回救猫
    await triggerRightHang();
    check('急停滑出窗角进入挂边急救', brain.state.activity === 'ledgeHang' && !!world.ledgeHang && !world.ledgeHang.calm);
    for (let i = 0; i < 5; i++) {
      fake.move(fake.win.x + 14, fake.win.y);
      await wait(33);
    }
    check('把窗口拖回接住后安全爬上窗沿', await until(() => world.onLedge && brain.state.activity === 'idle', 2500));

    // 4. 再救两次，第 4 次挂边触发"淡定信任"彩蛋
    await triggerRightHang();
    await wait(80);
    for (let i = 0; i < 5; i++) { fake.move(fake.win.x + 14, fake.win.y); await wait(33); }
    await until(() => world.onLedge && brain.state.activity === 'idle', 2500);

    await triggerRightHang();
    await wait(80);
    for (let i = 0; i < 5; i++) { fake.move(fake.win.x + 14, fake.win.y); await wait(33); }
    await until(() => world.onLedge && brain.state.activity === 'idle', 2500);

    await triggerRightHang();
    check('连续救起 3 次后再次挂边触发淡定信任彩蛋',
      brain.state.activity === 'ledgeHang' && world.ledgeHang?.calm === true && brain.state.expression === 'smug',
      `calm=${world.ledgeHang?.calm}, expr=${brain.state.expression}`);

    // 5. 这次不救，等超时滑落后触发空中翻正并稳稳落地
    let sawAirRighting = false;
    const fellFromHang = await until(() => {
      if (world.airRighting) sawAirRighting = true;
      return brain.state.activity === 'falling';
    }, 4000);
    const landedClean = await until(() => {
      if (world.airRighting) sawAirRighting = true;
      return world.onGround && !world.onLedge && brain.state.activity !== 'falling';
    }, 4000);
    check('不救超时滑落并触发空中翻正安全落地',
      fellFromHang && sawAirRighting && landedClean && brain.state.activity !== 'startled',
      `activity=${brain.state.activity}`);

    // 6. 窗口蹦床纵向上抛 → 空中翻正分段（invert / twist / brace）→ 稳稳落地
    (brain as unknown as { perchCooldown: number }).perchCooldown = 0;
    suppressRandomPranks();
    fake.move(260, 560);
    await wait(200);
    brain.perchNow();
    check('重新跳上窗沿准备上抛测试', await until(() => world.onLedge && brain.state.activity === 'idle', 8000));
    suppressRandomPranks();
    // 按固定模拟帧移动，避免等待浏览器任务时额外的动画帧稀释上抛速度。
    for (let i = 0; i < 4 && world.onLedge; i++) {
      fake.move(fake.win.x, fake.win.y - 60);
      tick(1 / 60);
      tick(1 / 60);
    }
    const launched = brain.state.activity === 'falling' && world.inFlight;
    // 固定的侧移距离仍可能接住有横向速度的猫。暂时隐藏窗口，逐帧检查完整落地过程。
    fake.setHidden(true);
    const phases = new Set<string>();
    for (let frame = 0; frame < 4 * 60; frame++) {
      if (world.airRighting) phases.add(world.airRighting.phase);
      if (world.onGround && brain.state.activity !== 'falling') break;
      tick(1 / 60);
    }
    const landedLaunch = world.onGround && !world.onLedge && brain.state.activity !== 'falling';
    fake.setHidden(false);
    check('窗口上抛触发空中翻正分段并四爪落地',
      launched && phases.has('invert') && phases.has('twist') && phases.has('brace') && landedLaunch && brain.state.activity !== 'startled',
      `phases=[${[...phases].join(',')}], activity=${brain.state.activity}`);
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
    // Web 平台将输入合并到下一帧，负载较高时 20ms 并不保证已经收到新坐标。
    await new Promise(requestAnimationFrame);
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

  if (scenario === 'chase-edges') await checkChaseEdges(brain, world, tick, pointer, fake, check);
  if (scenario === 'follow') await checkMouseFollow(brain, world, renderer, tick, pointer, fake, check);

  if (scenario === 'close-threat') {
    brain.settings.quiet = false;
    fake.move(fake.win.x, fake.win.y);
    const control = document.querySelector<HTMLButtonElement>('.fake-controls button:last-child')!;
    const button = () => {
      const r = control.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    };
    // 读真实绘制的爪尖，避免只校验猫的站位，却放过爪子还在胸前的帧。
    const gap = () => {
      const canvas = document.querySelector<HTMLCanvasElement>('#pet-canvas')!;
      const { x, y } = button(), rect = canvas.getBoundingClientRect();
      const k = canvas.width / rect.width;
      const height = Math.round(84 * k);
      const pixels = canvas.getContext('2d')!.getImageData(Math.round((x - rect.x) * k) - 1,
        Math.round((y - rect.y) * k) - height, 3, height).data;
      for (let row = height - 1; row >= 0; row--) {
        for (let col = 0; col < 3; col++) {
          if (pixels[(row * 3 + col) * 4 + 3] > 160) return (height - row) / k;
        }
      }
      return Infinity;
    };
    let events = 0;
    for (const name of ['pointerdown', 'click']) control.addEventListener(name, () => events++);
    world.setPetX(button().x - 220);
    brain.settings.roam = false;
    check('原地模式时留在脚下', !brain.threatCloseNow());
    brain.settings.roam = brain.settings.perch = true;
    check('开始靠近前台窗沿', brain.threatCloseNow());
    check('落地后沿窗顶走最后几步', await until(() => world.onLedge && brain.state.activity === 'walk', 8000));
    const pose = () => brain.state.activity === 'threatClose';
    const raised = await until(() => pose() && brain.state.activityTime >= 1, 12000);
    const raisedGap = gap();
    check('先举高爪子停一拍', raised && Number.isFinite(raisedGap) && raisedGap > 28, '实际轮廓间隙 ' + raisedGap.toFixed(1) + 'px');
    await until(() => pose() && brain.state.activityTime >= 2, 2000);
    const clearance = gap();
    check('半眯眼看人时，爪尖仍悬在 × 的正上方', brain.state.expression === 'smug' &&
      !!brain.state.lookAt && brain.state.lookAt.y < 230 && clearance >= 6 && clearance <= 13,
      '实际轮廓间隙 ' + clearance.toFixed(1) + 'px');
    fake.move(fake.win.x + 12, fake.win.y - 6);
    await wait(200);
    check('平移窗口时爪尖一起移动', pose() && gap() >= 6 && gap() <= 13);
    fake.win.w += 42;
    fake.move(fake.win.x, fake.win.y);
    await wait(100);
    check('改宽窗口先收爪再走过去', brain.state.activity === 'walk');
    await until(() => pose() && brain.state.activityTime > 2, 7000);
    check('在新窗角重新对齐', pose() && gap() >= 6 && gap() <= 13);
    const { x, y } = button();
    await pointer(x, y);
    await wait(150);
    check('鼠标靠近后立即收爪舔毛', brain.state.activity === 'groom' && gap() > 26);
    check('原按钮保持可点击，恶作剧产生零次点击', !fake.win.hidden && events === 0 && document.elementFromPoint(x, y) === control);
    await pointer(25, 45);
    await wait(1100);
    if (brain.threatCloseNow()) {
      await wait(150);
      await pointer(world.petScreenX, world.supportY - 80);
      await wait(150);
      check('鼠标移到猫身上也立即收爪舔毛', brain.state.activity === 'groom');
      await pointer(25, 45);
      await wait(1100);
    } else check('悬停猫身测试能够起步', false);
    if (brain.threatCloseNow()) {
      fake.setHidden(true);
      await wait(160);
      check('窗口消失时退出举爪', !pose() && !world.onLedge && !brain.state.closeThreatTip);
    } else check('窗口消失测试能够起步', false);
  }

  if (scenario === 'cupPush') {
    brain.settings.quiet = false;
    brain.settings.roam = brain.settings.perch = true;
    Object.assign(brain as unknown as Record<string, number>, { nextGardenAt: 1e9 });
    fake.setHidden(false);
    fake.move(fake.win.x, fake.win.y);
    world.setPetX(fake.win.x + fake.win.w + 150);
    await wait(300);
    brain.perchNow();
    check('先站上当前窗口窗沿', await until(() => world.onLedge && brain.state.activity === 'idle', 8000));

    const cupPhase = () => brain.overlayState.cup?.phase ?? 'none';
    const prankPhase = () => brain.state.ledgePrank?.phase ?? 'none';
    const privateCupPhase = () => (brain as unknown as { cup: { phase: string } | null }).cup?.phase ?? 'none';
    check('手动触发推水杯', brain.cupPushNow());
    check('杯子先从窗沿旁出现', cupPhase() === 'appear');
    const projected = projectOverlay(brain.overlayState, 0.65);
    check('水杯尺寸随缩放投影一致', projected.cup?.size === 0.65);
    check('猫走到杯子旁', await until(() => prankPhase() === 'stare', 6000));
    check('盯光标时面无表情', brain.state.expression === 'smug');
    check('第一次推后停顿', await until(() => privateCupPhase() === 'pause', 4000));
    check('停顿期间继续盯着你', brain.state.expression === 'smug');
    check('最后一爪前保持推杯姿态', await until(() => privateCupPhase() === 'push3', 3000));
    check('杯子离开窗沿坠落', await until(() => cupPhase() === 'fall', 3000));
    check('猫趴在窗沿探头', await until(() => prankPhase() === 'peek' && (brain.state.ledgePrank?.peek ?? 0) > 0.5 && brain.state.expression === 'curious', 2500));
    check('落到任务栏碎裂', await until(() => cupPhase() === 'shatter', 4000));
    check('碎裂后恢复安静陪伴且清空特效层', await until(() => brain.state.activity === 'idle' && !brain.state.ledgePrank && !brain.overlayState.cup && brain.overlayMode === 'off', 5000));

    // 从任务栏直接一键触发"推水杯"，应自动跳上前景窗口并开始推杯
    world.setPetX(fake.win.x + fake.win.w + 150);
    fake.move(fake.win.x + 1, fake.win.y);
    fake.move(fake.win.x, fake.win.y);
    check('落回任务栏准备一键推杯', await until(() => !world.onLedge && world.onGround && brain.state.activity === 'idle', 4000));
    check('从任务栏一键触发推水杯', brain.cupPushNow());
    check('自动跳上窗沿后出现水杯', await until(() => world.onLedge && brain.state.activity === 'cupPush' && cupPhase() === 'appear', 5000));
    check('一键推杯完整收尾', await until(() => brain.state.activity === 'idle' && !brain.overlayState.cup && brain.overlayMode === 'off', 12000));
  }

  if (scenario === 'agent') {
    const watch = new AgentWatch();
    const send = (t: number, e: string, args: Partial<AgentEvent> = {}) =>
      watch.handle({ t, e, c: 'codex', s: 'one', ...args });
    send(0, 'UserPromptSubmit');
    send(500, 'PermissionRequest', { tool: 'Bash', id: 'A' });
    send(600, 'PostToolUse', { tool: 'Bash', id: 'B' });
    check('同名并行命令不能清掉授权提醒', watch.waiting);
    check('没有新通知时不催促', !watch.tick(61000).length);
    send(62000, 'Notification', { n: 'permission_prompt' });
    check('再次确认等待才升级', watch.tick(62010).some(r => r.kind === 'waiting' && r.level === 2));
    send(63000, 'PostToolUse', { tool: 'Bash', id: 'A', x: 'test', ok: false });
    check('对应工具完成后解除提醒', !watch.waiting);
    send(65000, 'PostToolUse', { id: 'C', x: 'test', ok: true });
    send(66000, 'PostToolUse', { id: 'D', x: 'test', ok: true });
    for (let i = 0; i < 2; i++) send(67000, 'PostToolUse', { id: 'E', x: 'commit', ok: true });
    send(72000, 'Stop');
    const stats = watch.drainStats();
    check('连续通过只修复一次，重复回调只盖章一次', stats?.fixes === 1 && stats.commits === 1 && stats.toolCalls === 5);
    check('小票分开计算确认等待和工作时间', stats?.tasks === 1 && stats.waitSeconds === 62 && stats.workSeconds === 11);
    check('结束后的迟到事件不重启任务', !send(73000, 'PreToolUse', { k: 'edit' }).length && !watch.busy);
    send(80000, 'UserPromptSubmit');
    send(81000, 'UserPromptSubmit', { s: 'two' });
    check('多个长任务只下一竿', watch.tick(270000).filter(r => r.kind === 'longTask').length === 1);
    check('取消另一会话不影响钓鱼', !send(271000, 'SessionEnd', { s: 'two' }).length);
    check('新一轮开始时取消旧任务的鱼竿', send(272000, 'UserPromptSubmit').some(r => r.kind === 'cancelFishing'));
    Object.assign(brain.settings, { quiet: false, roam: false, perch: true, sound: false });
    fake.setHidden(false);
    fake.win.w = 420;
    fake.move(230, 304);
    world.setPetX(440);
    await wait(300);
    brain.agentReact({ kind: 'longTask', client: 'codex' });
    brain.agentReact({ kind: 'cancelFishing', client: 'codex' });
    check('起跳后取消任务，落地不再钓鱼', await until(() => world.onLedge && brain.state.activity === 'idle', 8000));
    brain.agentReact({ kind: 'longTask', client: 'codex' });
    check('新任务下竿', await until(() => brain.state.fishing?.phase === 'wait', 6500));
    await wait(18000);
    check('任务未结束时保持等待', brain.state.fishing?.phase === 'wait');
    brain.agentReact({ kind: 'done', client: 'codex', seconds: 220, failed: true, fishing: true });
    check('失败后钓起 bug', await until(() => brain.state.fishing?.phase === 'bite' && brain.state.fishing.prize === 'bug', 2500));
  }

  if (scenario === 'fishing') {
    type Rig = {
      fishing: { phase: string } | null; fishingFade: number;
      rodTip: DOMPoint | null; lineEnd: { x: number; y: number } | null; prizeAt: { x: number; y: number } | null;
      profile: number;
      anchors: { mouth: { x: number; y: number } };
      pawL: { x: { value: number }; y: { value: number } };
      pawR: { x: { value: number }; y: { value: number } };
      g: { tailPts: { x: number; y: number }[] };
    };
    const rig = renderer as unknown as Rig;
    const fx = (brain as unknown as { fx: { props: { x: number; y: number; appear: number; inMouth?: boolean }[] } }).fx;
    const fishing = () => brain.state.fishing;
    Object.assign(brain.settings, { quiet: false, roam: true, perch: true, muteChat: false });
    Object.assign(brain as unknown as Record<string, number>, { nextGardenAt: 1e9 });
    const perch = async () => {
      fake.setHidden(false);
      fake.win.w = 420;
      fake.win.h = 240;
      fake.move(230, 304);
      if (!world.onLedge) {
        world.setPetX(fake.win.x + fake.win.w / 2);
        await wait(300);
        brain.perchNow();
      }
      return until(() => world.onLedge && brain.state.activity === 'idle', 8000);
    };
    // 逐帧记录竿尖、线头、钓获的位置。穿帮（脱节、瞬移、闪一下）表现为速度突变：
    // 比较相邻两帧的位移差（二阶差分），快速但平滑的甩竿不会被误判。
    const canvasEl = document.querySelector<HTMLCanvasElement>('#pet-canvas')!;
    const toStage = (p: DOMPoint) => {
      const k = canvasEl.width / 300; // 舞台 300 宽
      return { x: p.x / k, y: p.y / k };
    };
    const track = () => {
      let last: Record<string, { x: number; y: number }> = {};
      let vel: Record<string, { x: number; y: number }> = {};
      const peaks: Record<string, number> = { tip: 0, line: 0, prize: 0 };
      const phases: string[] = [];
      let detached = 0;
      return {
        sample() {
          const f = fishing();
          if (f && phases[phases.length - 1] !== f.phase) {
            phases.push(f.phase);
            last = {}; // 阶段交界处的连续性由下一帧接着比
            vel = {};
          }
          const now: Record<string, { x: number; y: number } | null> = {
            tip: rig.rodTip ? toStage(rig.rodTip) : null, line: rig.lineEnd, prize: rig.prizeAt,
          };
          for (const k of Object.keys(now)) {
            const p = now[k];
            if (p && last[k]) {
              const v = { x: p.x - last[k].x, y: p.y - last[k].y };
              if (vel[k]) peaks[k] = Math.max(peaks[k], Math.hypot(v.x - vel[k].x, v.y - vel[k].y));
              vel[k] = v;
            } else delete vel[k];
            if (p) last[k] = p; else delete last[k];
          }
          // 鱼线必须从竿尖出发：画线时的起点就是本帧竿尖，竿子画出来却没有线头才算脱节。
          if (rig.rodTip && f && f.phase !== 'inspect' && f.phase !== 'toss' && !rig.lineEnd) detached++;
        },
        peaks, phases, get detached() { return detached; },
      };
    };

    // 逐帧慢慢挪窗口，猫跟着窗口走，不会被当成甩下来。
    const slide = async (x: number, w: number) => {
      const [x0, w0] = [fake.win.x, fake.win.w];
      for (let i = 1; i <= 40; i++) {
        fake.win.w = Math.round(w0 + (w - w0) * i / 40);
        fake.move(Math.round(x0 + (x - x0) * i / 40), fake.win.y);
        tick(1 / 60);
      }
      await wait(200);
    };
    check('先坐上便笺窗沿', await perch());
    const home = { x: fake.win.x, w: fake.win.w };
    await slide(world.area.x + 10, world.area.w - 20);
    check('窗口两个角都贴着屏幕边、外面没地方时不钓', world.onLedge && !brain.fishingNow() && brain.state.activity !== 'fishing');
    await slide(home.x, home.w);
    check('窗口挪回来后仍坐在窗沿上', await perch());

    // —— 结局一：钓到小鱼干，接着吃 ——
    const t1 = track();
    check('开始钓鱼：先往窗口角走', brain.fishingNow('fish') && brain.state.activity === 'fishing' && fishing()?.phase === 'walk');
    let landedAt: { x: number; y: number } | null = null;
    let fishingSide: 1 | -1 | null = null;
    let seatGap = Infinity, profileAtWait = 1, pawLiftAtWait = -Infinity, tailTipYAtWait = Infinity;
    for (let t = 0; t < 20000 && brain.state.activity === 'fishing'; t += 1000 / 60) {
      tick(1 / 60);
      t1.sample();
      const f = fishing();
      if (f) fishingSide = f.side;
      if (f?.phase === 'ready' && !Number.isFinite(seatGap)) {
        const corner = f.side > 0 ? fake.win.x + fake.win.w : fake.win.x;
        seatGap = Math.abs(corner - world.petScreenX);
      }
      if (f?.phase === 'fly' || f?.phase === 'getup') landedAt = rig.prizeAt ?? landedAt;
      if (f?.phase === 'wait') {
        profileAtWait = Math.min(profileAtWait, rig.profile);
        pawLiftAtWait = Math.max(pawLiftAtWait, Math.min(-rig.pawL.y.value, -rig.pawR.y.value));
        const tip = rig.g.tailPts[rig.g.tailPts.length - 1];
        if (tip) tailTipYAtWait = Math.min(tailTipYAtWait, tip.y);
      }
    }
    check('走到窗口角，身体外缘贴着窗角坐下', seatGap < 40, `离窗角 ${seatGap.toFixed(1)}`);
    check('保持圆滚滚的坐姿，双前爪捧竿，尾巴在身后卷起', profileAtWait < 0.05 && pawLiftAtWait > 10 && tailTipYAtWait < -15,
      `profile ${profileAtWait.toFixed(2)} · 抬爪 ${pawLiftAtWait.toFixed(1)} · 尾尖y ${tailTipYAtWait.toFixed(1)}`);
    check('依次走到角上、坐下掏竿、扬竿、抛竿、等鱼、咬钩、扬起、飞入嘴里、起身', t1.phases.join('>') === 'walk>ready>windup>cast>wait>bite>yank>fly>getup', t1.phases.join('>'));
    const prop = fx.props[0];
    check('小鱼干直接被猫用嘴接住并无缝交接开吃（朝向不变、在嘴边不闪不跳）', brain.state.activity === 'eat' && !!prop && !!landedAt &&
      prop.inMouth === true && prop.appear === 1 && brain.state.facing === fishingSide &&
      Math.hypot(prop.x - landedAt.x, prop.y - landedAt.y) < 2.0 &&
      Math.hypot(landedAt.x - rig.anchors.mouth.x, landedAt.y - rig.anchors.mouth.y) < 24,
      landedAt && prop ? `落点 ${landedAt.x.toFixed(1)},${landedAt.y.toFixed(1)} / 道具 ${prop.x.toFixed(1)},${prop.y.toFixed(1)} / 嘴 ${rig.anchors.mouth.x.toFixed(1)},${rig.anchors.mouth.y.toFixed(1)}` : '');
    check('竿尖、鱼线、小鱼干逐帧连续（没有速度突变），鱼线始终连着竿尖', t1.peaks.tip < 4 && t1.peaks.line < 6 && t1.peaks.prize < 6 && t1.detached === 0,
      `速度突变峰值：竿尖 ${t1.peaks.tip.toFixed(2)} · 线头 ${t1.peaks.line.toFixed(2)} · 小鱼干 ${t1.peaks.prize.toFixed(2)} · 脱节 ${t1.detached}`);
    await sleep(0);
    await until(() => brain.state.activity === 'idle', 8000);
    check('吃完后鱼竿鱼线都已收好，坐姿也已恢复', !rig.fishing && !rig.rodTip && rig.profile < 0.05);

    // —— 结局二：钓到 bug，拍回水里 ——
    await perch();
    const t2 = track();
    check('再钓一次（钓到 bug）', brain.fishingNow('bug'));
    for (let t = 0; t < 16000 && brain.state.activity === 'fishing'; t += 1000 / 60) { tick(1 / 60); t2.sample(); }
    await sleep(0);
    check('bug 落到窗角爪边、被嫌弃、伸爪拍回水里', t2.phases.slice(-5).join('>') === 'yank>fly>inspect>toss>getup' && brain.state.activity === 'idle',
      t2.phases.join('>'));
    check('拍 bug 的全过程同样连续', t2.peaks.tip < 4 && t2.peaks.line < 6 && t2.peaks.prize < 6,
      `速度突变峰值：竿尖 ${t2.peaks.tip.toFixed(2)} · 线头 ${t2.peaks.line.toFixed(2)} · bug ${t2.peaks.prize.toFixed(2)}`);

    // —— 你扮成鱼：点浮漂 ——
    await wait(400);
    check('第三次开钓', brain.fishingNow('fish'));
    check('等到浮漂落水', await until(() => fishing()?.phase === 'wait', 4000));
    const float = fishing()!.float;
    check('浮漂可以点中，旁边点不中', brain.fishingHitTest(float.x, float.y - 3) && !brain.fishingHitTest(float.x + 30, float.y));
    check('点浮漂：猫以为咬钩，立刻扬竿', brain.fishingPoke(float.x, float.y - 3) && fishing()?.phase === 'bite' && fishing()?.prize === 'none');
    check('扬上来是空钩', await until(() => fishing()?.phase === 'stare', 2000));
    check('转头瞪你，说出被骗的台词', await until(() => brain.state.expression === 'angry' && pet.lines.fishMiss.some((l) => l.startsWith(document.querySelector('.bubble-text')?.textContent || '\u0000')), 2500),
      document.querySelector('.bubble-text')?.textContent ?? '');
    check('收竿回到平常', await until(() => brain.state.activity === 'idle' && !rig.fishing, 4000));

    // —— 被打断：窗口变窄 → 收竿；窗口消失 → 淡出 ——
    await wait(400);
    check('第四次开钓', brain.fishingNow('fish'));
    await until(() => fishing()?.phase === 'wait', 4000);
    // 把窗口推到屏幕边上，猫坐的那个角外面没有水面了。
    const side = fishing()!.side;
    const pushed = side > 0 ? world.area.x + world.area.w - fake.win.w - 6 : world.area.x + 6;
    for (let i = 1; i <= 20; i++) { fake.move(Math.round(fake.win.x + (pushed - fake.win.x) * i / 20), fake.win.y); tick(1 / 60); }
    check('窗口角被推到屏幕边、外面没有水面：先收竿', await until(() => fishing()?.phase === 'reel', 600));
    check('收竿、收腿后自然结束', await until(() => brain.state.activity !== 'fishing', 2500) && !brain.state.fishing && fishing() === null);
    await slide(home.x, home.w);
    check('窗口挪回来，猫还在窗沿上', await perch());
    await wait(300);
    check('第五次开钓', brain.fishingNow('fish'));
    await until(() => fishing()?.phase === 'wait', 4000);
    fake.setHidden(true);
    await wait(50);
    const fadeStart = rig.fishingFade;
    await wait(300);
    check('窗口消失：猫掉下去，鱼竿鱼线 0.3 秒内淡出而不是瞬间消失', brain.state.activity !== 'fishing' && fadeStart > 0.4 && fadeStart < 1 && rig.fishingFade === 0,
      `50ms 后 ${fadeStart.toFixed(2)} → 350ms 后 ${rig.fishingFade.toFixed(2)}`);
    fake.setHidden(false);
  }

  if (scenario === 'cardboardBox') {
    brain.settings.quiet = false;
    brain.settings.roam = true;
    fake.setHidden(true);
    world.setPetX(world.area.x + world.area.w / 2);
    await wait(300);

    const boxOf = () => brain.cardboardBoxState;
    check('触发液体猫纸箱', brain.cardboardBoxNow() && boxOf()?.phase === 'drop');
    const dropBox = boxOf()!;
    check('掉落途中不可点击', !brain.cardboardBoxHitTest(dropBox.x, ground() - 25));

    let sniffPeak = 0;
    let jumpAirPeak = 0;
    let foldPeak = 0;
    let insideWagPeak = 0;
    const sawPhases = new Set<string>();
    const reachedInside = await (async () => {
      for (let t = 0; t < 8000; t += 1000 / 60) {
        tick(1 / 60);
        const b = boxOf();
        if (b) {
          sawPhases.add(b.phase);
          foldPeak = Math.max(foldPeak, b.fold);
          if (b.phase === 'inside') insideWagPeak = Math.max(insideWagPeak, Math.abs(b.wag));
        }
        sniffPeak = Math.max(sniffPeak, brain.state.boxSniff ?? 0);
        jumpAirPeak = Math.max(jumpAirPeak, brain.state.airborne);
        if (b?.phase === 'inside' && b.peek > 0.9) return true;
      }
      return false;
    })();
    check('依次经历掉落、靠近、嗅两下、跳进纸箱并探眼',
      reachedInside && sawPhases.has('drop') && sawPhases.has('approach') && sawPhases.has('sniff') && sawPhases.has('jump') &&
      sniffPeak > 0.5 && jumpAirPeak > 40 && foldPeak >= 0.99,
      `phases=${[...sawPhases].join('→')} sniff=${sniffPeak.toFixed(2)} air=${jumpAirPeak.toFixed(0)}`);

    // 多推进几帧确认露出尾巴也在缓慢摇晃
    await watch(350, () => {
      const b = boxOf();
      if (b?.phase === 'inside') insideWagPeak = Math.max(insideWagPeak, Math.abs(b.wag));
    });
    const peekBox = boxOf()!;
    check('探头时纸箱稳鼓、尾巴轻甩', peekBox.peek > 0.9 && peekBox.bulge >= 0.95 && insideWagPeak > 0.2,
      `peek=${peekBox.peek.toFixed(2)} bulge=${peekBox.bulge.toFixed(2)} wag=${insideWagPeak.toFixed(2)}`);

    const bodyHit = brain.cardboardBoxHitTest(peekBox.x, 284 - 25);
    const earHit = brain.cardboardBoxHitTest(peekBox.x + 15, 284 - 68);
    const tailHit = brain.cardboardBoxHitTest(peekBox.x + peekBox.tailSide * 55, 284 - 35);
    check('箱身、尖耳和箱外尾巴都可点中', bodyHit && earHit && tailHit, `body=${bodyHit} ear=${earHit} tail=${tailHit}`);

    // 第 1 次戳：猛地顶开箱盖伸爪拍开，随后盖死装死
    check('第 1 次戳纸箱触发伸爪拍击', brain.cardboardBoxPoke(peekBox.x + 12, 284 - 30) && boxOf()?.phase === 'swat');
    let maxLid1 = 0, maxPaw1 = 0;
    await watch(750, () => {
      const b = boxOf();
      if (b?.phase === 'swat') {
        maxLid1 = Math.max(maxLid1, b.lid);
        maxPaw1 = Math.max(maxPaw1, b.paw);
      }
    });
    const dead1 = boxOf()!;
    check('拍完后盖回箱盖装死（眼耳收起、尾巴不动）',
      maxLid1 > 0.8 && maxPaw1 > 0.8 && dead1.phase === 'inside' && dead1.playingDead && dead1.peek === 0 && dead1.wag === 0,
      `lid=${maxLid1.toFixed(2)} paw=${maxPaw1.toFixed(2)}`);

    // 第 2 次戳（装死状态下仍可再次暗算，Useless Box 既视感）
    await wait(300);
    check('装死期间再戳也能再次顶盖暗算', brain.cardboardBoxPoke(dead1.x - 14, 284 - 28) && boxOf()?.swatCount === 2);
    check('第 2 次拍完继续盖回装死', await until(() => {
      const b = boxOf();
      return b?.phase === 'inside' && b.playingDead && b.swatCount === 2;
    }, 1500));

    // 停一停，猫会小心翼翼重新探头看你
    let repeekWag = 0;
    const repeeked = await (async () => {
      for (let t = 0; t < 3200; t += 1000 / 60) {
        tick(1 / 60);
        const b = boxOf();
        if (b && b.phase === 'inside' && !b.playingDead) {
          repeekWag = Math.max(repeekWag, Math.abs(b.wag));
          if (b.peek > 0.8 && repeekWag > 0.1) return true;
        }
      }
      return false;
    })();
    check('装死一会儿后重新小心探头并甩尾', repeeked);

    // 第 3 次戳：最后一击，之后跳出纸箱得意收尾
    const b3 = boxOf()!;
    check('第 3 次戳纸箱触发终结暗算', brain.cardboardBoxPoke(b3.x + 8, 284 - 25) && boxOf()?.swatCount === 3);
    check('三次暗算后自动跳出并得意恢复待机', await until(() => brain.state.activity === 'idle' && !boxOf() && brain.state.expression === 'smug', 6000));
  }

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
    const retort = document.querySelector('.bubble-text')?.textContent ?? '';
    // 气泡逐字打出，长台词此时可能还没打完，只要求显示的是被戳台词的开头。
    check('戳穿时嘴硬', during && !brain.state.nuzzle && retort.length > 0 && pet.lines.nuzzlePoke.some((line) => line.startsWith(retort)), retort);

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

  if (scenario === 'garden') {
    brain.settings.quiet = false;
    brain.settings.roam = brain.settings.perch = true;
    type Plant = { id: number; species: string; u: number; growth: number; shown: number; angle: number; vel: number; puffedAt?: number };
    type G = {
      plants: Plant[]; host: number | null; particles: { kind: string }[]; butterfly: unknown; cloud: unknown; visible: boolean; animating: boolean;
      wateredAt: number; save: { plants: unknown[] }; restore(s: unknown): void; addPlant(sp: string, u: number, g: number): Plant;
      takeDirty(): boolean; nextButterflyAt: number;
    };
    const inner = brain as unknown as {
      garden: G; gardenJob: { stage: string } | null; feedGarden(a: number): void; gardenFocusBloom(): boolean; butterflyWatch: boolean;
    };
    const g = inner.garden;
    // 这一段只测花圃：把窗沿上自发的推水杯、钓鱼、偷光标、毛线球和自发种花推到很久以后
    Object.assign(brain as unknown as Record<string, number>, { nextCupPrank: 1e9, nextFishing: 1e9, nextHeistAt: 1e9, nextYarnAt: 1e9, nextGardenAt: 1e9 });
    Object.assign(g, { nextWeatherAt: 1e9 });
    fake.setHidden(false);
    fake.move(230, 304);
    world.setPetX(fake.win.x + fake.win.w + 120);
    await wait(600);

    // 1) 从任务栏点「种花」：跳上窗沿，刨土 → 种子 → 浇水 → 啵地冒芽
    check('点种花：开始（会先跳上窗沿）', brain.gardenNow('plant') === 'ok');
    const stages = new Set<string>();
    await until(() => {
      if (inner.gardenJob) stages.add(inner.gardenJob.stage);
      return g.plants.length === 1 && brain.state.activity === 'idle';
    }, 15000);
    check('种花演出完整：刨土、放种子、浇水、冒芽', ['dig', 'seed', 'water', 'pop'].every((x) => stages.has(x)) && g.plants.length === 1,
      [...stages].join(' → '));
    check('种下的是这只猫的专属花', g.plants[0]?.species === 'lily', g.plants[0]?.species);
    check('花圃绑在这扇窗上，特效层显示', g.host === fake.win.hwnd && brain.overlayMode === 'passive' && !!brain.overlayState.garden?.plants.length);
    check('只有花圃时不算「有道具在飞」', !brain.propsActive);

    // 2) 换搭子再种一棵：混搭花园
    api.switchPet('orange', 'highFive');
    await until(() => !api.isHandover(), 9500);
    await wait(500);
    check('换成大橘再种一棵', brain.gardenNow('plant') === 'ok' && await until(() => g.plants.length === 2 && brain.state.activity === 'idle', 15000));
    check('混搭花园：铃兰 + 向日葵', new Set(g.plants.map((p) => p.species)).size === 2, g.plants.map((p) => p.species).join(' / '));

    // 3) 生长：打字 / 陪伴喂养，开花计入本周
    const before = brain.companionSnapshot.week.flowersBloomed;
    inner.feedGarden(3);
    await wait(800);
    check('长到盛开，计入本周开花', g.plants.every((p) => p.growth >= 2.85) && brain.companionSnapshot.week.flowersBloomed === before + 2);

    // 4) 静止后不再逐帧发特效层
    await wait(4000);
    g.takeDirty();
    check('花草静止：不需要逐帧重画，也不拉满帧率', !g.animating && !g.takeDirty() && !brain.overlayAnimating);
    // 没长满的花每帧都在一点点长：画面攒够一截才补长，平时仍算静止（以前会一直把帧率拉满）
    // 猫路过会把花草拨晃：这一小段先让它在窗沿上睡着（睡下时两边的花草让开一次，之后就不动了）。
    const grown = g.plants.map((p) => p.growth);
    brain.forceSleep();
    await wait(2500);
    for (const p of g.plants) p.growth = p.shown = 1.2;
    // 长出一小截但还没攒够补长的量：旧逻辑在这里会一直判定「在动」，把主循环和特效层拉满帧
    inner.feedGarden(0.01);
    let still = 0;
    const samples = 30;
    for (let i = 0; i < samples; i++) {
      await wait(100);
      if (!brain.gardenAnimating) still++;
    }
    check('花还在慢慢长：静止时同样不逐帧重画', g.plants[0].growth - g.plants[0].shown > 0.005 && still >= samples * 0.9,
      `静止 ${still}/${samples}，growth ${g.plants[0].growth.toFixed(4)} shown ${g.plants[0].shown.toFixed(4)}`);
    g.plants.forEach((p, i) => { p.growth = p.shown = grown[i]; });
    brain.wake();

    // 5) 光标扫过花头：点头、飘花瓣
    const p0 = g.plants[0];
    const rect = fake.win;
    const head = { x: rect.x + p0.u * rect.w, y: rect.y - 26 };
    for (let i = 0; i < 8; i++) {
      await pointer(head.x - 60 + i * 15, head.y);
      await wait(16);
    }
    check('光标扫过：花草晃起来、飘下花瓣', g.animating && g.particles.some((q) => q.kind === 'petal'));
    await wait(4500);

    // 6) 拖动窗口：整排花草后仰摇摆
    let maxAngle = 0;
    for (let i = 0; i < 12; i++) {
      fake.move(230 + i * 14, 304);
      await watch(16, () => (maxAngle = Math.max(maxAngle, ...g.plants.map((p) => Math.abs(p.angle)))));
    }
    await watch(300, () => (maxAngle = Math.max(maxAngle, ...g.plants.map((p) => Math.abs(p.angle)))));
    check('拖动窗口：花草随加速度摇摆', maxAngle > 0.05, `最大倾角 ${maxAngle.toFixed(2)}`);
    check('停下后慢慢晃稳', await until(() => !g.animating, 6000));

    // 7) 摘一朵别耳边
    check('摘一朵', brain.gardenNow('pick') === 'ok');
    check('花别在耳边，那株退回长叶', await until(() => !!brain.state.earFlower && brain.state.activity === 'idle', 8000) &&
      g.plants.some((p) => p.growth < 2), brain.state.earFlower ?? '没戴');

    // 8) 浇水：拍出一朵小雨云飘过窗沿，长一截，5 分钟内不能再浇
    const grownBefore = g.plants.reduce((s, p) => s + p.growth, 0);
    let sawCloud = false;
    check('浇水', brain.gardenNow('water') === 'ok' && await until(() => {
      sawCloud ||= !!g.cloud;
      return brain.state.activity === 'idle' && g.wateredAt > 0;
    }, 10000) && sawCloud && g.cloud === null);
    check('浇过水长了一截，刚浇过不能再浇', g.plants.reduce((s, p) => s + p.growth, 0) > grownBefore && brain.gardenNow('water') === 'watered');

    // 9) 陪学完成一轮：窗沿上多开一朵大花
    const n = g.plants.length;
    check('陪学完成：多开一朵完整的大花', inner.gardenFocusBloom() && g.plants.length === n + 1 && g.plants[n].growth >= 2.85);

    // 10) 存档恢复
    const saved = JSON.parse(JSON.stringify(g.save));
    const plantsBefore = g.plants.length;
    g.restore({ plants: [], nextId: 1 });
    g.restore(saved);
    check('存档后恢复，植株不丢', g.plants.length === plantsBefore);

    // 11) 开满三朵：小蝴蝶飞来，猫压低身子盯着看
    inner.feedGarden(3);
    g.nextButterflyAt = 0;
    await pointer(30, 30);
    let watched = false;
    const came = await until(() => {
      watched ||= inner.butterflyWatch && brain.state.activity === 'hunt';
      return !!g.butterfly;
    }, 3000);
    await watch(4000, () => (watched ||= inner.butterflyWatch && brain.state.activity === 'hunt'));
    check('开满三朵后飞来小蝴蝶，猫压低身子盯着看', came && watched);
    await until(() => !g.butterfly && brain.state.activity !== 'hunt', 20000);

    // 12) 蒲公英：猫走过尾巴一扫，绒毛散开
    const dande = g.addPlant('dandelion', 0.5, 3);
    await wait(800);
    world.setPetX(rect.x + rect.w * 0.5 - 60);
    await wait(300);
    const s = brain.state;
    for (let i = 0; i < 40 && !dande.puffedAt; i++) {
      world.moveX(4);
      s.moveSpeed = 240;
      await watch(16, () => {});
    }
    check('猫走过蒲公英：绒毛呼啦散开', !!dande.puffedAt && g.particles.some((q) => q.kind === 'fluff'));

    // 13) 模拟重启后未绑定窗口（host === null）：直接浇水可落到当前前景窗口并绑定
    g.host = null;
    (g as unknown as { rect: unknown }).rect = null;
    g.wateredAt = 0;
    check('未绑定窗口的存档花圃可直接浇水', brain.gardenNow('water') === 'ok' &&
      await until(() => g.host === fake.win.hwnd && brain.state.activity === 'idle' && g.wateredAt > 0, 10000));

    // 14) 清扫花圃：化作花瓣雨散开，粒子落尽后收起特效层
    brain.settings.roam = false;
    check('清扫花圃', brain.gardenClear() === 'ok' && g.plants.length === 0 && g.particles.length > 0);
    await until(() => !g.visible && brain.overlayMode === 'off', 12000);
    check('花瓣散尽后自动收起特效层', !g.visible && brain.overlayMode === 'off' && brain.gardenClear() === 'empty');
  }

  if (scenario === 'heist-edges' || scenario === 'roam-edges') {
    brain.settings.quiet = false;
    brain.settings.roam = false;
    const inner = brain as unknown as {
      go(action: 'walk' | 'idle'): void;
      walkTarget: number;
      heist: { stage: string } | null;
    };
    if (scenario === 'roam-edges') {
      world.setPetX(world.area.x + world.area.w / 2);
      fake.move(world.area.x - fake.win.w - 20, 304);
      check('整条窗沿都移出屏幕时，留在地面', !brain.perchNow() && world.onGround);
      fake.move(230, 304);
      check('去屏幕边探头的途中可以哄睡', brain.peekNow());
      brain.forceSleep();
      inner.go('walk');
      inner.walkTarget = world.petScreenX;
      tick(1 / 60);
      check('下一次普通散步结束时不会突然探头', brain.state.activity === 'idle');
    }
    fake.move(230, 304);
    world.setPetX(fake.win.x + fake.win.w / 2);
    inner.go('idle');
    brain.perchNow();
    check('跳上模拟窗口', await until(() => world.onLedge && brain.state.activity === 'idle', 8000));
    if (scenario === 'heist-edges') {
      for (const stage of ['sneak', 'grab']) {
        world.setPetX(fake.win.x + 90);
        const cursorX = fake.win.x + 280;
        await pointer(cursorX, ground() - (stage === 'grab' ? 200 : 50));
        await wait(100);
        check('窗沿上够得到静止光标', brain.heistNow() && await until(() => inner.heist?.stage === stage, 10000), stage);
        // 缩窄或下移窗口，光标始终停在原来的屏幕坐标。
        if (stage === 'sneak') fake.win.w = 150;
        fake.move(fake.win.x, fake.win.y + (stage === 'grab' ? 48 : 0));
        let copied = false;
        await watch(2200, () => { copied ||= !!brain.overlayState.heist; });
        check('够不到就收手，原地不出现光标替身', world.onLedge && !inner.heist && !copied, stage);
        await pointer(cursorX + 80, ground() - 35);
        await wait(4500);
        fake.win.w = 420;
        fake.move(230, 304);
        inner.go('idle');
      }
      world.setPetX(fake.win.x + 90);
      await pointer(fake.win.x + 280, ground() - 50);
      await wait(100);
      check('开始叼走已经够到的光标', brain.heistNow() && await until(() => inner.heist?.stage === 'drag', 10000));
      for (let i = 0; i < 14; i++) {
        fake.move(fake.win.x + 5, fake.win.y);
        await wait(33);
      }
      const corner = world.localWalkSpan[0] + 36;
      check('窗沿拖动后仍叼到新的角落', await until(() => inner.heist?.stage === 'guard', 3000) &&
        Math.abs(world.petScreenX - corner) < 3, `停在 ${world.petScreenX.toFixed(0)}，角落 ${corner}`);
    } else {
      // 窗口左边露出屏外，猫仍稳稳站在可见处。
      world.setPetX(fake.win.x + fake.win.w - 60);
      for (let i = 1; i <= 36; i++) {
        fake.move(230 - i * 12, 304);
        await wait(33);
      }
      const [lo, hi] = world.localWalkSpan;
      withSeed(1, () => inner.go('walk'));
      check('闲逛目的地在可见窗沿内', world.onLedge && inner.walkTarget >= lo && inner.walkTarget <= hi,
        `目标 ${inner.walkTarget.toFixed(0)}，范围 ${lo}–${hi}`);
      // 在行走途中收窄可见范围，模拟原来的目的地已经移出窗沿。
      inner.walkTarget = lo - 160;
      let left = world.petScreenX;
      await watch(5000, () => { left = Math.min(left, world.petScreenX); });
      check('移动窗沿后散步能在可见边界停住', left >= lo - 1 && brain.state.activity !== 'walk',
        `最左 ${left.toFixed(0)}，边界 ${lo}`);
    }
  }

  if (scenario === 'heist') {
    brain.settings.quiet = true;
    type Heist = { stage: string } | null;
    type Fake = { held: boolean; x: number; y: number; landed: boolean } | null;
    const inner = brain as unknown as { heist: Heist; heistFake: Fake };
    const stage = () => inner.heist?.stage ?? (inner.heistFake ? '假光标在外' : '无');
    world.setPetX(world.area.x + world.area.w / 2);
    await wait(500);

    // 1) 光标停在猫右边、头顶不太高的地方：偷走，再一晃鼠标被抓包
    const park = { x: world.petScreenX + 260, y: ground() - 70 };
    await pointer(park.x, park.y);
    await wait(300);
    check('够得着的光标：开始潜行', brain.heistNow() && stage() === 'sneak' && brain.state.activity === 'heist');
    const seen = new Set<string>();
    let paused = false;
    await watch(9000, () => {
      seen.add(stage());
      paused ||= stage() === 'sneak' && brain.state.moveSpeed === 0;
    });
    check('潜行途中停下张望，然后下手、叼着往角落跑', paused && seen.has('grab') && seen.has('drag'), [...seen].join(' → '));
    const fake = inner.heistFake;
    check('假光标叼在嘴里，真光标原地不动', !!fake?.held && brain.overlayMode === 'passive' && Math.hypot(fake.x - park.x, fake.y - park.y) > 30);
    check('特效层能拿到假光标', !!brain.overlayState.heist);
    await pointer(park.x + 6, park.y + 2);
    await wait(200);
    check('真鼠标一晃：吓一跳把假光标吐出来，舔毛装无辜', !!inner.heistFake && !inner.heistFake.held && brain.state.activity === 'groom' && !inner.heist,
      `${brain.state.activity} / ${stage()}`);
    check('吐出来的假光标落地后淡出', await until(() => !inner.heistFake, 4000));

    // 2) 光标停在够不着的高处：不偷
    await until(() => brain.state.activity === 'idle', 6000);
    await pointer(world.petScreenX + 200, ground() - 420);
    await wait(200);
    check('光标太高：不偷', !brain.heistNow());

    // 3) 潜行时被发现：若无其事地坐好，不叼走
    await pointer(world.petScreenX - 220, ground() - 40);
    await wait(300);
    brain.heistNow();
    await wait(600);
    await pointer(world.petScreenX - 200, ground() - 40);
    await wait(200);
    check('还没得手就动鼠标：作罢，没有假光标', !inner.heist && !inner.heistFake && brain.state.activity === 'idle');

    // 4) 没人管：叼到角落守着，30 秒后放下淡出
    await wait(500);
    await pointer(world.petScreenX + 240, ground() - 40);
    await wait(300);
    brain.heistNow();
    check('叼到角落守着', await until(() => stage() === 'guard', 15000) && !!inner.heistFake?.held);
    check('没人理就放下、舔毛', await until(() => !inner.heist && brain.state.activity === 'groom', 33000));
    check('放下的假光标淡出', await until(() => !inner.heistFake && brain.overlayMode === 'off', 4000));
  }

  if (scenario === 'legLick') {
    brain.settings.quiet = true;
    const leg = () => brain.state.legLick;
    const legUp = () => (renderer as unknown as { legUp: number }).legUp;
    world.setPetX(world.area.x + world.area.w / 2);
    await pointer(world.area.x + 30, ground() - 450);
    await wait(1500);

    // 1) 没人看：举腿、埋头舔，舔够了放下腿
    check('坐下举起一条后腿', brain.legLickNow() && brain.state.activity === 'legLick');
    await wait(1000);
    check('腿举过头顶，开始舔', (leg()?.lift ?? 0) >= 1 && legUp() > 0.9 && brain.state.expression === 'blissful');
    await wait(1500);
    check('舔的节拍在走', (leg()?.lickTime ?? 0) > 1, `lickTime ${(leg()?.lickTime ?? 0).toFixed(2)}`);
    check('自己舔完会放下腿', await until(() => brain.state.activity !== 'legLick', 12000) && !leg());
    await wait(800);
    check('放下后腿收回', legUp() < 0.1, `legUp ${legUp().toFixed(2)}`);

    // 2) 被撞见：光标凑过去 → 僵住瞪眼；一直看着 → 嘴硬一句、讪讪放下腿
    await until(() => brain.state.activity === 'idle', 4000);
    brain.legLickNow();
    await wait(1200);
    const near = async (ms: number) => {
      for (let t = 0; t < ms; t += 100) {
        await pointer(world.petScreenX + 70 + (t / 100 % 2 ? 4 : -4), ground() - 90);
        await wait(100);
      }
    };
    await near(800);
    check('光标凑过来：僵住、瞪眼盯着你', (leg()?.freeze ?? 0) > 0.9 && brain.state.expression === 'surprised');
    const lickBefore = leg()?.lickTime ?? 0;
    await near(800);
    check('僵住时不再舔', Math.abs((leg()?.lickTime ?? 0) - lickBefore) < 1e-6);
    await near(4200);
    check('一直被看着：嘴硬后放下腿', brain.state.activity !== 'legLick' || (leg()?.lift ?? 1) < 1, brain.state.activity);

    // 3) 光标凑过去又走开：恢复舔
    await until(() => brain.state.activity === 'idle', 4000);
    brain.legLickNow();
    await wait(1200);
    await near(600);
    await pointer(world.area.x + 30, ground() - 450);
    await wait(1600);
    const resumed = leg()?.lickTime ?? 0;
    await wait(600);
    check('光标走开：继续舔', (leg()?.freeze ?? 1) < 0.2 && (leg()?.lickTime ?? 0) > resumed);
  }

  if (scenario === 'belly-trap') {
    brain.settings.quiet = true;
    const bt = () => brain.state.bellyTrap;
    const r = renderer as PetRenderer;
    world.setPetX(world.area.x + world.area.w / 2);
    await pointer(world.area.x + 30, ground() - 450);
    await wait(900);

    // 1. 首次翻肚皮诱惑
    check('翻过来露出肚皮', brain.bellyUpNow() && brain.state.activity === 'bellyUp' && bt()?.baiting === false);
    await wait(900);
    check('翻身完成且命中共区正确',
      (bt()?.roll ?? 0) >= 0.99 &&
      r.hitTest(PET_X, GROUND_Y - 34) === 'belly' &&
      r.hitTest(r.anchors.head.x, r.anchors.head.y) === 'head',
      `roll=${bt()?.roll.toFixed(2)}, bellyHit=${r.hitTest(PET_X, GROUND_Y - 34)}, headHit=${r.hitTest(r.anchors.head.x, r.anchors.head.y)}`);

    // 2. 挠肚皮 → 抱住光标替身连环兔子蹬 → 舔毛装无辜 → 收回
    let sawRub = false;
    let sawKick = false;
    let sawFakeCursor = false;
    let sawLick = false;
    for (let i = 0; i < 45; i++) {
      const phase = bt()?.phase;
      if (phase === 'rub') sawRub = true;
      if (phase === 'kick') {
        sawKick = true;
        if (bt()?.fakeCursor) sawFakeCursor = true;
        break;
      }
      await pointer(world.petScreenX + (i % 2 ? 6 : -6), ground() - 34);
      await wait(60);
    }
    check('挠肚皮触发抱光标替身兔子蹬',
      sawRub && sawKick && sawFakeCursor && brain.state.expression === 'hunt',
      `rub=${sawRub}, kick=${sawKick}, fake=${sawFakeCursor}, expr=${brain.state.expression}`);

    const reachedLick = await until(() => {
      if (bt()?.phase === 'lick') sawLick = true;
      return sawLick;
    }, 3000);
    const returnedIdle = await until(() => brain.state.activity === 'idle', 4000);
    check('兔子蹬后舔毛装无辜并收起肚皮', reachedLick && returnedIdle && !bt());

    // 3. 第二次开启反钓鱼执法：睁一只眼偷瞄 + 不理它往光标挪近 + 摸头识破
    await pointer(world.petScreenX + 130, ground() - 42);
    await wait(300);
    check('第二次进入反钓鱼执法并睁眼偷瞄',
      brain.bellyUpNow() && bt()?.baiting === true);
    await wait(700);
    check('偷瞄那侧眼睛睁开', bt()?.peekEye !== 0, `peekEye=${bt()?.peekEye}`);

    const beforeScootX = world.petScreenX;
    await wait(2600);
    const afterScootX = world.petScreenX;
    check('不摸肚皮时会往光标方向挪近引诱', afterScootX > beforeScootX + 15, `${beforeScootX.toFixed(0)} -> ${afterScootX.toFixed(0)}`);

    // 识破诡计：去摸它的头
    for (let i = 0; i < 8; i++) {
      await pointer(world.x + r.anchors.head.x, world.y + r.anchors.head.y);
      await wait(60);
      if (bt()?.phase === 'busted') break;
    }
    check('偏去摸头触发识破尴尬', bt()?.phase === 'busted', `phase=${bt()?.phase}`);
    await pointer(world.area.x + 30, ground() - 450);
    check('识破后讪讪收起肚皮回到待机', await until(() => brain.state.activity === 'idle', 3000));
  }

  if (scenario === 'blanket') {
    brain.settings.quiet = true;
    const inner = brain as unknown as { go: (a: string) => void; manualSleep: boolean };
    const blanket = () => brain.state.blanket;
    const headH = () => GROUND_Y - (renderer as PetRenderer).anchors.head.y;
    world.setPetX(world.area.x + world.area.w / 2);
    await pointer(world.area.x + 40, ground() - 400);
    await wait(500);
    // 自然睡着（不是从菜单哄睡）
    inner.go('sleep');
    await wait(2500);
    check('自然睡着、趴稳', brain.state.activity === 'sleep' && !inner.manualSleep);

    // 从远处慢慢把手伸到猫身边：伸手不算回来干活，不会把它吵醒
    const px = () => world.petScreenX;
    for (let i = 0; i <= 30; i++) {
      await pointer(lerp(world.area.x + 40, px() + 10, i / 30), lerp(ground() - 400, ground() + 14, i / 30));
      await wait(30);
    }
    check('光标伸到猫身下：没有吵醒它', brain.state.activity === 'sleep');

    // 中途停下、往旁边移开：毯子滑回去
    for (let y = ground() + 14; y > ground() - headH() * 0.3; y -= 3) {
      await pointer(px() + 10, y);
      await wait(16);
    }
    check('往上拖一小段：毯子被拉起来一点', (blanket()?.cover ?? 0) > 0.15 && !blanket()!.tucked, `覆盖 ${(blanket()?.cover ?? 0).toFixed(2)}`);
    // 在猫身边往旁边移开（不离开它身边，所以不算回来干活）
    await pointer(px() + 150, ground() - 30);
    await wait(1500);
    check('没拉完就移开：毯子滑回去消失，猫照睡', !blanket() && brain.state.activity === 'sleep');

    // 完整地从身下往上拖
    await pointer(px() - 6, ground() + 16);
    await wait(100);
    let maxCover = 0;
    for (let y = ground() + 16; y > ground() - headH() - 10; y -= 3) {
      await pointer(px() - 6, y);
      await watch(16, () => (maxCover = Math.max(maxCover, blanket()?.cover ?? 0)));
    }
    await wait(1200);
    check('从身下往上拖到下巴：毯子盖好', !!blanket()?.tucked && blanket()!.cover > 0.95, `覆盖 ${(blanket()?.cover ?? 0).toFixed(2)}`);
    check('盖好后满足地呼噜，仍在睡', brain.state.purring && brain.state.activity === 'sleep');

    // 手从猫身边慢慢挪开一点、再随便晃几下：盖着毯子睡得沉，不醒
    for (let i = 1; i <= 12; i++) {
      await pointer(px() + i * 20, ground() - 40);
      await wait(60);
    }
    for (let i = 0; i < 8; i++) {
      await pointer(px() + 240 + (i % 2 ? 6 : -6), ground() - 40 - i * 2);
      await wait(60);
    }
    check('在别处稍微动动鼠标：盖着毯子不醒', brain.state.activity === 'sleep' && !!blanket()?.tucked);
    // 回来干活：按键立刻醒，毯子滑落
    await key('a');
    await wait(300);
    check('一敲键盘就醒，毯子收走', brain.state.activity !== 'sleep' && !blanket(), brain.state.activity);

    // 菜单哄睡的猫，一样能盖
    brain.forceSleep();
    await wait(2500);
    await pointer(px() + 4, ground() + 16);
    await wait(100);
    for (let y = ground() + 16; y > ground() - headH() - 10; y -= 4) {
      await pointer(px() + 4, y);
      await wait(16);
    }
    await wait(800);
    check('菜单哄睡后也能盖毯子', !!blanket()?.tucked);
    brain.wake();
    await wait(800);
    check('叫醒后毯子收走', !blanket());
  }

  if (scenario === 'yarn-edges') {
    const inner = brain as unknown as {
      yarn: import('./core/yarn').YarnBall | null;
      yarnGame: { bats: number };
    };
    await wait(500);
    const [left, right] = world.desktopSpan;
    for (const side of [-1, 1] as const) {
      const wall = side < 0 ? left : right;
      for (const speed of [0, 180]) {
        const label = `${side < 0 ? '左' : '右'}侧 · ${speed ? '滚向边缘' : '停在边缘'}`;
        brain.prepareForHandover();
        world.setPetX(wall - side * 87);
        if (!brain.yarnNow() || !inner.yarn) {
          check(label, false, '没有进入追球');
          continue;
        }
        const ball = inner.yarn;
        const x = wall - side * (speed ? 43 : ball.r + 1);
        Object.assign(ball, { phase: 'loose', x, y: world.supportY - ball.r, vx: side * speed, vy: 0, grounded: true });
        let outwardBats = 0, escaped = false;
        for (let i = 0; i < 300; i++) {
          const previousBats = inner.yarnGame.bats;
          tick(1 / 60);
          const room = (wall - ball.x) * side;
          if (inner.yarnGame.bats > previousBats && room < 65 && ball.vx * side > 0) outwardBats++;
          if (room >= 145) { escaped = true; break; }
        }
        check(`${label}，猫把球带回空处`, escaped && inner.yarnGame.bats > 0);
        check(`${label}，拍球方向避开近墙`, outwardBats === 0, `朝墙挥中 ${outwardBats} 次`);
      }
    }
  }

  if (scenario === 'yarn') {
    brain.settings.quiet = true;
    type Ball = { phase: string; x: number; y: number; vx: number; vy: number; r: number; trail: number[]; grounded: boolean };
    type Game = { bats: number; goal: number; end: { kind: string; stage: number; t: number; flip: number } | null };
    const inner = brain as unknown as { yarn: Ball | null; yarnGame: Game; fx: { yarnWrap: { amount: number } | null } };
    const ball = () => inner.yarn;
    world.setPetX(world.area.x + world.area.w / 2);
    await wait(300);

    // 1) 挂在光标下、在猫头顶上晃：猫跳起来拍，球被拍得荡起来
    await pointer(world.petScreenX + 20, ground() - 190);
    await wait(100);
    check('拿出毛线球：挂在光标下，特效层显示', brain.yarnNow() && ball()?.phase === 'held' && brain.overlayMode === 'passive');
    check('有毛线球时不再扔小鱼干', (brain.feed(), (brain as unknown as { fish: unknown }).fish === null));
    let hopped = false;
    let swing = 0;
    const x0 = ball()!.x;
    await watch(1100, () => {
      hopped ||= brain.state.airborne > 10;
      if (ball()) swing = Math.max(swing, Math.abs(ball()!.x - x0));
    });
    check('挂着的球够不着：跳起来拍，球荡起来', hopped && swing > 8, `摆幅 ${swing.toFixed(0)}px`);

    // 2) 停手：球落下，在地上滚，边滚边松开线；猫追着拍
    const phases = new Set<string>();
    let trail = 0;
    let minR = 99;
    const acts = new Set<string>();
    // 一跑一停的次数：追球时在冲刺和原地急停之间来回切换，看起来就像卡顿
    let moving = false;
    let stopGo = 0;
    let chaseTime = 0;
    let lastT = brain.state.time;
    await watch(12000, () => {
      const b = ball();
      phases.add(b?.phase ?? '没了');
      acts.add(brain.state.activity);
      const v = Math.abs(brain.state.moveSpeed);
      if (brain.state.activity === 'chase' && b?.phase === 'loose' && !inner.yarnGame.end) {
        chaseTime += brain.state.time - lastT;
        if (!moving && v > 100) moving = true;
        else if (moving && v < 15) {
          moving = false;
          stopGo++;
        }
      }
      lastT = brain.state.time;
      if (b) {
        trail = Math.max(trail, b.trail.length / 2);
        minR = Math.min(minR, b.r);
      }
    });
    check('停手 → 球落下 → 在地上滚、拖出一条线', phases.has('loose') && trail > 5 && minR < 13, `线上 ${trail} 个点，球半径缩到 ${minR.toFixed(1)}`);
    check('猫追着拍了好几下', inner.yarnGame.bats >= 2 || !!inner.yarnGame.end || !ball(), `拍了 ${inner.yarnGame.bats} 下，动作：${[...acts].join(' → ')}`);
    // 每次停下多半是在球边挥一爪，正常约 1 秒一次；旧逻辑在球慢慢滚时一秒能急停两次以上
    check('追球是连贯的，不会一跑一停', stopGo <= chaseTime + 2,
      `${chaseTime.toFixed(1)} 秒里急停 ${stopGo} 次，拍了 ${inner.yarnGame.bats} 下`);
    const projected = projectOverlay(brain.overlayState, 2);
    if (ball()) check('特效层坐标换算包括地上的线', projected.yarn?.trail.length === ball()!.trail.length && projected.yarn!.x === ball()!.x * 2);

    // 3) 两种收尾
    for (const kind of ['tangle', 'hug'] as const) {
      inner.yarn = null;
      inner.yarnGame.end = null;
      await until(() => brain.state.activity === 'idle', 3000);
      await pointer(world.petScreenX + 80, ground() - 100);
      check(`再拿一个毛线球（${kind}）`, brain.yarnNow());
      // 光标挪远，免得停在脸旁边触发蹭脸、打断趴窝
      await pointer(world.area.x + 20, ground() - 520);
      const b = ball()!;
      Object.assign(b, { phase: 'loose', x: world.petScreenX + 90, y: ground() - b.r, vx: 0, vy: 0, grounded: true });
      inner.yarnGame.end = { kind, stage: 0, t: 0, flip: 0 };
      let wrap = 0;
      let spun = false;
      const seen = new Set<string>();
      await watch(7000, () => {
        wrap = Math.max(wrap, inner.fx.yarnWrap?.amount ?? 0);
        spun ||= brain.state.spin;
        seen.add(brain.state.activity);
      });
      if (kind === 'tangle') {
        check('缠成一团：原地转圈、线缠上身、抖毛甩掉', spun && wrap >= 0.99 && !ball() && !inner.fx.yarnWrap && !brain.playing,
          `缠线 ${wrap.toFixed(2)}，动作：${[...seen].join(' → ')}`);
      } else {
        check('抱球趴下：球停在爪子前，猫揣手休息', seen.has('loaf') && (ball()?.phase === 'rest' || ball()?.phase === 'fade') && !brain.playing,
          `动作：${[...seen].join(' → ')}，球 ${ball()?.phase ?? '没了'}`);
      }
    }
    brain.setLaser(true);
    check('打开激光笔时收起毛线球', !ball() && brain.laserOn);
    brain.setLaser(false);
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

  if (scenario === 'chase-screens' && world.monitors.length === 2) {
    await wait(400);
    world.mon = 0;
    world.surface = { kind: 'ground', mon: 0 };
    world.y = world.groundY;
    const [low, high] = world.monitors;
    world.setPetX(low.x + 40);
    const chase = brain as unknown as { runToward(x: number, speed: number, dt: number): void };
    let blockedSpeed = 0;
    for (let i = 0; i < 60; i++) {
      chase.runToward(low.x, 220, 1 / 144);
      blockedSpeed = Math.max(blockedSpeed, Math.abs(brain.state.moveSpeed));
    }
    check('144Hz 在外侧屏边停稳，脚底速度归零', blockedSpeed < 1, `最大速度 ${blockedSpeed.toFixed(1)}`);

    world.setPetX(high.x - 100);
    await pointer(high.x + 96, high.y + high.h - 20);
    brain.setLaser(true);
    (brain as unknown as { laser: { t: number } }).laser.t = 89.99;
    tick(1 / 60);
    check('激光游戏结束时在接缝前停下休息', !brain.laserOn && brain.state.activity === 'loaf' && world.mon === 0);
    brain.prepareForHandover();

    world.setPetX(high.x - 180);
    const toyX = high.x + 96, toyY = high.y + high.h;
    brain.feed();
    const food = (brain as unknown as { fish: { phase: string; x: number; y: number } }).fish;
    Object.assign(food, { phase: 'landed', x: toyX, y: toyY });
    check('追到交界处蹲下蓄力', await until(() => brain.state.activity === 'prepLeap', 3000));
    food.x = high.x - 90;
    food.y = low.y + low.h;
    tick(1 / 60);
    check('蓄力时目标退回本屏，猫收住跳跃继续追', brain.state.activity === 'chase' && world.onGround && world.mon === 0);
    Object.assign(food, { x: toyX, y: toyY });
    check('追逐高屏上的小鱼干时跃过两屏高差', await until(() => world.mon === 1 && world.onGround, 6000));
    check('抵达高屏后吃到小鱼干', await until(() => brain.state.activity === 'eat', 4000));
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

  if (scenario === 'handover') {
    brain.settings.quiet = false;
    brain.settings.roam = brain.settings.perch = true;
    world.setPetX(world.area.x + Math.round(world.area.w * 0.45));
    await wait(300);
    const startX = world.petScreenX;
    api.switchPet('siamese', 'tailPoke');
    tick(1 / 60);
    tick(1 / 60);
    check('切猫触发「拍尾抢班」演出', api.isHandover());
    await wait(2200);
    check('拍尾与对峙阶段仍在演出中', api.isHandover());
    check('拍尾换班结束并就地热切换到奶团子', await until(() => !api.isHandover(), 9500) && api.pet.id === 'siamese', `当前角色 ${api.pet.id}`);
    check('原地接班且特效层已收起', brain.state.activity === 'idle' && brain.overlayMode === 'off' && Math.abs(world.petScreenX - startX) < 2);

    fake.setHidden(false);
    fake.move(230, 304);
    await wait(200);
    brain.perchNow();
    check('跳上窗沿准备窗沿换班', await until(() => world.onLedge && brain.state.activity === 'idle', 8000));
    api.switchPet('orange', 'fishBribe');
    tick(1 / 60);
    check('窗沿上触发「小鱼干贿赂」换班', api.isHandover() && world.onLedge);
    check('小鱼干贿赂完成后仍稳稳站在窗沿上', await until(() => !api.isHandover(), 9500) && api.pet.id === 'orange' && world.onLedge && brain.state.activity === 'idle',
      `当前角色 ${api.pet.id}`);

    api.switchPet('ragdoll', 'highFive');
    tick(1 / 60);
    check('窗沿上触发「击掌交接」换班', api.isHandover() && world.onLedge);
    check('击掌交接完成后热切换到泡芙且仍在窗沿上', await until(() => !api.isHandover(), 9500) && api.pet.id === 'ragdoll' && world.onLedge && brain.state.activity === 'idle',
      `当前角色 ${api.pet.id}`);
  }

  console.log(`SELFTEST [${scenario}]:\n` + log.join('\n'));
  const failed = log.filter((l) => l.startsWith('✗'));
  console.log(errors.length || failed.length ? `SELFTEST FAIL: ${failed.length} 项未通过 ${errors.join('\n')}` : 'SELFTEST OK');
}
void run();
