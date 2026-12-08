import { AudioEngine } from './core/audio/engine';
import { BOX_TIME, drawCardboardScene } from './core/cardboard';
import { Brain, type FrameInput } from './core/brain';
import { Bubble } from './core/bubble';
import { CompanionBook } from './core/companion';
import { Fx } from './core/fx';
import { ShiftHandover, type HandoverStyle } from './core/handover';
import { CatVisit, type VisitStyle } from './core/visit';
import { AWAY, frameRate, maxStep, PACE } from './core/pace';
import { GROUND_Y, PET_X, STAGE_H, STAGE_W } from './core/stage';
import { load, save } from './core/store';
import { World } from './core/world';
import { createPanelController } from './panel/controller';
import { attachPanel } from './panel/host';
import { getPet } from './pets/registry';
import type { HitZone, PetVoice, Vec2 } from './pets/types';
import { createPlatform, type CaretPoint, type MenuAction, type OverlayMode } from './platform';
import { autoSize, withZoom } from './platform/zoom';

async function main() {
  const native = await createPlatform();
  const saved = load();
  const companion = new CompanionBook(saved.companion);
  let pet = getPet(saved.petId);

  // —— 桌宠大小：首次运行由系统按屏幕挑一个不打扰的尺寸，之后用菜单里的滑块调整 ——
  // 自检页面直接对比虚拟坐标与模拟桌面坐标，固定按原尺寸运行，也不改写存档里的大小。
  const selftest = location.pathname.endsWith('/selftest.html');
  let size = selftest ? 1 : saved.settings?.size;
  if (!size) {
    const [monitors, at] = await Promise.all([native.getMonitors(), native.getWindowPos()]);
    const here = monitors.find((m) => at.x >= m.x && at.x < m.x + m.w && at.y >= m.y && at.y < m.y + m.h);
    size = autoSize((here ?? monitors[0])?.h ?? 1040);
  }
  const zoom = withZoom(native, size);
  const platform = zoom.platform;

  // —— 画布（高 DPI） ——
  const canvas = document.getElementById('pet-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(STAGE_W * dpr);
    canvas.height = Math.round(STAGE_H * dpr);
    canvas.style.width = `${STAGE_W}px`;
    canvas.style.height = `${STAGE_H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  // —— 组装 ——
  const world = new World(platform);
  await world.init(saved.x ?? null);
  let renderer = pet.createRenderer();
  const fx = new Fx();
  const bubble = new Bubble();
  const audio = new AudioEngine();
  let voice = pet.createVoice(audio);
  const brain = new Brain(pet, renderer, world, fx, bubble, voice, {
    roam: saved.settings?.roam ?? true,
    muteChat: saved.settings?.muteChat ?? false,
    sound: saved.settings?.sound ?? true,
    volume: saved.settings?.volume ?? 0.6,
    babble: saved.settings?.babble ?? true,
    perch: saved.settings?.perch ?? true,
    quiet: saved.settings?.quiet ?? true,
    idleBeforeRoam: saved.settings?.idleBeforeRoam ?? 30,
    size: selftest ? saved.settings?.size : size,
  }, companion);
  brain.restoreTyping(saved.typing);
  brain.restoreGarden(saved.garden);
  if (saved.needs) {
    brain.needs = { ...saved.needs };
    // 离开期间它自己睡了一觉
    const awayMin = (Date.now() - (saved.savedAt ?? Date.now())) / 60000;
    brain.needs.energy = Math.min(100, brain.needs.energy + awayMin * 2);
  }
  bubble.muted = brain.settings.muteChat;

  // —— 声音 ——
  bubble.onReply = () => {
    if (brain.settings.sound && brain.settings.babble && !voice.vocalizing && !brain.state.purring) {
      void voice.play('babble');
    }
  };
  /** 深夜（23:00~7:00）自动把音量减半，不吵到别人 */
  const applyAudio = () => {
    const h = new Date().getHours();
    const night = h >= 23 || h < 7;
    audio.setEnabled(brain.settings.sound);
    audio.setVolume(brain.settings.volume * (night ? 0.5 : 1));
  };
  applyAudio();
  if (document.hidden) audio.suspend();
  else void audio.resume();
  setInterval(applyAudio, 60_000);
  // 浏览器要求先有用户手势才能出声；桌面版已在 tauri.conf.json 里关掉了这个限制
  const unlock = () => audio.resume();
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  // 窗口被隐藏时动画会停，声音也要跟着停（否则呼噜声会一直响）
  // 主循环在下方定义；输入、菜单等事件可以随时把降帧休眠中的循环叫醒。
  let wakeLoop = () => {};
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) audio.suspend();
    else { audio.resume(); wakeLoop(); }
  });

  // —— 全局输入（光标位置在屏幕坐标，转换到舞台坐标） ——
  /** 光标离舞台多近（逻辑像素）算是在猫附近。 */
  const NEAR = 80;
  let cursorScreen = { x: -9999, y: -9999 };
  let cursorKnown = false;
  let pendingCaret: CaretPoint | null = null;
  let pendingKeys = 0;
  let pendingText = '';
  let lastActivityAt: number | null = null;
  let userIdle = 0;
  const pendingKinds = { enter: 0, back: 0, space: 0 };
  let mouseDown = false;
  platform.onGlobalInput((i) => {
    cursorKnown = i.cursorKnown;
    if (cursorKnown) cursorScreen = { x: i.x, y: i.y };
    if (i.keys) pendingCaret = i.caret;
    if (i.active) lastActivityAt = performance.now();
    pendingKeys += i.keys;
    if (i.text) pendingText += i.text;
    pendingKinds.enter += i.enter;
    pendingKinds.back += i.back;
    pendingKinds.space += i.space;
    // 按键、按下或松开鼠标、光标进入猫附近时立刻出帧：低帧率下也不会让点击漏到桌面上。
    let urgent = i.keys > 0 || i.down !== mouseDown;
    if (!urgent && cursorKnown) {
      const l = world.toLocal(i.x, i.y);
      urgent = l.x > -NEAR && l.x < STAGE_W + NEAR && l.y > -NEAR && l.y < STAGE_H + NEAR;
    }
    mouseDown = i.down;
    // 离开座位期间降到了很低的帧率；人一回来就恢复，不用等到下一帧。
    if (urgent || (i.active && userIdle >= AWAY.after)) wakeLoop();
  });

  // —— 指针交互：戳 / 拖拽 ——
  type Press = { zone: HitZone | 'box'; id: number; x: number; y: number; at: number };
  let press: Press | null = null;
  let armedSwat: { point: Vec2; at: number } | null = null;
  const localOf = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return zoom.toStage({ x: e.clientX - r.left, y: e.clientY - r.top });
  };
  const petHit = (p: Vec2) => {
    // 钻入后普通猫的脸和躯干已不可见，透明处的点击留给桌面。
    const box = brain.cardboardBoxState;
    return box && box.fold > 0 ? null : renderer.hitTest(p.x, p.y);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || press) return;
    const p = localOf(e);
    // 钓鱼时点浮漂：按下的一瞬间就算你扮成鱼拽了一下线。
    if (brain.fishingPoke(p.x, p.y)) return;
    const zone = brain.cardboardBoxHitTest(p.x, p.y) ? 'box' : petHit(p);
    if (!zone) return;
    press = { zone, id: e.pointerId, x: e.screenX, y: e.screenY, at: performance.now() };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id || world.dragging) return;
    if (Math.hypot(e.screenX - press.x, e.screenY - press.y) <= 6) return;
    if (press.zone === 'box') { press = null; return; }
    world.beginDrag(cursorScreen.x, cursorScreen.y);
    brain.startDrag();
  });
  const release = (e?: PointerEvent) => {
    if (e && press && e.pointerId !== press.id) return;
    if (world.dragging) {
      world.endDrag();
      brain.endDrag();
    } else if (e?.type === 'pointerup' && press && performance.now() - press.at < 400) {
      if (press.zone === 'box') {
        const p = localOf(e);
        if (Math.hypot(e.screenX - press.x, e.screenY - press.y) <= 6 && brain.cardboardBoxPoke(p.x, p.y) &&
            e.isTrusted && e.pointerType === 'mouse') {
          armedSwat = { point: zoom.toWindow(p), at: performance.now() };
        }
      } else brain.poke(press.zone);
    }
    press = null;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);

  // 换角色时先播放摸鱼换班演出，再就地热切换角色，不重载页面也不掉下窗沿
  let petId = pet.id;
  let handover: ShiftHandover | null = null;
  let handoverGuestVoice: PetVoice | null = null;
  let finishHandoverFrame = false;
  let activeVisit: CatVisit | null = null;
  let visitGuestVoice: PetVoice | null = null;
  let nextVisitAt = 110 + Math.random() * 90;
  let overlayMode: OverlayMode = 'off';
  /** 特效层上还留着换班 / 串门演出的画面，正常流程要补发一帧干净的 */
  let overlayStale = false;
  // 特效层回报已经画上屏的双猫演出。收到之前主窗口继续画自己的猫，不会出现两边都空的一帧。
  let overlayPainted: string | null = null;
  platform.onOverlayPainted((key) => {
    overlayPainted = key;
    wakeLoop();
  });
  /** 特效层显示较慢时最多等这么久，之后照常收起主窗口的猫。 */
  const OVERLAY_HANDOFF_TIMEOUT = 0.6;
  // 主窗口画布已经清空时不再每帧清空重画，透明窗口就不必反复合成。
  let stageBlank = false;
  const blankStage = () => {
    if (stageBlank) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, STAGE_W, STAGE_H);
    stageBlank = true;
  };
  const cancelVisit = () => {
    if (!activeVisit) return;
    activeVisit = null;
    visitGuestVoice = null;
    nextVisitAt = brain.state.time + 90 + Math.random() * 90;
    platform.sendOverlay({ ...brain.overlayState, visit: null });
    if (brain.overlayMode === 'off' && overlayMode !== 'off') {
      overlayMode = 'off';
      platform.setOverlay('off');
    }
  };
  const triggerVisit = (style?: VisitStyle): boolean => {
    if (handover || activeVisit || !brain.canStartVisit()) return false;
    brain.prepareForVisit();
    activeVisit = new CatVisit(pet.id, world, brain.settings.muteChat, style);
    visitGuestVoice = getPet(activeVisit.guestId).createVoice(audio);
    wakeLoop();
    return true;
  };
  const persist = () =>
    save({ petId, needs: brain.needs, settings: brain.settings, companion: brain.companionSnapshot, typing: brain.typingSave, garden: brain.gardenSave, x: world.x, savedAt: Date.now() });
  const completeHandover = (h: ShiftHandover) => {
    const nextPet = getPet(h.toId);
    const nextRenderer = nextPet.createRenderer();
    const nextVoice = handoverGuestVoice ?? nextPet.createVoice(audio);
    const facing = (-h.dir) as 1 | -1;
    const warmState = {
      ...brain.state,
      activity: 'idle' as const,
      activityTime: 0,
      expression: 'happy' as const,
      facing,
      moveSpeed: 0,
      airborne: 0,
      lookAt: null,
      headPet: null,
      nuzzle: null,
      fishing: null,
      ledgePrank: null,
      handoverSwat: null,
      ledge: world.onLedge,
    };
    for (let i = 0; i < 45; i++) {
      nextRenderer.update(1 / 60, { ...warmState, time: i / 60 }, 0);
    }
    pet = nextPet;
    renderer = nextRenderer;
    voice = nextVoice;
    brain.swapPet(nextPet, nextRenderer, nextVoice, facing);
    const dbg = (window as unknown as { __pet?: Record<string, unknown> }).__pet;
    if (dbg) Object.assign(dbg, { pet, renderer });
    finishHandoverFrame = true;
  };
  const switchPet = (id: string, style?: HandoverStyle) => {
    cancelVisit();
    if (id === petId && !handover) return;
    if (handover) {
      if (!finishHandoverFrame) completeHandover(handover);
      handover = null;
      handoverGuestVoice = null;
      finishHandoverFrame = false;
      if (id === pet.id) {
        petId = id;
        persist();
        return;
      }
    }
    petId = id;
    persist();
    brain.prepareForHandover();
    handover = new ShiftHandover(pet.id, id, world, brain.settings.muteChat, style);
    handoverGuestVoice = getPet(id).createVoice(audio);
    finishHandoverFrame = false;
    wakeLoop();
  };
  setInterval(persist, 10_000);
  window.addEventListener('beforeunload', persist);
  if (platform.kind === 'tauri') {
    const { listen } = await import('@tauri-apps/api/event');
    // 自动更新安装时进程会被直接结束，下载开始前先存档
    void listen('update-installing', persist);
    // 发现新版本时让桌宠提一句；同一个版本只提一次，不反复打扰
    void listen<{ latest: string | null }>('update-status', ({ payload: { latest } }) => {
      const KEY = 'deskpals.update.noticed';
      if (!latest || localStorage.getItem(KEY) === latest) return;
      localStorage.setItem(KEY, latest);
      bubble.say(`有新版本 v${latest} 啦～右键我就能更新`, { priority: true, duration: 8 });
    });
  }

  const control = createPanelController(() => petId, brain, world, platform, () => {
    bubble.muted = brain.settings.muteChat;
    applyAudio();
    const next = brain.settings.size;
    if (next && next !== zoom.zoom) {
      const ratio = zoom.setZoom(next);
      world.rescale(ratio);
      brain.rescaleCup(ratio);
      brain.rescaleCardboard(ratio);
    }
  }, persist, switchPet);
  const panel = await attachPanel(platform.kind, async (cmd) => {
    if (cmd.type === 'act' || cmd.type === 'pet') cancelVisit();
    return control(cmd);
  }, () => getPet(petId).name);
  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    void panel.open();
  });
  const onAction = async (action: MenuAction) => {
    wakeLoop();
    cancelVisit();
    if (action === 'quit') { persist(); platform.quit(); return; }
    const next = action === 'toggle-visible' ? (await platform.isPetVisible() ? 'hide' : 'show')
      : action === 'toggle-laser' ? 'laser'
      : action === 'cardboard-box' ? 'cardboardBox'
      : 'treat';
    const result = await control({ type: 'act', action: next });
    if (result.desktop) panel.playOnDesktop(result.desktop);
    else if (result.notice && next !== 'hide' && next !== 'show') bubble.say(result.notice, { priority: true, duration: 4 });
  };
  platform.onMenuAction(onAction);
  platform.onHotkey((key) => {
    wakeLoop();
    cancelVisit();
    if (key === 'escape') brain.setLaser(false);
    else void onAction(key === 'feed' ? 'treat' : 'toggle-laser');
  });

  // —— 主循环 ——
  let last = performance.now();
  let lastLocal = { x: -9999, y: -9999 };
  let cursorSpeed = 0;
  let cursorIdle = 99;
  let lastScreen: Vec2 | null = null;

  /** 推进一帧：感知 → 决策 → 动画 → 绘制 */
  const tick = (dt: number, elapsed = dt) => {
    // 空闲计时走真实时间，动画仍限制步长。两帧之间来回动鼠标或滚轮也会重置计时。
    userIdle = lastActivityAt === null ? userIdle + elapsed : Math.max(0, (performance.now() - lastActivityAt) / 1000);
    lastActivityAt = null;
    // 拖拽：窗口跟随光标；鼠标已松开但漏掉了 pointerup 时兜底
    if (world.dragging) {
      if (!mouseDown && platform.kind === 'tauri') release();
      else world.dragTo(cursorScreen.x, cursorScreen.y, dt);
    }
    world.update(dt);

    // 摸鱼换班演出：接管全屏特效层绘出双猫同框，结束后无缝热切回主窗口。
    if (handover) {
      if (finishHandoverFrame) {
        handover = null;
        handoverGuestVoice = null;
        finishHandoverFrame = false;
      } else {
        world.flush();
        if (handover.wasOnLedge && !world.onLedge) {
          completeHandover(handover);
          handover = null;
          handoverGuestVoice = null;
          finishHandoverFrame = false;
        } else {
          const active = handover;
          const cues = active.step(dt, world);
          if (brain.settings.sound) {
            for (const cue of cues) {
              const actorVoice = cue.actor === 'resident' ? voice : handoverGuestVoice;
              void actorVoice?.play(cue.sound, cue.intensity !== undefined ? { intensity: cue.intensity } : undefined);
            }
          }
          if (overlayMode !== 'passive') {
            overlayMode = 'passive';
            platform.setOverlay('passive');
          }
          platform.sendOverlay({ ...brain.overlayState, handover: active.overlay });
          overlayStale = true;
          const dpr = window.devicePixelRatio || 1;
          if (active.done) {
            stageBlank = false;
            completeHandover(active);
            renderer.update(0, brain.state, 0);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, STAGE_W, STAGE_H);
            ctx.translate(PET_X, GROUND_Y);
            ctx.scale(zoom.zoom, zoom.zoom);
            ctx.translate(-PET_X, -GROUND_Y);
            renderer.draw(ctx);
            bubble.update(dt, zoom.toWindow(renderer.anchors.headTop));
            pace = PACE.lively;
            return;
          }
          if (overlayPainted === `handover:${active.id}` || active.time >= OVERLAY_HANDOFF_TIMEOUT) {
            blankStage();
            platform.setClickThrough(true);
            if (canvas.dataset.cursor !== '') canvas.dataset.cursor = '';
          } else {
            stageBlank = false;
            renderer.update(dt, brain.state, 0);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, STAGE_W, STAGE_H);
            ctx.translate(PET_X, GROUND_Y);
            ctx.scale(zoom.zoom, zoom.zoom);
            ctx.translate(-PET_X, -GROUND_Y);
            renderer.draw(ctx);
          }
          pace = PACE.lively;
          return;
        }
      }
    }

    // 搭子串门演出：同样走全屏特效层渲染真双猫，结束后无缝接回主窗口。
    if (activeVisit) {
      if (brain.focusMode || brain.propsActive || world.dragging || (activeVisit.wasOnLedge && !world.onLedge)) {
        cancelVisit();
      } else {
        world.flush();
        const visit = activeVisit;
        const cues = visit.step(dt, world);
        if (brain.settings.sound) {
          for (const cue of cues) {
            const actorVoice = cue.actor === 'resident' ? voice : visitGuestVoice;
            void actorVoice?.play(cue.sound, cue.intensity !== undefined ? { intensity: cue.intensity } : undefined);
          }
        }
        if (overlayMode !== 'passive') {
          overlayMode = 'passive';
          platform.setOverlay('passive');
        }
        platform.sendOverlay({ ...brain.overlayState, visit: visit.overlay });
        overlayStale = true;
        const dpr = window.devicePixelRatio || 1;
        if (visit.done) {
          const handedOff = stageBlank;
          stageBlank = false;
          activeVisit = null;
          visitGuestVoice = null;
          nextVisitAt = brain.state.time + 120 + Math.random() * 120;
          brain.finishVisit(visit.dir);
          // 主窗口的猫在演出期间没有推进，先按特效层里在岗猫的收尾姿势（站着、朝向串门方向）
          // 预热到位，接回主窗口时不会突然转身或跳一下姿势。
          if (handedOff) {
            for (let i = 0; i < 40; i++) renderer.update(1 / 60, brain.state, 0);
          }
          platform.sendOverlay({ ...brain.overlayState, visit: null });
          overlayStale = false;
          if (brain.overlayMode === 'off') {
            overlayMode = 'off';
            platform.setOverlay('off');
          }
          renderer.update(0, brain.state, 0);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, STAGE_W, STAGE_H);
          ctx.translate(PET_X, GROUND_Y);
          ctx.scale(zoom.zoom, zoom.zoom);
          ctx.translate(-PET_X, -GROUND_Y);
          renderer.draw(ctx);
          bubble.update(dt, zoom.toWindow(renderer.anchors.headTop));
          pace = PACE.lively;
          return;
        }
        if (overlayPainted === `visit:${visit.id}` || visit.time >= OVERLAY_HANDOFF_TIMEOUT) {
          blankStage();
          platform.setClickThrough(true);
          if (canvas.dataset.cursor !== '') canvas.dataset.cursor = '';
        } else {
          stageBlank = false;
          renderer.update(dt, brain.state, 0);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, STAGE_W, STAGE_H);
          ctx.translate(PET_X, GROUND_Y);
          ctx.scale(zoom.zoom, zoom.zoom);
          ctx.translate(-PET_X, -GROUND_Y);
          renderer.draw(ctx);
        }
        pace = PACE.lively;
        return;
      }
    }

    // 第一份真实坐标是初始位置，不能把它和「尚未收到光标」之间的距离当成一次猛甩。
    const firstCursor = cursorKnown && !lastScreen;
    const moved = cursorKnown && lastScreen ? Math.hypot(cursorScreen.x - lastScreen.x, cursorScreen.y - lastScreen.y) : 0;
    lastScreen = cursorKnown ? cursorScreen : null;
    cursorIdle = firstCursor || moved > 0.5 ? 0 : cursorIdle + dt;
    cursorSpeed += ((moved / Math.max(dt, 1e-3)) - cursorSpeed) * (1 - Math.exp(-12 * dt));

    const local = world.toLocal(cursorScreen.x, cursorScreen.y);
    lastLocal = local;
    const boxHover = cursorKnown && (brain.cardboardBoxHitTest(local.x, local.y) || brain.fishingHitTest(local.x, local.y));
    const hover = cursorKnown && !boxHover ? petHit(local) : null;
    const input: FrameInput = { cursor: local, cursorKnown, caret: pendingCaret, cursorSpeed, cursorIdle, userIdle, keys: pendingKeys, ...pendingKinds, text: pendingText, hover, pointerDown: mouseDown || !!press };
    pendingCaret = null;
    pendingKeys = 0;
    pendingText = '';
    pendingKinds.enter = pendingKinds.back = pendingKinds.space = 0;

    const beforeStep = world.petScreenX;
    brain.update(dt, input);
    const groundDx = world.petScreenX - beforeStep;
    world.flush(); // 本帧的脚和透明窗口一起移动。

    // 自由活动空闲时，偶尔触发一次真双猫搭子串门。
    if (!handover && !activeVisit && brain.state.time >= nextVisitAt) {
      if (brain.canStartVisit() && Math.random() < 0.45) {
        triggerVisit();
        return;
      }
      nextVisitAt = brain.state.time + 45 + Math.random() * 45;
    }

    // 全屏特效层：激光红点、飞行中的小鱼干
    const mode = brain.overlayMode;
    const overlayFrame = brain.overlayNeedsFrame();
    if (mode !== overlayMode) {
      overlayMode = mode;
      if (mode === 'off') platform.sendOverlay(brain.overlayState);
      platform.setOverlay(mode);
      if (mode !== 'off') platform.sendOverlay(brain.overlayState);
      overlayStale = false;
    } else if (mode !== 'off' && (overlayFrame || overlayStale)) {
      platform.sendOverlay(brain.overlayState);
      overlayStale = false;
    }
    renderer.update(dt, brain.state, groundDx);
    fx.update(dt);

    const dpr = window.devicePixelRatio || 1;
    stageBlank = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, STAGE_W, STAGE_H);
    // 以脚底为中心缩放：舞台坐标不变，画出来的猫按大小设置缩小
    ctx.translate(PET_X, GROUND_Y);
    ctx.scale(zoom.zoom, zoom.zoom);
    ctx.translate(-PET_X, -GROUND_Y);
    const box = brain.cardboardBoxState;
    fx.drawProps(ctx);
    if (box) drawCardboardScene(ctx, box, () => renderer.draw(ctx), pet.cardboardTheme);
    else renderer.draw(ctx);
    if (armedSwat) {
      if (box?.phase !== 'swat' || performance.now() - armedSwat.at > 450) armedSwat = null;
      else if (box.phaseTime >= BOX_TIME.contact) {
        if (!document.hidden && !mouseDown && !press) native.swatCursor(armedSwat.point, box.swatSide);
        armedSwat = null;
      }
    }
    fx.draw(ctx, brain.state.time);
    bubble.update(dt, zoom.toWindow(renderer.anchors.headTop));

    // 透明区域鼠标穿透：只有光标在猫身上时窗口才接收点击
    platform.setClickThrough(!(hover || boxHover || world.dragging || press));
    const handHover = hover && !brain.state.nuzzle;
    const cursorStyle = world.dragging ? 'grabbing' : boxHover ? 'pointer' : handHover ? 'grab' : '';
    if (canvas.dataset.cursor !== cursorStyle) canvas.dataset.cursor = cursorStyle;

    const nearCursor = cursorKnown && cursorIdle < 0.6 &&
      local.x > -NEAR && local.x < STAGE_W + NEAR && local.y > -NEAR && local.y < STAGE_H + NEAR;
    // 特效层上只有静止的花圃时不需要满帧；花草在晃、飘花瓣、来蝴蝶时才满帧
    const overlayBusy = mode === 'laser' || brain.overlayAnimating;
    pace = frameRate(brain.state, !!(world.dragging || press || mouseDown || overlayBusy || hover || boxHover || box || nearCursor || fx.hasKeyGlyphs), userIdle);
  };

  // —— 节奏：活跃时最多约 60 帧，平静 30 帧，睡着 15 帧；没人在看时更低（见 core/pace.ts） ——
  // 低帧率时用定时器休眠到下一帧，而不是每个屏幕刷新周期都醒来；高刷屏上活跃帧率也不超过约 60 帧。
  let pace: number = PACE.lively;
  let timer = 0;
  let queued = false;
  const request = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
  };
  const schedule = () => {
    const wait = 1000 / pace - (performance.now() - last);
    if (pace >= PACE.lively || wait <= 12) request();
    // 提前几毫秒醒来，交给下一个刷新周期出帧，节奏才均匀。
    else timer = window.setTimeout(() => { timer = 0; request(); }, wait - 6);
  };
  function frame(now: number) {
    queued = false;
    const elapsed = Math.max(0, (now - last) / 1000);
    if (elapsed < 0.8 / pace) { request(); return; }
    tick(Math.min(maxStep(pace), elapsed), elapsed);
    last = now;
    schedule();
  }
  wakeLoop = () => {
    pace = PACE.lively;
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    request();
  };
  request();

  setTimeout(() => brain.greet(), 700);
  // 调试用：在控制台里 window.__pet 查看状态
  Object.assign(window, { __pet: { pet, brain, world, renderer, tick, lastLocal: () => lastLocal, pace: () => pace, switchPet, triggerVisit, isHandover: () => !!handover, isVisit: () => !!activeVisit } });
}

void main();
