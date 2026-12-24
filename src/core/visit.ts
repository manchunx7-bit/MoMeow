import { drawFishShape } from './fx';
import {
  drawAngerVein,
  drawComicBubble,
  drawFloatingHearts,
  drawImpactBurst,
} from './handover';
import { clamp, easeInOut, lerp, pick } from './math';
import { GROUND_Y, PET_X } from './stage';
import type { World } from './world';
import { getPet } from '../pets/registry';
import type { PetRenderer, PetState, PetTrigger, SoundKey, Vec2 } from '../pets/types';
import type { VisitOverlayState, VisitStyle } from '../platform/types';

export type { VisitStyle } from '../platform/types';

export interface VisitAudioCue {
  actor: 'resident' | 'guest';
  sound: SoundKey;
  intensity?: number;
}

interface ActorSample {
  dx: number;
  alpha: number;
  bubble: {
    text: string;
    tone: 'angry' | 'playful' | 'sulk' | 'sweet';
    shake: number;
    alpha: number;
  } | null;
  state: PetState;
}

interface FishSample {
  mode: 'ground' | 'guestMouth';
  dx: number;
  dy: number;
  rot: number;
}

interface VisitFrame {
  resident: ActorSample;
  guest: ActorSample;
  impact: { dx: number; dy: number; k: number } | null;
  angerMark: number;
  hearts: number;
  fish: FishSample | null;
}

export function visitDuration(style: VisitStyle): number {
  if (style === 'fishSnatch') return 10.6;
  if (style === 'playPoke') return 10.2;
  return 11.4;
}

function baseState(time: number, facing: 1 | -1): PetState {
  return {
    time,
    activity: 'idle',
    activityTime: time,
    expression: 'neutral',
    facing,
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
    windowSlip: null,
    ledgePrank: null,
    fishing: null,
    handoverSwat: null,
    peek: 0,
    skid: 0,
    spin: false,
    doze: 0,
  };
}

function ramp(t: number, start: number, end: number): number {
  return easeInOut(clamp((t - start) / (end - start), 0, 1));
}

function bubbleAlpha(t: number, start: number, end: number): number {
  if (t < start || t > end) return 0;
  return clamp((t - start) / 0.16, 0, 1) * clamp((end - t) / 0.22, 0, 1);
}

function strollSegment(
  t: number,
  t0: number,
  t1: number,
  x0: number,
  x1: number,
  accelFrac = 0.24,
  decelFrac = 0.30,
): { x: number; v: number } {
  const T = Math.max(1e-4, t1 - t0);
  const D = x1 - x0;
  if (t <= t0) return { x: x0, v: 0 };
  if (t >= t1) return { x: x1, v: 0 };
  const u = clamp((t - t0) / T, 0, 1);
  const a = clamp(accelFrac, 0, 0.48);
  const b = clamp(decelFrac, 0, 0.98 - a);
  const norm = Math.max(1e-4, 1 - a * 0.5 - b * 0.5);
  const vCruise = D / (T * norm);

  let pos = 0;
  let vel = 0;
  if (a > 0 && u < a) {
    pos = u * 0.5 - (a / (2 * Math.PI)) * Math.sin((Math.PI * u) / a);
    vel = vCruise * 0.5 * (1 - Math.cos((Math.PI * u) / a));
  } else if (u <= 1 - b) {
    pos = u - a * 0.5;
    vel = vCruise;
  } else if (b > 0) {
    const w = u - (1 - b);
    pos = (1 - a * 0.5 - b) + w * 0.5 + (b / (2 * Math.PI)) * Math.sin((Math.PI * w) / b);
    vel = vCruise * 0.5 * (1 + Math.cos((Math.PI * w) / b));
  } else {
    pos = u - a * 0.5;
    vel = vCruise;
  }
  return { x: x0 + D * (pos / norm), v: vel };
}

export function pickGuestForStyle(residentId: string, style: VisitStyle): string {
  if (style === 'fishSnatch') return residentId === 'orange' ? 'orangeWhite' : 'orange';
  if (style === 'playPoke') return residentId === 'tuxedo' ? 'lihua' : 'tuxedo';
  const candidates = (['ragdoll', 'orangeWhite', 'siamese'] as const).filter((id) => id !== residentId);
  return pick(candidates);
}

let lastVisitStyle: VisitStyle | null = null;

