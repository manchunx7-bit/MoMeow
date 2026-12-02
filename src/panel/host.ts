import type { PanelAnswer, PanelMessage, PanelReply, RequestPanel } from './model';

/** Both windows communicate with the same running pet. No second Brain or save timer. */
export async function attachPanel(kind: 'web' | 'tauri', request: RequestPanel, petName: string) {
  if (kind === 'tauri') {
    const { listen, emitTo } = await import('@tauri-apps/api/event');
    const { invoke } = await import('@tauri-apps/api/core');
    await listen<PanelMessage>('den-request', async ({ payload: { id, command } }) => {
      let answer: PanelAnswer;
      try {
        answer = { id, reply: await request(command) };
      } catch {
        answer = { id, error: '这次操作没有完成，请再试一次。' };
      }
      await emitTo('panel', 'den-answer', answer);
    });
    return {
      open: () => invoke<void>('open_panel'),
      playOnDesktop: () => {
        /* Native effects overlay the desktop. */
      },
    };
  }

  const testing = location.pathname.endsWith('/selftest.html');
  let show: (() => void) | undefined;
  let playOnDesktop = (_reason: NonNullable<PanelReply['desktop']>) => {};
  const open = async () => {
    if (!show) {
      const { mountPanel } = await import('./view');
      const root = document.createElement('div');
      root.className = 'floating';
      document.body.appendChild(root);
      const toolbar = document.createElement('aside');
      toolbar.className = 'desktop-tools';
      toolbar.innerHTML = '<button type="button">打开菜单</button><span></span>';
      document.body.appendChild(toolbar);
      const hint = toolbar.querySelector('span')!;
      const back = toolbar.querySelector('button')!;
      const hints = {
        treat: '甩动鼠标扔出小鱼干，停住也会落下。',
        laser: `移动鼠标带${petName}追光，按 Esc 结束。`,
        perch: `${petName}正在去窗沿的路上。`,
        threatClose: '等爪子悬停后，把鼠标移到 × 旁边。',
        cardboardBox: `等${petName}钻进去，点一下纸箱。`,
        cupPush: `留意${petName}的爪子。`,
      };
      const leave = (reason?: PanelReply['desktop']) => {
        root.hidden = true;
        toolbar.hidden = false;
        hint.textContent = reason ? hints[reason] : `右键${petName}也能打开菜单。`;
        back.focus({ preventScroll: true });
      };
      playOnDesktop = leave;
      const panel = mountPanel(root, request, leave);
      // 像真正的弹出菜单一样：点到外面或按 Esc 就收起。
      document.addEventListener('pointerdown', (event) => {
        const target = event.target as Node;
        if (!root.hidden && !root.contains(target) && !toolbar.contains(target)) leave();
      });
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !root.hidden) leave();
      });
      show = () => {
        root.hidden = false;
        toolbar.hidden = true;
        panel.open();
      };
      back.onclick = async () => {
        if ((await request({ type: 'read' })).state.mode === 'laser')
          await request({ type: 'act', action: 'laser' });
        show!();
      };
      // Keep the simulation and its existing test routes reachable independently.
      if (location.search.includes('desktop') || new URLSearchParams(location.search).has('screens')) {
        leave();
        return;
      }
    }
    show();
  };
  if (!testing) await open();
  return { open, playOnDesktop };
}
