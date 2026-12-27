import './panel.css';
import { getPet } from '../pets/registry';
import { createCustomPet } from '../pets/custom/definition';
import { parsePetProfile } from '../pets/custom/profile';
import { DEFAULT_BED, type BedId } from '../core/bed';
import { drawBedPreview } from '../pets/sumi/beds';
import type { Season, SeasonSetting } from '../core/season';
import { ACCESSORY_META, FOCUS_BREAK, TREASURE_META } from '../core/companion';
import type { AccessoryId, Activity, TreasureId } from '../pets/types';
import { makeAvatar, paintStill } from './avatar';
import { mountCustomEditor } from './custom-editor';
import { mountAgentBuddy } from './agent-buddy';
import { icon, type Icon } from './icons';
import {
  resting,
  type BooleanSetting,
  type PanelCommand,
  type PanelReply,
  type PanelState,
  type PetAction,
  type RequestPanel,
} from './model';
import { playPrinterSfx } from './printer-sfx';
import { gauges, template } from './template';
import { paintTheme } from './themes';
import { copyWeeklyTicket, makeWeeklyTicket, saveWeeklyTicket, type WeeklyTicket } from './report';

const activityLabels: Record<Activity, string> = {
  idle: '安静陪着你',
  walk: '正在散步',
  loaf: '揣着小爪休息',
  sleep: '正在做梦',
  nest: '正在铺窝踩奶',
  groom: '正在洗脸',
  legLick: '举着腿认真舔毛',
  trick: '正在表演拿手绝活',
  heist: '鬼鬼祟祟的，不知道在搬什么',
  garden: '在窗沿上忙活',
  stretch: '正在伸懒腰',
  yawn: '打了个哈欠',
  petted: '正在呼噜',
  nuzzle: '过来蹭蹭你',
  typing: '正在陪你打字',
  hunt: '盯上了什么',
  pounce: '扑过去了',
  startled: '有点受惊',
  angry: '生着闷气',
  sulk: '正在闹别扭',
  dragged: '被你拎起来了',
  falling: '准备落地',
  eat: '正在吃小鱼干',
  prepLeap: '准备起跳',
  leap: '轻轻一跃',
  peek: '探头看着你',
  cupPush: '盯上了窗边的水杯',
  cardboardBox: '在任务栏玩纸箱',
  chase: '正在追逐',
  facepaw: '用小爪捂着脸',
  threatClose: '举爪威胁关闭键',
  fishing: '在窗沿上钓鱼',
  ledgeHang: '双爪扒在窗沿边缘',
  bellyUp: '翻过来露出肚皮',
};

type GardenTile = readonly [string, Icon, string];
/** 小花圃的四个按钮跟着季节换名字：种花 / 堆雪景，浇水 / 飘雪…… */
const GARDEN_TILES: Record<Season, Record<'gardenPlant' | 'gardenWater' | 'gardenPick' | 'gardenClear', GardenTile>> = {
  spring: {
    gardenPlant: ['种花', 'sprout', '跳上窗口上沿，刨土、放种子、浇水，种下一棵小嫩芽'],
    gardenWater: ['浇水', 'waterCan', '拍一朵小雨云飘过窗沿下阵小雨，让花草长得快一点'],
    gardenPick: ['摘一朵', 'flower', '摘一朵开好的花，别在它耳边'],
    gardenClear: ['清扫', 'broom', '轻轻一扫，把窗沿上的花化作花瓣雨收起'],
  },
  summer: {
    gardenPlant: ['种花', 'sprout', '跳上窗口上沿，刨土、放种子、浇水，种下一棵小嫩芽'],
    gardenWater: ['雷阵雨', 'storm', '拍一朵乌云飘过窗沿，下一场带闪电的雷阵雨，草间会留下小水洼'],
    gardenPick: ['摘一朵', 'flower', '摘一朵开好的花，别在它耳边'],
    gardenClear: ['清扫', 'broom', '轻轻一扫，把窗沿上的花化作花瓣雨收起'],
  },
  autumn: {
    gardenPlant: ['种一棵', 'sprout', '跳上窗沿种一棵：小菊花、小南瓜或枫树苗。开春以后会开成它原来的花'],
    gardenWater: ['吹秋风', 'wind', '招来一阵秋风吹过窗沿，带来一地落叶，也让它们长得快一点'],
    gardenPick: ['摘一朵', 'mapleLeaf', '摘一朵菊花或一片枫叶，别在它耳边'],
    gardenClear: ['扫落叶', 'broom', '用尾巴把落叶扫下窗沿；没有落叶时，会把种着的收走'],
  },
  winter: {
    gardenPlant: ['堆雪景', 'snowCat', '跳上窗沿堆一只像它自己的雪猫，有时是一枝蜡梅或一丛红果。开春以后会开成它原来的花'],
    gardenWater: ['飘雪', 'snowfall', '拍一朵雪云飘过窗沿，积雪厚一点，雪猫也长得快一点'],
    gardenPick: ['摘一枝', 'berries', '摘一枝蜡梅或一颗红果，别在它耳边'],
    gardenClear: ['扫雪', 'broom', '用尾巴把积雪扫下窗沿；没有积雪时，会把堆着的收走'],
  },
};
const SEASON_NAMES: Record<Season, string> = { spring: '春天', summer: '夏天', autumn: '秋天', winter: '冬天' };