export function pickVisitStyle(): VisitStyle {
  const styles: VisitStyle[] = ['fishSnatch', 'playPoke', 'cozyLoaf'];
  const pool = lastVisitStyle ? styles.filter((s) => s !== lastVisitStyle) : styles;
  const chosen = pick(pool);
  lastVisitStyle = chosen;
  return chosen;
}

function sampleVisit(
  tRaw: number,
  dir: 1 | -1,
  style: VisitStyle,
  residentId: string,
  guestId: string,
  muted: boolean,
  agent = false,
): VisitFrame {
  if (style === 'fishSnatch') return sampleFishSnatch(tRaw, dir, residentId, guestId, muted);
  if (style === 'playPoke') return samplePlayPoke(tRaw, dir, residentId, guestId, muted);
  return sampleCozyLoaf(tRaw, dir, residentId, guestId, muted, agent);
}

/** 串门剧本一：大橘路过顺走小鱼干，在岗猫原地炸毛 */
function sampleFishSnatch(
  tRaw: number,
  dir: 1 | -1,
  residentId: string,
  guestId: string,
  muted: boolean,
): VisitFrame {
  const t = clamp(tRaw, 0, visitDuration('fishSnatch'));
  const guestName = getPet(guestId).name;
  const fishDx = dir * 56;

  // —— 在岗猫 ——
  const rState = baseState(t, dir);
  let rBubble: ActorSample['bubble'] = null;
  if (t < 3.45) {
    rState.activity = 'loaf';
    rState.expression = t < 2.3 ? 'blissful' : 'attentive';
    rState.lookAt = t < 2.2 ? { x: PET_X + fishDx, y: GROUND_Y - 10 } : { x: PET_X + dir * 135, y: GROUND_Y - 62 };
  } else if (t < 4.25) {
    const u = clamp((t - 3.45) / 0.8, 0, 1);
    rState.activity = 'startled';
    rState.activityTime = t - 3.45;
    rState.expression = 'surprised';
    rState.airborne = Math.sin(Math.PI * clamp(u / 0.6, 0, 1)) * 22;
    rState.lookAt = { x: PET_X + dir * 110, y: GROUND_Y - 56 };
  } else if (t < 7.8) {
    rState.activity = 'angry';
    rState.activityTime = t - 4.25;
    rState.expression = 'angry';
    rState.lookAt = { x: PET_X + dir * 180, y: GROUND_Y - 68 };
  } else if (t < 9.5) {
    rState.activity = 'sulk';
    rState.activityTime = t - 7.8;
    rState.expression = 'smug';
    rState.facing = (-dir) as 1 | -1;
  } else {
    rState.activity = 'idle';
    rState.activityTime = t - 9.5;
    rState.expression = 'neutral';
    rState.facing = dir;
  }

  if (t >= 3.95 && t < 6.8) {
    const shake = t < 4.55 ? Math.sin(t * 44) * 2.5 : 0;
    rBubble = {
      text: muted ? '🐟💢' : `喂 ${guestName}！那是本喵的鱼！`,
      tone: 'angry',
      shake,
      alpha: bubbleAlpha(t, 3.95, 6.8),
    };
  }

  // —— 串门猫 ——
  let gDx = dir * 268;
  let gAlpha = clamp(t / 0.35, 0, 1);
  let gBubble: ActorSample['bubble'] = null;
  const gState = baseState(t, (-dir) as 1 | -1);

  if (t < 2.2) {
    const seg = strollSegment(t, 0, 2.2, dir * 268, dir * 134, 0, 0.38);
    gDx = seg.x;
    gState.activity = 'walk';
    gState.activityTime = t;
    gState.expression = 'curious';
    gState.moveSpeed = seg.v;
    gState.lookAt = { x: PET_X - dir * 75, y: GROUND_Y - 10 };
  } else if (t < 3.25) {
    gDx = dir * 134;
    gState.activity = 'hunt';
    gState.activityTime = t - 2.2;
    gState.expression = 'hunt';
    gState.lookAt = { x: PET_X - dir * 78, y: GROUND_Y - 12 };
  } else if (t < 3.85) {
    const seg = strollSegment(t, 3.25, 3.85, dir * 134, dir * 64, 0.15, 0.2);
    gDx = seg.x;
    gState.activity = 'chase';
    gState.activityTime = t - 3.25;
    gState.expression = 'happy';
    gState.moveSpeed = seg.v;
  } else if (t < 5.7) {
    const seg = strollSegment(t, 3.85, 5.7, dir * 64, dir * 276, 0.22, 0);
    gDx = seg.x;
    gState.activity = 'chase';
    gState.activityTime = t - 3.85;
    gState.expression = 'happy';
    gState.facing = dir;
    gState.moveSpeed = seg.v;
    if (t > 4.9) gAlpha = clamp(1 - (t - 4.9) / 0.75, 0, 1);
  } else {
    gAlpha = 0;
  }

  if (t >= 1.35 && t < 3.15) {
    gBubble = {
      text: muted ? '🐟👀' : '咦？这里有条小鱼干…',
      tone: 'playful',
      shake: 0,
      alpha: bubbleAlpha(t, 1.35, 3.15),
    };
  } else if (t >= 3.85 && t < 5.45) {
    gBubble = {
      text: muted ? '😋💨' : residentId === 'sumi' ? '借走当夜宵啦～' : '借条小鱼干当下午茶～',
      tone: 'playful',
      shake: 0,
      alpha: bubbleAlpha(t, 3.85, 5.45),
    };
  }

  const fish: FishSample | null =
    t < 3.72
      ? { mode: 'ground', dx: fishDx, dy: -6, rot: 0.08 }
      : gAlpha > 0.02
        ? { mode: 'guestMouth', dx: gDx, dy: 0, rot: -0.18 }
        : null;

  const angerMark = t >= 3.9 && t < 6.4 ? clamp((t - 3.9) / 0.25, 0, 1) * clamp((6.4 - t) / 0.45, 0, 1) : 0;

  return {
    resident: { dx: 0, alpha: 1, bubble: rBubble, state: rState },
    guest: { dx: gDx, alpha: gAlpha, bubble: gBubble, state: gState },
    impact: null,
    angerMark,
    hearts: 0,
    fish,
  };
}

