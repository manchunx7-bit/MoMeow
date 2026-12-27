import { AudioEngine } from './core/audio/engine';
import { BOX_TIME, drawCardboardScene } from './core/cardboard';
import { Brain, type FrameInput } from './core/brain';
import { Bubble } from './core/bubble';
import { CompanionBook } from './core/companion';
import { Fx } from './core/fx';
import { ShiftHandover, type HandoverStyle } from './core/handover';
import { CatVisit, type VisitStyle } from './core/visit';
import type { AgentReaction } from './core/agent';
import { DuoMirror, type DuoActor } from './core/duo-mirror';
import { AWAY, frameRate, maxStep, PACE } from './core/pace';
import { GROUND_Y, PET_X, STAGE_H, STAGE_W } from './core/stage';
import { drawDeskPlay } from './pets/sumi/desk-props';
import { DEFAULT_BED, isBedId } from './core/bed';
import { isSeasonSetting, type SeasonSetting } from './core/season';
import { load, save } from './core/store';
import { World } from './core/world';
import { createPanelController } from './panel/controller';
import { attachPanel } from './panel/host';
import type { mountPetUpdate } from './pet-update';
import { CUSTOM_PET_ID } from './pets/custom/definition';
import { getPet, storeCustomProfile } from './pets/registry';
import type { HitZone, PetRenderer, PetState, PetVoice, Vec2 } from './pets/types';
import { createPlatform, type CaretPoint, type MenuAction, type OverlayMode, type OverlayState } from './platform';
import { autoSize, SIZE_MAX, withZoom } from './platform/zoom';