type ActiveView = 'main' | 'pocket' | 'ticket' | 'custom' | 'agent';
type PocketTab = 'wardrobe' | 'bed' | 'treasure';

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function mountPanel(
  root: HTMLElement,
  request: RequestPanel,
  leave: (reason?: PanelReply['desktop']) => void | Promise<void>,
  onEditChange?: (editing: boolean) => void,
) {
  root.classList.add('den');
  root.innerHTML = template();
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const card = find('.card'),
    viewMain = find('.view-main'),
    viewPocket = find('.view-pocket'),
    viewCustom = find('.view-custom'),
    viewAgent = find('.view-agent'),
    viewTicket = find('.view-ticket'),
    status = find('#activity'),
    toast = find('.toast');
  const stroke = find<HTMLButtonElement>('.tile.stroke'),
    rest = find<HTMLButtonElement>('.tile.sleep'),
    laser = find<HTMLButtonElement>('.tile.laser'),
    focusBar = find<HTMLButtonElement>('.focus-bar'),
    focusLabel = find('.focus-label'),
    focusMeta = find('.focus-meta'),
    visibility = find<HTMLButtonElement>('.visibility');
  const volume = find<HTMLInputElement>('#den-volume');
  const sizer = find<HTMLInputElement>('#den-size'),
    sizeWord = find<HTMLOutputElement>('.size-word');
  const settings = [...root.querySelectorAll<HTMLInputElement>('input[data-setting]')];
  const seasonPicks = [...root.querySelectorAll<HTMLButtonElement>('button[data-season]')];
  const wardrobeCards = [...root.querySelectorAll<HTMLButtonElement>('button[data-accessory]')];
  const bedCards = [...root.querySelectorAll<HTMLButtonElement>('button[data-bed]')];
  let bedsPainted = false;
  const treasureRows = [...root.querySelectorAll<HTMLElement>('.treasure-row[data-treasure]')];
  const treasureLead = find('#treasure-lead');
  const pocketTabs = [...root.querySelectorAll<HTMLButtonElement>('[data-pocket-tab]')];
  const pocketPanes = [...root.querySelectorAll<HTMLElement>('[data-pocket-pane]')];
  const printerMachine = find('#printer-machine'),
    printerStatus = find('#printer-status'),
    printerTray = find('#printer-tray'),
    ticketPaper = find('#ticket-paper'),
    reportImage = find<HTMLImageElement>('#report-image'),
    reprintBtn = find<HTMLButtonElement>('[data-ticket-reprint]');
  const actions = [...root.querySelectorAll<HTMLButtonElement>('button[data-act]')];
  const pickers = [...root.querySelectorAll<HTMLButtonElement>('button[data-pet]')];
  const setAvatar = makeAvatar(find<HTMLCanvasElement>('.avatar-pet'));
  const customOption = find<HTMLButtonElement>('[data-pet="custom"]');
  const switcher = find<HTMLButtonElement>('.pet-switch'),
    list = root.querySelector<HTMLElement>('.pet-list');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let facesPainted = false;
  let customFaceDirty = true;
  const agentBuddy = mountAgentBuddy(viewAgent, () => state?.petId ?? 'sumi');

  function showList(open: boolean) {
    if (!list || list.hidden === !open) return;
    list.hidden = !open;
    switcher.setAttribute('aria-expanded', String(open));
    if (open && !facesPainted) {
      facesPainted = true;
      list.querySelectorAll<HTMLCanvasElement>('canvas[data-face]').forEach((c) => paintStill(c, c.dataset.face!));
    }
    if (open && customFaceDirty && state?.customPet) {
      paintStill(customOption.querySelector('canvas')!, createCustomPet(state.customPet));
      customFaceDirty = false;
    }
    if (open) list.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  }

  let state: PanelState | undefined,
    mutating = false,
    polling = false,
    generation = 0,
    online = false,
    toastTimer = 0,
    editingVolume = false;
  let activeView: ActiveView = 'main';
  let pocketTab: PocketTab = 'wardrobe';
  let ticketVariant = 0;
  let weeklyTicket: WeeklyTicket | null = null;
  let printTimers: number[] = [];
  let tearTimer = 0;

  function clearPrintTimers() {
    for (const id of printTimers) clearTimeout(id);
    printTimers = [];
  }

  function resetTicketTilt() {
    ticketPaper.style.removeProperty('--rx');
    ticketPaper.style.removeProperty('--ry');
    ticketPaper.style.removeProperty('--gx');
    ticketPaper.style.removeProperty('--gy');
  }

  function sfxPrefs() {
    return {
      enabled: state?.settings.sound ?? true,
      volume: state?.settings.volume ?? 0.6,
    };
  }

  function printTicket(nextVariant: boolean) {
    if (!state) return;
    clearPrintTimers();
    clearTimeout(tearTimer);
    ticketPaper.classList.remove('tearing');
    resetTicketTilt();
    if (nextVariant) ticketVariant += 1;

    weeklyTicket = makeWeeklyTicket(state.petId, state.companion, ticketVariant);
    printerMachine.style.setProperty('--stamp-top', `${(weeklyTicket.stampTop * 100).toFixed(2)}%`);
    printerTray.scrollTop = 0;

    if (reducedMotion.matches) {
      reportImage.src = weeklyTicket.dataUrl;
      printerMachine.dataset.phase = 'ready';
      printerStatus.textContent = `本周称号 · ${weeklyTicket.badgeTitle}`;
      reprintBtn.disabled = false;
      return;
    }

    const { enabled, volume: vol } = sfxPrefs();
    reprintBtn.disabled = true;
    reportImage.src = weeklyTicket.cleanUrl;
    printerMachine.dataset.phase = 'idle';
    void printerMachine.offsetWidth;
    printerMachine.dataset.phase = 'printing';
    printerStatus.textContent = '正在打印本周小票…';
    playPrinterSfx('feed', enabled, vol);

    const tStamp = window.setTimeout(() => {
      if (activeView !== 'ticket') return;
      printerMachine.dataset.phase = 'stamping';
      printerStatus.textContent = '盖下猫爪认证章…';
      playPrinterSfx('stamp', enabled, vol);
    }, 1050);

    const tReady = window.setTimeout(() => {
      if (activeView !== 'ticket' || !weeklyTicket) return;
      reportImage.src = weeklyTicket.dataUrl;
      printerMachine.dataset.phase = 'ready';
      printerStatus.textContent = `本周称号 · ${weeklyTicket.badgeTitle}`;
      reprintBtn.disabled = false;
    }, 1350);

    printTimers.push(tStamp, tReady);
  }

  function playTearFeedback() {
    const { enabled, volume: vol } = sfxPrefs();
    playPrinterSfx('tear', enabled, vol);
    clearTimeout(tearTimer);
    ticketPaper.classList.remove('tearing');
    void ticketPaper.offsetWidth;
    ticketPaper.classList.add('tearing');
    if (weeklyTicket) {
      printerStatus.textContent = '已撕下小票！';
      tearTimer = window.setTimeout(() => {
        ticketPaper.classList.remove('tearing');
        if (weeklyTicket && printerMachine.dataset.phase === 'ready') {
          printerStatus.textContent = `本周称号 · ${weeklyTicket.badgeTitle}`;
        }
      }, 620);
    }
    void request({ type: 'act', action: 'ticketCelebrate' }).catch(() => {});
  }

  function setView(nextView: ActiveView, tab: PocketTab = pocketTab) {
    const wasEditing = activeView === 'custom';
    activeView = nextView;
    pocketTab = tab;
    if (nextView !== 'main') showList(false);
    if (nextView !== 'ticket') {
      clearPrintTimers();
      clearTimeout(tearTimer);
      weeklyTicket = null;
      reportImage.removeAttribute('src');
      ticketPaper.classList.remove('tearing');
      resetTicketTilt();
    }

    viewMain.hidden = nextView !== 'main';
    viewPocket.hidden = nextView !== 'pocket';
    viewTicket.hidden = nextView !== 'ticket';
    viewCustom.hidden = nextView !== 'custom';
    viewAgent.hidden = nextView !== 'agent';
    if (nextView === 'agent') agentBuddy.open();
    else agentBuddy.close();
    if (wasEditing !== (nextView === 'custom')) {
      onEditChange?.(nextView === 'custom');
      if (nextView === 'custom') editor.open(state?.customPet ?? null, state?.petId === 'custom');
      else editor.close();
    }

    if (nextView === 'pocket') {
      if (state) updatePocket(state);
      if (tab === 'bed') paintBeds();
      available();
      viewPocket.classList.remove('pocket-enter');
      void viewPocket.offsetWidth;
      viewPocket.classList.add('pocket-enter');
      for (const btn of pocketTabs) {
        btn.setAttribute('aria-selected', String(btn.dataset.pocketTab === tab));
      }
      for (const pane of pocketPanes) {
        pane.hidden = pane.dataset.pocketPane !== tab;
      }
    } else if (nextView === 'ticket') {
      viewTicket.classList.remove('pocket-enter');
      void viewTicket.offsetWidth;
      viewTicket.classList.add('pocket-enter');
      printTicket(false);
    }
  }

  function announce(text: string) {
    clearTimeout(toastTimer);
    toast.textContent = text;
    toast.classList.add('shown');
    toastTimer = window.setTimeout(() => toast.classList.remove('shown'), 2800);
  }
  const showVolume = (n: number) => volume.style.setProperty('--level', `${n}%`);
  /** 用一个词代替百分比：用户只需要知道「多大」。 */
  function showSize(percent: number) {
    const min = Number(sizer.min),
      max = Number(sizer.max);
    sizer.style.setProperty('--level', `${((percent - min) / (max - min)) * 100}%`);
    sizeWord.value = percent <= 55 ? '小巧' : percent <= 70 ? '适中' : percent <= 85 ? '大只' : '超大';
  }
  let wantedSize: number | null = null,
    editingSize = false;
  function flushSize() {
    if (wantedSize === null || mutating || !online) return;
    const value = wantedSize / 100;
    wantedSize = null;
    void send({ type: 'set', key: 'size', value });
  }
  function available() {
    const ready = online && !mutating && !!state;
    actions.forEach((button) => (button.disabled = !ready));
    pickers.forEach((button) => (button.disabled = !ready));
    if (list) switcher.disabled = !ready;
    settings.forEach((input) => (input.disabled = !ready));
    seasonPicks.forEach((button) => (button.disabled = !ready));
    if (activeView === 'pocket') {
      bedCards.forEach((button) => (button.disabled = !ready));
      wardrobeCards.forEach((button) => (button.disabled = !ready || button.dataset.locked === 'true'));
      root.querySelectorAll<HTMLButtonElement>('[data-pin-treasure]').forEach((button) => {
        button.disabled = !ready;
      });
    }
    volume.disabled = !ready || !state?.settings.sound;
    sizer.disabled = !online || !state;
    card.classList.toggle('offline', !online);
  }
  function setTile(button: HTMLButtonElement, action: PetAction, name: string, glyph: Parameters<typeof icon>[0], hint: string) {
    if (button.dataset.act === action && button.dataset.glyph === glyph) return;
    button.dataset.act = action;
    button.dataset.glyph = glyph;
    button.title = hint;
    button.querySelector('.tile-icon')!.innerHTML = icon(glyph);
    button.querySelector('.tile-name')!.textContent = name;
  }

  function goalProgress(id: AccessoryId, next: PanelState): { ratio: number; text: string } {
    const meta = ACCESSORY_META[id];
    if (meta.goal) {
      const { kind, target } = meta.goal;
      const totals = next.companion.totals;
      const progress: Record<typeof kind, [number, string]> = {
        fish: [totals.fishTrips, '钓鱼'],
        facepaw: [totals.facepawCount, '捂脸'],
        star: [next.companion.treasureCounts.glowStar > 0 ? 1 : 0, '发光星星'],
        aiTasks: [totals.aiTasks ?? 0, '陪 AI 干活'],
        aiCommits: [totals.aiCommits ?? 0, '提交盖章'],
      };
      const [cur, prefix] = progress[kind];
      const clamped = Math.min(target, cur);
      return { ratio: clamped / target, text: `${prefix} ${clamped}/${target}` };
    }
    return { ratio: 0, text: meta.hint };
  }

  function paintBeds() {
    if (bedsPainted) return;
    bedsPainted = true;
    const k = window.devicePixelRatio || 1;
    for (const card of bedCards) {
      const canvas = card.querySelector('canvas')!, w = 104, h = 58;
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(h * k);
      const ctx = canvas.getContext('2d')!;
      ctx.scale(k * 0.54, k * 0.54);
      ctx.translate(w / 0.54 / 2, h / 0.54 - 7);
      drawBedPreview(ctx, card.dataset.bed as BedId);
    }
  }

  function updatePocket(next: PanelState) {
    const bed = next.settings.bed ?? DEFAULT_BED;
    for (const card of bedCards) {
      const chosen = card.dataset.bed === bed;
      card.setAttribute('aria-checked', String(chosen));
      card.classList.toggle('equipped', chosen);
      card.querySelector('.wardrobe-state')!.textContent = chosen ? '在用' : '换上';
    }
    const avail = new Set(next.companion.availableAccessories);
    const activeAuto = !next.companion.equippedAccessory && !next.companion.seasonalDismissed ? next.companion.autoAccessory : null;

    for (const button of wardrobeCards) {
      const id = button.dataset.accessory as AccessoryId;
      const meta = ACCESSORY_META[id];
      const unlocked = avail.has(id);
      const equipped = next.companion.equippedAccessory === id || activeAuto === id;
      button.dataset.locked = String(!unlocked);
      button.classList.toggle('locked', !unlocked);
      button.classList.toggle('equipped', equipped);
      button.setAttribute('aria-pressed', String(equipped));
      const stateEl = button.querySelector('.wardrobe-state')!;
      const hintEl = button.querySelector('.wardrobe-hint')!;
      if (unlocked) {
        stateEl.textContent = equipped ? '穿戴中' : meta.seasonal ? '时段限定' : '点击戴上';
        hintEl.textContent = equipped ? '点击即可摘下' : meta.hint;
        button.style.setProperty('--p', '100%');
      } else {
        const prog = goalProgress(id, next);
        stateEl.textContent = meta.seasonal ? '待触发' : '未解锁';
        hintEl.textContent = prog.text;
        button.style.setProperty('--p', `${Math.round(prog.ratio * 100)}%`);
      }
    }

    let foundKinds = 0;
    for (const row of treasureRows) {
      const id = row.dataset.treasure as TreasureId;
      const count = next.companion.treasureCounts[id] ?? 0;
      const found = count > 0;
      if (found) foundKinds += 1;
      const pinned = next.companion.displayedTreasure === id;
      row.classList.toggle('found', found);
      row.classList.toggle('pinned', pinned);
      const meta = TREASURE_META[id];
      row.querySelector('.treasure-top strong')!.textContent = found ? meta.label : '？？？';
      row.querySelector('.treasure-top em')!.textContent = found ? `×${count}` : '未发现';
      row.querySelector('.treasure-copy small')!.textContent = found ? meta.story : meta.hint;
      const pinBtn = row.querySelector<HTMLButtonElement>('[data-pin-treasure]')!;
      pinBtn.hidden = !found;
      pinBtn.classList.toggle('active', pinned);
      pinBtn.textContent = pinned ? '已摆放' : '摆在身旁';
    }
    treasureLead.textContent = `已收集 ${foundKinds}/${treasureRows.length} 件奇遇小物件`;
  }
  function updateFocus(next: PanelState) {
    const remaining = next.focusMode ? next.focusRemaining : FOCUS_BREAK;
    const pct = next.focusMode ? Math.max(0, Math.min(100, ((FOCUS_BREAK - remaining) / FOCUS_BREAK) * 100)) : 0;
    focusBar.style.setProperty('--progress', `${pct.toFixed(1)}%`);
    focusBar.setAttribute('aria-pressed', String(next.focusMode));
    card.dataset.focus = String(next.focusMode);
    if (next.focusMode) {
      focusLabel.textContent = `陪学 · ${formatClock(remaining)}`;
      focusMeta.textContent = '结束';
      focusBar.title = '陪学模式进行中，点击可提前结束本轮';
    } else {
      focusLabel.textContent = '陪学模式';
      focusMeta.textContent = '25:00';
      focusBar.title = '开启 25 分钟陪学，猫会戴上眼镜安静陪你';
    }
  }

  function apply(next: PanelState) {
    const previous = state;
    state = next;
    online = true;
    find<HTMLButtonElement>('.tile.cardboardBox').hidden = false;
    const customChanged = JSON.stringify(previous?.customPet) !== JSON.stringify(next.customPet);
    if (activeView === 'custom' && (customChanged || previous?.petId !== next.petId)) {
      editor.sync(next.customPet, next.petId === 'custom');
    }
    if (customChanged) {
      customOption.hidden = !next.customPet;
      customOption.querySelector('strong')!.textContent = next.customPet?.name ?? '';
      customFaceDirty = true;
    }
    if (previous?.petId !== next.petId || (next.petId === 'custom' && customChanged)) {
      const pet = getPet(next.petId);
      find('#pet-name').textContent = pet.name;
      find('.latin').textContent = pet.nameEn;
      paintTheme(root, next.petId);
      if (previous) {
        card.classList.remove('rehue');
        void card.offsetWidth;
        card.classList.add('rehue');
      }
    }
    const name = getPet(next.petId).name;
    status.textContent = !next.visible
      ? '已从桌面收起'
      : next.mode === 'laser'
        ? '正在追光'
        : next.focusMode
          ? `陪学中 · 剩 ${Math.ceil(next.focusRemaining / 60)} 分钟`
          : next.settings.followMouse && (next.activity === 'chase' || next.activity === 'idle')
            ? next.activity === 'chase' ? '正在跟随鼠标' : '坐在鼠标旁等你'
            : next.nested && next.activity === 'sleep' ? '窝在猫窝里做梦' : activityLabels[next.activity];
    card.dataset.mood = !next.visible ? 'away' : resting(next.activity) ? 'rest' : 'awake';

    if (next.visible) setTile(stroke, 'stroke', '摸摸', 'purr', '鼠标停在两耳之间，轻轻来回挠');
    else setTile(stroke, 'show', '叫回来', 'eye', `让${name}回到桌面`);
    const asleep = next.activity === 'sleep';
    setTile(rest, asleep ? 'wake' : 'sleep', asleep ? '叫醒' : '睡觉', asleep ? 'sunrise' : 'moon', asleep ? `轻轻叫醒${name}` : '哄它睡觉；睡着后从身下往上拖鼠标，给它盖小毯子');
    if (previous?.season !== next.season) {
      for (const [act, [label, glyph, hint]] of Object.entries(GARDEN_TILES[next.season])) {
        const button = find<HTMLButtonElement>(`.tile.${act}`);
        button.title = hint;
        button.querySelector('.tile-icon')!.innerHTML = icon(glyph);
        button.querySelector('.tile-name')!.textContent = label;
      }
    }
    const pickedSeason = next.settings.season ?? 'auto';
    for (const button of seasonPicks) {
      button.setAttribute('aria-checked', String(button.dataset.season === pickedSeason));
      if (button.dataset.season === 'auto') button.title = `按日期换季，今天是${SEASON_NAMES[next.today]}`;
    }
    const chasing = next.mode === 'laser';
    laser.setAttribute('aria-pressed', String(chasing));
    laser.querySelector('.tile-name')!.textContent = chasing ? '结束追光' : '激光笔';

    visibility.dataset.act = next.visible ? 'hide' : 'show';
    visibility.title = next.visible ? `收起${name}` : `显示${name}`;
    visibility.setAttribute('aria-label', visibility.title);
    visibility.innerHTML = icon(next.visible ? 'eyeOff' : 'eye');

    for (const { key } of gauges) {
      const meter = find<HTMLMeterElement>(`#g-${key}`),
        n = Math.max(0, Math.min(100, Math.round(next.needs[key])));
      meter.value = n;
      const vital = meter.parentElement!;
      vital.style.setProperty('--v', `${n}%`);
      vital.classList.toggle('low', n < 25);
      vital.querySelector('.vital-num')!.textContent = String(n);
      vital.title = `${vital.title.split(' ')[0]} ${n}%`;
    }
    for (const input of settings) input.checked = !!next.settings[input.dataset.setting as BooleanSetting];
    for (const button of pickers) button.setAttribute('aria-selected', String(button.dataset.pet === next.petId));
    if (!editingSize && wantedSize === null && next.settings.size) {
      sizer.value = String(Math.round(next.settings.size * 100));
      showSize(Number(sizer.value));
    }
    if (!editingVolume) {
      volume.value = String(Math.round(next.settings.volume * 100));
      showVolume(Number(volume.value));
    }
    setAvatar(next);
    if (activeView === 'pocket') updatePocket(next);
    updateFocus(next);
    available();
  }
  function disconnected() {
    online = false;
    status.textContent = '正在重新连接…';
    card.dataset.mood = 'away';
    available();
  }
  async function refresh() {
    if (root.hidden || document.hidden || mutating || polling) return;
    polling = true;
    const before = generation;
    try {
      const reply = await request({ type: 'read' });
      if (before === generation) apply(reply.state);
    } catch {
      if (before === generation) disconnected();
    } finally {
      polling = false;
      flushSize();
    }
  }
  async function send(command: PanelCommand) {
    if (mutating || !online) return;
    mutating = true;
    ++generation;
    try {
      const reply = await request(command);
      apply(reply.state);
      if (reply.notice) announce(reply.notice);
      if (reply.desktop && command.type !== 'customPet') await leave(reply.desktop);
      return reply;
    } catch (error) {
      if (command.type === 'customPet') throw error;
      if (state) apply(state);
      disconnected();
    } finally {
      mutating = false;
      available();
      flushSize();
    }
  }

  const editor = mountCustomEditor(viewCustom, async (profile, current) => {
    const reply = await send({ type: 'customPet', profile });
    if (!current()) return;
    if (reply?.state.petId !== 'custom' || !reply.state.customPet ||
      JSON.stringify(parsePetProfile(reply.state.customPet)) !== JSON.stringify(profile)) {
      throw new Error(reply?.notice ?? '暂时联系不上桌宠，请稍后再试。');
    }
    setView('main');
    if (reply.desktop) await leave(reply.desktop);
    else switcher.focus({ preventScroll: true });
  });

  ticketPaper.addEventListener('pointermove', (event) => {
    if (printerMachine.dataset.phase !== 'ready' || reducedMotion.matches) return;
    const rect = ticketPaper.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (event.clientX - rect.left) / rect.width - 0.5;
    const ny = (event.clientY - rect.top) / rect.height - 0.5;
    ticketPaper.style.setProperty('--rx', `${(-ny * 6).toFixed(2)}deg`);
    ticketPaper.style.setProperty('--ry', `${(nx * 7).toFixed(2)}deg`);
    ticketPaper.style.setProperty('--gx', `${((nx + 0.5) * 100).toFixed(1)}%`);
    ticketPaper.style.setProperty('--gy', `${((ny + 0.5) * 100).toFixed(1)}%`);
  });
  ticketPaper.addEventListener('pointerleave', resetTicketTilt);

  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (target.closest('[data-custom-open]')) return setView('custom');
    if (target.closest('[data-agent-open]')) return setView('agent');
    if (target.closest('[data-agent-back]')) return setView('main');
    if (target.closest('[data-custom-back]')) {
      setView('main');
      showList(true);
      return;
    }
    if (target.closest('[data-ticket-open]')) {
      setView('ticket');
      return;
    }
    if (target.closest('[data-ticket-close]')) {
      setView('main');
      return;
    }
    if (target.closest('[data-ticket-reprint]')) {
      printTicket(true);
      return;
    }
    if (target.closest('[data-pocket-open]')) {
      setView('pocket', pocketTab);
      return;
    }
    if (target.closest('[data-pocket-close]')) {
      setView('main');
      return;
    }
    const tabBtn = target.closest<HTMLButtonElement>('[data-pocket-tab]');
    if (tabBtn) {
      setView('pocket', tabBtn.dataset.pocketTab as PocketTab);
      return;
    }
    const copy = target.closest<HTMLButtonElement>('[data-report-copy]');
    if (copy && weeklyTicket) {
      copy.disabled = true;
      playTearFeedback();
      void copyWeeklyTicket(weeklyTicket)
        .then((kind) => {
          announce(
            kind === 'image'
              ? '小票已撕下并复制，快去发群炫耀吧！'
              : kind === 'text'
                ? '图片权限受限，已复制文字版小票。'
                : '复制失败，请点右侧「保存 PNG」。',
          );
        })
        .finally(() => {
          copy.disabled = false;
        });
      return;
    }
    const saveBtn = target.closest<HTMLButtonElement>('[data-report-save]');
    if (saveBtn && weeklyTicket && state) {
      playTearFeedback();
      saveWeeklyTicket(weeklyTicket, `momeow-${state.companion.weekKey}.png`);
      announce('已把这张小票妥善存进下载文件夹～');
      return;
    }
    const pinBtn = target.closest<HTMLButtonElement>('[data-pin-treasure]');
    if (pinBtn && state) {
      const id = pinBtn.dataset.pinTreasure as TreasureId;
      void send({ type: 'treasure', id: state.companion.displayedTreasure === id ? null : id });
      return;
    }
    const wardrobe = target.closest<HTMLButtonElement>('button[data-accessory]');
    if (wardrobe && state) {
      const id = wardrobe.dataset.accessory as AccessoryId;
      const activeAuto = !state.companion.equippedAccessory && !state.companion.seasonalDismissed ? state.companion.autoAccessory : null;
      const currentlyEquipped = state.companion.equippedAccessory === id || activeAuto === id;
      void send({ type: 'equip', id: currentlyEquipped ? null : id });
      return;
    }
    const bedCard = target.closest<HTMLButtonElement>('button[data-bed]');
    if (bedCard) {
      void send({ type: 'set', key: 'bed', value: bedCard.dataset.bed as BedId });
      return;
    }
    const seasonPick = target.closest<HTMLButtonElement>('button[data-season]');
    if (seasonPick) {
      void send({ type: 'set', key: 'season', value: seasonPick.dataset.season as SeasonSetting });
      return;
    }
    const button = target.closest<HTMLButtonElement>('button[data-act]');
    if (button) {
      void send({ type: 'act', action: button.dataset.act as PetAction });
      return;
    }
    if (target.closest('.pet-switch')) return showList(!!list?.hidden);
    const pick = target.closest<HTMLButtonElement>('button[data-pet]');
    if (pick) {
      showList(false);
      if (pick.getAttribute('aria-selected') !== 'true') void send({ type: 'pet', id: pick.dataset.pet! });
    } else if (list && !list.hidden && !target.closest('.pet-list')) showList(false);
  });

  for (const input of settings)
    input.addEventListener(
      'change',
      () => void send({ type: 'set', key: input.dataset.setting as BooleanSetting, value: input.checked }),
    );
  volume.addEventListener('input', () => {
    editingVolume = true;
    showVolume(Number(volume.value));
  });
  volume.addEventListener('change', () => {
    editingVolume = false;
    void send({ type: 'set', key: 'volume', value: Number(volume.value) / 100 });
  });
  volume.addEventListener('blur', () => (editingVolume = false));
  sizer.addEventListener('input', () => {
    editingSize = true;
    wantedSize = Number(sizer.value);
    showSize(wantedSize);
    flushSize();
  });
  sizer.addEventListener('change', () => {
    editingSize = false;
    wantedSize = Number(sizer.value);
    flushSize();
  });
  sizer.addEventListener('blur', () => (editingSize = false));
  root.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return;
      if (list && !list.hidden) {
        event.stopPropagation();
        showList(false);
        switcher.focus();
      } else if (activeView !== 'main') {
        event.stopPropagation();
        setView('main');
      }
    },
    true,
  );
  available();
  let pollTimer = 0;
  function syncPolling() {
    clearInterval(pollTimer);
    if (root.hidden || document.hidden) return;
    void refresh();
    pollTimer = window.setInterval(refresh, 1000);
  }
  document.addEventListener('visibilitychange', syncPolling);
  return {
    announce,
    hide() {
      clearInterval(pollTimer);
      if (activeView === 'ticket' || activeView === 'agent') setView('main');
    },
    open() {
      showList(false);
      if (activeView !== 'custom') setView('main');
      card.classList.remove('enter');
      void card.offsetWidth;
      card.classList.add('enter');
      syncPolling();
    },
  };
}
