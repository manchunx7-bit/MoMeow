"""Record README clips of the real app running on the browser preview desktop.

npm run dev, then python scripts/showcase/desktop.py [scene ...] [--url http://127.0.0.1:1420]

Each scene loads index.html with a chosen cat, takes over the page clock so every
frame advances exactly 1/FPS seconds, triggers behaviours through window.__pet,
moves a drawn cursor with real pointer events, and screenshots the simulated
desktop. FFmpeg turns the frames into a GIF.
Dependencies: Python Playwright, Chromium (or --browser executable), and ffmpeg.
"""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
FPS = 20
VIEW = {'width': 720, 'height': 420}

# Screenshots never include the system pointer, so the page draws its own arrow.
INIT = r'''
(() => {
  let seed = 20261212;
  Math.random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const cfg = JSON.parse(%s);
  localStorage.setItem('deskpals.save.v1', JSON.stringify({ petId: cfg.pet, settings: { size: 1, quiet: false } }));
  addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = `
      body.web-preview { background: ${cfg.bg} !important; }
      body > .floating, body > .desktop-tools { display: none !important; }
      .showcase-cursor { position: fixed; z-index: 99; width: 22px; height: 30px; left: -99px; top: -99px; pointer-events: none;
        filter: drop-shadow(0 1px 1.5px #0004);
        background: url("data:image/svg+xml,%%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 22 30'%%3E%%3Cpath d='M2 2v21l5.6-5.2 3.8 8.6 3.4-1.5-3.8-8.4H19z' fill='%%23fff' stroke='%%23222' stroke-width='1.6' stroke-linejoin='round'/%%3E%%3C/svg%%3E") no-repeat; }
      .fake-win { box-shadow: 0 12px 34px #3a2a2026 !important; }
      .fake-body { font-size: 14px; line-height: 1.75; white-space: pre-line; }`;
    document.head.append(style);
    const c = document.createElement('i');
    c.className = 'showcase-cursor';
    document.body.append(c);
    addEventListener('pointermove', (e) => { c.style.left = e.clientX - 2 + 'px'; c.style.top = e.clientY - 2 + 'px'; }, true);
  });
})();
'''

# Shared helpers for scene scripts: A(anchor, dx, dy) gives the page point of a pet anchor.
PRELUDE = '''const { brain, world, renderer, tick, switchPet } = window.__pet; const fake = window.__fakeDesktop;
const stageRect = () => document.getElementById('stage').getBoundingClientRect();
const A = (name, dx = 0, dy = 0) => { const r = stageRect(), a = window.__pet.renderer.anchors[name]; return [r.left + a.x + dx, r.top + a.y + dy]; };
const ground = () => world.area.y + world.area.h;
'''

PREP = '''cfg => { ''' + PRELUDE + '''
  Object.assign(brain.settings, { quiet: false, roam: false, perch: true, sound: false });
  Object.assign(brain, { nextCupPrank: 1e9, nextFishing: 1e9, nextHeistAt: 1e9, nextYarnAt: 1e9, nextGardenAt: 1e9 });
  fake.setHidden(!cfg.win);
  if (cfg.win) {
    Object.assign(fake.win, { w: cfg.win[2], h: cfg.win[3] });
    fake.move(cfg.win[0], cfg.win[1]);
    const body = document.querySelector('.fake-body');
    if (body) body.textContent = cfg.note || '';
    const title = document.querySelector('.fake-title span');
    if (title && cfg.title) title.textContent = cfg.title;
  }
  world.setPetX(cfg.x);
  if (cfg.setup) (0, eval)(cfg.setup);
}'''


def scene(pet, seconds, bg, x, script, win=None, title=None, note=None, setup=None, warm=0.6, crop=None):
    return dict(pet=pet, seconds=seconds, bg=bg, x=x, win=win, title=title, note=note, setup=setup, warm=warm, script=script, crop=crop)


# Script steps are (time, kind, payload):
#   js    – run code (PRELUDE names in scope)
#   move  – glide the cursor to [x, y] (or a JS expression giving one) over `dur` seconds
#   smove – the same glide as synthetic pointer events, for points below the page edge
#   down / up / click – the left button
J = lambda t, code: (t, 'js', code)
M = lambda t, to, dur=0.6: (t, 'move', (to, dur))
S = lambda t, to, dur=0.6: (t, 'smove', (to, dur))
DOWN = lambda t: (t, 'down', None)
UP = lambda t: (t, 'up', None)
CLICK = lambda t: (t, 'click', None)
MIN_BUTTON = "(r => [r.x + r.width / 2, r.y + r.height / 2])(document.querySelector('.fake-controls button').getBoundingClientRect())"

