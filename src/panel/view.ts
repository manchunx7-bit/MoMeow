import './panel.css';
import { getPet } from '../pets/registry';
import type { Activity } from '../pets/types';
import { makeAvatar, paintStill } from './avatar';
import { icon } from './icons';
import {
  resting,
  type BooleanSetting,
  type PanelCommand,
  type PanelReply,
  type PanelState,
  type PetAction,
  type RequestPanel,
} from './model';
import { gauges, template } from './template';
import { paintTheme } from './themes';

const activityLabels: Record<Activity, string> = {
  idle: '安静陪着你',
  walk: '正在散步',
  loaf: '揣着小爪休息',
  sleep: '正在做梦',
  groom: '正在洗脸',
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
};

export function mountPanel(
  root: HTMLElement,
  request: RequestPanel,
  leave: (reason?: PanelReply['desktop']) => void | Promise<void>,
) {
  root.classList.add('den');
  root.innerHTML = template();
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const card = find('.card'),
    status = find('#activity'),
    toast = find('.toast');
  const stroke = find<HTMLButtonElement>('.tile.stroke'),
    rest = find<HTMLButtonElement>('.tile.sleep'),
    laser = find<HTMLButtonElement>('.tile.laser'),
    visibility = find<HTMLButtonElement>('.visibility');
  const volume = find<HTMLInputElement>('#den-volume');
  const sizer = find<HTMLInputElement>('#den-size'),
    sizeWord = find<HTMLOutputElement>('.size-word');
  const settings = [...root.querySelectorAll<HTMLInputElement>('input[data-setting]')];
  const actions = [...root.querySelectorAll<HTMLButtonElement>('button[data-act]')];
  const pickers = [...root.querySelectorAll<HTMLButtonElement>('button[data-pet]')];
  const setAvatar = makeAvatar(find<HTMLCanvasElement>('.avatar-pet'));
  const switcher = find<HTMLButtonElement>('.pet-switch'),
    list = root.querySelector<HTMLElement>('.pet-list');
  let facesPainted = false;
  function showList(open: boolean) {
    if (!list || list.hidden === !open) return;
    list.hidden = !open;
    switcher.setAttribute('aria-expanded', String(open));
    if (open && !facesPainted) {
      facesPainted = true;
      list.querySelectorAll<HTMLCanvasElement>('canvas[data-face]').forEach((c) => paintStill(c, c.dataset.face!));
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
  // 拖动时实时预览：同一时刻只发一个请求，松手时一定落到最终值。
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
  function apply(next: PanelState) {
    const previous = state;
    state = next;
    online = true;
    find<HTMLButtonElement>('.tile.cardboardBox').hidden = false;
    if (previous?.petId !== next.petId) {
      const pet = getPet(next.petId);
      find('#pet-name').textContent = pet.name;
      find('.latin').textContent = pet.nameEn;
      paintTheme(root, next.petId);
      // 换猫时扫过一道琉璃高光，颜色同时平滑过渡到新主题。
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
        : activityLabels[next.activity];
    card.dataset.mood = !next.visible ? 'away' : resting(next.activity) ? 'rest' : 'awake';

    // 收起时，第一个按钮直接变成“叫它回来”，不需要用户去找。
    if (next.visible) setTile(stroke, 'stroke', '摸摸', 'purr', '鼠标停在两耳之间，轻轻来回挠');
    else setTile(stroke, 'show', '叫回来', 'eye', `让${name}回到桌面`);
    const asleep = next.activity === 'sleep';
    setTile(rest, asleep ? 'wake' : 'sleep', asleep ? '叫醒' : '睡觉', asleep ? 'sunrise' : 'moon', asleep ? `轻轻叫醒${name}` : '哄它睡觉');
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
    for (const input of settings) input.checked = next.settings[input.dataset.setting as BooleanSetting];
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
      if (reply.desktop) await leave(reply.desktop);
    } catch {
      if (state) apply(state);
      disconnected();
    } finally {
      mutating = false;
      available();
      flushSize();
    }
  }
  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const button = target.closest<HTMLButtonElement>('button[data-act]');
    if (button) void send({ type: 'act', action: button.dataset.act as PetAction });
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
  // 下拉打开时，Esc 只关下拉，不收起整个菜单。
  root.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && list && !list.hidden) {
        event.stopPropagation();
        showList(false);
        switcher.focus();
      }
    },
    true,
  );
  available();
  window.setInterval(() => void refresh(), 1000);
  document.addEventListener('visibilitychange', () => void refresh());
  return {
    announce,
    open() {
      // 每次弹出都重放一次轻盈的入场动画。
      showList(false);
      card.classList.remove('enter');
      void card.offsetWidth;
      card.classList.add('enter');
      void refresh();
    },
  };
}
