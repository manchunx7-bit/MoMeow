import { STAGE_H, STAGE_W } from '../core/stage';
import { OverlayView } from '../overlay/view';
import type { DesktopWindows, GlobalInput, Hotkey, MenuAction, OverlayMode, Platform, Rect, WinInfo } from './types';

/**
 * 浏览器预览版：把整个网页当作"桌面"，舞台 div 当作"窗口"。
 * 这样不编译 Rust 也能调试宠物的动画和行为。
 */
export function createWebPlatform(): Platform {
  document.body.classList.add('web-preview');
  const stage = document.getElementById('stage')!;
  let pos = { x: window.innerWidth - STAGE_W - 40, y: window.innerHeight - STAGE_H };
  const listeners: ((i: GlobalInput) => void)[] = [];
  let cursor = { x: -9999, y: -9999 };
  let cursorKnown = false;
  let keys = 0;
  let enter = 0;
  let back = 0;
  let space = 0;
  let text = '';
  let down = false;
  let active = false;
  const hotkeyListeners: ((k: Hotkey) => void)[] = [];
  let overlayMode: OverlayMode = 'off';
  const notePointer = (e: PointerEvent) => {
    if (!cursorKnown || cursor.x !== e.clientX || cursor.y !== e.clientY) active = true;
    cursorKnown = true;
    cursor = { x: e.clientX, y: e.clientY };
  };
  window.addEventListener('pointerdown', (e) => {
    notePointer(e);
    active = true;
    if (e.button === 0) down = true;
  });
  window.addEventListener('pointerup', () => {
    active = true;
    down = false;
  });
  window.addEventListener('wheel', () => { active = true; }, { passive: true });

  window.addEventListener('pointermove', notePointer);
  window.addEventListener('pointerout', (e) => {
    if (!e.relatedTarget) cursorKnown = false;
  });
  window.addEventListener('blur', () => { cursorKnown = false; down = false; });
  window.addEventListener('keydown', (e) => {
    active = true;
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    const hot: Hotkey | null =
      e.ctrlKey && e.altKey && k === 'l' ? 'laser' : e.ctrlKey && e.altKey && k === 'f' ? 'feed' : k === 'escape' && overlayMode === 'laser' ? 'escape' : null;
    if (hot) {
      e.preventDefault();
      hotkeyListeners.forEach((l) => l(hot));
      return;
    }
    if (e.isComposing || k === 'process') return;
    if (['shift', 'control', 'alt', 'meta', 'capslock'].includes(k)) return;
    keys++;
    if (k === 'enter') enter++;
    if (k === 'backspace') back++;
    if (k === ' ') space++;
    if (e.key.length === 1) text += e.key;
  });
  window.addEventListener('compositionend', (e) => {
    active = true;
    if (!e.data) return;
    text += e.data;
    keys += Array.from(e.data).length;
  });
  // 模拟 Rust 端 60Hz 轮询
  setInterval(() => {
    const snap = { ...cursor, cursorKnown, caret: null, keys, enter, back, space, text, down, active };
    active = false;
    keys = enter = back = space = 0;
    text = '';
    listeners.forEach((l) => l(snap));
  }, 16);

  // —— 模拟桌面：多屏 ——
  const params = new URLSearchParams(location.search);
  const dual = params.get('screens') === '2';
  const monitors = (): Rect[] => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    // 右屏的"任务栏"更高，用来测试跨屏时的落差
    return dual ? [{ x: 0, y: 0, w: W / 2, h: H }, { x: W / 2, y: 0, w: W / 2, h: H - 110 }] : [{ x: 0, y: 0, w: W, h: H }];
  };
  if (dual) {
    const bar = document.createElement('div');
    bar.className = 'fake-taskbar';
    bar.textContent = '副屏任务栏（更高）';
    document.body.appendChild(bar);
    const div = document.createElement('div');
    div.className = 'fake-divider';
    document.body.appendChild(div);
  }

  // —— 模拟桌面：一个可拖动的应用窗口 ——
  const win: WinInfo & { hidden: boolean } = {
    hwnd: 1,
    x: Math.round(window.innerWidth * 0.18),
    // 顶边至少留 200px：猫要在窗口上方站得下（world.perchable 要求 ≥190），小窗口里的自检也一样成立
    y: Math.max(200, Math.round(window.innerHeight * 0.38)),
    w: 420,
    h: 240,
    maximized: false,
    hidden: false,
  };
  const winEl = document.createElement('div');
  winEl.className = 'fake-win';
  winEl.innerHTML =
    '<div class="fake-title"><span>桌面便笺</span><span class="fake-controls"><button title="最小化 4 秒">－</button><button title="关闭键演示">×</button></span></div>' +
    '<div class="fake-body">拖动这张便笺，猫咪可以跳上它的窗沿。</div>';
  document.body.appendChild(winEl);
  const closeControl = winEl.querySelector<HTMLButtonElement>('.fake-controls button:last-child')!;
  const layoutWin = () => {
    winEl.style.left = `${win.x}px`;
    winEl.style.top = `${win.y}px`;
    winEl.style.width = `${win.w}px`;
    winEl.style.height = `${win.h}px`;
    winEl.style.display = win.hidden ? 'none' : '';
    if (!win.hidden) {
      const bounds = closeControl.getBoundingClientRect();
      win.closeButton = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    }
    emitDesk();
  };
  const title = winEl.querySelector('.fake-title') as HTMLElement;
  let grab: { dx: number; dy: number } | null = null;
  title.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).tagName === 'BUTTON') return;
    grab = { dx: e.clientX - win.x, dy: e.clientY - win.y };
    title.setPointerCapture(e.pointerId);
  });
  title.addEventListener('pointermove', (e) => {
    if (!grab) return;
    win.x = e.clientX - grab.dx;
    win.y = Math.max(0, e.clientY - grab.dy);
    layoutWin();
  });
  title.addEventListener('pointerup', () => (grab = null));
  winEl.querySelector('button')!.addEventListener('click', () => {
    win.hidden = true;
    layoutWin();
    setTimeout(() => {
      win.hidden = false;
      layoutWin();
    }, 4000);
  });

  let perchTarget: number | null = null;
  const deskListeners: ((w: DesktopWindows) => void)[] = [];
  let lastDesk = '';
  const emitDesk = (force = false) => {
    const info: WinInfo | null = win.hidden ? null : { hwnd: win.hwnd, x: win.x, y: win.y, w: win.w, h: win.h, maximized: win.maximized, closeButton: win.closeButton };
    const msg: DesktopWindows = { fg: info, perch: perchTarget === win.hwnd ? info : null, perchTarget };
    const key = JSON.stringify(msg);
    if (!force && key === lastDesk) return;
    lastDesk = key;
    deskListeners.forEach((l) => l(msg));
  };
  layoutWin();
  // 自检脚本用：直接操纵模拟窗口
  Object.assign(window, {
    __fakeDesktop: {
      win,
      move(x: number, y: number) {
        win.x = x;
        win.y = y;
        layoutWin();
      },
      setHidden(h: boolean) {
        win.hidden = h;
        layoutWin();
      },
    },
  });

  // —— 模拟特效层：铺满整页的画布 ——
  const fxCanvas = document.createElement('canvas');
  fxCanvas.className = 'web-overlay';
  document.body.appendChild(fxCanvas);
  const fxView = new OverlayView();
  const fxCtx = fxCanvas.getContext('2d')!;
  const fxLoop = () => {
    if (overlayMode === 'off') return;
    const dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (fxCanvas.width !== Math.round(w * dpr) || fxCanvas.height !== Math.round(h * dpr)) {
      fxCanvas.width = Math.round(w * dpr);
      fxCanvas.height = Math.round(h * dpr);
    }
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fxView.cursor = cursor;
    fxView.draw(fxCtx, w, h, performance.now() / 1000);
    const scene = fxView.scene;
    const empty = !scene.laser && !scene.fish && !scene.cup && !scene.yarn && !scene.heist && !scene.garden;
    const key = scene.handover ? `handover:${scene.handover.id}` : scene.visit ? `visit:${scene.visit.id}` : empty ? 'clean' : null;
    if (key) paintedListeners.forEach((l) => l(key));
    requestAnimationFrame(fxLoop);
  };
  fxCanvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (overlayMode === 'laser') menuListeners.forEach((l) => l('toggle-laser'));
  });
  const menuListeners: ((a: MenuAction) => void)[] = [];
  const paintedListeners: ((key: string) => void)[] = [];

  return {
    kind: 'web',
    async getWindowPos() {
      return { ...pos };
    },
    setWindowPos(x, y) {
      pos = { x, y };
      stage.style.transform = `translate(${x}px, ${y}px)`;
    },
    async getWorkArea(x, y) {
      const ms = monitors();
      return ms.find((m) => x >= m.x && x < m.x + m.w && y >= m.y && y < m.y + m.h) ?? ms[0];
    },
    async getMonitors() {
      return monitors();
    },
    onDesktopWindows(cb) {
      deskListeners.push(cb);
      emitDesk(true);
    },
    setPerchTarget(hwnd) {
      perchTarget = hwnd;
      emitDesk(true);
    },
    swatCursor(point, side) {
      const bounds = stage.getBoundingClientRect();
      const x = bounds.left + point.x, y = bounds.top + point.y;
      if (!cursorKnown || down || stage.hidden || Math.hypot(x - cursor.x, y - cursor.y) > 24) return;
      // 网页用一帧命中后的箭头残影表现击退。
      const ghost = document.createElement('i');
      ghost.className = 'paper-cursor';
      ghost.style.left = `${x}px`;
      ghost.style.top = `${y}px`;
      ghost.setAttribute('aria-hidden', 'true');
      document.body.append(ghost);
      const kick = ghost.animate([
        { transform: 'translate(0,0)', opacity: 1 },
        { transform: `translate(${side * 78}px,-28px) rotate(${side * 18}deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${side * 92}px,-32px) rotate(${side * 12}deg)`, opacity: 0 },
      ], { duration: 280, easing: 'ease-out' });
      kick.onfinish = kick.oncancel = () => ghost.remove();
    },
    setClickThrough(ignore: boolean) {
      // 让模拟窗口的 × 在猫没有被指到时仍然可以收到点击。
      stage.style.pointerEvents = ignore ? 'none' : 'auto';
    },
    onGlobalInput(cb) {
      listeners.push(cb);
    },
    onMenuAction(cb: (a: MenuAction) => void) {
      menuListeners.push(cb);
    },
    setOverlay(mode) {
      if (overlayMode === 'off' && mode !== 'off') requestAnimationFrame(fxLoop);
      // 收起时把画布清干净：下次显示时第一帧还没画之前，不会先露出上一次留下的画面
      if (mode === 'off') {
        fxCtx.setTransform(1, 0, 0, 1, 0, 0);
        fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      }
      overlayMode = mode;
      fxCanvas.style.display = mode === 'off' ? 'none' : 'block';
      // 激光笔模式：画布接管鼠标、隐藏光标（右键退出）
      fxCanvas.style.pointerEvents = mode === 'laser' ? 'auto' : 'none';
      fxCanvas.style.cursor = mode === 'laser' ? 'none' : '';
    },
    sendOverlay(state) {
      fxView.scene = state;
    },
    onOverlayPainted(cb) {
      paintedListeners.push(cb);
    },
    onHotkey(cb) {
      hotkeyListeners.push(cb);
    },
    async isPetVisible() { return !stage.hidden; },
    async setPetVisible(visible) { stage.hidden = !visible; },
    quit() {
      alert('浏览器预览模式下无法退出 :)');
    },
  };
}