SCENES = {
    # 跳上窗沿，盯着你，一爪一爪推杯，探头看碎片
    'cup': scene('sumi', 10.5, '#f3e4d4', 560, win=(120, 190, 420, 200), title='周报.docx',
                 note='本周完成：\n1. 修好了上周的 bug\n2. 发现了新的 bug', script=[
        J(0.3, 'brain.perchNow()'),
        J(2.8, 'brain.cupPushNow()'),
    ]),
    # 走到窗口角坐下垂钓，钓上小鱼干接住吃掉
    'fishing': scene('orange', 14, '#dcebf0', 520, win=(90, 200, 400, 200), title='摸鱼中.txt',
                     note='水面很平静。\n浮漂在窗外轻轻晃。', script=[
        J(0.3, 'brain.perchNow()'),
        J(2.6, "brain.fishingNow('fish')"),
    ]),
    # 掉下纸箱，钻进去；去戳纸箱，它顶开箱盖拍你的光标
    'box': scene('tuxedo', 10, '#efe6f4', 360, crop=(130, 150, 500, 270), script=[
        J(0.3, 'brain.cardboardBoxNow()'),
        M(4.4, [600, 250], 0.01),
        M(4.5, '[brain.cardboardBoxState.screenX + 6, ground() - 34]', 1.4),
        CLICK(6.3),
        M(7.6, [590, 240], 1.0),
    ]),
    # 蹲在窗口右上角，爪子悬在 × 上方；光标一靠近就收爪舔毛
    'threat': scene('lihua', 10, '#e6efe1', 260, win=(70, 200, 440, 200), title='重要文件（未保存）',
                    note='第 37 版终稿……\n千万别点关闭。', setup='window.__pet.brain.settings.roam = true', script=[
        J(0.3, 'brain.threatCloseNow()'),
        M(5.6, [690, 400], 0.01),
        M(5.7, "[fake.win.closeButton.x + 26, fake.win.closeButton.y + 40]", 1.3),
        M(8.6, [690, 400], 0.9),
    ]),
    # 换个搭子：击掌交接
    'handover': scene('sumi', 7.2, '#f6ead9', 300, crop=(90, 130, 540, 290), script=[
        J(0.5, "switchPet('siamese', 'highFive')"),
    ]),
    # 跳上窗口，拖着窗口走它跟着走；最小化窗口，它掉下来
    'perch': scene('calico', 11, '#e4ecf4', 590, win=(90, 230, 360, 170), title='浏览器',
                   note='拖动标题栏试试。', script=[
        J(0.3, 'brain.perchNow()'),
        M(2.6, [700, 420], 0.01),
        M(2.7, '[fake.win.x + 60, fake.win.y + 16]', 0.9),
        DOWN(3.8),
        M(4.0, '[fake.win.x + 260, fake.win.y + 16 - 40]', 1.5),
        M(5.6, '[fake.win.x + 130, fake.win.y + 16 + 30]', 1.3),
        UP(7.1),
        M(7.3, MIN_BUTTON, 1.0),
        CLICK(8.5),
        M(9.0, [700, 120], 1.0),
    ]),
    # 拎起来甩出去：爪子乱蹬、撞墙反弹、落地压成一团
    'drag': scene('ragdoll', 7.5, '#f3e7ee', 420, script=[
        M(0.4, [700, 120], 0.01),
        M(0.5, "A('head', 0, 30)", 1.0),
        DOWN(1.7),
        M(1.9, "A('head', -40, -150)", 0.9),
        M(2.9, '[300, 120]', 0.6),
        M(3.5, '[360, 150]', 0.25),
        M(3.75, '[80, 100]', 0.22),
        UP(3.97),
        M(4.4, '[640, 90]', 0.9),
    ]),
    # 光标停在两耳之间：眯眼顶手心、耳朵让开
    'headpet': scene('siamese', 8.5, '#e5f0ee', 360, crop=(170, 120, 400, 300), script=[
        M(0.4, [540, 150], 0.01),
        M(0.5, "A('headTop', 4, 14)", 1.3),
        M(2.6, "A('headTop', 14, 16)", 0.5),
        M(3.1, "A('headTop', -10, 16)", 0.6),
        M(3.7, "A('headTop', 14, 16)", 0.6),
        M(4.3, "A('headTop', -8, 16)", 0.6),
        M(4.9, "A('headTop', 4, 15)", 0.5),
        M(7.0, [540, 170], 1.0),
    ]),
    # 毛线球：挂在光标下逗它跳，甩出去追着拍
    'yarn': scene('shorthair', 11, '#eeeadf', 300, crop=(0, 60, 720, 360), script=[
        M(0.2, [340, 220], 0.01),
        J(0.3, 'brain.yarnNow()'),
        M(0.8, '[370, 230]', 0.6),
        M(1.6, '[300, 240]', 0.6),
        M(2.4, '[360, 225]', 0.6),
        M(3.4, '[460, 200]', 0.25),
        M(3.65, '[600, 160]', 0.2),
        M(3.9, '[690, 90]', 0.6),
    ]),
    # 睡着时把手伸到身下，往上一拉，毛毯盖到下巴
    'blanket': scene('ragdoll', 10, '#e9e6f3', 360, crop=(170, 170, 400, 250), script=[
        J(0.0, "brain.go('sleep')"),
        S(0.1, [540, 200], 0.01),
        S(2.4, '[world.petScreenX - 6, ground() + 16]', 1.4),
        S(4.2, "[world.petScreenX - 6, ground() - (284 - window.__pet.renderer.anchors.head.y) - 10]", 1.6),
        S(6.8, '[world.petScreenX + 150, ground() - 60]', 1.4),
    ]),
    # 举腿舔毛，被光标撞见就僵住
    'leglick': scene('orangeWhite', 9, '#f5ead8', 360, crop=(170, 110, 400, 310), script=[
        M(0.1, [550, 140], 0.01),
        J(0.3, 'brain.legLickNow()'),
        M(3.6, "A('head', 70, -10)", 1.0),
        M(7.2, '[550, 140]', 1.0),
    ]),
    # 偷光标彩蛋：叼走光标替身，一晃鼠标就吐出来
    'heist': scene('siamese', 12, '#e3eef0', 230, crop=(0, 130, 640, 290), setup='window.__pet.brain.settings.quiet = true', script=[
        M(0.1, '[world.petScreenX + 250, ground() - 70]', 0.01),
        J(0.8, 'brain.heistNow()'),
        M(9.2, '[world.petScreenX + 250 + 8, ground() - 66]', 0.25),
        M(9.6, '[world.petScreenX + 230, ground() - 80]', 0.25),
    ]),
    # 窗沿花圃：种下樱花，再拍出一朵小雨云浇水，花一下长高
    'garden': scene('calico', 15, '#e7f0e1', 600, win=(110, 230, 440, 170), title='待办清单',
                    note='☑ 种一朵花\n☐ 认真上班',
                    setup="(g => { g.addPlant('sunflower', 0.1, 3); g.addPlant('lavender', 0.24, 3); g.addPlant('hydrangea', 0.78, 3); g.addPlant('lily', 0.92, 3); })(window.__pet.brain.garden)",
                    script=[
        J(0.3, "brain.gardenNow('plant')"),
        J(8.6, "brain.gardenNow('water')"),
        J(12.2, 'brain.feedGarden(3)'),
    ]),
    # 猫窝撑开，踩奶、打哈欠，蜷进去睡
    'nest': scene('orangeWhite', 11, '#f3e9e4', 360, crop=(150, 130, 420, 290), script=[
        J(0.3, 'brain.nestNow()'),
    ]),
    # 冬天的窗沿：雪猫、蜡梅和冬青都长好了，再飘一场雪
    'winter': scene('sumi', 11, '#dde7f0', 420, win=(110, 230, 460, 170), title='年终总结.docx',
                    note='今年摸到的鱼：\n数不清了。',
                    setup="(({ brain }) => { brain.setSeason('winter'); const g = brain.garden; g.addPlant('sunflower', 0.12, 3); g.addPlant('lavender', 0.27, 3); g.addPlant('sakura', 0.44, 3); g.addPlant('lily', 0.94, 3); g.coverFloor = 2.4; })(window.__pet)",
                    script=[
        J(0.3, 'brain.perchNow()'),
        J(3.0, "brain.gardenNow('water')"),
    ]),
}


