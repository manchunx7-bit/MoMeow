import { analyzePetPhoto, PET_PHOTO_PROMPT, preparePetPhoto, resolveVisionEndpoint } from '../pets/custom/ai';
import { createCustomPet } from '../pets/custom/definition';
import { DEFAULT_PROFILE, parsePetProfile, type PetProfile } from '../pets/custom/profile';
import { paintStill } from './avatar';
import { icon } from './icons';
import { mountPetChat, petChatTemplate } from './pet-chat';
import './custom-editor.css';

export const customEditorTemplate = `
  <section class="view-custom" hidden aria-label="我的宠物">
    <header class="custom-head">
      <button class="pocket-back" data-custom-back type="button" aria-label="返回换猫菜单">${icon('back')}返回</button>
      <h2 tabindex="-1">我的宠物</h2>
    </header>
    <div class="custom-scroll">
      ${petChatTemplate}
      <details class="custom-manual">
        <summary>手动编辑与导入 ${icon('chevron')}</summary>
        <fieldset class="custom-fields">
          <div class="custom-portraits">
            <figure><canvas data-custom-preview aria-label="自定义猫咪预览"></canvas><figcaption>桌宠预览</figcaption></figure>
            <button class="custom-photo" data-custom-pick type="button">
              <img hidden alt="参考照片预览">
              <span class="photo-plus" aria-hidden="true">+</span><span class="photo-caption">选择宠物照片</span>
            </button>
            <input type="file" id="custom-photo" accept="image/jpeg,image/png,image/webp" hidden>
          </div>
          <div class="custom-pair">
            <label>名字<input id="custom-name" type="text" autocomplete="off" required></label>
            <label>花纹<select id="custom-pattern">
              <option value="solid">纯色</option><option value="tabby">虎斑</option>
              <option value="bicolor">双色</option><option value="point">重点色</option>
            </select></label>
          </div>
          <div class="custom-colors">
            <label><input type="color" id="custom-fur">毛色</label>
            <label><input type="color" id="custom-marking">花纹色</label>
            <label><input type="color" id="custom-eyes">眼睛</label>
          </div>
          <details class="custom-ai">
            <summary>用自己的 AI 识别照片 ${icon('chevron')}</summary>
            <div class="custom-ai-fields">
              <label>接口地址<input id="custom-endpoint" type="url" autocomplete="off" spellcheck="false" placeholder="https://api.openai.com/v1"></label>
              <label>视觉模型<input id="custom-model" type="text" autocomplete="off" spellcheck="false" placeholder="服务商提供的模型名称"></label>
              <label>API Key <small>仅本次使用，可留空</small><input id="custom-key" type="password" autocomplete="off" spellcheck="false"></label>
              <p class="custom-destination"></p>
              <button class="custom-generate" data-custom-generate type="button">发送照片并识别</button>
            </div>
          </details>
          <details class="custom-chat">
            <summary>导入形象文件或 JSON ${icon('chevron')}</summary>
            <div class="custom-ai-fields">
              <p>把照片和提示词发给自己的 AI，再把它返回的 JSON 粘贴到这里。</p>
              <div class="custom-tools">
                <button type="button" data-custom-prompt>复制提示词</button>
                <button type="button" data-custom-import>导入 JSON 文件</button>
                <input type="file" id="custom-import" accept=".json,application/json" hidden>
              </div>
              <textarea id="custom-prompt" aria-label="AI 提示词" readonly hidden></textarea>
              <textarea id="custom-json" aria-label="形象 JSON" rows="3" placeholder="粘贴形象 JSON" spellcheck="false"></textarea>
              <button class="custom-generate" data-custom-paste type="button">导入到预览</button>
            </div>
          </details>
        </fieldset>
        <p class="custom-message" role="status" aria-live="polite"></p>
        <footer class="custom-actions">
          <button type="button" data-custom-export>导出 JSON</button>
          <button type="button" class="custom-save" data-custom-save>保存并使用</button>
        </footer>
      </details>
    </div>
  </section>`;

