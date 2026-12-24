import { emitTo, listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauri } from '../platform';
import { mountUpdater } from './update';
import { mountAutostart } from './autostart';
import { mountPanel } from './view';
import type { PanelAnswer, PanelMessage, PanelReply, RequestPanel } from './model';

async function start() {
  if (!isTauri()) {
    location.replace('./' + location.search);
    return;
  }
  const pending = new Map<
    string,
    { resolve: (r: PanelReply) => void; reject: (e: Error) => void; timer: number }
  >();
  await listen<PanelAnswer>('den-answer', ({ payload }) => {
    const waiter = pending.get(payload.id);
    if (!waiter) return;
    clearTimeout(waiter.timer);
    pending.delete(payload.id);
    if ('reply' in payload) waiter.resolve(payload.reply);
    else waiter.reject(new Error(payload.error));
  });
  const request: RequestPanel = (command) =>
    new Promise((resolve, reject) => {
      const id = crypto.randomUUID();
      const fail = () => {
        pending.delete(id);
        clearTimeout(timer);
        reject(new Error('暂时联系不上桌宠，正在重新连接。'));
      };
      const timer = window.setTimeout(fail, 2500);
      pending.set(id, { resolve, reject, timer });
      void emitTo('main', 'den-request', { id, command } satisfies PanelMessage).catch(fail);
    });
  document.documentElement.classList.add('native-panel');
  const win = getCurrentWindow();
  // 弹出菜单不关闭只隐藏：下次打开瞬间出现，状态也不用重新加载。
  // 由系统连同网页一起隐藏，收起期间菜单里的小头像和状态刷新不会在后台空转。
  const shown = (visible: boolean) => invoke('set_window_shown', { visible });
  const hide = () => void shown(false);
  const panel = mountPanel(document.getElementById('den')!, request, hide, (editing) => {
    void invoke('set_panel_editing', { editing }).catch(() => {});
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) panel.hide();
  });
  const card = document.querySelector<HTMLElement>('.card')!;
  const measureRoom = () => document.documentElement.style.setProperty('--room', `${screen.availHeight}px`);
  measureRoom();
  const updater = mountUpdater(card, panel.announce);
  const autostart = mountAutostart(card, panel.announce);
  const quit = document.createElement('button');
  quit.type = 'button';
  quit.className = 'link quit';
  quit.title = '退出摸喵';
  quit.textContent = '退出';
  quit.addEventListener('click', () => {
    void emitTo('main', 'menu-action', 'quit');
  });
  card.querySelector('.foot')!.append(quit);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') hide();
  });
  // 系统负责定位与失焦收起；这里只在每次获得焦点时重放入场动画、刷新状态。
  await win.onFocusChanged(({ payload: focused }) => {
    if (!focused) return;
    measureRoom();
    panel.open();
    void updater.refresh();
    void autostart.refresh();
  });
  panel.open();
  // 窗口严格贴合卡片（四周 10px 留给阴影），字体渲染差异也不会多出空白或裁切。
  // 由系统按新尺寸重新定位，卡片变高时向上长，不会越过任务栏。
  // 用排版尺寸，不用 getBoundingClientRect：后者会算进入场动画的缩放，第一帧量出来矮 3%，卡片底边就被切掉。
  new ResizeObserver(([entry]) => {
    const { inlineSize, blockSize } = entry.borderBoxSize[0];
    void invoke('fit_panel', { width: Math.ceil(inlineSize) + 20, height: Math.ceil(blockSize) + 20 });
  }).observe(card, { box: 'border-box' });
  // 首次创建时窗口是隐藏的，等卡片画好再出现，避免白屏闪烁。
  requestAnimationFrame(() => {
    void shown(true).then(() => win.setFocus());
  });
}
void start();