/** 串门剧本二：奥利奥探头挑衅，互相拍爪后各回各家 */
function samplePlayPoke(
  tRaw: number,
  dir: 1 | -1,
  _residentId: string,
  guestId: string,
  muted: boolean,
): VisitFrame {
  const t = clamp(tRaw, 0, visitDuration('playPoke'));
  const guestName = getPet(guestId).name;

  const gPokeLift = t >= 1.95 && t < 2.75 ? ramp(t, 1.95, 2.2) * (1 - ramp(t, 2.55, 2.75)) : 0;
  const gPokeReach =
    t >= 2.2 && t < 2.45
      ? ramp(t, 2.2, 2.45)
      : t >= 2.45 && t < 2.75
        ? 1 - ramp(t, 2.45, 2.75)
        : 0;

  const rPokeLift = t >= 3.6 && t < 4.4 ? ramp(t, 3.6, 3.85) * (1 - ramp(t, 4.2, 4.4)) : 0;
  const rPokeReach =
    t >= 3.85 && t < 4.1
      ? ramp(t, 3.85, 4.1)
      : t >= 4.1 && t < 4.4
        ? 1 - ramp(t, 4.1, 4.4)
        : 0;

  // —— 在岗猫 ——
  let rDx = 0;
  let rBubble: ActorSample['bubble'] = null;
  const rState = baseState(t, dir);

  if (t < 2.45) {
    rState.activity = 'idle';
    rState.expression = t < 1.2 ? 'neutral' : 'curious';
    rState.lookAt = { x: PET_X + dir * 130, y: GROUND_Y - 72 };
  } else if (t < 3.35) {
    const u = clamp((t - 2.45) / 0.9, 0, 1);
    rDx = -dir * 18 * easeInOut(clamp(u / 0.45, 0, 1));
    rState.activity = 'startled';
    rState.activityTime = t - 2.45;
    rState.expression = 'surprised';
    rState.airborne = Math.sin(Math.PI * clamp(u / 0.5, 0, 1)) * 16;
    rState.lookAt = { x: PET_X + dir * 120, y: GROUND_Y - 70 };
  } else if (t < 5.0) {
    rDx = -dir * 18;
    rState.activity = 'idle';
    rState.activityTime = t - 3.35;
    rState.expression = 'smug';
    rState.lookAt = { x: PET_X + dir * 115, y: GROUND_Y - 74 };
    if (rPokeLift > 0 || rPokeReach > 0) {
      rState.handoverSwat = { side: dir, lift: rPokeLift, reach: rPokeReach, reachX: 68, reachY: -44, lean: 10, bean: 0.9 };
    }
  } else if (t < 6.4) {
    const seg = strollSegment(t, 5.0, 6.4, -dir * 18, 0, 0.25, 0.35);
    rDx = seg.x;
    rState.activity = 'walk';
    rState.activityTime = t - 5.0;
    rState.expression = 'happy';
    rState.moveSpeed = seg.v;
    rState.lookAt = { x: PET_X + dir * 120, y: GROUND_Y - 76 };
  } else {
    rDx = 0;
    rState.activity = 'idle';
    rState.activityTime = t - 6.4;
    rState.expression = t < 8.4 ? 'happy' : 'neutral';
  }

  if (t >= 3.45 && t < 5.7) {
    rBubble = {
      text: muted ? '🐾!' : `${guestName}别闹，正在陪班呢！`,
      tone: 'playful',
      shake: 0,
      alpha: bubbleAlpha(t, 3.45, 5.7),
    };
  }

  // —— 串门猫 ——
  let gDx = dir * 268;
  let gAlpha = clamp(t / 0.35, 0, 1);
  let gBubble: ActorSample['bubble'] = null;
  const gState = baseState(t, (-dir) as 1 | -1);

  // 站定后留 0.8 秒坐下转正，再抬爪。
  if (t < 1.15) {
    const seg = strollSegment(t, 0, 1.15, dir * 212, dir * 96, 0, 0.36);
    gDx = seg.x;
    gState.activity = 'walk';
    gState.activityTime = t;
    gState.expression = 'happy';
    gState.moveSpeed = seg.v;
    gState.lookAt = { x: PET_X - dir * 100, y: GROUND_Y - 74 };
  } else if (t < 4.1) {
    gDx = dir * 96;
    gState.activity = 'idle';
    gState.activityTime = t - 1.15;
    gState.expression = 'playful' in gState ? 'happy' : 'happy';
    gState.lookAt = { x: PET_X - dir * 110, y: GROUND_Y - 74 };
    if (gPokeLift > 0 || gPokeReach > 0) {
      gState.handoverSwat = { side: (-dir) as 1 | -1, lift: gPokeLift, reach: gPokeReach, reachX: 70, reachY: -42, lean: 11, bean: 0.9 };
    }
  } else if (t < 4.95) {
    const u = clamp((t - 4.1) / 0.85, 0, 1);
    gDx = dir * lerp(96, 134, easeInOut(clamp(u / 0.55, 0, 1)));
    gState.activity = 'idle';
    gState.activityTime = t - 4.1;
    gState.expression = 'happy';
    gState.airborne = Math.sin(Math.PI * clamp(u / 0.5, 0, 1)) * 18;
  } else if (t < 6.4) {
    gDx = dir * 134;
    gState.activity = 'idle';
    gState.activityTime = t - 4.95;
    gState.expression = 'happy';
    gState.lookAt = { x: PET_X - dir * 120, y: GROUND_Y - 76 };
  } else if (t < 8.4) {
    const seg = strollSegment(t, 6.4, 8.4, dir * 134, dir * 276, 0.24, 0);
    gDx = seg.x;
    gState.activity = 'walk';
    gState.activityTime = t - 6.4;
    gState.expression = 'happy';
    gState.facing = dir;
    gState.moveSpeed = seg.v;
    if (t > 7.5) gAlpha = clamp(1 - (t - 7.5) / 0.8, 0, 1);
  } else {
    gAlpha = 0;
  }

  if (t >= 1.25 && t < 2.85) {
    gBubble = {
      text: muted ? '🥊🐾' : '来切磋两招！',
      tone: 'playful',
      shake: 0,
      alpha: bubbleAlpha(t, 1.25, 2.85),
    };
  } else if (t >= 5.2 && t < 7.1) {
    gBubble = {
      text: muted ? '😜👋' : '算你厉害，下次再来～',
      tone: 'sweet',
      shake: 0,
      alpha: bubbleAlpha(t, 5.2, 7.1),
    };
  }

  let impact: VisitFrame['impact'] = null;
  if (t >= 2.45 && t < 2.9) {
    impact = { dx: dir * 32, dy: -46, k: 1 - (t - 2.45) / 0.45 };
  } else if (t >= 4.1 && t < 4.55) {
    impact = { dx: dir * 48, dy: -46, k: 1 - (t - 4.1) / 0.45 };
  }

  return {
    resident: { dx: rDx, alpha: 1, bubble: rBubble, state: rState },
    guest: { dx: gDx, alpha: gAlpha, bubble: gBubble, state: gState },
    impact,
    angerMark: 0,
    hearts: 0,
    fish: null,
  };
}