export function mountCustomEditor(
  root: HTMLElement,
  save: (profile: PetProfile, current: () => boolean) => Promise<void>,
) {
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const preview = find<HTMLCanvasElement>('[data-custom-preview]');
  const conversation = mountPetChat(find('.pet-chat'));
  const manual = find<HTMLDetailsElement>('.custom-manual');
  const fields = find<HTMLFieldSetElement>('fieldset');
  const name = find<HTMLInputElement>('#custom-name');
  const pattern = find<HTMLSelectElement>('#custom-pattern');
  const fur = find<HTMLInputElement>('#custom-fur');
  const marking = find<HTMLInputElement>('#custom-marking');
  const eyes = find<HTMLInputElement>('#custom-eyes');
  const endpoint = find<HTMLInputElement>('#custom-endpoint');
  const model = find<HTMLInputElement>('#custom-model');
  const key = find<HTMLInputElement>('#custom-key');
  const message = find<HTMLElement>('.custom-message');
  const photoPicker = find<HTMLInputElement>('#custom-photo');
  const importPicker = find<HTMLInputElement>('#custom-import');
  const photoPreview = find<HTMLImageElement>('.custom-photo img');
  const ai = find<HTMLDetailsElement>('.custom-ai');
  const chat = find<HTMLDetailsElement>('.custom-chat');
  const pasted = find<HTMLTextAreaElement>('#custom-json');
  const promptText = find<HTMLTextAreaElement>('#custom-prompt');
  const destination = find<HTMLElement>('.custom-destination');
  const generate = find<HTMLButtonElement>('[data-custom-generate]');
  const apply = find<HTMLButtonElement>('[data-custom-save]');
  const load = find<HTMLButtonElement>('[data-custom-import]');
  const download = find<HTMLButtonElement>('[data-custom-export]');
  let photo = '';
  let sequence = 0;
  let preserveName = false;
  let baseline = '';
  manual.ontoggle = () => {
    if (manual.open) paint();
  };
  // The simulated desktop listens for typed characters on window to draw its typing bubble.
  root.addEventListener('keydown', (event) => event.stopPropagation());
  root.addEventListener('compositionend', (event) => event.stopPropagation());

  function values(): PetProfile {
    return {
      version: 1, name: name.value, pattern: pattern.value as PetProfile['pattern'],
      furColor: fur.value, markingColor: marking.value, eyeColor: eyes.value,
    };
  }

  function paint() {
    const draft = values();
    draft.name = DEFAULT_PROFILE.name;
    paintStill(preview, createCustomPet(draft), true);
    marking.disabled = pattern.value === 'solid';
    find('label:has(#custom-marking)').classList.toggle('inactive', marking.disabled);
  }

  function fill(profile: PetProfile) {
    name.value = profile.name;
    pattern.value = profile.pattern;
    fur.value = profile.furColor;
    marking.value = profile.markingColor;
    eyes.value = profile.eyeColor;
    paint();
  }

  function setPhoto(url: string) {
    photo = url;
    photoPreview.hidden = !url;
    if (url) photoPreview.src = url;
    else photoPreview.removeAttribute('src');
    find('.photo-plus').hidden = !!url;
    find('.photo-caption').textContent = url ? '更换照片' : '选择宠物照片';
    generate.disabled = !url;
  }

  function showDestination() {
    let address: string;
    try {
      address = new URL(resolveVisionEndpoint(endpoint.value)).host;
    } catch {
      destination.textContent = '填写兼容 OpenAI 的接口地址。选择识别后才会发送照片。';
      return;
    }
    destination.textContent = `选择识别后，照片将发送到 ${address}。`;
  }

  function setBusy(busy: boolean) {
    fields.disabled = busy;
    apply.disabled = download.disabled = busy;
    root.setAttribute('aria-busy', String(busy));
  }

  function feedback(text: string, error = false) {
    message.textContent = text;
    message.classList.toggle('error', error);
  }

  async function run(pending: string, work: (isCurrent: () => boolean) => Promise<void>) {
    const ticket = ++sequence;
    const current = () => ticket === sequence;
    setBusy(true);
    feedback(pending);
    try {
      await work(current);
    } catch (error) {
      if (current()) feedback(error instanceof Error ? error.message : '操作未完成，请重试。', true);
    } finally {
      if (current()) setBusy(false);
    }
  }

  find('[data-custom-pick]').onclick = () => photoPicker.click();
  photoPicker.onchange = () => {
    const file = photoPicker.files?.[0];
    photoPicker.value = '';
    if (!file) return;
    void run('正在读取照片…', async (current) => {
      const url = await preparePetPhoto(file);
      if (!current()) return;
      setPhoto(url);
      ai.open = true;
      feedback('照片已就绪，可以交给 AI 识别。');
    });
  };
  generate.onclick = () => {
    if (!photo) return;
    void run('AI 正在识别花纹和毛色…', async (current) => {
      const profile = await analyzePetPhoto({ endpoint: endpoint.value, model: model.value, apiKey: key.value }, photo);
      if (!current()) return;
      fill({ ...profile, name: preserveName && name.value.trim() ? name.value : profile.name });
      ai.open = false;
      feedback('识别完成，可以继续调色。');
    });
  };
  endpoint.oninput = showDestination;
  name.oninput = () => { preserveName = true; };
  for (const input of [pattern, fur, marking, eyes]) input.addEventListener('input', paint);
  function importText(text: string) {
    if (text.length > 64 * 1024) throw new Error('请选择 64 KB 以内的形象 JSON。');
    const source = text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, '$1');
    let data: unknown;
    try {
      data = JSON.parse(source);
    } catch {
      throw new Error('无法读取 JSON，请检查文件或粘贴的内容。');
    }
    fill(parsePetProfile(data));
    preserveName = true;
    chat.open = false;
    feedback('形象已导入预览，保存后即可使用。');
  }
  find('[data-custom-prompt]').onclick = async () => {
    const ticket = sequence;
    try {
      await navigator.clipboard.writeText(PET_PHOTO_PROMPT);
      if (ticket === sequence) feedback('提示词已复制。');
    } catch {
      if (ticket !== sequence) return;
      promptText.value = PET_PHOTO_PROMPT;
      promptText.hidden = false;
      promptText.select();
      feedback('请选择并复制提示词。');
    }
  };
  find('[data-custom-paste]').onclick = () => {
    try {
      importText(pasted.value);
    } catch (error) {
      feedback(error instanceof Error ? error.message : '无法导入形象。', true);
    }
  };
  load.onclick = () => importPicker.click();
  importPicker.onchange = () => {
    const file = importPicker.files?.[0];
    importPicker.value = '';
    if (!file) return;
    void run('正在读取形象文件…', async (current) => {
      if (file.size > 64 * 1024) throw new Error('请选择 64 KB 以内的形象 JSON 文件。');
      const source = await file.text();
      if (!current()) return;
      importText(source);
    });
  };
  download.onclick = () => {
    try {
      const profile = parsePetProfile(values());
      const link = document.createElement('a');
      link.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(profile, null, 2) + '\n');
      link.download = 'momeow-pet.json';
      root.append(link);
      link.click();
      link.remove();
      feedback('已请求导出形象文件。');
    } catch (error) {
      feedback(error instanceof Error ? error.message : '无法导出形象。', true);
    }
  };
  apply.onclick = () => void run('正在保存…', (current) => save(parsePetProfile(values()), current));

  return {
    open(profile: PetProfile | null, active: boolean) {
      ++sequence;
      setBusy(false);
      setPhoto('');
      preserveName = !!profile;
      fill(profile ?? DEFAULT_PROFILE);
      baseline = JSON.stringify(values());
      manual.open = false;
      void conversation.open();
      conversation.showProfile(profile, active);
      ai.open = false;
      chat.open = false;
      pasted.value = '';
      promptText.hidden = true;
      showDestination();
      feedback('');
      find('.custom-scroll').scrollTop = 0;
      find('h2').focus({ preventScroll: true });
    },
    sync(profile: PetProfile | null, active: boolean) {
      conversation.showProfile(profile, active);
      if (profile && !fields.disabled && !photo && JSON.stringify(values()) === baseline) {
        fill(profile);
        baseline = JSON.stringify(values());
        preserveName = true;
      }
    },
    close() {
      ++sequence;
      conversation.close();
      setPhoto('');
      key.value = '';
    },
  };
}
