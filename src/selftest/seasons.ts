import type { Brain } from '../core/brain';
import { festivalOf, lookOf, resolveSeason, seasonOf } from '../core/season';
import type { World } from '../core/world';
import type { WinInfo } from '../platform';
import { projectOverlay } from '../platform/overlay';

type Check = (name: string, ok: boolean, details?: string) => void;
interface Desktop {
  win: WinInfo & { hidden: boolean };
  move(x: number, y: number): void;
  setHidden(hidden: boolean): void;
}
interface Plant { id: number; species: string; u: number; growth: number; shown: number; angle: number }
interface Guest { kind: string; phase: string; x: number; y: number }
interface G {
  plants: Plant[]; host: number | null; alpha: number; season: string; animating: boolean; visible: boolean; needsOverlay: boolean;
  particles: { kind: string; x: number; y: number; behind?: boolean }[]; butterfly: Guest | null; fireflies: unknown[];
  cover: { mean: number; depth: number[]; empty: boolean; at(off: number): number }; ice: [number, number]; night: boolean | null;
  nextButterflyAt: number; nextWeatherAt: number; nextFirefliesAt: number; coverHoldUntil: number; wateredAt: number; weather: unknown;
  save: { plants: { id: number; species: string; growth: number }[]; cover?: { season: string; level: number } };
  addPlant(species: string, u: number, growth: number): Plant; feed(amount: number): string[];
  takeDirty(): boolean; festival: string | null;
}

