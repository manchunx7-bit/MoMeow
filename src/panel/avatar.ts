/** A live, round portrait of the pet drawn with its real renderer, cropped to head and shoulders. */
import { GROUND_Y, PET_X } from '../core/stage';
import { getPet } from '../pets/registry';
import { coversHeadTop } from '../pets/sumi/wardrobe';
import type { PetDefinition, PetState } from '../pets/types';
import type { PanelState } from './model';

/** Leave room for ear tips along the curved edge, even for short-legged breeds. */
function portraitFocus(head: { x: number; y: number }) {
  return { x: head.x, y: head.y - 7, half: 76 };
}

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
export function paintStill(canvas: HTMLCanvasElement, pet: string | PetDefinition, fullBody = false) {
  const size = Math.round((canvas.clientWidth || (fullBody ? 180 : 72)) * Math.min(3, Math.max(2, devicePixelRatio || 1)));
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const renderer = (typeof pet === 'string' ? getPet(pet) : pet).createRenderer();
  const pose = restingPose();
  for (let n = 0; n < 40; n++) renderer.update(1 / 60, pose);
  const focus = fullBody ? { x: PET_X, y: GROUND_Y - 78, half: 94 } : portraitFocus(renderer.anchors.head);
  const k = size / (focus.half * 2);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.translate(focus.half - focus.x, focus.half - focus.y);
  renderer.draw(ctx);
}

export function makeAvatar(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let pet: PetDefinition | undefined,
    renderer: ReturnType<ReturnType<typeof getPet>['createRenderer']> | undefined;
  let frame = 0,
    timer = 0,
    last = 0;
  const pose = restingPose();
  function paint(dt: number) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!renderer) return;
    pose.time += dt;
    pose.activityTime += dt;
    renderer.update(dt, pose);
    const item = pose.wardrobe?.item;
    const focus = (item === 'halo' || coversHeadTop(item))
      ? { x: renderer.anchors.head.x, y: renderer.anchors.head.y - 22, half: 76 }
      : portraitFocus(renderer.anchors.head);
    const k = canvas.width / (focus.half * 2);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.translate(focus.half - focus.x, focus.half - focus.y);
    renderer.draw(ctx);
  }
  function run(now: number) {
    frame = 0;
    if (motion.matches || document.hidden || !canvas.clientWidth) return;
    if (last && now - last < 48) {
      frame = requestAnimationFrame(run);
      return;
    }
    paint(last ? Math.min((now - last) / 1000, 0.06) : 0);
    last = now;
    // Wake just before the next 20 fps portrait frame, including on high-refresh screens.
    timer = window.setTimeout(() => {
      timer = 0;
      frame = requestAnimationFrame(run);
    }, Math.max(0, 38 - (performance.now() - now)));
  }
  function sync() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    frame = timer = last = 0;
    const size = Math.round(canvas.clientWidth * Math.min(3, devicePixelRatio || 1));
    if (!size || document.hidden || !renderer) return;
    if (canvas.width !== size || canvas.height !== size) canvas.width = canvas.height = size;
    paint(0);
    if (!motion.matches) frame = requestAnimationFrame(run);
  }
  new ResizeObserver(sync).observe(canvas);
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', sync);
  return (next: PanelState) => {
    const nextPet = getPet(next.petId);
    const petChanged = nextPet !== pet;
    if (petChanged) {
      pet = nextPet;
      renderer = pet.createRenderer();
    }
    const changed = pose.activity !== next.activity;
    const outfitChanged = pose.wardrobe?.item !== next.wardrobe?.item;
    const faceChanged = pose.expression !== next.expression || pose.earFlower !== next.earFlower;
    pose.activity = next.activity;
    pose.expression = next.expression;
    pose.wardrobe = next.wardrobe;
    pose.earFlower = next.earFlower;
    pose.purring = next.activity === 'petted' || next.activity === 'nuzzle';
    pose.blush = pose.purring ? 0.8 : 0;
    if (changed || petChanged) pose.activityTime = 0;
    // Settle a still portrait after a pose change or when a soft cap folds the ears.
    if (renderer && (petChanged || motion.matches && (changed || outfitChanged))) {
      for (let n = 0; n < 30; n++) renderer.update(1 / 60, pose);
    }
    if (motion.matches) {
      if (petChanged || changed || outfitChanged || faceChanged) sync();
    } else if (!frame && !timer) sync();
  };
}
