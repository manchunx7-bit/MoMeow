import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { icon } from './icons';

/** 与 src-tauri/src/updater.rs 的 UpdateInfo 一致 */
export interface UpdateInfo {
  current: string;
  latest: string | null;
  notes: string | null;
  installing: boolean;
  checkRequested: boolean;
}
export interface Progress {
  downloaded: number;
  total: number | null;
}

/** 更新说明通常是 Markdown，更新条里只放第一行，完整内容放在悬停提示里。 */
const firstLine = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s#>*\-+]+|[*_`]/g, '').trim())
    .find(Boolean) ?? '';

/**
 * 菜单面板里的更新条和版本号（只在桌面版挂载）。
 * 检查、下载、验签、安装都在 Rust 端完成，这里只负责展示和触发。
 */
export function mountUpdater(card: HTMLElement, announce: (text: string) => void) {
  const bar = document.createElement('aside');
  bar.className = 'update';
  bar.hidden = true;
  bar.innerHTML = `
    <span class="update-icon">${icon('download')}</span>
    <span class="update-copy"><strong></strong><small></small></span>
    <button class="update-go" type="button">更新</button>
    <i class="update-meter" aria-hidden="true"></i>`;
  card.querySelector('.head')!.after(bar);
  const title = bar.querySelector('strong')!,
    detail = bar.querySelector('small')!,
    go = bar.querySelector('button')!,
    meter = bar.querySelector<HTMLElement>('.update-meter')!;

  const version = document.createElement('button');
  version.type = 'button';
  version.className = 'link version';
  version.title = '检查更新';
  card.querySelector('.foot')!.append(version);

  let info: UpdateInfo | undefined,
    busy = false,
    checking = false;

  function render() {
    if (!info) return;
    version.textContent = checking ? '检查中…' : `v${info.current}`;
    version.disabled = checking || busy;
    bar.hidden = !info.latest;
    if (!info.latest || busy) return;
    bar.classList.remove('busy');
    title.textContent = `新版本 v${info.latest}`;
    detail.textContent = (info.notes && firstLine(info.notes)) || '点一下就能装好，装完自动回来';
    bar.title = info.notes ?? '';
    go.disabled = false;
  }

  async function check(manual: boolean) {
    if (checking || busy) return;
    checking = true;
    render();
    try {
      info = await invoke<UpdateInfo>('update_check');
      if (manual && !info.latest) announce(`已经是最新版本 v${info.current}`);
    } catch (error) {
      if (manual) announce(typeof error === 'string' ? error : '检查更新失败，请稍后重试。');
    } finally {
      checking = false;
      render();
    }
  }

  function startDownload() {
    if (busy || !info?.latest) return;
    busy = true;
    render();
    bar.classList.add('busy');
    go.disabled = true;
    title.textContent = `正在下载 v${info.latest}`;
    detail.textContent = '0%';
    meter.style.setProperty('--p', '0%');
  }

  async function install() {
    if (busy || !info?.latest) return;
    startDownload();
    try {
      // Windows 上成功时走不到下一行：本进程已退出，交给安装程序，装完自动重新打开。
      await invoke('update_install');
    } catch (error) {
      busy = false;
      announce(`更新没有完成：${String(error)}`);
      render();
    }
  }

  void listen<Progress>('update-progress', ({ payload: { downloaded, total } }) => {
    if (!busy) return;
    const ratio = total ? Math.min(1, downloaded / total) : 0;
    meter.style.setProperty('--p', `${Math.round(ratio * 100)}%`);
    if (total && downloaded >= total) {
      title.textContent = '正在安装…';
      detail.textContent = '装好后会自动回来';
    } else {
      detail.textContent = total ? `${Math.round(ratio * 100)}%` : `${(downloaded / 1048576).toFixed(1)} MB`;
    }
  });
  function sync(next: UpdateInfo) {
    info = next;
    if (next.installing) startDownload();
    else busy = false;
    render();
  }
  void listen<UpdateInfo>('update-status', ({ payload }) => sync(payload));
  go.addEventListener('click', () => void install());
  version.addEventListener('click', () => void check(true));

  /** 每次面板弹出时调用：同步已知状态；若用户是从托盘点的"检查更新"，就替他查一次。 */
  async function refresh() {
    try {
      const next = await invoke<UpdateInfo>('update_info');
      if (!busy) sync(next);
      if (next.checkRequested) await check(true);
    } catch {
      /* 桌面端没有更新模块时保持隐藏 */
    }
  }
  void refresh();
  return { refresh };
}
