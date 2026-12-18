import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { STAGE_W } from './core/stage';
import { icon } from './panel/icons';
import type { Progress, UpdateInfo } from './panel/update';
import type { Vec2 } from './pets/types';

const WIDTH = 130, HEIGHT = 34;

export function mountPetUpdate() {
  const el = document.createElement('div');
  el.className = 'pet-update';
  el.hidden = true;
  el.innerHTML = `<button type="button">${icon('download')}<span aria-live="polite"></span></button>
    <button type="button" title="本次暂不提醒" aria-label="本次暂不提醒">×</button>`;
  document.getElementById('stage')!.append(el);
  const [go, dismiss] = el.querySelectorAll('button');
  const label = go.querySelector('span')!;
  let latest: string | null = null, snoozed: string | null = null;
  let busy = false, failed = false, paused = false;
  let x = -WIDTH, y = -HEIGHT;

  function render() {
    el.hidden = paused || !latest || (latest === snoozed && !busy);
    go.disabled = busy;
    dismiss.hidden = busy;
    go.title = busy ? '安装完成后自动重启摸喵' : `更新到 v${latest}，装好后自动重启摸喵`;
    if (!busy) label.textContent = failed ? '点击重试' : '立即更新';
  }
  function sync(info: Pick<UpdateInfo, 'latest' | 'installing'>) {
    failed = info.latest === latest && !info.installing && (busy || failed);
    if (!busy && info.installing) label.textContent = '下载中…';
    latest = info.latest;
    busy = info.installing;
    render();
  }
  dismiss.onclick = () => {
    snoozed = latest;
    render();
  };
  go.onclick = async () => {
    if (!latest || busy) return;
    busy = true;
    label.textContent = '下载中…';
    render();
    try {
      await invoke('update_install');
    } catch {
      sync(await invoke<UpdateInfo>('update_info').catch(() => ({ latest, installing: false })));
    }
  };
  void listen<Progress>('update-progress', ({ payload: { downloaded, total } }) => {
    if (!busy) return;
    label.textContent = !total ? `已下载 ${(downloaded / 1048576).toFixed(1)} MB`
      : downloaded >= total ? '验证并安装…' : `下载中 ${Math.floor(downloaded / total * 100)}%`;
  });
  void listen<UpdateInfo>('update-status', ({ payload }) => sync(payload))
    .then(() => invoke<UpdateInfo>('update_info')).then(sync);

  return {
    pause(value: boolean) {
      if (value === paused) return;
      paused = value;
      render();
    },
    // 主窗口默认鼠标穿透，命中测试与 DOM 定位使用同一套窗口坐标。
    place(head: Vec2, cursor: Vec2 | null) {
      if (el.hidden) return null;
      const left = Math.round(Math.max(5, Math.min(STAGE_W - WIDTH - 5, head.x - WIDTH / 2)));
      const top = Math.max(5, Math.round(head.y - HEIGHT - 14));
      if (x !== left || y !== top) {
        x = left;
        y = top;
        el.style.transform = `translate(${x}px, ${y}px)`;
      }
      const hover = cursor && cursor.x >= x && cursor.x < x + WIDTH && cursor.y >= y && cursor.y < y + HEIGHT;
      return { hover, bubbleAnchor: { x: x + WIDTH / 2, y: y - 2 } };
    },
  };
}