/** 串门剧本三：泡芙/布丁过来贴贴蹭一下，一起并排揣手摸鱼 */
function sampleCozyLoaf(
  tRaw: number,
  dir: 1 | -1,
  _residentId: string,
  guestId: string,
  muted: boolean,
  /** AI 陪写代码：AI 开了子代理，帮手过来一起盯，台词换成这一套 */
  agent = false,
): VisitFrame {
  const t = clamp(tRaw, 0, visitDuration('cozyLoaf'));
  const guestName = getPet(guestId).name;

  // —— 在岗猫 ——
  const rState = baseState(t, dir);
  let rBubble: ActorSample['bubble'] = null;
  if (t < 2.1) {
    rState.activity = 'idle';
    rState.expression = t < 1.0 ? 'neutral' : 'attentive';
    rState.lookAt = { x: PET_X + dir * 120, y: GROUND_Y - 72 };
  } else if (t < 3.6) {
    rState.activity = 'petted';
    rState.activityTime = t - 2.1;
    rState.expression = 'blissful';
    rState.purring = true;
    rState.blush = 0.65;
    rState.lookAt = { x: PET_X + dir * 82, y: GROUND_Y - 68 };
  } else if (t < 8.1) {
    rState.activity = 'loaf';
    rState.activityTime = t - 3.6;
    rState.expression = 'blissful';
    rState.purring = true;
    rState.blush = 0.45;
  } else {
    rState.activity = 'idle';
    rState.activityTime = t - 8.1;
    rState.expression = t < 10.1 ? 'happy' : 'neutral';
    rState.lookAt = t < 9.8 ? { x: PET_X + dir * 125, y: GROUND_Y - 76 } : null;
  }

  if (t >= 4.4 && t < 7.0) {
    rBubble = {
      text: muted ? '💤♥' : agent ? '来得正好，一起盯着它～' : '一起摸鱼好暖和～',
      tone: 'sweet',
      shake: 0,
      alpha: bubbleAlpha(t, 4.4, 7.0),
    };
  }

  // —— 串门猫 ——
  let gDx = dir * 268;
  let gAlpha = clamp(t / 0.35, 0, 1);
  let gBubble: ActorSample['bubble'] = null;
  const gState = baseState(t, (-dir) as 1 | -1);

  if (t < 2.1) {
    const seg = strollSegment(t, 0, 2.1, dir * 268, dir * 86, 0, 0.36);
    gDx = seg.x;
    gState.activity = 'walk';
    gState.activityTime = t;
    gState.expression = 'happy';
    gState.moveSpeed = seg.v;
    gState.lookAt = { x: PET_X - dir * 90, y: GROUND_Y - 72 };
  } else if (t < 3.6) {
    gDx = dir * 86;
    gState.activity = 'nuzzle';
    gState.activityTime = t - 2.1;
    gState.expression = 'blissful';
    gState.purring = true;
    gState.blush = 0.7;
    gState.nuzzle = { press: Math.sin(Math.PI * clamp((t - 2.1) / 1.5, 0, 1)) * 0.7, turn: 0.35 };
  } else if (t < 8.1) {
    gDx = dir * 86;
    gState.activity = 'loaf';
    gState.activityTime = t - 3.6;
    gState.expression = 'blissful';
    gState.purring = true;
    gState.blush = 0.45;
  } else if (t < 8.95) {
    gDx = dir * 86;
    gState.activity = 'idle';
    gState.activityTime = t - 8.1;
    gState.expression = 'happy';
    gState.lookAt = { x: PET_X - dir * 86, y: GROUND_Y - 74 };
  } else if (t < 11.1) {
    const seg = strollSegment(t, 8.95, 11.1, dir * 86, dir * 276, 0.25, 0);
    gDx = seg.x;
    gState.activity = 'walk';
    gState.activityTime = t - 8.95;
    gState.expression = 'happy';
    gState.facing = dir;
    gState.moveSpeed = seg.v;
    if (t > 10.1) gAlpha = clamp(1 - (t - 10.1) / 0.85, 0, 1);
  } else {
    gAlpha = 0;
  }

  if (t >= 1.25 && t < 2.95) {
    gBubble = {
      text: muted ? '🐾♥' : agent ? `听说 AI 开分身了？${guestName}来帮忙盯！` : `${guestName}路过来贴贴～`,
      tone: 'sweet',
      shake: 0,
      alpha: bubbleAlpha(t, 1.25, 2.95),
    };
  } else if (t >= 8.05 && t < 9.75) {
    gBubble = {
      text: muted ? '👋' : agent ? '分身交给你看啦，我回去咯～' : '我先回工位啦，待会见～',
      tone: 'sweet',
      shake: 0,
      alpha: bubbleAlpha(t, 8.05, 9.75),
    };
  }

  const hearts = t >= 3.8 && t < 7.6 ? clamp((t - 3.8) / 0.4, 0, 1) * clamp((7.6 - t) / 0.5, 0, 1) : 0;

  return {
    resident: { dx: 0, alpha: 1, bubble: rBubble, state: rState },
    guest: { dx: gDx, alpha: gAlpha, bubble: gBubble, state: gState },
    impact: null,
    angerMark: 0,
    hearts,
    fish: null,
  };
}

