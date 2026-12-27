import type { Needs } from '../core/brain';
import { BRAND } from '../brand';
import { ACCESSORY_META, TREASURE_META } from '../core/companion';
import { PETS } from '../pets/registry';
import type { AccessoryId, TreasureId } from '../pets/types';
import { icon, type Icon } from './icons';
import { themeOf } from './themes';
import type { BooleanSetting, PetAction } from './model';
import { BEDS } from '../core/bed';
import { SEASON_CHOICES } from '../core/season';
import { isTauri } from '../platform';
import { SIZE_MAX, SIZE_MIN } from '../platform/zoom';
import { customEditorTemplate } from './custom-editor';
import { agentBuddyTemplate } from './agent-buddy';

export const gauges: { key: keyof Needs; label: string; icon: Icon }[] = [
  { key: 'energy', label: '精力', icon: 'bolt' },
  { key: 'fun', label: '心情', icon: 'sun' },
  { key: 'affection', label: '亲密', icon: 'heart' },
];

const ACCESSORY_ICONS: Record<AccessoryId, Icon> = {
  christmasHat: 'santaHat',
  roundGlasses: 'glasses',
  heartGlasses: 'heartShades',
  beret: 'beret',
  crown: 'crown',
  flowerCrown: 'flowerCrown',
  witchHat: 'witchHat',
  knitBeanie: 'beanie',
  reindeerAntlers: 'antlers',
  halo: 'halo',
  topHat: 'topHat',
  partyHat: 'partyHat',
  monocle: 'monocle',
  headphones: 'headphones',
  rubberDuck: 'duck',
  strawHat: 'hat',
  sunglasses: 'shades',
  starCharm: 'starCharm',
  sleepCap: 'sleepCap',
  festivalBow: 'bow',
  hardHat: 'hardHat',
  workBadge: 'badge',
};

const TREASURE_ICONS: Record<TreasureId, Icon> = {
  wetSlipper: 'slipper',
  driftBottle: 'bottle',
  glowStar: 'glowStar',
  octopus: 'octopus',
  otherCatTail: 'catTail',
};

const tile = (action: PetAction, name: string, glyph: Icon, hint: string) => `
  <button class="tile ${action}" type="button" data-act="${action}" title="${hint}">
    <span class="tile-icon">${icon(glyph)}</span><span class="tile-name">${name}</span></button>`;

const toggle = (key: BooleanSetting, name: string, glyph: Icon, hint: string, extra = '') => `
  <label class="row" for="sw-${key}" title="${hint}">
    <span class="row-icon">${icon(glyph)}</span><span class="row-name">${name}</span>${extra}
    <input class="switch" type="checkbox" role="switch" id="sw-${key}" data-setting="${key}" aria-label="${name}"></label>`;

const STAMP_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true">
  <circle cx="50" cy="50" r="44" fill="none" stroke="#c84b3e" stroke-width="3.2"/>
  <circle cx="50" cy="50" r="38" fill="none" stroke="#c84b3e" stroke-width="1.3"/>
  <ellipse cx="50" cy="53" rx="11" ry="8.5" fill="#c84b3e"/>
  <ellipse cx="38" cy="43" rx="3.6" ry="4.8" transform="rotate(-12 38 43)" fill="#c84b3e"/>
  <ellipse cx="45.5" cy="37" rx="3.6" ry="4.8" transform="rotate(-4 45.5 37)" fill="#c84b3e"/>
  <ellipse cx="54.5" cy="37" rx="3.6" ry="4.8" transform="rotate(4 54.5 37)" fill="#c84b3e"/>
  <ellipse cx="62" cy="43" rx="3.6" ry="4.8" transform="rotate(12 62 43)" fill="#c84b3e"/>
  <text x="50" y="76" text-anchor="middle" fill="#c84b3e" font-size="10.5" font-weight="700" font-family="Microsoft YaHei UI, PingFang SC, sans-serif">摸喵认证</text>
</svg>`;

export function template() {
  const platform = navigator.platform || navigator.userAgent;
  const isMac = /Mac/i.test(platform);
  const supportsCaptureExclusion = isTauri() && (isMac || /Win/i.test(platform));
  const feedShortcut = isMac ? 'Control+Option+F' : 'Ctrl+Alt+F';
  const laserShortcut = isMac ? 'Control+Option+L' : 'Ctrl+Alt+L';
  const pets = Object.values(PETS);
  const many = pets.length > 1;
  return `
