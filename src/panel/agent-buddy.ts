import { invoke } from '@tauri-apps/api/core';
import { icon } from './icons';
import './agent-buddy.css';

const demos = [
  ['editing', '踩键盘'], ['fail', '捂脸'], ['recover', '欢呼'],
  ['commit', '盖章'], ['waiting', '催批准'], ['nag', '推杯子'],
  ['fish', '钓小鱼'], ['bug', '钓 Bug'], ['helper', '叫帮手'],
  ['start', '跳窗沿'], ['install', '揣爪等'], ['done', '伸懒腰'],
] as const;
export type AgentDemo = typeof demos[number][0];

const CLIENTS = [
  { id: 'claude', name: 'Claude Code', file: '~/.claude/settings.json', ready: '在命令行或 VS Code 里新开对话即可。' },
  { id: 'codex', name: 'Codex', file: '~/.codex/hooks.json', ready: '' },
  { id: 'workbuddy', name: 'WorkBuddy', file: '~/.workbuddy/settings.json', ready: '在 WorkBuddy 里新开一个对话即可。' },
] as const;
type ClientId = (typeof CLIENTS)[number]['id'];

interface ClientStatus {
  detected: boolean;
  enabled: boolean;
  configPath: string;
  lastEventAt: number | null;
}
type Statuses = Record<ClientId, ClientStatus>;

const CODEX_TRUST = '请在 Codex「设置 → 钩子」或 /hooks 中核对路径，只信任摸喵的命令。\n--momeow-hook codex';

export const agentBuddyTemplate = `
  <section class="view-agent" hidden aria-label="AI 陪写代码">
    <header class="custom-head">
      <button class="pocket-back" data-agent-back type="button" aria-label="返回主菜单">${icon('back')}返回</button>
      <h2 tabindex="-1">AI 陪写代码</h2>
    </header>
    <div class="custom-scroll agent-scroll">
      <button class="agent-demo-open" type="button" data-demo-open>${icon('paw')}动作测试${icon('arrow')}</button>
      <ul class="agent-list">${CLIENTS.map(
        (c) => `
        <li class="agent-client" data-agent-client="${c.id}">
          <div class="agent-row">
            <span class="agent-name"><strong>${c.name}</strong><small class="agent-state"></small></span>
            <button type="button" class="agent-toggle" data-agent-toggle="${c.id}"></button>
          </div>
          <p class="agent-note" hidden></p>
        </li>`,
      ).join('')}
      </ul>
      <div class="agent-consent" hidden role="group" aria-labelledby="agent-consent-title">
        <h3 id="agent-consent-title"></h3>
        <p>摸喵会在 <code data-consent-file></code> 里加入几条钩子，修改前自动备份。之后 AI 开始任务、调用工具、请求批准和结束时会通知摸喵。</p>
        <p>本地记录时间、客户端、事件和通知类型、会话与调用编号、子代理编号、工具名、命令类别和结果。Windows 还会记录任务开始时的窗口编号。</p>
        <p>不保存命令原文、代码、提示词或回复，不上传数据。停用会移除摸喵的钩子，保留已有记录。</p>
        <p class="agent-consent-extra" hidden></p>
        <div class="agent-actions">
          <button type="button" data-consent-cancel>取消</button>
          <button type="button" class="primary" data-consent-ok>同意并启用</button>
        </div>
      </div>
      <p class="agent-feedback" role="status" aria-live="polite"></p>
    </div>
    <div class="agent-demo" hidden>
      <canvas width="520" height="340" role="img" aria-label="猫咪动作预览"></canvas>
      <div class="demo-status" role="status"></div>
      <div class="demo-actions">${demos.map(([id, label]) =>
        `<button type="button" data-demo="${id}" aria-pressed="false">${label}</button>`
      ).join('')}</div>
    </div>
  </section>`;