let nextVisitId = 1;

const CUES_BY_STYLE: Record<VisitStyle, { at: number; cue: VisitAudioCue }[]> = {
  fishSnatch: [
    { at: 0.35, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 0.78, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 1.22, cue: { actor: 'guest', sound: 'step', intensity: 0.32 } },
    { at: 1.55, cue: { actor: 'guest', sound: 'question', intensity: 0.65 } },
    { at: 3.50, cue: { actor: 'resident', sound: 'yowl', intensity: 0.82 } },
    { at: 3.72, cue: { actor: 'guest', sound: 'happy', intensity: 0.72 } },
    { at: 4.10, cue: { actor: 'resident', sound: 'hiss', intensity: 0.48 } },
    { at: 4.25, cue: { actor: 'guest', sound: 'step', intensity: 0.36 } },
    { at: 4.60, cue: { actor: 'guest', sound: 'step', intensity: 0.32 } },
  ],
  playPoke: [
    { at: 0.30, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 0.72, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 1.35, cue: { actor: 'guest', sound: 'greet', intensity: 0.68 } },
    { at: 2.45, cue: { actor: 'guest', sound: 'swat', intensity: 0.78 } },
    { at: 2.52, cue: { actor: 'resident', sound: 'question', intensity: 0.76 } },
    { at: 4.10, cue: { actor: 'resident', sound: 'swat', intensity: 0.76 } },
    { at: 4.16, cue: { actor: 'guest', sound: 'happy', intensity: 0.7 } },
    { at: 6.75, cue: { actor: 'guest', sound: 'step', intensity: 0.32 } },
    { at: 7.15, cue: { actor: 'guest', sound: 'step', intensity: 0.3 } },
  ],
  cozyLoaf: [
    { at: 0.35, cue: { actor: 'guest', sound: 'step', intensity: 0.32 } },
    { at: 0.80, cue: { actor: 'guest', sound: 'step', intensity: 0.32 } },
    { at: 1.45, cue: { actor: 'guest', sound: 'greet', intensity: 0.65 } },
    { at: 2.35, cue: { actor: 'resident', sound: 'happy', intensity: 0.62 } },
    { at: 8.20, cue: { actor: 'guest', sound: 'meow', intensity: 0.62 } },
    { at: 9.25, cue: { actor: 'guest', sound: 'step', intensity: 0.3 } },
    { at: 9.75, cue: { actor: 'guest', sound: 'step', intensity: 0.3 } },
  ],
};