<div class="card">
  <div class="aura" aria-hidden="true"><i class="sweep"></i></div>

  <div class="view-main">
    <header class="head">
      <div class="avatar"><canvas class="avatar-pet" aria-hidden="true"></canvas><span class="presence" aria-hidden="true"></span></div>
      <div class="who">
        <button class="pet-switch" type="button" ${many ? 'aria-haspopup="listbox" aria-expanded="false" title="换个搭子"' : 'disabled'}>
          <span id="pet-name"></span><i class="latin" lang="en"></i>${many ? icon('chevron', 'ico chevron') : ''}</button>
        <p class="status" id="activity" role="status">正在联系…</p>
      </div>
      <div class="head-actions">
        <button class="ghost pocket-btn" type="button" data-pocket-open title="衣橱、猫窝与钓鱼图鉴" aria-label="衣橱、猫窝与钓鱼图鉴">${icon('pocket')}</button>
        <button class="ghost visibility" type="button" data-act="hide" title="收起" aria-label="收起">${icon('eyeOff')}</button>
      </div>
    </header>

    ${
      many
        ? `<div class="pet-list" hidden>
      <div class="list-title"><img src="/app-icon.png" alt="">${BRAND.name}<span>换个搭子</span></div>
      <button class="custom-launch" data-custom-open type="button"><span>我的宠物</span><small>用 AI 对话制作</small>${icon('arrow')}</button>
      <div role="listbox" aria-label="换个搭子">
      <button type="button" role="option" aria-selected="false" data-pet="custom" hidden>
        <canvas class="face" aria-hidden="true" style="--hue:var(--pet)"></canvas>
        <span class="pet-copy"><span class="pet-head"><strong></strong><em class="pet-species">自定义</em></span></span>${icon('check', 'ico tick')}</button>
      ${pets
        .map(
          (pet) => `<button type="button" role="option" aria-selected="false" data-pet="${pet.id}">
        <canvas class="face" data-face="${pet.id}" aria-hidden="true" style="--hue:${themeOf(pet.id).glow}"></canvas>
        <span class="pet-copy"><span class="pet-head"><strong>${pet.name}</strong><em class="pet-species">${pet.species}</em><span class="pet-hue" style="--hue:${themeOf(pet.id).deep}">${themeOf(pet.id).name}</span></span><small>${pet.tagline}</small></span>${icon('check', 'ico tick')}</button>`,
        )
        .join('')}
      </div>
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
        ${tile('yarn', '毛线球', 'yarn', '挂在光标下逗它，甩一下扔出去，看它追着拍')}
        ${tile('sleep', '睡觉', 'moon', '哄它睡觉；睡着后从身下往上拖鼠标，给它盖小毯子')}
        ${tile('nest', '进窝', 'nest', '铺开猫窝，踩踩奶再蜷进去睡；百宝箱里可以换窝')}
      </div>
      <div class="group prank" role="group" aria-label="摸鱼整活">
        <span class="group-tag" aria-hidden="true">摸鱼整活</span>
        ${tile('cardboardBox', '液体猫', 'boxCat', '召唤纸箱暗算：猫会钻进去并拍开光标')}
        ${tile('threatClose', '举爪吓唬', 'pawClose', '让它把爪子悬在窗口的 × 上方')}
        ${tile('legLick', '举腿舔毛', 'legUp', '坐下举起一条后腿舔毛；光标凑过去，它会僵住盯着你')}
        ${tile('bellyUp', '肚皮陷阱', 'bellyCat', '翻过来露肚皮诱惑你摸；挠太久会抱住光标替身连环兔子蹬')}
        ${tile('bubblegum', '泡泡糖', 'heart', '趁它吹泡泡，点一下就能戳破')}
        ${tile('knead', '揉面团', 'paw', '左右开工，揉一团弹弹的面')}
        ${tile('groove', '猫猫摇', 'headphones', '跟着自己的节拍摇头摆爪')}
        ${tile('starMagic', '藏星星', 'glowStar', '合爪藏住一颗星，再送它飞上天')}
        ${tile('woodenFish', '电子木鱼', 'woodenFish', '闭眼敲木鱼，功德一下一下往上加，看它能忍多久')}
        ${tile('soulOut', '灵魂出窍', 'soulOut', '一声长叹把魂叹了出来，点一下魂能帮它叫回来')}
        ${tile('tableFlip', '掀桌', 'tableFlip', '忍无可忍掀翻小桌子，再自己默默扶好')}
        ${tile('hairballFortune', '毛球签', 'fortuneSlip', '咳出一颗毛球，里面藏着今日运势，点签条可以重抽')}
      </div>
      <div class="group ledge" role="group" aria-label="窗沿把戏">
        <span class="group-tag" aria-hidden="true">窗沿</span>
        ${tile('chinUp', '引体向上', 'chinUp', '扒着窗沿做三个，第三个卡住时点一下，托它一把')}
        ${tile('airDry', '晾猫', 'airDry', '用两个夹子把自己晾在窗沿上，拖窗口会晃，点夹子会崩开')}
        ${tile('tightrope', '走钢丝', 'tightrope', '撑着小伞走窗沿，往哪边歪就把窗口往哪边拖，帮它站稳')}
        ${tile('cupPush', '推水杯', 'cupTip', '跳上窗沿，慢动作把水杯推下去')}
        ${tile('fishing', '钓鱼', 'rod', '坐在窗沿上，把鱼线垂到窗面上钓鱼')}
      </div>
      <div class="group garden" role="group" aria-label="小花圃">
        <span class="group-tag" aria-hidden="true">小花圃</span>
        ${tile('gardenPlant', '种花', 'sprout', '跳上窗口上沿，刨土、放种子、浇水，种下一棵小嫩芽')}
        ${tile('gardenWater', '浇水', 'waterCan', '拍一朵小雨云飘过窗沿下阵小雨，让花草长得快一点')}
        ${tile('gardenPick', '摘一朵', 'flower', '摘一朵开好的花，别在它耳边')}
        ${tile('gardenClear', '清扫', 'broom', '轻轻一扫，把窗沿上的花化作花瓣雨收起')}
      </div>
    </nav>

    <div class="quick-strip">
      <button class="focus-bar" type="button" data-act="focus" aria-pressed="false" title="开启 25 分钟陪学，猫会戴上眼镜安静陪你">
        <i class="focus-fill" aria-hidden="true"></i>
        <span class="focus-icon">${icon('glasses')}</span>
        <span class="focus-label">陪学模式</span>
        <span class="focus-meta">25:00</span>
      </button>
      <button class="ticket-launch" type="button" data-ticket-open title="打印本周摸鱼热敏小票">
        <span class="ticket-launch-icon">${icon('ticket')}</span>
        <span class="ticket-launch-text">摸鱼小票</span>
      </button>
    </div>

    <section class="rows" aria-label="偏好">
      <label class="row" for="den-size" title="拖动即可实时调整桌宠大小">
        <span class="row-icon">${icon('resize')}</span><span class="row-name">大小</span>
        <input class="volume size" type="range" min="${Math.round(SIZE_MIN * 100)}" max="${Math.round(SIZE_MAX * 100)}" step="5" id="den-size" aria-label="桌宠大小">
        <output class="size-word" for="den-size"></output></label>
      ${toggle('followMouse', '跟随鼠标', 'cursor', '坐稳后，快速绕两圈会转晕。脸前挥手跳舞，脚边晃动扑鼠标，向上提起会跳。停在嘴边吹泡泡、爪间揉面团、爪旁击掌、脸颊旁蹭蹭。关闭后回到窗沿或任务栏',
        '<span class="follow-hint">逗猫互动</span>')}
      ${toggle('quiet', '专注时安静', 'leaf', '你在忙时，它会安静陪在一旁')}
      ${supportsCaptureExclusion ? toggle('hideInScreenshots', '截图时隐藏猫咪', 'eyeOff', '猫咪仍在桌面上，支持此设置的截图工具会略过它和它的特效') : ''}
      ${toggle('roam', '自由活动', 'compass', '在桌面散步，偶尔跳上窗沿和串门')}
      <div class="row season-row" role="radiogroup" aria-label="窗沿季节" title="窗沿花圃跟着季节换装，也可以停在喜欢的那一季">
        <span class="row-icon">${icon('season')}</span><span class="row-name">窗沿季节</span>
        <span class="season-picks">${SEASON_CHOICES.map(([id, label, hint]) =>
          `<button type="button" role="radio" aria-checked="false" data-season="${id}" title="${hint}">${label}</button>`).join('')}</span></div>
      ${isTauri() ? `<button class="row row-link" type="button" data-agent-open title="让猫陪你用 Claude Code、Codex、WorkBuddy 写代码">
        <span class="row-icon">${icon('code')}</span><span class="row-name">AI 陪写代码</span><span class="row-hint">Claude Code 等</span>${icon('chevron', 'ico row-chevron')}</button>` : ''}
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
  </div>

  ${customEditorTemplate}

  ${agentBuddyTemplate}

  <div class="view-ticket" hidden>
    <header class="ticket-head">
      <button class="pocket-back" type="button" data-ticket-close aria-label="返回主菜单">
        ${icon('back')}<span>返回</span>
      </button>
      <span class="ticket-title">摸喵小票机</span>
      <button class="ghost ticket-reprint" type="button" data-ticket-reprint title="换一句评语重新打印" aria-label="重新打印">
        ${icon('refresh')}
      </button>
    </header>

    <div class="printer-machine" id="printer-machine" data-phase="idle">
      <div class="printer-bezel">
        <div class="printer-top">
          <i class="printer-led" aria-hidden="true"></i>
          <span class="printer-status" id="printer-status">准备出纸…</span>
          <span class="printer-model">MM-58T</span>
        </div>
        <div class="printer-slot" aria-hidden="true"></div>
      </div>

      <div class="printer-tray" id="printer-tray">
        <div class="ticket-paper" id="ticket-paper">
          <img id="report-image" alt="摸鱼周报小票">
          <i class="ticket-glare" aria-hidden="true"></i>
          <div class="stamp-flyer" aria-hidden="true">${STAMP_SVG}</div>
          <div class="ticket-sparkles" aria-hidden="true">
            <i class="sp sp1"></i><i class="sp sp2"></i><i class="sp sp3"></i>
            <i class="sp sp4"></i><i class="sp sp5"></i><i class="sp sp6"></i>
          </div>
        </div>
      </div>
    </div>

    <div class="ticket-actions">
      <button class="ticket-btn primary" type="button" data-report-copy>${icon('copy')}<span>撕下并复制</span></button>
      <button class="ticket-btn" type="button" data-report-save>${icon('save')}<span>保存 PNG</span></button>
    </div>
  </div>

  <div class="view-pocket" hidden>
    <header class="pocket-head">
      <button class="pocket-back" type="button" data-pocket-close aria-label="返回主菜单">
        ${icon('back')}<span>返回</span>
      </button>
      <div class="pocket-tabs" role="tablist" aria-label="百宝箱">
        <button type="button" role="tab" aria-selected="true" data-pocket-tab="wardrobe">衣橱</button>
        <button type="button" role="tab" aria-selected="false" data-pocket-tab="bed">猫窝</button>
        <button type="button" role="tab" aria-selected="false" data-pocket-tab="treasure">图鉴</button>
      </div>
    </header>

    <div class="pocket-body">
      <section class="pocket-pane" data-pocket-pane="wardrobe" aria-label="衣橱">
        <p class="pocket-lead">挑一件给猫戴上，有些要陪伴解锁</p>
        <div class="wardrobe-grid">
          ${(Object.entries(ACCESSORY_META) as [AccessoryId, (typeof ACCESSORY_META)[AccessoryId]][])
            .map(
              ([id, item]) => `
            <button class="wardrobe-card" type="button" data-accessory="${id}" title="${item.hint}">
              <span class="wardrobe-top">
                <span class="wardrobe-ico">${icon(ACCESSORY_ICONS[id])}</span>
                <span class="wardrobe-state">未解锁</span>
              </span>
              <strong class="wardrobe-name">${item.label}</strong>
              <small class="wardrobe-hint">${item.hint}</small>
              <i class="wardrobe-bar" aria-hidden="true"></i>
            </button>`,
            )
            .join('')}
        </div>
      </section>

      <section class="pocket-pane" data-pocket-pane="bed" hidden aria-label="猫窝">
        <p class="pocket-lead">挑一个窝，它会马上跳进去试睡</p>
        <div class="wardrobe-grid" role="radiogroup" aria-label="猫窝">
          ${Object.entries(BEDS)
            .map(
              ([id, bed]) => `
            <button class="wardrobe-card bed-card" type="button" role="radio" aria-checked="false" data-bed="${id}" title="${bed.hint}">
              <canvas aria-hidden="true"></canvas>
              <span class="wardrobe-top"><strong class="wardrobe-name">${bed.name}</strong><span class="wardrobe-state">换上</span></span>
              <small class="wardrobe-hint">${bed.hint}</small>
            </button>`,
            )
            .join('')}
        </div>
      </section>

      <section class="pocket-pane" data-pocket-pane="treasure" hidden aria-label="钓鱼图鉴">
        <p class="pocket-lead" id="treasure-lead">窗沿垂钓时有概率捞到奇遇小物件</p>
        <div class="treasure-grid">
          ${(Object.entries(TREASURE_META) as [TreasureId, (typeof TREASURE_META)[TreasureId]][])
            .map(
              ([id, item]) => `
            <div class="treasure-row" data-treasure="${id}">
              <span class="treasure-ico">${icon(TREASURE_ICONS[id])}</span>
              <div class="treasure-copy">
                <div class="treasure-top"><strong>？？？</strong><em>×0</em></div>
                <small>${item.hint}</small>
              </div>
              <button class="treasure-pin" type="button" data-pin-treasure="${id}" hidden>摆在身旁</button>
            </div>`,
            )
            .join('')}
        </div>
      </section>
    </div>
  </div>

  <div class="toast" role="status" aria-live="polite"></div>
</div>`;
}
