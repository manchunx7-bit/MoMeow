import { invoke } from '@tauri-apps/api/core';
import { icon } from './icons';

/**
 * 「开机自启动」开关（只在桌面版挂载，浏览器预览里没有这一行）。
 * 读写都交给 Rust 端的 autostart 插件；开关始终显示系统里的真实状态。
 */
export function mountAutostart(card: HTMLElement, announce: (text: string) => void) {
  const row = document.createElement('label');
  row.className = 'row';
  row.htmlFor = 'sw-autostart';
  row.title = '开机后自动出现在桌面上';
  row.innerHTML = `<span class="row-icon">${icon('power')}</span><span class="row-name">开机自启动</span>
    <input class="switch" type="checkbox" role="switch" id="sw-autostart" aria-label="开机自启动" disabled>`;
  card.querySelector('.rows')!.append(row);
  const input = row.querySelector('input')!;

  async function refresh() {
    try {
      input.checked = await invoke<boolean>('autostart_get');
      input.disabled = false;
    } catch {
      input.disabled = true;
    }
  }
  input.addEventListener('change', async () => {
    const wanted = input.checked;
    input.disabled = true;
    try {
      const actual = await invoke<boolean>('autostart_set', { enabled: wanted });
      input.checked = actual;
      announce(actual ? '好的，以后开机就会见到它。' : '已关闭开机自启动。');
    } catch {
      input.checked = !wanted;
      announce('系统没有允许这次修改，请稍后再试。');
    } finally {
      input.disabled = false;
    }
  });
  void refresh();
  return { refresh };
}