async function main() {
  const native = await createPlatform();
  const saved = load();
  const companion = new CompanionBook(saved.companion);
  let pet = getPet(saved.petId);

  // —— 桌宠大小：首次运行由系统按屏幕挑一个不打扰的尺寸，之后用菜单里的滑块调整 ——
  // 自检页面直接对比虚拟坐标与模拟桌面坐标，固定按原尺寸运行，也不改写存档里的大小。
  const selftest = location.pathname.endsWith('/selftest.html');
  const seasonFlag = (fallback: SeasonSetting): SeasonSetting => {
    const asked = import.meta.env.DEV || selftest ? new URLSearchParams(location.search).get('season') : null;
    return isSeasonSetting(asked) ? asked : isSeasonSetting(fallback) ? fallback : 'auto';
  };
  let size = selftest ? 1 : saved.settings?.size;
  if (!size) {
    const [monitors, at] = await Promise.all([native.getMonitors(), native.getWindowPos()]);
    const here = monitors.find((m) => at.x >= m.x && at.x < m.x + m.w && at.y >= m.y && at.y < m.y + m.h) ?? monitors[0];
    // 按这块屏幕自己的缩放比例换回它的逻辑高度（Windows 上猫咪窗口的比例是固定的，见 platform/tauri.ts）
    size = autoSize(here ? here.h / (here.petScale ?? 1) : 1040);
  }
  const zoom = withZoom(native, size);
  const platform = zoom.platform;

  // —— 画布（高 DPI） ——
  const canvas = document.getElementById('pet-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  canvas.style.width = `${STAGE_W}px`;
  canvas.style.height = `${STAGE_H}px`;
  // 即使尺寸不变，写入 width/height 也会擦掉上一帧。只在绘制时同步跨屏 DPI。
  const beginStage = (dx = 0) => {
    const dpr = window.devicePixelRatio || 1;
    const width = Math.round(STAGE_W * dpr);
    const height = Math.round(STAGE_H * dpr);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.resetTransform();
    ctx.clearRect(0, 0, width, height);
    ctx.scale(dpr, dpr);
    ctx.translate(PET_X, GROUND_Y);
    ctx.scale(zoom.zoom, zoom.zoom);
    ctx.translate(-PET_X + dx, -GROUND_Y);
  };

  // —— 组装 ——
  const world = new World(platform);
  // 存档记的是脚底的屏幕位置，与猫的大小无关；旧存档只有按当时大小换算的 world.x。
  const savedFoot = saved.footX ?? (saved.x != null ? (saved.x + PET_X) * (saved.settings?.size ?? size) : null);
  await world.init(savedFoot === null ? null : savedFoot / size - PET_X);
  let renderer = pet.createRenderer();
  const fx = new Fx();
  const bubble = new Bubble();
  const audio = new AudioEngine();
  let voice = pet.createVoice(audio);
  const brain = new Brain(pet, renderer, world, fx, bubble, voice, {
    roam: saved.settings?.roam ?? true,
    followMouse: saved.settings?.followMouse === true,
    muteChat: saved.settings?.muteChat ?? false,
    sound: saved.settings?.sound ?? true,
    volume: saved.settings?.volume ?? 0.6,
    babble: saved.settings?.babble ?? true,
    perch: saved.settings?.perch ?? true,
    quiet: saved.settings?.quiet ?? true,
    hideInScreenshots: false,
    idleBeforeRoam: saved.settings?.idleBeforeRoam ?? 30,
    size: selftest ? saved.settings?.size : size,
    // 自检固定在春天，结果不随真实日期变化；要看别的季节就加 ?season=
    bed: isBedId(saved.settings?.bed) ? saved.settings.bed : DEFAULT_BED,
    season: selftest ? seasonFlag('spring') : seasonFlag(saved.settings?.season ?? 'auto'),
  }, companion);
  // 在猫咪的第一帧之前恢复系统窗口的截图设置。
  let captureRestoreFailed = false;
  if (saved.settings?.hideInScreenshots === true && platform.setPetCaptureExcluded) {
    try {
      await platform.setPetCaptureExcluded(true);
      brain.settings.hideInScreenshots = true;
    } catch {
      captureRestoreFailed = true;
    }
  }
  brain.restoreTyping(saved.typing);
  brain.restoreGarden(saved.garden, saved.savedAt ? Math.max(0, (Date.now() - saved.savedAt) / 1000) : 0);
  if (saved.needs) {
    brain.needs = { ...saved.needs };
    // 离开期间它自己睡了一觉
    const awayMin = (Date.now() - (saved.savedAt ?? Date.now())) / 60000;
    brain.needs.energy = Math.min(100, brain.needs.energy + awayMin * 2);
  }
  bubble.muted = brain.settings.muteChat;

  // —— 声音 ——
  bubble.onReply = () => {
    if (brain.settings.sound && brain.settings.babble && !brain.hibernating && !voice.vocalizing && !brain.state.purring) {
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

  // 脚下的窗口被关掉、前台换了窗口：猫马上往下掉、花草马上收，不等低帧率的下一帧。
  world.onWindowsChanged = () => wakeLoop();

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
    let urgent = i.keys > 0 || i.down !== mouseDown || (!!brain.settings.followMouse && i.active);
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
  let playPress: number | null = null;
  const endPlayPress = () => {
    brain.deskPlay.pulling = false;
    const id = playPress;
    playPress = null;
    if (id !== null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { endPlayPress(); brain.cancelDeskPlay(); }
  });
  let armedSwat: { point: Vec2; at: number } | null = null;
  const localOf = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return zoom.toStage({ x: e.clientX - r.left, y: e.clientY - r.top });
  };
  const petHit = (p: Vec2) => {
    // 光标原本停在桌面上时，主动伸来的爪子和脸颊不能接管这次点击。
    const play = brain.state.follow?.play;
    if (play?.through && Math.hypot(p.x - PET_X - play.x, p.y - GROUND_Y - play.y) < 28) return null;
    // 钻入后普通猫的脸和躯干已不可见，透明处的点击留给桌面。
    const box = brain.cardboardBoxState;
    return box && box.fold > 0 ? null : renderer.hitTest(p.x, p.y);
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary || press || playPress !== null) return;
    const p = localOf(e);
    if (brain.playAt(p)) {
      playPress = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      wakeLoop();
      return;
    }
    // 钓鱼时点浮漂：按下的一瞬间就算你扮成鱼拽了一下线。
    if (brain.fishingPoke(p.x, p.y)) return;
    const zone = brain.cardboardBoxHitTest(p.x, p.y) ? 'box' : petHit(p);
    if (!zone) return;
    if (zone === 'gum' || zone === 'soul' || zone === 'slip' || zone === 'lift' || zone === 'pin' || zone === 'nudge') {
      brain.poke(zone, p);
      return;
    }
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
    if (playPress !== null && (!e || e.pointerId === playPress)) {
      endPlayPress();
      return;
    }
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
  let activeVisit: CatVisit | null = null;
  let visitGuestVoice: PetVoice | null = null;
  let nextVisitAt = 110 + Math.random() * 90;
  let overlayMode: OverlayMode = 'off';
  /** 特效层上还留着换班 / 串门演出的画面，正常流程要补发一帧干净的 */
  let overlayStale = false;
  // 特效层回报已经画上屏的双猫演出。收到之前主窗口继续画自己的猫，不会出现两边都空的一帧。
  let overlayPainted: string | null = null;

  // —— 特效层窗口的显示 / 隐藏 ——
  // 特效层隐藏时 WebView 一起暂停出帧，窗口表面停在最后画上去的那一帧。以前是发一帧空画面后立刻隐藏，
  // 空画面多半来不及画，表面上就冻着演出最后的那只猫；下次特效层一显示（下一次换班、串门、激光、花圃），
  // 系统先把这帧旧画面亮出来，原地闪一下猫。现在先发空画面，等特效层回报「空画面已上屏」再隐藏（最多等 0.4 秒）。
  const OVERLAY_HIDE_TIMEOUT = 400;
  let hidePending = false;
  let hideTimer = 0;
  const finishHide = () => {
    if (hideTimer) window.clearTimeout(hideTimer);
    hideTimer = 0;
    if (!hidePending) return;
    hidePending = false;
    if (overlayMode === 'off') platform.setOverlay('off');
  };
  const showOverlay = (mode: Exclude<OverlayMode, 'off'>) => {
    hidePending = false;
    if (hideTimer) window.clearTimeout(hideTimer);
    hideTimer = 0;
    overlayMode = mode;
    platform.setOverlay(mode);
  };
  const hideOverlay = () => {
    const from = overlayMode;
    overlayMode = 'off';
    platform.sendOverlay(brain.overlayState);
    // 激光模式下特效层接管着鼠标：先切回穿透，鼠标立刻还给桌面
    if (from === 'laser') platform.setOverlay('passive');
    hidePending = true;
    if (hideTimer) window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(finishHide, OVERLAY_HIDE_TIMEOUT);
  };
  platform.onOverlayPainted((key) => {
    if (key === 'clean') {
      if (hidePending) finishHide();
      return;
    }
    overlayPainted = key;
    wakeLoop();
  });

  /**
   * 双猫演出（换班、串门）和主窗口之间的交接，分三段：
   *   prep：主窗口的猫先转向剧本开场的朝向、坐好（特效层同时显示出来热身，但还不画猫）；
   *   twin：特效层画开场第一帧，主窗口画演出镜像里同一只猫——两边逐像素一致，等特效层回报上屏；
   *   live：主窗口收起自己的猫，演出开始计时。没收到回报前演出时间停在 0，开场不会被跳过。
   * 演完时主窗口直接接过镜像里那只猫的渲染器，特效层停在最后一帧再多留两帧，然后才清空。
   */
  interface Duo {
    key: string;
    phase: 'prep' | 'twin' | 'live';
    t: number;
    prep: number;
    init: PetState;
    woke: boolean;
  }
  let duo: Duo | null = null;
  /** 演出刚结束：特效层还停在最后一帧，主窗口画接过来的猫（不推进），保持这么多帧再继续 */
  let duoHold = 0;
  const DUO_HOLD_FRAMES = 2;
  const handoverMirror = new DuoMirror('handover');
  const visitMirror = new DuoMirror('visit');
  /** 特效层显示较慢时最多等这么久，之后照常收起主窗口的猫。 */
  const OVERLAY_HANDOFF_TIMEOUT = 1.0;
  const startDuo = (key: string, init: DuoActor): Duo => ({
    key,
    phase: 'prep',
    t: 0,
    // 已经朝着开场方向的，稍微坐稳就行；要转身的多给一点时间
    prep: brain.state.facing === init.state.facing ? 0.3 : 0.55,
    init: init.state,
    woke: false,
  });

  // 主窗口画布已经清空时不再每帧清空重画，透明窗口就不必反复合成。
  let stageBlank = false;
  const blankStage = () => {
    if (stageBlank) return;
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    stageBlank = true;
  };
  /** 在主窗口画一只猫（以脚底为中心按大小缩放）；dx 为演出里相对原位的水平偏移 */
  const drawStage = (r: PetRenderer, dx = 0) => {
    stageBlank = false;
    beginStage(dx);
    r.draw(ctx);
  };
  const adoptRenderer = (r: PetRenderer) => {
    renderer = r;
    brain.adoptRenderer(r, pet);
    const dbg = (window as unknown as { __pet?: Record<string, unknown> }).__pet;
    if (dbg) Object.assign(dbg, { renderer, pet });
  };

  /**
   * 推进一帧双猫演出。返回 'done' 表示刚演完，由调用方把猫接回主窗口。
   */
  const stepDuo = (
    d: Duo,
    scene: ShiftHandover | CatVisit,
    mirror: DuoMirror,
    overlayOf: () => OverlayState,
    voiceOf: (actor: 'resident' | 'guest') => PetVoice | null,
    dt: number,
  ): 'run' | 'done' => {
    world.flush();
    d.t += dt;
    if (overlayMode !== 'passive') showOverlay('passive');
    const takeOver = () => {
      blankStage();
      platform.setClickThrough(true);
      if (canvas.dataset.cursor !== '') canvas.dataset.cursor = '';
    };
    if (d.phase === 'prep') {
      scene.step(0, world);
      if (!d.woke) {
        d.woke = true;
        platform.sendOverlay(brain.overlayState);
      }
      renderer.update(dt, { ...d.init, time: d.t - d.prep }, 0);
      drawStage(renderer);
      if (d.t >= d.prep) {
        d.phase = 'twin';
        d.t = 0;
      }
      return 'run';
    }
    if (d.phase === 'twin') {
      scene.step(0, world);
      platform.sendOverlay(overlayOf());
      overlayStale = true;
      if (overlayPainted === d.key || d.t >= OVERLAY_HANDOFF_TIMEOUT) {
        d.phase = 'live';
        takeOver();
      } else {
        const pose = mirror.sync(scene.overlay);
        drawStage(pose.resident, pose.frame.resident.dx);
      }
      return 'run';
    }
    const cues = scene.step(dt, world);
    if (brain.settings.sound) {
      for (const cue of cues) {
        void voiceOf(cue.actor)?.play(cue.sound, cue.intensity !== undefined ? { intensity: cue.intensity } : undefined);
      }
    }
    platform.sendOverlay(overlayOf());
    overlayStale = true;
    mirror.sync(scene.overlay);
    if (scene.done) return 'done';
    takeOver();
    return 'run';
  };

  const cancelVisit = () => {
    if (!activeVisit) return;
    const visit = activeVisit;
    activeVisit = null;
    visitGuestVoice = null;
    // 演到一半被打断（被拎走、开了专注、玩起道具）：接过镜像里在岗猫当下的样子，主窗口里的猫不会跳回演出前的姿势
    const adopted = duo?.phase === 'live' ? visitMirror.take('resident', visit.id) : null;
    visitMirror.clear();
    if (adopted) adoptRenderer(adopted);
    duo = null;
    stageBlank = false;
    nextVisitAt = brain.state.time + 90 + Math.random() * 90;
    if (brain.overlayMode === 'off') {
      if (overlayMode !== 'off') hideOverlay();
    } else platform.sendOverlay(brain.overlayState);
    overlayStale = false;
  };
  /** helper：AI 开了子代理，叫个帮手来一起盯（台词不同，不受"自由活动"限制） */
  const triggerVisit = (style?: VisitStyle, helper = false): boolean => {
    if (handover || activeVisit || !(helper ? brain.canStartHelperVisit() : brain.canStartVisit())) return false;
    brain.prepareForVisit();
    duoHold = 0;
    activeVisit = new CatVisit(pet.id, world, brain.settings.muteChat, style, helper);
    visitGuestVoice = getPet(activeVisit.guestId).createVoice(audio);
    visitMirror.clear();
    duo = startDuo(`visit:${activeVisit.id}`, visitMirror.sync(activeVisit.overlay).frame.resident);
    wakeLoop();
    return true;
  };
  const persist = () =>
    save({ petId, needs: brain.needs, settings: brain.settings, companion: brain.companionSnapshot, typing: brain.typingSave, garden: brain.gardenSave, x: world.x,
      footX: (world.x + PET_X) * zoom.zoom, savedAt: Date.now() });
  /** 接过演出里的渲染器，或直接预热新猫并放在当前落脚点。 */
  const takePet = (id: string, facing: 1 | -1, adopted: PetRenderer | null, guestVoice: PetVoice | null) => {
    const nextPet = getPet(id);
    const nextVoice = guestVoice ?? nextPet.createVoice(audio);
    let nextRenderer = adopted;
    if (!nextRenderer) {
      nextRenderer = nextPet.createRenderer();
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
    }
    pet = nextPet;
    renderer = nextRenderer;
    voice = nextVoice;
    brain.swapPet(nextPet, nextRenderer, nextVoice, facing);
    const dbg = (window as unknown as { __pet?: Record<string, unknown> }).__pet;
    if (dbg) Object.assign(dbg, { pet, renderer });
  };
  const completeHandover = (h: ShiftHandover, adopted: PetRenderer | null) =>
    takePet(h.toId, h.dir === 1 ? -1 : 1, adopted, handoverGuestVoice);
  /** 换班中途被打断（又换了一只、猫被拎下窗沿）：就地切过去 */
  const abortHandover = () => {
    if (!handover) return;
    completeHandover(handover, null);
    handover = null;
    handoverGuestVoice = null;
    handoverMirror.clear();
    duo = null;
    stageBlank = false;
  };
  const switchPet = (id: string, style?: HandoverStyle) => {
    cancelVisit();
    if (id === petId && !handover) {
      const current = getPet(id);
      if (current !== pet) {
        pet = current;
        const updated = pet.createRenderer();
        for (let i = 0; i < 40; i++) updated.update(1 / 60, brain.state, 0);
        adoptRenderer(updated);
        wakeLoop();
      }
      return;
    }
    if (handover) {
      abortHandover();
      if (id === pet.id) {
        petId = id;
        persist();
        return;
      }
    }
    duoHold = 0;
    petId = id;
    persist();
    brain.prepareForHandover();
    handover = new ShiftHandover(pet.id, id, world, brain.settings.muteChat, style);
    handoverGuestVoice = getPet(id).createVoice(audio);
    handoverMirror.clear();
    duo = startDuo(`handover:${handover.id}`, handoverMirror.sync(handover.overlay).frame.resident);
    wakeLoop();
  };
  setInterval(persist, 10_000);
  window.addEventListener('beforeunload', persist);
  let petUpdate: ReturnType<typeof mountPetUpdate> | undefined;
  if (platform.kind === 'tauri') {
    const { listen } = await import('@tauri-apps/api/event');
    const { startAgentReceiver } = await import('./agent-receiver');
    // 换班、串门和拖拽演出期间主猫的大脑暂停：要紧的反应先攒着（同类只留最新），演完再补上。
    const agentQueue = new Map<string, AgentReaction>();
    const QUEUEABLE = new Set<AgentReaction['kind']>(['waiting', 'done', 'longTask', 'fail', 'recover', 'commit']);
    let lastHelperAt = -Infinity;
    const agentFree = () => !handover && !activeVisit && !world.dragging && brain.state.activity !== 'falling';
    startAgentReceiver({
      react(reaction) {
        if (reaction.kind === 'resume') {
          agentQueue.delete(reaction.key);
          return;
        }
        if (reaction.kind === 'cancelFishing' || (reaction.kind === 'done' && reaction.fishing)) {
          agentQueue.delete('longTask');
          brain.agentReact(reaction);
          return;
        }
        if (reaction.kind === 'helperIn') {
          // 一轮任务里可能反复开子代理：帮手 3 分钟内只来一次。
          if (agentFree() && performance.now() - lastHelperAt > 180_000 && triggerVisit('cozyLoaf', true)) {
            lastHelperAt = performance.now();
          }
          return;
        }
        if (reaction.kind === 'helperOut') return;
        if (!agentFree()) {
          if (QUEUEABLE.has(reaction.kind)) {
            const key = reaction.kind === 'waiting' ? reaction.key : reaction.kind;
            agentQueue.delete(key);
            agentQueue.set(key, reaction);
          }
          return;
        }
        brain.agentReact(reaction);
      },
      stats: (delta) => brain.recordAgentStats(delta),
      poll() {
        if (!agentQueue.size || !agentFree()) return;
        const pending = [...agentQueue.values()];
        agentQueue.clear();
        for (const reaction of pending) brain.agentReact(reaction);
      },
    });
    const { startChatPetReceiver } = await import('./pets/custom/chat-receiver');
    startChatPetReceiver((profile) => {
      if (handover || activeVisit || press || world.dragging || world.inFlight || !brain.canApplyChatPet) {
        return false;
      }
      storeCustomProfile(profile);
      if (petId === CUSTOM_PET_ID) {
        // Revising the on-duty cat preserves its current activity, gaze and position.
        switchPet(CUSTOM_PET_ID);
      } else {
        brain.prepareForHandover();
        takePet(CUSTOM_PET_ID, brain.state.facing, null, null);
        petId = CUSTOM_PET_ID;
        wakeLoop();
      }
      if (!persist()) throw new Error('形象已显示，但保存当前角色失败，请检查设备存储空间后重新提交。');
      return true;
    });
    // 自动更新安装时进程会被直接结束，下载开始前先存档
    void listen('update-installing', persist);
    petUpdate = (await import('./pet-update')).mountPetUpdate();
  }

  // 光标的速度与上一帧位置（主循环使用；改变大小时一起换算）
  let cursorSpeed = 0;
  let cursorIdle = 99;
  let lastScreen: Vec2 | null = null;

  /** 选好的大小 × 脚下这块屏幕的缩放比例（相对猫咪窗口固定的比例，见 platform/tauri.ts）。 */
  const fittedZoom = (chosen: number) => Math.min(SIZE_MAX, chosen * (world.area.petScale ?? 1));
  /**
   * 改变猫的大小：整个虚拟桌面按比例换算，脚底在真实屏幕上的位置不动（见 World.rescale）。
   * 光标的记录也一起换算，否则会被当成一次猛甩或挪动。
   */
  function applyZoom(next: number) {
    if (Math.abs(next - zoom.zoom) < 1e-4) return;
    const ratio = zoom.setZoom(next);
    const scaled = (p: Vec2) => ({ x: p.x * ratio, y: p.y * ratio });
    if (cursorKnown) cursorScreen = scaled(cursorScreen);
    if (lastScreen) lastScreen = scaled(lastScreen);
    if (pendingCaret) pendingCaret = { ...pendingCaret, ...scaled(pendingCaret) };
    cursorSpeed *= ratio;
    world.rescale(ratio);
    brain.rescaleCup(ratio);
    brain.rescaleCardboard(ratio);
    bubble.scale = brain.settings.size ? Math.min(1, next / brain.settings.size) : 1;
    overlayStale = true;
  }
  /** 只在猫歇着时才换：走动、扑跳、拖拽、道具和演出都记着旧单位的目标，半路换算会让它掉头或跳一下。 */
  const RESIZE_AT_REST: ReadonlySet<string> = new Set(['idle', 'loaf', 'groom', 'sleep']);
  /** 跨到缩放比例不同的屏幕后，等猫歇下来再一次调好大小。 */
  const syncZoom = () => {
    const chosen = brain.settings.size;
    if (world.area.petScale === undefined || !chosen) return;
    const next = fittedZoom(chosen);
    if (Math.abs(next - zoom.zoom) < 1e-4 || duo || duoHold > 0 || handover || activeVisit || press || playPress !== null ||
        armedSwat || world.dragging || world.inFlight || world.hanging || brain.deskPlay.visible ||
        !RESIZE_AT_REST.has(brain.state.activity) || !brain.canApplyChatPet) return;
    applyZoom(next);
  };

  // 只有用户拖了大小滑块才立刻换；跨屏后的调整仍等猫歇下来（syncZoom）。
  let chosenSize = brain.settings.size;
  const control = createPanelController(() => petId, brain, world, platform, () => {
    bubble.muted = brain.settings.muteChat;
    applyAudio();
    const next = brain.settings.size;
    if (next && next !== chosenSize) {
      chosenSize = next;
      applyZoom(fittedZoom(next));
    }
  }, persist, switchPet);
  const panel = await attachPanel(platform.kind, async (cmd) => {
    if (cmd.type === 'act' || cmd.type === 'pet' || cmd.type === 'customPet' ||
        (cmd.type === 'set' && cmd.key === 'followMouse')) {
      cancelVisit();
      wakeLoop();
    }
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
  let sentCursorRate: number = PACE.lively;

  /** 推进一帧：感知 → 决策 → 动画 → 绘制 */
  const tick = (dt: number, elapsed = dt) => {
    syncZoom();
    // 空闲计时走真实时间，动画仍限制步长。两帧之间来回动鼠标或滚轮也会重置计时。
    userIdle = lastActivityAt === null ? userIdle + elapsed : Math.max(0, (performance.now() - lastActivityAt) / 1000);
    lastActivityAt = null;
    // 拖拽：窗口跟随光标；鼠标已松开但漏掉了 pointerup 时兜底
    if (world.dragging) {
      if (!mouseDown && platform.kind === 'tauri') release();
      else world.dragTo(cursorScreen.x, cursorScreen.y, dt);
    }
    world.update(dt);
    petUpdate?.pause(!!duo || duoHold > 0 || world.dragging);

    // 双猫演出刚演完：特效层还停在最后一帧，主窗口画已经接过来的猫（不推进），两边逐像素一致，
    // 多保持两帧再让特效层清空——两个窗口之间既不会出现「都没有猫」的空帧，也不会叠出两只姿势不同的猫。
    if (duoHold > 0) {
      duoHold--;
      drawStage(renderer);
      bubble.update(dt, zoom.toWindow(renderer.anchors.headTop));
      pace = PACE.lively;
      return;
    }

    // 摸鱼换班演出：接管全屏特效层绘出双猫同框，结束后无缝热切回主窗口。
    if (handover && duo) {
      if (handover.wasOnLedge && !world.onLedge) {
        abortHandover();
      } else {
        const active = handover;
        const result = stepDuo(duo, active, handoverMirror, () => ({ ...brain.overlayState, handover: active.overlay }),
          (actor) => (actor === 'resident' ? voice : handoverGuestVoice), dt);
        if (result === 'done') {
          completeHandover(active, handoverMirror.take('guest', active.id));
          handover = null;
          handoverGuestVoice = null;
          duo = null;
          duoHold = DUO_HOLD_FRAMES;
          drawStage(renderer);
          bubble.update(dt, zoom.toWindow(renderer.anchors.headTop));
        }
        pace = PACE.lively;
        return;
      }
    }

    // 搭子串门演出：同样走全屏特效层渲染真双猫，结束后无缝接回主窗口。
    if (activeVisit && duo) {
      if (brain.focusMode || brain.propsActive || world.dragging || (activeVisit.wasOnLedge && !world.onLedge)) {
        cancelVisit();
      } else {
        const visit = activeVisit;
        const result = stepDuo(duo, visit, visitMirror, () => ({ ...brain.overlayState, visit: visit.overlay }),
          (actor) => (actor === 'resident' ? voice : visitGuestVoice), dt);
        if (result === 'done') {
          // 接过镜像里在岗猫的渲染器：姿势、朝向、眨眼都和特效层最后一帧一致，接回主窗口时不会跳一下
          const adopted = visitMirror.take('resident', visit.id);
          activeVisit = null;
          visitGuestVoice = null;
          duo = null;
          nextVisitAt = brain.state.time + 120 + Math.random() * 120;
          brain.finishVisit(visit.dir);
          if (adopted) adoptRenderer(adopted);
          else for (let i = 0; i < 40; i++) renderer.update(1 / 60, brain.state, 0);
          duoHold = DUO_HOLD_FRAMES;
          drawStage(renderer);
          bubble.update(dt, zoom.toWindow(renderer.anchors.headTop));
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
    const gameHover = cursorKnown && brain.deskPlay.hit(local) !== null;
    // 折返途中光标可能穿过身体，在猫停稳转正前继续穿透。
    const runningPast = brain.state.follow && (brain.state.activity === 'chase' ||
      (brain.state.activity === 'idle' && renderer.facingFront === false));
    const hover = cursorKnown && !runningPast && !boxHover && !gameHover ? petHit(local) : null;
    const input: FrameInput = { cursor: local, cursorKnown, caret: pendingCaret, cursorSpeed, cursorIdle, userIdle, keys: pendingKeys, ...pendingKinds, text: pendingText, hover, pointerDown: mouseDown || !!press };
    pendingCaret = null;
    pendingKeys = 0;
    pendingText = '';
    pendingKinds.enter = pendingKinds.back = pendingKinds.space = 0;

    const beforeStep = world.petScreenX;
    const beforeY = world.petScreenY;
    brain.update(dt, input);
    if (playPress !== null && (!brain.deskPlay.game || brain.deskPlay.phase === 'result')) endPlayPress();
    const dx = world.petScreenX - beforeStep;
    // 跟随时步幅取平面路径长度。常规走路仍取水平位移，窗沿升降和空中下落不算迈步。
    const groundDx = brain.state.follow
      ? brain.state.facing * Math.hypot(dx, world.petScreenY - beforeY) : dx;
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
      if (mode === 'off') hideOverlay();
      else {
        showOverlay(mode);
        platform.sendOverlay(brain.overlayState);
      }
      overlayStale = false;
    } else if (mode !== 'off' && (overlayFrame || overlayStale)) {
      platform.sendOverlay(brain.overlayState);
      overlayStale = false;
    }
    renderer.update(dt, brain.state, groundDx);
    brain.resolvePawContact();
    fx.update(dt);

    stageBlank = false;
    beginStage();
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
    drawDeskPlay(ctx, brain.deskPlay, cursorKnown ? local : null);
    const head = zoom.toWindow(renderer.anchors.headTop);
    const update = petUpdate?.place(head, cursorKnown ? zoom.toWindow(local) : null);
    bubble.update(dt, update?.bubbleAnchor ?? head);

    // 透明区域鼠标穿透：只有光标在猫身上时窗口才接收点击
    const playTarget = cursorKnown ? brain.deskPlay.hit(local) : null;
    const playHover = playTarget !== null;
    const label = typeof playTarget === 'string' ?
      { fish: '偷鱼木头人', cups: '纸杯戏法', music: '肉垫接歌' }[playTarget] : '';
    if (canvas.title !== label) canvas.title = label;
    platform.setClickThrough(!(update?.hover || hover || playHover || playPress !== null || boxHover || world.dragging || press));
    const handHover = hover && !brain.state.nuzzle;
    const cursorStyle = world.dragging ? 'grabbing' : boxHover || playHover ? 'pointer' : handHover ? 'grab' : '';
    if (canvas.dataset.cursor !== cursorStyle) canvas.dataset.cursor = cursorStyle;

    const nearCursor = cursorKnown && cursorIdle < 0.6 &&
      local.x > -NEAR && local.x < STAGE_W + NEAR && local.y > -NEAR && local.y < STAGE_H + NEAR;
    // 特效层上有激光、飞行道具，或花圃在浇水、下种子、跟着窗口挪动时才满帧；静止的花圃不占帧率
    const overlayBusy = mode === 'laser' || brain.overlayAnimating;
    const gesture = userIdle < AWAY.after && renderer.gestureInMotion;
    const activeHover = !brain.hibernating && hover;
    const activeBoxHover = !brain.hibernating && (boxHover || brain.deskPlay.visible);
    pace = frameRate(brain.state, !!(world.dragging || press || mouseDown || overlayBusy || activeHover || activeBoxHover || box || nearCursor || fx.hasSeal || renderer.poseInMotion || gesture), userIdle);
    // 花草摇摆、飘花瓣、蝴蝶都很柔和：30 帧足够，铺满桌面的特效层只用合成一半的帧。
    if (mode !== 'off' && brain.gardenAnimating && !brain.hibernating) pace = Math.max(pace, PACE.gentle);
    // 打字时飘出的字母慢慢上浮，30 帧就够顺滑；连着打字时字母一直都在，满帧会让 CPU 和显卡整段时间翻倍。
    if (fx.hasKeyGlyphs) pace = Math.max(pace, PACE.gentle);
    // 发呆时冒出的爱心、问号也按 30 帧飘；睡着时的呼噜泡和人走开以后不必。
    if (pace === PACE.calm && fx.drifting && userIdle < AWAY.after) pace = PACE.gentle;
    // 跟着光标快速运动的东西（拖拽、小鱼、毛线、追逐）才要满帧的光标；眨眼之类的满帧动作不算。
    const tracking = world.dragging || !!press || overlayBusy || activeBoxHover || frameRate(brain.state, false) >= PACE.lively;
    const cursorRate = tracking ? PACE.lively : Math.min(pace, PACE.gentle);
    if (cursorRate !== sentCursorRate) {
      sentCursorRate = cursorRate;
      platform.setCursorRate?.(cursorRate);
    }
  };

  // —— 节奏：活跃时最多约 60 帧，小动作 30 帧，发呆 20 帧，睡着 15 帧；没人在看时更低（见 core/pace.ts） ——
  // 低帧率时用定时器休眠到下一帧，而不是每个屏幕刷新周期都醒来；高刷屏上活跃帧率也不超过约 60 帧。
  let pace: number = PACE.lively;
  let due = last + 1000 / pace;
  let timer = 0;
  let queued = false;
  const request = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(frame);
  };
  const schedule = () => {
    const wait = due - performance.now();
    if (pace >= PACE.lively || wait <= 12) request();
    // 提前几毫秒醒来，交给下一个刷新周期出帧，节奏才均匀。
    else timer = window.setTimeout(() => { timer = 0; request(); }, wait - 6);
  };
  function frame(now: number) {
    queued = false;
    // 沿目标帧率的时间线出帧，避免 144Hz 屏幕把 60 帧取整成 72 帧。
    if (now + 1 < due) { schedule(); return; }
    const elapsed = Math.max(0, (now - last) / 1000);
    const previousPace = pace;
    tick(Math.min(maxStep(pace), elapsed), elapsed);
    last = now;
    const interval = 1000 / pace;
    due += interval;
    if (pace !== previousPace || due <= now + 1) due = now + interval;
    schedule();
  }
  // 第一帧之前就按脚下的屏幕定好大小。
  if (world.area.petScale !== undefined && brain.settings.size) applyZoom(fittedZoom(brain.settings.size));
  wakeLoop = () => {
    pace = PACE.lively;
    due = Math.min(due, last + 1000 / pace);
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    request();
  };
  request();

  setTimeout(() => {
    if (captureRestoreFailed) bubble.say('截图时隐藏猫咪未能开启，可在菜单中重试。', { priority: true, duration: 7 });
    else brain.greet();
  }, 700);
  // 调试用：在控制台里 window.__pet 查看状态
  Object.assign(window, { __pet: { pet, brain, world, renderer, tick, lastLocal: () => lastLocal, pace: () => pace, switchPet, triggerVisit, isHandover: () => !!handover, isVisit: () => !!activeVisit } });
}

void main();