interface VisitAnimCue {
  at: number;
  actor: 'resident' | 'guest';
  trigger: PetTrigger;
}

const ANIM_CUES_BY_STYLE: Record<VisitStyle, VisitAnimCue[]> = {
  fishSnatch: [
    { at: 1.55, actor: 'guest', trigger: 'headTilt' },
    { at: 3.45, actor: 'resident', trigger: 'hop' },
    { at: 3.92, actor: 'resident', trigger: 'land' },
    { at: 9.55, actor: 'resident', trigger: 'shake' },
  ],
  playPoke: [
    { at: 2.45, actor: 'resident', trigger: 'hop' },
    { at: 2.95, actor: 'resident', trigger: 'land' },
    { at: 4.10, actor: 'guest', trigger: 'hop' },
    { at: 4.55, actor: 'guest', trigger: 'land' },
    { at: 6.50, actor: 'resident', trigger: 'nod' },
  ],
  cozyLoaf: [
    { at: 2.15, actor: 'resident', trigger: 'slowBlink' },
    { at: 8.15, actor: 'guest', trigger: 'nod' },
    { at: 8.40, actor: 'resident', trigger: 'slowBlink' },
  ],
};

/** 主窗口侧的搭子串门导演：协调真双猫在特效层演完一段轻短剧。 */
export class CatVisit {
  readonly id = nextVisitId++;
  readonly style: VisitStyle;
  readonly guestId: string;
  readonly dir: 1 | -1;
  readonly wasOnLedge: boolean;
  time = 0;
  private x: number;
  private y: number;

