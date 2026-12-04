/** A live, round portrait of the pet drawn with its real renderer, cropped to head and shoulders. */
import { GROUND_Y, PET_X } from '../core/stage';
import { getPet } from '../pets/registry';
import type { PetState } from '../pets/types';
import type { PanelState } from './model';

/** Stage-space window shown inside the avatar: centred on the face, a little of the chest below. */
const FOCUS = { x: PET_X, y: GROUND_Y - 88, half: 68 };

function restingPose(): PetState {
  return {
    time: 0,
    activityTime: 1,
    activity: 'idle',
    expression: 'neutral',
    facing: -1,
    lookAt: null,
    workGaze: null,
    moveSpeed: 0,
    airborne: 0,
    dragVelocity: { x: 0, y: 0 },
    purring: false,
    blush: 0,
    headPet: null,
    nuzzle: null,
    ledge: false,
    windowSlip: null, ledgePrank: null, fishing: null,
    peek: 0,
    skid: 0,
    spin: false,
    doze: 0,
  };
}

/** One settled, still frame of a pet — used for the small faces in the pet list. */
export function paintStill(canvas: HTMLCanvasElement, petId: string) {
  const size = Math.round(canvas.clientWidth * Math.min(3, devicePixelRatio || 1)) || 72;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const renderer = getPet(petId).createRenderer();
  const pose = restingPose();
  for (let n = 0; n < 40; n++) renderer.update(1 / 60, pose);
  const k = size / (FOCUS.half * 2);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.translate(FOCUS.half - FOCUS.x, FOCUS.half - FOCUS.y);
  renderer.draw(ctx);
}

export function makeAvatar(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let petId = '',
    renderer: ReturnType<ReturnType<typeof getPet>['createRenderer']> | undefined;
  let frame = 0,
    last = 0,
    scale = 1;
  const pose = restingPose();
  function paint(dt: number) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!renderer) return;
    pose.time += dt;
    pose.activityTime += dt;
    renderer.update(dt, pose);
    const k = canvas.width / (FOCUS.half * 2);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.translate(FOCUS.half - FOCUS.x, FOCUS.half - FOCUS.y);
    renderer.draw(ctx);
  }
  function run(now: number) {
    frame = 0;
    if (document.hidden || !canvas.clientWidth) return;
    // ~20 fps is plenty for a 48px portrait and keeps the menu feather-light.
    if (!last || now - last >= 48) {
      paint(last ? Math.min((now - last) / 1000, 0.06) : 0);
      last = now;
    }
    if (!motion.matches) frame = requestAnimationFrame(run);
  }
  function resize() {
    const size = Math.round(canvas.clientWidth * Math.min(3, devicePixelRatio || 1));
    if (!size) return;
    canvas.width = canvas.height = size;
    scale = size;
    paint(0);
    if (!frame && !motion.matches) frame = requestAnimationFrame(run);
  }
  new ResizeObserver(resize).observe(canvas);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && scale) resize();
  });
  return (next: PanelState) => {
    if (petId !== next.petId) {
      petId = next.petId;
      renderer = getPet(petId).createRenderer();
    }
    const changed = pose.activity !== next.activity;
    pose.activity = next.activity;
    pose.expression = next.expression;
    pose.purring = next.activity === 'petted' || next.activity === 'nuzzle';
    pose.blush = pose.purring ? 0.8 : 0;
    if (changed || !last) {
      pose.activityTime = 0;
      // Settle the pose so a still (reduced-motion) frame never catches it mid-transition.
      if (renderer && (motion.matches || !last)) for (let n = 0; n < 30; n++) renderer.update(1 / 60, pose);
    }
    if (motion.matches) paint(0);
    else if (!frame && canvas.clientWidth && !document.hidden) frame = requestAnimationFrame(run);
  };
}