export function mountAgentBuddy(root: HTMLElement, petId: () => string) {
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const consent = find('.agent-consent');
  const feedback = find('.agent-feedback');
  const demo = find('.agent-demo');
  const scroll = find('.agent-scroll');
  const heading = find('h2');
  const status = find('.demo-status');
  const buttons = [...demo.querySelectorAll<HTMLButtonElement>('[data-demo]')];
  let stop: (() => void) | undefined;
  let playback = 0;
  function showDemo(show: boolean) {
    ++playback;
    stop?.();
    stop = undefined;
    demo.hidden = !show;
    scroll.hidden = show;
    heading.textContent = show ? '动作测试' : 'AI 陪写代码';
    find('[data-agent-back]').setAttribute('aria-label', show ? '返回 AI 陪写代码' : '返回主菜单');
  }
  async function play(button: HTMLButtonElement) {
    const token = ++playback;
    stop?.();
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === button));
    status.textContent = '准备中…';
    try {
      const { playDemo } = await import('./agent-demo');
      if (token !== playback) return;
      stop = playDemo(find<HTMLCanvasElement>('canvas'), petId(), button.dataset.demo as AgentDemo,
        text => { status.textContent = text; });
    } catch {
      if (token === playback) status.textContent = '加载失败，请重试';
    }
  }
  let statuses: Statuses | null = null;
  let pending: ClientId | null = null;
  let busy = false;
  let open = false;
  let timer = 0;
  let generation = 0;

  const nameOf = (id: ClientId) => CLIENTS.find((c) => c.id === id)!.name;

  function render() {
    for (const c of CLIENTS) {
      const item = find(`[data-agent-client="${c.id}"]`);
      const state = item.querySelector<HTMLElement>('.agent-state')!;
      const button = item.querySelector<HTMLButtonElement>('.agent-toggle')!;
      const note = item.querySelector<HTMLElement>('.agent-note')!;
      const s = statuses?.[c.id];
      item.dataset.state = !s ? 'unknown' : !s.detected && !s.enabled ? 'missing' : s.enabled ? (s.lastEventAt ? 'live' : 'armed') : 'off';
      button.disabled = busy || !s || (!s.detected && !s.enabled);
      button.textContent = s?.enabled ? '停用' : '启用';
      button.classList.toggle('primary', !s?.enabled);
      note.hidden = true;
      if (!s) state.textContent = '检查中…';
      else if (!s.detected && !s.enabled) state.textContent = '未在这台电脑上找到';
      else if (!s.enabled) state.textContent = '未启用';
      else if (s.lastEventAt) {
        const then = new Date(s.lastEventAt);
        const when = then.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        state.textContent = `已启用 · 最近活动 ${when}`;
      } else if (c.id === 'codex') {
        state.textContent = '等你在 Codex 里信任钩子';
        note.textContent = CODEX_TRUST;
        note.hidden = false;
      } else {
        state.textContent = '已启用 · 等待第一次对话';
        note.textContent = c.ready;
        note.hidden = false;
      }
    }
  }

  async function refresh() {
    const ticket = generation;
    try {
      const next = await invoke<Statuses>('agent_hooks_status');
      if (ticket !== generation) return;
      statuses = next;
      render();
    } catch (error) {
      if (ticket === generation) feedback.textContent = String(error);
    }
  }

  function ask(id: ClientId) {
    const c = CLIENTS.find((item) => item.id === id)!;
    pending = id;
    find('#agent-consent-title').textContent = `启用 ${c.name}？`;
    find('[data-consent-file]').textContent = statuses?.[id]?.configPath ?? c.file;
    const extra = find('.agent-consent-extra');
    extra.textContent = id === 'codex' ? CODEX_TRUST : '';
    extra.hidden = id !== 'codex';
    consent.hidden = false;
    feedback.textContent = '';
    find('.agent-scroll').scrollTop = 0;
    find<HTMLButtonElement>('[data-consent-cancel]').focus({ preventScroll: true });
  }

  async function apply(id: ClientId, enable: boolean) {
    const ticket = ++generation;
    busy = true;
    consent.hidden = true;
    pending = null;
    render();
    feedback.textContent = enable ? `正在为 ${nameOf(id)} 启用…` : `正在停用 ${nameOf(id)}…`;
    try {
      const next = await invoke<Statuses>(enable ? 'agent_hooks_enable' : 'agent_hooks_disable', { client: id });
      if (ticket !== generation) return;
      statuses = next;
      feedback.textContent = enable
        ? id === 'codex' ? '已写入，请在 Codex 确认摸喵的钩子。' : `${nameOf(id)} 已启用，新开一个对话试试。`
        : `${nameOf(id)} 已停用，摸喵加的钩子都删掉了。`;
    } catch (error) {
      if (ticket === generation) feedback.textContent = String(error);
    } finally {
      if (ticket === generation) {
        busy = false;
        render();
      }
    }
  }

  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (target.closest('[data-demo-open]')) {
      showDemo(true);
      buttons[0].focus({ preventScroll: true });
      void play(buttons[0]);
      return;
    }
    if (!demo.hidden && target.closest('[data-agent-back]')) {
      event.stopPropagation();
      showDemo(false);
      find('[data-demo-open]').focus();
      return;
    }
    const action = target.closest<HTMLButtonElement>('[data-demo]');
    if (action) return void play(action);
    const toggle = target.closest<HTMLButtonElement>('[data-agent-toggle]');
    if (toggle && !toggle.disabled) {
      const id = toggle.dataset.agentToggle as ClientId;
      if (statuses?.[id]?.enabled) void apply(id, false);
      else ask(id);
      return;
    }
    if (target.closest('[data-consent-cancel]')) {
      consent.hidden = true;
      if (pending) find<HTMLButtonElement>(`[data-agent-toggle="${pending}"]`).focus();
      pending = null;
      return;
    }
    if (target.closest('[data-consent-ok]') && pending) void apply(pending, true);
  });

  return {
    open() {
      open = true;
      generation++;
      consent.hidden = true;
      pending = null;
      busy = false;
      feedback.textContent = '';
      render();
      void refresh();
      // 打开期间定时刷新：用户去 Codex 里点完信任，回来就能看到"已连上"。
      window.clearInterval(timer);
      timer = window.setInterval(() => open && demo.hidden && !busy && void refresh(), 3000);
    },
    close() {
      showDemo(false);
      open = false;
      generation++;
      window.clearInterval(timer);
    },
  };
}
