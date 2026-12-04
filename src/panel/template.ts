import type { Needs } from '../core/brain';
import { BRAND } from '../brand';
import { PETS } from '../pets/registry';
import { icon, type Icon } from './icons';
import { themeOf } from './themes';
import type { BooleanSetting, PetAction } from './model';
import { SIZE_MAX, SIZE_MIN } from '../platform/zoom';

export const gauges: { key: keyof Needs; label: string; icon: Icon }[] = [
  { key: 'energy', label: '精力', icon: 'bolt' },
  { key: 'fun', label: '心情', icon: 'sun' },
  { key: 'affection', label: '亲密', icon: 'heart' },
];

const tile = (action: PetAction, name: string, glyph: Icon, hint: string) => `
  <button class="tile ${action}" type="button" data-act="${action}" title="${hint}">
    <span class="tile-icon">${icon(glyph)}</span><span class="tile-name">${name}</span></button>`;

const toggle = (key: BooleanSetting, name: string, glyph: Icon, hint: string, extra = '') => `
  <label class="row" for="sw-${key}" title="${hint}">
    <span class="row-icon">${icon(glyph)}</span><span class="row-name">${name}</span>${extra}
    <input class="switch" type="checkbox" role="switch" id="sw-${key}" data-setting="${key}" aria-label="${name}"></label>`;

export function template() {
  const isMac = /Mac/i.test(navigator.platform || navigator.userAgent);
  const feedShortcut = isMac ? 'Control+Option+F' : 'Ctrl+Alt+F';
  const laserShortcut = isMac ? 'Control+Option+L' : 'Ctrl+Alt+L';
  const pets = Object.values(PETS);
  const many = pets.length > 1;
  return `
<div class="card">
  <div class="aura" aria-hidden="true"><i class="sweep"></i></div>
  <header class="head">
    <div class="avatar"><canvas class="avatar-pet" aria-hidden="true"></canvas><span class="presence" aria-hidden="true"></span></div>
    <div class="who">
      <button class="pet-switch" type="button" ${many ? 'aria-haspopup="listbox" aria-expanded="false" title="换个搭子"' : 'disabled'}>
        <span id="pet-name"></span><i class="latin" lang="en"></i>${many ? icon('chevron', 'ico chevron') : ''}</button>
      <p class="status" id="activity" role="status">正在联系…</p>
    </div>
    <button class="ghost visibility" type="button" data-act="hide" title="收起" aria-label="收起">${icon('eyeOff')}</button>
  </header>

  ${
    many
      ? `<div class="pet-list" role="listbox" aria-label="换个搭子" hidden>
    <div class="list-title"><img src="/app-icon.png" alt="">${BRAND.name}<span>换个搭子</span></div>
    ${pets
      .map(
        (pet) => `<button type="button" role="option" aria-selected="false" data-pet="${pet.id}">
      <canvas class="face" data-face="${pet.id}" aria-hidden="true" style="--hue:${themeOf(pet.id).glow}"></canvas>
      <span class="pet-copy"><span class="pet-head"><strong>${pet.name}</strong><em class="pet-species">${pet.species}</em><span class="pet-hue" style="--hue:${themeOf(pet.id).deep}">${themeOf(pet.id).name}</span></span><small>${pet.tagline}</small></span>${icon('check', 'ico tick')}</button>`,
      )
      .join('')}
  </div>`
      : ''
  }

  <div class="vitals">${gauges
    .map(
      ({ key, label, icon: glyph }) => `
    <div class="vital ${key}" title="${label}"><i class="fill" aria-hidden="true"></i>${icon(glyph)}<span class="vital-name">${label}</span><b class="vital-num">0</b>
      <meter id="g-${key}" min="0" max="100" value="0" aria-label="${label}"></meter></div>`,
    )
    .join('')}</div>

  <nav class="acts" aria-label="互动">
    <div class="group daily" role="group" aria-label="日常陪伴">
      <span class="group-tag" aria-hidden="true">日常陪伴</span>
      ${tile('stroke', '摸摸', 'purr', '鼠标停在两耳之间，轻轻来回挠')}
      ${tile('treat', '小鱼干', 'fish', `扔小鱼干 · ${feedShortcut}`)}
      ${tile('laser', '激光笔', 'laser', `玩激光笔 · ${laserShortcut}`)}
      ${tile('sleep', '睡觉', 'moon', '哄它睡觉')}
    </div>
    <div class="group prank" role="group" aria-label="摸鱼整活">
      <span class="group-tag" aria-hidden="true">摸鱼整活</span>
      ${tile('cupPush', '推水杯', 'cupTip', '跳上窗沿，慢动作把水杯推下去')}
      ${tile('fishing', '钓鱼', 'rod', '坐在窗沿上，把鱼线垂到窗面上钓鱼')}
      ${tile('cardboardBox', '液体猫', 'boxCat', '召唤纸箱暗算：猫会钻进去并拍开光标')}
      ${tile('threatClose', '举爪吓唬', 'pawClose', '让它把爪子悬在窗口的 × 上方')}
    </div>
  </nav>

  <section class="rows" aria-label="偏好">
    <label class="row" for="den-size" title="拖动即可实时调整桌宠大小">
      <span class="row-icon">${icon('resize')}</span><span class="row-name">大小</span>
      <input class="volume size" type="range" min="${Math.round(SIZE_MIN * 100)}" max="${Math.round(SIZE_MAX * 100)}" step="5" id="den-size" aria-label="桌宠大小">
      <output class="size-word" for="den-size"></output></label>
    ${toggle('quiet', '专注时安静', 'leaf', '你在忙时，它会安静陪在一旁')}
    ${toggle('roam', '自由活动', 'compass', '在桌面散步，偶尔跳上窗沿')}
    ${toggle(
      'sound',
      '声音',
      'speaker',
      '叫声与呼噜，深夜自动调低',
      `<input class="volume" type="range" min="0" max="100" step="1" id="den-volume" aria-label="音量">`,
    )}
  </section>

  <footer class="foot">
    <button class="link" type="button" data-act="perch" title="跳到当前窗口的上沿">${icon('window')}<span>跳上窗沿</span></button>
    <button class="link" type="button" data-act="return" title="${isMac ? '让它回到程序坞旁' : '让它回到任务栏上'}">${icon('taskbar')}<span>${isMac ? '回到程序坞' : '回到任务栏'}</span></button>
  </footer>
  <div class="toast" role="status" aria-live="polite"></div>
</div>`;
}
