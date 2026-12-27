import type { PanelAnswer, PanelMessage, PanelReply, RequestPanel } from './model';

/** Both windows communicate with the same running pet. No second Brain or save timer. */
export async function attachPanel(kind: 'web' | 'tauri', request: RequestPanel, getPetName: () => string) {
  if (kind === 'tauri') {
    const { listen, emitTo } = await import('@tauri-apps/api/event');
    const { invoke } = await import('@tauri-apps/api/core');
    await listen<PanelMessage>('den-request', async ({ payload: { id, command } }) => {
      let answer: PanelAnswer;
      try {
        answer = { id, reply: await request(command) };
      } catch (error) {
        answer = { id, error: command.type === 'customPet' && error instanceof Error ? error.message : '这次操作没有完成，请再试一次。' };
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
      const hints = (name: string): Record<NonNullable<PanelReply['desktop']>, string> => ({
        followMouse: `移动鼠标，${name}会跑到你身边。停下后右键点它，就能关闭跟随。`,
        treat: '甩动鼠标扔出小鱼干，停住也会落下。',
        bubblegum: `趁${name}吹泡泡，点一下试试。`,
        knead: `${name}的小面包快揉好了。`,
        groove: `${name}听到了自己的节拍。`,
        starMagic: `猜猜${name}的爪子里藏着什么？`,
        woodenFish: `${name}在攒功德，看它能忍多久。`,
        soulOut: `${name}的魂要飘走了，点一下帮它叫回来。`,
        tableFlip: `${name}忍不了了，离桌子远一点。`,
        hairballFortune: `${name}正在用力给你求签，不满意可以点签条重抽。`,
        chinUp: `${name}第三个做不上去的时候，点一下托它一把。`,
        airDry: `拖一拖窗口，${name}会跟着晃；点夹子试试。`,
        tightrope: `${name}往哪边歪，就把窗口往哪边拖；也可以点歪下去的那一侧扶它。`,
        garden: `看${name}在窗沿上忙活。`,
        legLick: `等${name}举起腿舔得正投入，把光标凑过去看看。`,
        bellyUp: `${name}翻出肚皮了——敢挠两下，或者去摸它脑袋拆穿它？`,
        yarn: `晃一晃逗${name}，甩动鼠标扔出去；也可以用鼠标拨一下滚着的球。`,
        laser: `移动鼠标带${name}追光，按 Esc 结束。`,
        perch: `${name}正在去窗沿的路上。`,
        threatClose: '等爪子悬停后，把鼠标移到 × 旁边。',
        cardboardBox: `等${name}钻进去，点一下纸箱。`,
        cupPush: `留意${name}的爪子。`,
        fishing: `等浮漂沉下去。也可以点一下浮漂逗逗${name}。`,
        handover: `换班中：${name}正赶来接班～`,
      });
      const leave = (reason?: PanelReply['desktop']) => {
        root.hidden = true;
        panel.hide();
        toolbar.hidden = false;
        const petName = getPetName();
        hint.textContent = reason ? hints(petName)[reason] : `右键${petName}也能打开菜单。`;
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
