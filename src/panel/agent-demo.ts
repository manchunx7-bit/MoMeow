import { Brain } from '../core/brain';
import type { AgentReaction } from '../core/agent';
import { Fx } from '../core/fx';
import { GROUND_Y, PET_X } from '../core/stage';
import { VisitPlayer, visitDuration } from '../core/visit';
import { World } from '../core/world';
import { drawCup } from '../overlay/view';
import { getPet } from '../pets/registry';
import type { DesktopWindows } from '../platform';
import type { AgentDemo } from './agent-buddy';

const reactions = {
  editing: { kind: 'editing' },
  fail: { kind: 'fail', streak: 1, test: true },
  recover: { kind: 'recover', after: 1 },
  commit: { kind: 'commit', push: false },
  waiting: { kind: 'waiting', key: 'demo', level: 1 },
  nag: { kind: 'waiting', key: 'demo', level: 3 },
  fish: { kind: 'longTask' }, bug: { kind: 'longTask' },
  start: { kind: 'start' }, install: { kind: 'install' },
  done: { kind: 'done', seconds: 30, failed: false, fishing: false },
} as const;

// 模拟一个窗沿，使用独立的猫和记录本，不连接桌面窗口或事件文件。
function createScene(petId: string, action: Exclude<AgentDemo, 'helper'>) {
  const area = { x: 0, y: 0, w: 900, h: 500 };
  const win = { hwnd: 1, x: 200, y: 390, w: 300, h: 100, maximized: false };
  let notify!: (windows: DesktopWindows) => void;
  const world = new World({
    onDesktopWindows(cb) { notify = cb; },
    setPerchTarget(id) { notify({ fg: win, perch: id ? win : null, perchTarget: id }); },
    setWindowPos() {}, getWindowPos: async () => ({ x: 0, y: 0 }), getMonitors: async () => [area],
  });
  const fishing = action === 'fish' || action === 'bug';
  const ledge = fishing || action === 'nag';
  world.monitors = [area];
  world.setPetX(action === 'nag' ? 348 : fishing ? 420 : 350);
  if (ledge) {
    world.ledge = win;
    world.surface = { kind: 'ledge', hwnd: win.hwnd };
  }
  world.update(0);
  notify({ fg: win, perch: null, perchTarget: null });
  const pet = getPet(petId);
  const renderer = pet.createRenderer();
  const fx = new Fx();
  const brain = new Brain(pet, renderer, world, fx, { say() {}, hide() {} },
    { vocalizing: false, play() {}, setLoop() {} },
    { quiet: false, roam: false, perch: true, sound: false, babble: false, muteChat: true,
      hideInScreenshots: false, volume: 0, idleBeforeRoam: 30 });
  for (let i = 0; i < 36; i++) renderer.update(1 / 60, brain.state, 0);
  const react = (r: AgentReaction) => brain.agentReact(r);
  react({ ...reactions[action], client: 'demo' });
  let wait = 0;
  let released = false;
  return (ctx: CanvasRenderingContext2D, dt: number) => {
    const x = world.petScreenX;
    world.update(dt);
    brain.update(dt, { cursor: { x: 0, y: 0 }, cursorKnown: false, caret: null,
      cursorIdle: 30, cursorSpeed: 0, userIdle: 30, keys: 0, enter: 0, back: 0,
      space: 0, text: '', pointerDown: false, hover: null });
    if (fishing && !released && brain.state.fishing?.phase === 'wait' && (wait += dt) > 1.2) {
      released = true;
      react({ kind: 'done', client: 'demo', seconds: 200, failed: action === 'bug', fishing: true });
    }
    renderer.update(dt, brain.state, world.petScreenX - x);
    brain.resolvePawContact();
    fx.update(dt);
    const jump = action === 'start';
    const scale = ledge ? 0.54 : jump ? 0.415 : 0.71;
    const base = ledge ? 102 : jump ? 157 : 145;
    ctx.translate(ledge ? 106 : 130, base);
    ctx.scale(scale, scale);
    ctx.translate(ledge ? -445 : -350, ledge ? -win.y : -area.h);
    ctx.fillStyle = 'rgba(128,132,141,0.18)';
    if (ledge || jump) {
      ctx.beginPath();
      ctx.roundRect(win.x, win.y, win.w, win.h, 9);
      ctx.fill();
      ctx.fillRect(win.x, win.y + 17, win.w, 2);
    } else ctx.fillRect(214, area.h, 272, 2);
    const cup = brain.overlayState.cup;
    if (cup) drawCup(ctx, cup);
    ctx.translate(world.petScreenX - PET_X, world.petScreenY - GROUND_Y);
    fx.drawProps(ctx);
    renderer.draw(ctx);
    fx.draw(ctx, brain.state.time);
  };
}

export function playDemo(canvas: HTMLCanvasElement, petId: string, action: AgentDemo, status: (text: string) => void) {
  const ctx = canvas.getContext('2d')!;
  const visit = action === 'helper' ? new VisitPlayer() : null;
  const scene = action === 'helper' ? null : createScene(petId, action);
  const duration = visit ? visitDuration('cozyLoaf') : action === 'nag' ? 10 :
    action === 'fish' || action === 'bug' ? 10 : action === 'editing' ? 6 : 3.6;
  let time = 0, frame = 0, previous = performance.now();
  status('演示中');
  function draw(now: number) {
    const dt = Math.max(0, Math.min(1 / 30, (now - previous) / 1000));
    previous = now;
    time += dt;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, 260, 170);
    ctx.save();
    if (visit) visit.draw(ctx, { id: 1, style: 'cozyLoaf', residentId: petId,
      guestId: petId === 'orange' ? 'sumi' : 'orange', x: 92, y: 138, size: 0.68, dir: 1, time, muted: true, agent: true });
    else scene!(ctx, dt);
    ctx.restore();
    if (time < duration) frame = requestAnimationFrame(draw);
    else status('演示结束');
  }
  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}