  constructor(
    readonly residentId: string,
    world: World,
    readonly muted: boolean,
    style?: VisitStyle,
    readonly agent = false,
  ) {
    this.style = style ?? pickVisitStyle();
    this.guestId = pickGuestForStyle(residentId, this.style);
    this.wasOnLedge = world.onLedge;
    this.x = world.petScreenX;
    this.y = world.supportY;
    const area = world.area;
    const leftRoom = this.x - area.x;
    const rightRoom = area.x + area.w - this.x;
    this.dir = rightRoom >= 230 || rightRoom >= leftRoom ? 1 : -1;
  }

  get done(): boolean {
    return this.time >= visitDuration(this.style);
  }

  step(dt: number, world: World): VisitAudioCue[] {
    this.x = world.petScreenX;
    this.y = world.supportY;
    const prev = this.time;
    this.time = Math.min(visitDuration(this.style), this.time + dt);
    const cues: VisitAudioCue[] = [];
    for (const item of CUES_BY_STYLE[this.style]) {
      if (prev < item.at && this.time >= item.at) cues.push(item.cue);
    }
    return cues;
  }

  get overlay(): VisitOverlayState {
    return {
      id: this.id,
      style: this.style,
      residentId: this.residentId,
      guestId: this.guestId,
      x: this.x,
      y: this.y,
      size: 1,
      dir: this.dir,
      time: this.time,
      muted: this.muted,
      agent: this.agent,
    };
  }
}

interface ActiveVisitCast {
  id: number;
  style: VisitStyle;
  residentId: string;
  guestId: string;
  dir: 1 | -1;
  agent: boolean;
  resident: PetRenderer;
  guest: PetRenderer;
  simTime: number;
  prevRDx: number;
  prevGDx: number;
}

/** 特效层侧的搭子串门播放器：驱动两套完整的 SumiRenderer 骨骼同步演出。 */
export class VisitPlayer {
  private cast: ActiveVisitCast | null = null;

  clear() {
    this.cast = null;
  }

  private ensure(state: VisitOverlayState): ActiveVisitCast {
    const cur = this.cast;
    if (
      cur &&
      cur.id === state.id &&
      cur.style === state.style &&
      cur.residentId === state.residentId &&
      cur.guestId === state.guestId
    ) {
      return cur;
    }
    const resident = getPet(state.residentId).createRenderer();
    const guest = getPet(state.guestId).createRenderer();
    const init = sampleVisit(0, state.dir, state.style, state.residentId, state.guestId, state.muted, state.agent);
    const guestStepDx = init.guest.state.moveSpeed / 60;
    for (let i = 0; i < 45; i++) {
      resident.update(1 / 60, { ...init.resident.state, time: (i - 45) / 60 }, 0);
    }
    for (let i = 0; i < 40; i++) {
      guest.update(1 / 60, { ...init.guest.state, time: (i - 40) / 60 }, guestStepDx);
    }
    const next: ActiveVisitCast = {
      id: state.id,
      style: state.style,
      residentId: state.residentId,
      guestId: state.guestId,
      dir: state.dir,
      agent: state.agent ?? false,
      resident,
      guest,
      simTime: 0,
      prevRDx: init.resident.dx,
      prevGDx: init.guest.dx,
    };
    this.cast = next;
    return next;
  }