def page_point(page, expr):
    if isinstance(expr, (list, tuple)):
        return expr
    return page.evaluate('() => { ' + PRELUDE + ' return ' + expr + '; }')


def run_scene(browser, url, name, cfg, out_dir, frames_dir, sheet):
    context = browser.new_context(viewport=VIEW, device_scale_factor=1)
    context.add_init_script(INIT % json.dumps(json.dumps({'pet': cfg['pet'], 'bg': cfg['bg']})))
    page = context.new_page()
    page.clock.install(time='2026-06-10T14:00:00')
    page.goto(url.rstrip('/') + '/index.html', wait_until='domcontentloaded')
    for _ in range(100):
        page.clock.run_for(100)
        if page.evaluate("'__pet' in window"):
            break
    page.clock.run_for(2500)
    page.evaluate(PREP, {k: v for k, v in cfg.items() if k != 'script'})
    page.clock.run_for(int(cfg['warm'] * 1000))
    step = 1000 // FPS
    script = sorted(cfg['script'], key=lambda s: s[0])
    cursor = [-99, -99]
    glide = None
    for old in Path(frames_dir).glob(name + '-*.png'):
        old.unlink()
    pattern = str(Path(frames_dir) / (name + '-%04d.png'))
    total = round(cfg['seconds'] * FPS)
    for n in range(total):
        t = n / FPS
        while script and script[0][0] <= t + 1e-9:
            _, kind, payload = script.pop(0)
            if kind == 'js':
                page.evaluate('() => { ' + PRELUDE + ' return ' + payload + '; }')
            elif kind in ('move', 'smove'):
                to, dur = payload
                glide = (t, *cursor, *page_point(page, to), dur, kind == 'smove')
            elif kind == 'down':
                page.mouse.down()
            elif kind == 'up':
                page.mouse.up()
            elif kind == 'click':
                page.mouse.down()
                page.clock.run_for(60)
                page.mouse.up()
        if glide:
            start, x0, y0, x1, y1, dur, synthetic = glide
            p = 1 if dur <= 0.02 else min(1, (t - start) / dur)
            e = p * p * (3 - 2 * p)
            cursor = [x0 + (x1 - x0) * e, y0 + (y1 - y0) * e]
            if synthetic:
                page.evaluate('([x, y]) => dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y }))', cursor)
            else:
                page.mouse.move(*cursor)
            if p >= 1:
                glide = None
        page.clock.run_for(step)
        page.screenshot(path=pattern % n)
    context.close()
    out = out_dir / (name + '.gif')
    crop = 'crop={2}:{3}:{0}:{1},'.format(*cfg['crop']) if cfg['crop'] else ''
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', str(FPS), '-i', pattern,
        '-filter_complex', f'[0:v]{crop}split[x][y];[x]palettegen=max_colors=160:stats_mode=full[p];[y][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
        '-loop', '0', str(out)], check=True)
    print(f'{name}: {total} frames, {out.stat().st_size:,} bytes', flush=True)
    if sheet:
        every = max(1, total // 12)
        subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', pattern,
            '-vf', f"{crop}select='not(mod(n\\,{every}))',scale=360:-1,tile=4x3",
            '-frames:v', '1', str(Path(sheet) / (name + '-sheet.png'))], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('scenes', nargs='*', help='Scene names (default: all)')
    parser.add_argument('--url', default='http://127.0.0.1:1420')
    parser.add_argument('--browser', help='Path to Chrome/Chromium')
    parser.add_argument('--output', type=Path, default=ROOT / 'docs/media')
    parser.add_argument('--frames', type=Path, help='Keep PNG frames in this folder')
    parser.add_argument('--sheet', type=Path, help='Also write a contact sheet per scene into this folder')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in ('127.0.0.1', 'localhost', '::1'):
        parser.error('Use the local project dev server')
    names = args.scenes or list(SCENES)
    args.output.mkdir(parents=True, exist_ok=True)
    if args.sheet:
        args.sheet.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw, tempfile.TemporaryDirectory(prefix='momeow-desk-') as tmp:
        frames = args.frames or Path(tmp)
        frames.mkdir(parents=True, exist_ok=True)
        browser = pw.chromium.launch(executable_path=args.browser)
        for name in names:
            run_scene(browser, args.url, name, SCENES[name], args.output, frames, args.sheet)
        browser.close()


if __name__ == '__main__':
    main()
