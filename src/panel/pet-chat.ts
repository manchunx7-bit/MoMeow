import { invoke } from '@tauri-apps/api/core';
import skill from '../../skills/momeow-pet/SKILL.md?raw';
import { isTauri } from '../platform';
import { createCustomPet } from '../pets/custom/definition';
import type { PetProfile } from '../pets/custom/profile';
import { paintStill } from './avatar';
import { icon } from './icons';

const clients = { codex: 'Codex', claude: 'Claude Code' } as const;
type Client = keyof typeof clients;
type Installation = { skillPath: string; profilePath: string };
type Installations = Partial<Record<Client, Installation>>;

const opening = '请把照片里的猫做成我的摸喵桌宠。';
export const petChatTemplate = `
  <section class="pet-chat" aria-labelledby="pet-chat-title">
    <h3 id="pet-chat-title">和 AI 一起做桌宠</h3>
    <p data-chat-intro></p>
    <blockquote>“${opening}”</blockquote>
    <div class="chat-clients" hidden>
      <button type="button" data-chat-client="codex">启用 Codex</button>
      <button type="button" data-chat-client="claude">启用 Claude Code</button>
    </div>
    <button type="button" class="chat-copy" data-chat-copy hidden>${icon('copy')}<span>复制开场白</span></button>
    <p class="chat-feedback" role="status" aria-live="polite"></p>
    <textarea class="chat-prompt" readonly hidden aria-label="可复制到 AI 对话的制作任务"></textarea>
    <figure class="chat-result" hidden><canvas aria-label="已保存的猫咪形象"></canvas><figcaption><strong></strong><small></small></figcaption></figure>
  </section>`;

export function mountPetChat(root: HTMLElement) {
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const native = isTauri();
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-chat-client]')];
  const intro = find('[data-chat-intro]');
  const copy = find<HTMLButtonElement>('[data-chat-copy]');
  const feedback = find('.chat-feedback');
  const fallback = find<HTMLTextAreaElement>('.chat-prompt');
  const result = find<HTMLElement>('.chat-result');
  let installed: Installations = {};
  let selected: Client | undefined;
  let offerPortableTask = false;
  let revision = 0;
  let displayed: PetProfile | null = null;

  find('.chat-clients').hidden = !native;
  function render() {
    for (const button of buttons) {
      const client = button.dataset.chatClient as Client;
      button.textContent = installed[client] ? `${clients[client]} 已启用` : `启用 ${clients[client]}`;
    }
    const enabled = selected && installed[selected];
    if (enabled && selected) {
      intro.textContent = `在本机 ${clients[selected]} 打开新对话，附上猫的照片和这句话。猫会自动出现在桌面，想调整就接着聊。`;
    } else if (native) {
      intro.textContent = '先为你的 AI 启用摸喵技能，再去它的对话里附上猫的照片。做好的猫会自动出现在桌面。';
    } else {
      intro.textContent = '把制作任务和猫的照片发给本机的 Codex 或 Claude Code。打开摸喵桌面版，就能看到做好的猫。';
    }
    copy.hidden = native && !enabled && !offerPortableTask;
    copy.querySelector('span')!.textContent = enabled ? '复制开场白' : '复制给 AI 的制作任务';
  }

  for (const button of buttons) {
    button.onclick = async () => {
      const client = button.dataset.chatClient as Client;
      const generation = ++revision;
      buttons.forEach(item => item.disabled = true);
      fallback.hidden = true;
      feedback.textContent = `正在启用 ${clients[client]}…`;
      try {
        const info = await invoke<Installation>('enable_chat_pet', { client });
        if (generation !== revision) return;
        installed[client] = info;
        selected = client;
        render();
        feedback.textContent = `${clients[client]} 已准备好。`;
      } catch (error) {
        if (generation !== revision) return;
        selected = undefined;
        offerPortableTask = true;
        render();
        feedback.textContent = `${String(error)} 也可以直接复制制作任务，在本机 AI 对话里发送。`;
      } finally {
        if (generation === revision) buttons.forEach(item => item.disabled = false);
      }
    };
  }

  copy.onclick = async () => {
    const generation = revision;
    const info = selected && installed[selected];
    const prompt = info
      ? `${opening} 请按本机技能「${info.skillPath}」制作，将成品交付到摸喵所在电脑的「${info.profilePath}」，再告诉我接收结果。`
      : `${opening}\n\n请在运行摸喵的电脑上按以下说明制作并交付。\n\n${skill.replace(/^---[\s\S]*?---\s*/, '').trim()}`;
    try {
      await navigator.clipboard.writeText(prompt);
      if (generation === revision) feedback.textContent = '已复制。请在 AI 对话里粘贴，并附上猫的照片。';
    } catch {
      if (generation !== revision) return;
      fallback.hidden = false;
      fallback.value = prompt;
      fallback.select();
      feedback.textContent = '请复制选中的文字，连同猫的照片发给 AI。';
    }
  };

  render();
  return {
    async open() {
      const generation = ++revision;
      buttons.forEach(item => item.disabled = false);
      feedback.textContent = '';
      fallback.hidden = true;
      if (!native) return;
      try {
        const ready = await invoke<Installations>('chat_pet_clients');
        if (generation !== revision) return;
        installed = ready;
        if (!selected || !installed[selected]) selected = installed.codex ? 'codex' : installed.claude ? 'claude' : undefined;
        render();
      } catch {
        // The enable buttons can still install the bundled skill if the check fails.
      }
    },
    close() {
      ++revision;
    },
    showProfile(profile: PetProfile | null, active: boolean) {
      result.hidden = !profile;
      if (profile) {
        find('.chat-result strong').textContent = profile.name;
        find('.chat-result small').textContent = active ? '当前桌宠' : '已保存的形象';
        if (JSON.stringify(profile) !== JSON.stringify(displayed)) {
          paintStill(find<HTMLCanvasElement>('.chat-result canvas'), createCustomPet(profile), true);
        }
      }
      displayed = profile;
    },
  };
}