  private advance(cast: ActiveVisitCast, targetTime: number, muted: boolean): VisitFrame {
    const target = clamp(targetTime, 0, visitDuration(cast.style));
    if (target < cast.simTime - 0.05) {
      this.cast = null;
      return this.advance(
        this.ensure({
          id: cast.id,
          style: cast.style,
          residentId: cast.residentId,
          guestId: cast.guestId,
          x: 0,
          y: 0,
          dir: cast.dir,
          time: target,
          muted,
          agent: cast.agent,
        }),
        target,
        muted,
      );
    }
    let frame = sampleVisit(cast.simTime, cast.dir, cast.style, cast.residentId, cast.guestId, muted, cast.agent);
    const animCues = ANIM_CUES_BY_STYLE[cast.style];
    while (cast.simTime < target - 1e-5) {
      const prevTime = cast.simTime;
      const stepDt = Math.min(1 / 60, target - cast.simTime);
      cast.simTime += stepDt;
      frame = sampleVisit(cast.simTime, cast.dir, cast.style, cast.residentId, cast.guestId, muted, cast.agent);

      for (const item of animCues) {
        if (prevTime < item.at && cast.simTime >= item.at) {
          (item.actor === 'resident' ? cast.resident : cast.guest).trigger(item.trigger);
        }
      }

      cast.resident.update(stepDt, frame.resident.state, frame.resident.dx - cast.prevRDx);
      cast.guest.update(stepDt, frame.guest.state, frame.guest.dx - cast.prevGDx);
      cast.prevRDx = frame.resident.dx;
      cast.prevGDx = frame.guest.dx;
    }
    return frame;
  }

  draw(ctx: CanvasRenderingContext2D, state: VisitOverlayState) {
    const cast = this.ensure(state);
    const frame = this.advance(cast, state.time, state.muted);
    const s = state.size ?? 1;

    const paintActor = (renderer: PetRenderer, sample: ActorSample) => {
      if (sample.alpha <= 0.01) return;
      ctx.save();
      ctx.globalAlpha *= sample.alpha;
      ctx.translate(state.x + sample.dx * s, state.y);
      ctx.scale(s, s);
      ctx.translate(-PET_X, -GROUND_Y);
      renderer.draw(ctx);
      ctx.restore();
    };

    paintActor(cast.resident, frame.resident);
    paintActor(cast.guest, frame.guest);

    if (frame.fish) {
      ctx.save();
      if (frame.fish.mode === 'guestMouth') {
        ctx.globalAlpha *= frame.guest.alpha;
        const m = cast.guest.anchors.mouth;
        const mx = state.x + (frame.guest.dx + m.x - PET_X + state.dir * 7) * s;
        const my = state.y + (m.y - GROUND_Y + 3) * s;
        ctx.translate(mx, my);
        ctx.scale(state.dir, 1);
        drawFishShape(ctx, 0, 0, frame.fish.rot, s * 0.84);
      } else {
        ctx.translate(state.x + frame.fish.dx * s, state.y + frame.fish.dy * s);
        drawFishShape(ctx, 0, 0, frame.fish.rot, s * 0.9);
      }
      ctx.restore();
    }

    if (frame.impact && frame.impact.k > 0.01) {
      drawImpactBurst(ctx, state.x + frame.impact.dx * s, state.y + frame.impact.dy * s, s, frame.impact.k);
    }

    const headAnchor = (renderer: PetRenderer, dx: number): Vec2 => ({
      x: state.x + (dx + renderer.anchors.headTop.x - PET_X) * s,
      y: state.y + (renderer.anchors.headTop.y - GROUND_Y) * s,
    });

    if (frame.angerMark > 0.01) {
      const a = headAnchor(cast.resident, frame.resident.dx);
      const pulse = 1 + 0.08 * Math.sin(state.time * 18);
      drawAngerVein(ctx, a.x + state.dir * 30 * s, a.y + 18 * s, s * pulse, frame.angerMark);
    }

    if (frame.hearts > 0.01) {
      const a = headAnchor(cast.resident, frame.resident.dx);
      drawFloatingHearts(ctx, a.x + state.dir * 42 * s, a.y - 4 * s, s, frame.hearts, state.time);
    }

    if (frame.resident.bubble && frame.resident.alpha > 0.15 && frame.resident.bubble.alpha > 0.02) {
      const a = headAnchor(cast.resident, frame.resident.dx);
      drawComicBubble(
        ctx,
        a.x + frame.resident.bubble.shake * s,
        a.y,
        s,
        frame.resident.bubble.text,
        frame.resident.bubble.tone,
        frame.resident.alpha * frame.resident.bubble.alpha,
      );
    }
    if (frame.guest.bubble && frame.guest.alpha > 0.15 && frame.guest.bubble.alpha > 0.02) {
      const a = headAnchor(cast.guest, frame.guest.dx);
      drawComicBubble(
        ctx,
        a.x,
        a.y,
        s,
        frame.guest.bubble.text,
        frame.guest.bubble.tone,
        frame.guest.alpha * frame.guest.bubble.alpha,
      );
    }
  }
}