/** 四季窗沿：换季规则、积雪与脚印、扫雪、甩雪、雪猫、秋叶、雷阵雨、访客、节日 */
export function checkSeasons(brain: Brain, world: World, tick: (dt: number) => void, fake: Desktop, check: Check) {
  const s = brain.state;
  const inner = brain as unknown as { garden: G; feedGarden(a: number): void; butterflyWatch: boolean; go(a: string): void };
  const g = inner.garden;
  const advance = (seconds: number, each?: () => void) => {
    for (let i = 0; i < seconds * 60; i++) { tick(1 / 60); each?.(); }
  };
  const until = (done: () => boolean, seconds: number) => {
    for (let i = 0; i < seconds * 60 && !done(); i++) tick(1 / 60);
    return done();
  };
  // 这一段只看花圃：别的自发节目、天气和访客都推到很久以后，需要时再单独放出来
  const hush = () => {
    Object.assign(brain as unknown as Record<string, number>, { nextCupPrank: 1e9, nextFishing: 1e9, nextHeistAt: 1e9, nextYarnAt: 1e9, nextGardenAt: 1e9, nextTrickAt: 1e9, nextFlowerSniff: 1e9, nextCloseThreatAt: 1e9, nextWalkStretchAt: 1e9 });
    g.nextButterflyAt = g.nextWeatherAt = g.nextFirefliesAt = 1e9;
  };
  // 搭子串门会打断手头的动作，这里不请客
  brain.canStartVisit = () => false;
  /** 让猫踏实待着：坐在原地不散步 */
  const stay = () => { hush(); brain.settings.roam = false; };

  /** 等猫闲下来再点按钮，和人看着它忙完再点一样 */
  let answer = '';
  const press = (kind: 'plant' | 'water' | 'pick') => {
    until(() => s.activity === 'idle', 20);
    return (answer = brain.gardenNow(kind));
  };

  // —— 规则 ——
  const day = (m: number, d: number, y = 2026) => new Date(y, m - 1, d, 12);
  check('3、6、9、12 月换季', seasonOf(day(2, 28)) === 'winter' && seasonOf(day(3, 1)) === 'spring' && seasonOf(day(6, 1)) === 'summer' &&
    seasonOf(day(8, 31)) === 'summer' && seasonOf(day(9, 1)) === 'autumn' && seasonOf(day(12, 1)) === 'winter');
  // 2027 年春节是 2 月 6 日，2026 年是 2 月 17 日
  check('节日：圣诞与农历新年', festivalOf(day(12, 24)) === 'christmas' && festivalOf(day(12, 28)) === null &&
    festivalOf(day(2, 17)) === 'lunarNewYear' && festivalOf(day(2, 6, 2027)) === 'lunarNewYear' && festivalOf(day(1, 5)) === null && festivalOf(day(7, 1)) === null,
    `${festivalOf(day(2, 17))} / ${festivalOf(day(2, 6, 2027))}`);
  check('手动选的季节优先；夏天的窗沿不挂圣诞灯', resolveSeason('summer', day(12, 24)).season === 'summer' &&
    resolveSeason('summer', day(12, 24)).festival === null && resolveSeason('auto', day(12, 24)).festival === 'christmas');
  const looks = [1, 2, 3, 4, 5, 6, 7, 8].map((id) => lookOf('winter', id));
  check('冬天雪猫之间夹着蜡梅和红果，没有两只雪猫挨着种下', looks.every((l, i) => !i || !(l === 'snowcat' && looks[i - 1] === 'snowcat')) &&
    new Set(looks).size === 3, looks.join(' '));

  // —— 春天种下，冬天换装 ——
  brain.settings.quiet = false;
  brain.settings.sound = false;
  brain.settings.roam = brain.settings.perch = true;
  hush();
  fake.setHidden(false);
  fake.win.w = 620;
  fake.move(240, 330);
  world.setPetX(fake.win.x + 300);
  advance(0.4);
  brain.perchNow();
  check('春天没种东西：猫坐上窗沿，不必开特效层', until(() => world.onLedge && s.activity === 'idle', 8) && brain.overlayMode === 'off');

  brain.setSeason('winter');
  stay();
  check('冬天没种东西：坐上去就积薄薄一层雪', until(() => !g.cover.empty && !g.animating, 8) && g.cover.mean > 0.35 && g.cover.mean < 0.7 && g.host === fake.win.hwnd,
    `平均 ${g.cover.mean.toFixed(2)} 层`);
  advance(1);
  let redraws = 0;
  const take = g.takeDirty.bind(g);
  g.takeDirty = () => { const d = take(); if (d) redraws++; return d; };
  advance(60);
  g.takeDirty = take;
  check('雪积得很慢：一分钟里只重画寥寥几次', redraws > 0 && redraws < 40, `${redraws} / 3600 帧，平均 ${g.cover.mean.toFixed(2)} 层`);
  const depthAt = (x: number) => g.cover.at(x - fake.win.x);
  advance(420);
  check('陪着它，积雪越来越厚，窗角挂出冰凌', g.cover.mean > 1.6 && g.ice[0] > 0.3 && g.ice[1] > 0.3, `平均 ${g.cover.mean.toFixed(2)} 层，冰凌 ${g.ice.map((v) => v.toFixed(2)).join(' / ')}`);
  check('猫坐着的地方陷下去一点', depthAt(world.petScreenX) < g.cover.mean - 0.3, `身下 ${depthAt(world.petScreenX).toFixed(2)} 层`);

  // 脚印
  const from = world.petScreenX;
  const before = [...g.cover.depth];
  for (let i = 0; i < 90; i++) {
    world.moveX(1.4);
    s.moveSpeed = 84;
    tick(1 / 60);
  }
  const prints = g.cover.depth.filter((d, i) => i * 6 > from - fake.win.x + 34 && i * 6 < world.petScreenX - fake.win.x - 34 && d < before[i] * 0.7).length;
  check('走过去留下一串脚印', prints >= 2, `${prints} 个`);

  // 睡觉压出坑
  brain.forceSleep();
  advance(6);
  const cx = world.petScreenX;
  check('趴下睡觉，压出一个猫形的坑', s.activity === 'sleep' && depthAt(cx) < 0.5 && depthAt(cx + 60) > 1, `坑里 ${depthAt(cx).toFixed(2)}，旁边 ${depthAt(cx + 60).toFixed(2)}`);
  brain.wake();
  until(() => s.activity === 'idle', 6);

  // 小山雀
  g.nextButterflyAt = 0;
  brain.settings.quiet = false;
  let landed = false, watched = false;
  const came = until(() => !!g.butterfly, 2);
  const kind = g.butterfly?.kind;
  until(() => {
    landed ||= g.butterfly?.phase === 'land';
    watched ||= inner.butterflyWatch;
    return !g.butterfly;
  }, 24);
  check('飞来一只小山雀，落在雪地里，猫盯着看', came && kind === 'tit' && landed && watched && !g.butterfly);
  until(() => s.activity === 'idle', 20);
  stay();

  // 一小阵雪
  g.nextWeatherAt = 0;
  let flakes = 0;
  advance(4, () => { flakes = Math.max(flakes, g.particles.filter((q) => q.kind === 'flake').length); });
  const stops = until(() => !g.weather && !g.particles.length, 30);
  check('飘一小阵雪就停，之后窗沿恢复静止', flakes > 8 && stops && !g.animating, `最多 ${flakes} 片`);
  check('下一阵雪在几分钟以后', g.nextWeatherAt > s.time + 200, `${Math.round(g.nextWeatherAt - s.time)} 秒后`);

  // 拖窗口、甩窗口
  g.nextWeatherAt = 1e9;
  const thick = g.cover.mean;
  let clumps = 0, inside = 0;
  // 一秒半来回一趟的寻常拖动
  for (let i = 0; i < 60; i++) {
    fake.move(240 + Math.round(Math.sin(i * 0.3) * 75), 330);
    advance(1 / 30, () => {
      clumps = Math.max(clumps, g.particles.filter((q) => q.kind === 'clump').length);
      inside += g.particles.filter((q) => (q.kind === 'clump' || q.kind === 'flake') && !q.behind).length;
    });
  }
  check('拖窗口：雪一块块往下滑，掉到窗口背后', clumps > 0 && g.cover.mean < thick && g.cover.mean > 0.2 && inside === 0,
    `${thick.toFixed(2)} → ${g.cover.mean.toFixed(2)} 层`);
  until(() => world.onLedge && s.activity === 'idle' && !g.animating, 12);
  if (!world.onLedge) { brain.settings.perch = true; brain.perchNow(); until(() => world.onLedge && s.activity === 'idle', 10); }
  stay();
  g.cover.depth = g.cover.depth.map(() => 2);
  // 抓着标题栏使劲晃：一秒四个来回
  for (let i = 0; i < 36; i++) {
    fake.move(240 + Math.round(Math.sin(i * 0.84) * 130), 330);
    advance(2 / 60);
  }
  advance(0.4);
  check('猛甩窗口：整片雪掉光，冰凌也断了', g.cover.mean < 0.1 && g.ice[0] === 0 && g.ice[1] === 0, `剩 ${g.cover.mean.toFixed(2)} 层`);
  fake.move(240, 330);
  until(() => !g.animating && s.activity === 'idle', 12);

  // —— 雪猫 ——
  brain.settings.roam = true;
  world.setPetX(fake.win.x + 300);
  advance(0.5);
  hush();
  press('plant');
  const steps: string[] = [];
  const built = until(() => {
    const now = `${s.activity}@${Math.round(world.petScreenX)}${world.onLedge ? '窗' : ''}`;
    if (steps[steps.length - 1]?.split('@')[0] !== s.activity) steps.push(now);
    return g.plants.length === 1 && s.activity === 'idle';
  }, 18);
  check('点「堆雪景」：跳上窗沿堆起来', answer === 'ok' && built, `${answer} ${steps.join(' → ')}`);
  if (!built) return;
  // 之后都在窗沿上进行：不让它自己散步跳下去
  stay();
  const view = () => brain.overlayState.garden!;
  check('堆出来的是雪猫，存档里仍是它的铃兰', view().plants[0].look === 'snowcat' && g.save.plants[0].species === 'lily');
  inner.feedGarden(3);
  advance(2);
  check('雪猫拆不得：摘一枝会说明原因', press('pick') === 'noPick');
  const plum = g.addPlant('sunflower', 0.62, 3);
  advance(1.2);
  check('旁边长出蜡梅', view().plants.find((p) => p.species === 'sunflower')?.look === 'wintersweet');
  const snowBefore = g.cover.mean;
  let cloudKind = '';
  const watered = press('water') === 'ok' && until(() => {
    cloudKind = view()?.cloud?.kind ?? cloudKind;
    return s.activity === 'idle' && g.wateredAt > 0;
  }, 12);
  advance(4);
  check('「飘雪」拍出雪云，积雪厚了一点', watered && cloudKind === 'snow' && g.cover.mean > snowBefore, `${snowBefore.toFixed(2)} → ${g.cover.mean.toFixed(2)}`);
  const trail: string[] = [];
  const picked = press('pick');
  const worn = until(() => {
    if (trail[trail.length - 1] !== s.activity) trail.push(s.activity);
    return s.earFlower === 'wintersweet' && s.activity === 'idle';
  }, 12);
  check('摘一枝蜡梅别在耳边', picked === 'ok' && worn && plum.growth < 2, `${picked} ${s.earFlower} 长势 ${plum.growth.toFixed(2)} ${trail.join('→')}`);

  g.coverHoldUntil = -1e9;
  until(() => g.cover.mean > 0.3, 6);
  const count = g.plants.length;
  check('扫雪：只扫雪，雪猫和蜡梅都还在', brain.gardenClear() === 'swept' && until(() => g.cover.mean < 0.05, 3) && g.plants.length === count);
  advance(20);
  check('刚扫干净，不会马上又积回来', g.cover.mean < 0.05);

  // 存档
  const saved = g.save;
  check('存档里植株和长势都没变样', saved.plants.length === count && saved.plants[0].species === 'lily' && saved.plants[0].growth >= 2.85);

  // 特效层换算
  const gd = view();
  const moved = projectOverlay({ laser: false, fish: null, garden: gd } as never, 2, { x: 10, y: 20 }).garden!;
  check('特效层换算后，积雪仍对齐窗沿', moved.ledge!.x === (gd.ledge!.x - 10) * 2 && moved.cover!.cell * moved.size! * moved.cover!.depth.length >= moved.ledge!.w &&
    moved.cover!.depth.length === Math.ceil(gd.ledge!.w / 6));

  // —— 秋天 ——
  brain.setSeason('autumn');
  hush();
  advance(2.5);
  check('换到秋天：雪猫变回秋天的样子，铺上落叶', view().plants.every((p) => ['mum', 'pumpkin', 'maple'].includes(p.look!)) && g.cover.mean > 0.3 && !view().ice,
    `${view().plants.map((p) => p.look).join(' ')}，平均 ${g.cover.mean.toFixed(2)} 层，alpha ${g.alpha.toFixed(2)}，猫身下 ${depthAt(world.petScreenX).toFixed(2)}`);
  g.wateredAt = 0;
  let leaves = 0, bent = 0;
  const gusted = press('water') === 'ok' && until(() => {
    leaves = Math.max(leaves, g.particles.filter((q) => q.kind === 'leaf').length);
    cloudKind = view()?.cloud?.kind ?? cloudKind;
    bent = Math.max(bent, ...g.plants.map((p) => Math.abs(p.angle)));
    return s.activity === 'idle' && g.wateredAt > 0;
  }, 12);
  check('「吹秋风」：卷来落叶，花草跟着弯腰', gusted && cloudKind === 'wind' && leaves > 3 && bent > 0.1, `${answer}，${leaves} 片叶子，最大倾角 ${bent.toFixed(2)}`);
  inner.feedGarden(3);
  until(() => !g.animating, 8);
  g.nextButterflyAt = 0;
  check('秋天来的是红蜻蜓', until(() => !!g.butterfly, 2) && g.butterfly!.kind === 'dragonfly');
  until(() => !g.butterfly && s.activity === 'idle', 30);

  // —— 夏天 ——
  brain.setSeason('summer');
  hush();
  g.night = true;
  advance(1.5);
  check('换到夏天：花都开回来了', view().plants.every((p) => p.look === 'flower') && !view().cover && view().plants.length === count);
  g.wateredAt = 0;
  let flash = 0;
  const stormed = press('water') === 'ok' && until(() => {
    cloudKind = view()?.cloud?.kind ?? cloudKind;
    flash = Math.max(flash, view()?.cloud?.flash ?? 0);
    return s.activity === 'idle' && g.wateredAt > 0;
  }, 12);
  advance(0.2);
  check('雷阵雨：乌云里闪一下，留下小水洼', stormed && cloudKind === 'storm' && flash > 0.5 && (view().wet ?? 0) > 0.8, `${stormed} ${cloudKind} 闪光 ${flash.toFixed(2)} 水洼 ${view().wet}`);
  inner.feedGarden(3);
  until(() => !g.animating, 8);
  g.nextFirefliesAt = 0;
  const lit = until(() => (view().fireflies ?? []).some((f) => f.glow > 0.4), 5);
  check('夏夜飞来萤火虫，过一会儿自己散去', lit && until(() => !g.fireflies.length, 40));
  until(() => s.activity === 'idle', 20);

  // —— 挂在窗沿下的动作：雪和植株不能挡在猫前面 ——
  brain.setSeason('winter');
  stay();
  g.coverHoldUntil = -Infinity;
  const near = (half: number) => {
    const at = world.petScreenX - fake.win.x;
    return { snow: Math.max(0, ...g.cover.depth.filter((_, i) => Math.abs((i + 0.5) * 6 - at) < half)), plants: view().plants.filter((p) => Math.abs(p.x - world.petScreenX) < half && p.pop > 0.02).length };
  };
  for (const id of ['chinUp', 'airDry', 'tightrope'] as const) {
    until(() => s.activity === 'idle' && world.onLedge && near(50).snow > 0.3 && !g.animating, 20);
    const before = near(60);
    const begun = brain.trickNow(id) && until(() => s.trick?.id === id && s.trick.time > 1, 15);
    if (id === 'tightrope' && s.trick) Object.assign(s.trick, { fellAt: s.trick.time, time: 8.2 });
    advance(id === 'tightrope' ? 0.4 : 1.2);
    let worst = 0;
    const from = s.trick?.time ?? 0;
    until(() => { const n = near(60); worst = Math.max(worst, n.snow, n.plants); return !s.trick || s.trick.time > (id === 'tightrope' ? 10 : 6.9); }, 10);
    const back = until(() => s.activity === 'idle' && near(50).snow > 0.3 && view().plants.length === count && view().plants.every((p) => p.pop > 0.99), 20);
    check(`${id}：垂下去时雪和植株都让开，爬回来后恢复`, begun && from > 1 && worst === 0 && back, `之前 雪${before.snow.toFixed(1)} 植株${before.plants} 挡住 ${worst.toFixed(2)}`);
  }

  // —— 过节与收尾 ——
  brain.setSeason('spring');
  hush();
  advance(1.5);
  check('换到春天：植株和最初种下的一样', g.plants.length === count && g.plants[0].species === 'lily' && view().plants.every((p) => p.look === 'flower'));
  check('春天的清扫照旧化作花瓣雨', brain.gardenClear() === 'ok' && g.plants.length === 0);
  check('花瓣落尽，特效层收起', until(() => brain.overlayMode === 'off', 14));

  brain.setSeason('winter');
  stay();
  until(() => g.cover.mean > 0.3 && !g.animating, 8);
  brain.settings.perch = true;
  brain.dropFromSky();
  world.setPetX(fake.win.x + fake.win.w + 170);
  until(() => !world.onLedge && s.activity === 'idle', 10);
  const lingering = brain.overlayMode === 'passive';
  check('猫走开一会儿，没种东西的窗沿雪自己化掉', lingering && until(() => brain.overlayMode === 'off', 130), `${lingering ? '' : '离开时雪已经没了'} ${brain.overlayMode} ${g.cover.mean.toFixed(2)} ${s.activity}`);
}
