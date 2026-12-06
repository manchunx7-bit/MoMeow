import { drawFishShape } from './fx';
import { clamp, easeInOut, lerp, TAU } from './math';
import { GROUND_Y, PET_X } from './stage';
import type { World } from './world';
import { getPet } from '../pets/registry';
import type { PetRenderer, PetState, PetTrigger, SoundKey, Vec2 } from '../pets/types';
import type { HandoverOverlayState, HandoverStyle } from '../platform/types';

export type { HandoverStyle } from '../platform/types';

export const HANDOVER_CONTACT = 2.08;

export function handoverDuration(style: HandoverStyle): number {
  return style === 'highFive' ? 6.4 : 6.8;
}

export interface HandoverAudioCue {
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

interface FishPropSample {
  mode: 'held' | 'toss' | 'ground' | 'mouth';
  dx: number;
  dy: number;
  rot: number;
  sparkle: number;
}

interface HandoverFrame {
  resident: ActorSample;
  guest: ActorSample;
  impact: number;
  angerMark: number;
  highFive: number;
  hearts: number;
  fish: FishPropSample | null;
}

interface CastDialogue {
  poked: (guest: string) => string;
  claimPoke: (resident: string) => string;
  leavePoke: string;
  bribeOffer: (resident: string) => string;
  bribeHooked: string;
  bribeSmug: string;
  hiFiveGreet: (resident: string) => string;
  hiFiveBye: (guest: string) => string;
}

const CAST_LINES: Record<string, CastDialogue> = {
  sumi: {
    poked: (g) => `${g}！干嘛拍我尾巴！`,
    claimPoke: (r) => `${r}，到点下班咯～`,
    leavePoke: '哼，这班让给你啦！',
    bribeOffer: (r) => `${r}，小鱼干换班？`,
    bribeHooked: '看在小鱼干份上成交！',
    bribeSmug: '嘿嘿，工位归本喵啦～',
    hiFiveGreet: (r) => `${r}辛苦啦，我来接班！`,
    hiFiveBye: (g) => `交给你咯，${g}！`,
  },
  siamese: {
    poked: (g) => `呜哇！${g}吓死宝宝了！`,
    claimPoke: (r) => `${r}快歇着，轮到我啦！`,
    leavePoke: '哼哼，那我先溜去玩啦！',
    bribeOffer: (r) => `${r}你看！香香小鱼干！`,
    bribeHooked: '哇塞！马上交班马上交！',
    bribeSmug: '耶！成功上岗黏人啦～',
    hiFiveGreet: (r) => `${r}贴贴！我来接班咯～`,
    hiFiveBye: (g) => `拜托你啦 ${g} 呀！`,
  },
  orange: {
    poked: (g) => `喂 ${g}！吓得橘子都要掉了！`,
    claimPoke: (r) => `${r}去加餐吧，这班我顶！`,
    leavePoke: '切，正好去吃晚饭～',
    bribeOffer: (r) => `${r}，特大号小鱼干换班！`,
    bribeHooked: '嗷呜！现在就下班开饭！',
    bribeSmug: '用一条鱼搞定，血赚～',
    hiFiveGreet: (r) => `${r}快去吃饭，我来值班！`,
    hiFiveBye: (g) => `谢啦 ${g}，我去加餐咯！`,
  },
  lihua: {
    poked: (g) => `${g}！巡逻尾巴禁止偷袭！`,
    claimPoke: (r) => `${r}收队，下一班我来守！`,
    leavePoke: '行，领地暂时交给你。',
    bribeOffer: (r) => `${r}，巡逻补给小鱼干！`,
    bribeHooked: '补给收到，即刻交接！',
    bribeSmug: '顺利接管，继续放哨。',
    hiFiveGreet: (r) => `${r}辛苦，来交接防务！`,
    hiFiveBye: (g) => `稳住啊 ${g}，我去巡逻！`,
  },
  shorthair: {
    poked: (g) => `${g}，请勿突然拍绅士尾巴！`,
    claimPoke: (r) => `${r}休息一下，换我来吧～`,
    leavePoke: '失陪了，那我先退场咯。',
    bribeOffer: (r) => `${r}，这份小鱼干请收下～`,
    bribeHooked: '哎呀太客气了，马上交班！',
    bribeSmug: '完美交接，接下来交给我。',
    hiFiveGreet: (r) => `${r}早安，现在换我陪着啦！`,
    hiFiveBye: (g) => `请多关照啦，${g}！`,
  },
  calico: {
    poked: (g) => `${g}！吓歪本公主樱花了！`,
    claimPoke: (r) => `${r}下班美容觉去吧～`,
    leavePoke: '哼！本小姐才不跟你争！',
    bribeOffer: (r) => `给 ${r} 殿下进贡小鱼干～`,
    bribeHooked: '勉强收下，准你来接班！',
    bribeSmug: '招财小公主闪亮登场～',
    hiFiveGreet: (r) => `${r}，好运接力棒交给我！`,
    hiFiveBye: (g) => `${g}也要继续闪耀哦！`,
  },
  tuxedo: {
    poked: (g) => `哇呀！${g}你拍平衡杆干嘛！`,
    claimPoke: (r) => `${r}别摸了，换大王整活！`,
    leavePoke: '好嘛好嘛，舞台让给你咯！',
    bribeOffer: (r) => `接招 ${r}！黄金小鱼干！`,
    bribeHooked: '哈哈中计了——鱼我拿走啦！',
    bribeSmug: '耶！整活大王正式上岗！',
    hiFiveGreet: (r) => `${r}！击个掌交接快乐电波！`,
    hiFiveBye: (g) => `冲鸭 ${g}，我去跑酷咯！`,
  },
  ragdoll: {
    poked: (g) => `呜…${g}别拍软尾巴嘛！`,
    claimPoke: (r) => `${r}去睡会儿，泡芙替你～`,
    leavePoke: '那…那我先去打个盹啦…',
    bribeOffer: (r) => `${r}，这是给你留的小鱼干～`,
    bribeHooked: '哇好香呀，谢谢小零食～',
    bribeSmug: '软绵绵换班成功，乖乖坐好～',
    hiFiveGreet: (r) => `${r}辛苦啦，摸摸头换班～`,
    hiFiveBye: (g) => `${g}要好好陪着大家哦～`,
  },
  orangeWhite: {
    poked: (g) => `呀！${g}吓得小金鱼都响了！`,
    claimPoke: (r) => `${r}快歇着，甜甜布丁上线！`,
    leavePoke: '哼，我去晒太阳去啦！',
    bribeOffer: (r) => `请 ${r} 吃香脆小鱼干～`,
    bribeHooked: '太甜啦！立刻开心下班～',
    bribeSmug: '小鱼干立功，布丁接班啦！',
    hiFiveGreet: (r) => `${r}贴贴击掌！我来替你啦～`,
    hiFiveBye: (g) => `${g}加油，我去午睡啦～`,
  },
};

function linesOf(id: string): CastDialogue {
  return CAST_LINES[id] ?? CAST_LINES.sumi;
}

const FOODIE_BOOST: Record<string, number> = {
  orange: 0.9,
  orangeWhite: 0.5,
  sumi: 0.35,
  tuxedo: 0.35,
};

let lastPickedStyle: HandoverStyle | null = null;

/** 按两只猫的性格匹配更有趣的换班剧本，并尽量与上一次错开。 */
export function pickHandoverStyle(
  fromId: string,
  toId: string,
  avoid: HandoverStyle | null = lastPickedStyle,
): HandoverStyle {
  const from = getPet(fromId).personality;
  const to = getPet(toId).personality;
  const weights: Record<HandoverStyle, number> = {
    tailPoke: 0.55 + from.tsundere * 0.95 + to.playfulness * 0.55,
    fishBribe: 0.55 + (FOODIE_BOOST[fromId] ?? 0) + (1 - from.tsundere) * 0.25 + to.playfulness * 0.3,
    highFive: 0.5 + (1 - from.tsundere) * 0.55 + (from.clinginess + to.clinginess) * 0.35,
  };
  if (avoid) weights[avoid] *= 0.22;
  const entries = (Object.entries(weights) as [HandoverStyle, number][]);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = Math.random() * total;
  for (const [style, w] of entries) {
    roll -= w;
    if (roll <= 0) return style;
  }
  return 'tailPoke';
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
  return clamp((t - start) / 0.14, 0, 1) * clamp((end - t) / 0.18, 0, 1);
}

/**
 * 解析积分解算行走位移与瞬时速度：起止采用余弦加减速，中段匀速巡航，
 * 保证 moveSpeed === d(dx)/dt，彻底消除滑步并让停步前自然收脚。
 */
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

/** 采样某个时间点两只猫的状态、道具、特效和角色台词。 */
export function sampleHandover(
  tRaw: number,
  dir: 1 | -1,
  style: HandoverStyle,
  fromId: string,
  toId: string,
  muted: boolean,
): HandoverFrame {
  if (style === 'fishBribe') return sampleFishBribe(tRaw, dir, fromId, toId, muted);
  if (style === 'highFive') return sampleHighFive(tRaw, dir, fromId, toId, muted);
  return sampleTailPoke(tRaw, dir, fromId, toId, muted);
}

/** 剧本一：拍尾抢班（悠闲走近收脚 → 蓄力拍尾巴 → 惊跳炸毛对峙 → 傲娇转身让座） */
function sampleTailPoke(
  tRaw: number,
  dir: 1 | -1,
  fromId: string,
  toId: string,
  muted: boolean,
): HandoverFrame {
  const t = clamp(tRaw, 0, 6.8);
  const fromName = getPet(fromId).name;
  const toName = getPet(toId).name;
  const rLines = linesOf(fromId);
  const gLines = linesOf(toId);

  // —— 在岗猫 ——
  let rDx = 0;
  let rAlpha = 1;
  let rBubble: ActorSample['bubble'] = null;
  const rState = baseState(t, (-dir) as 1 | -1);

  if (t < HANDOVER_CONTACT) {
    rState.activity = 'idle';
    rState.expression = t < 1.35 ? 'neutral' : 'attentive';
    rState.facing = (-dir) as 1 | -1;
    rState.lookAt = { x: PET_X - dir * 55, y: GROUND_Y - 82 };
  } else if (t < 2.46) {
    const u = (t - HANDOVER_CONTACT) / (2.46 - HANDOVER_CONTACT);
    rState.activity = 'startled';
    rState.activityTime = t - HANDOVER_CONTACT;
    rState.expression = 'surprised';
    rState.facing = t < 2.16 ? ((-dir) as 1 | -1) : dir;
    rState.airborne = 6 * Math.sin(Math.PI * clamp(u, 0, 1));
    rState.lookAt = { x: PET_X + dir * 135, y: GROUND_Y - 90 };
  } else if (t < 3.85) {
    rState.activity = 'angry';
    rState.activityTime = t - 2.46;
    rState.expression = 'angry';
    rState.facing = dir;
    rState.lookAt = { x: PET_X + dir * 150, y: GROUND_Y - 88 };
  } else if (t < 4.20) {
    // 先在原地赌气转头背身甩尾，再稳稳踱步退场（避免 180° 瞬移滑步）
    rState.activity = 'sulk';
    rState.activityTime = t - 3.85;
    rState.expression = 'smug';
    rState.facing = (-dir) as 1 | -1;
    rState.lookAt = { x: PET_X - dir * 90, y: GROUND_Y - 78 };
  } else {
    const seg = strollSegment(t, 4.20, 5.95, 0, -dir * 215, 0.24, 0);
    rDx = seg.x;
    rState.activity = 'walk';
    rState.activityTime = t - 4.20;
    rState.expression = t < 4.45 ? 'angry' : 'smug';
    rState.facing = (-dir) as 1 | -1;
    rState.moveSpeed = seg.v;
    rState.lookAt = { x: PET_X - dir * 120, y: GROUND_Y - 80 };
    if (t > 5.15) rAlpha = clamp(1 - (t - 5.15) / 0.75, 0, 1);
  }

  if (t >= 2.18 && t < 3.22) {
    const shake = t < 2.48 ? Math.sin((t - 2.18) * 52) * (1 - (t - 2.18) / 0.30) * 3.0 : 0;
    rBubble = {
      text: muted ? '💢!!' : rLines.poked(toName),
      tone: 'angry',
      shake,
      alpha: bubbleAlpha(t, 2.18, 3.22),
    };
  } else if (t >= 3.95 && t < 5.15) {
    rBubble = {
      text: muted ? '…💢' : rLines.leavePoke,
      tone: 'sulk',
      shake: 0,
      alpha: bubbleAlpha(t, 3.95, 5.15),
    };
  }

  // —— 接班猫 ——
  let gDx = dir * 270;
  let gAlpha = clamp(t / 0.34, 0, 1);
  let gBubble: ActorSample['bubble'] = null;
  const gState = baseState(t, (-dir) as 1 | -1);

  if (t < 1.22) {
    const seg = strollSegment(t, 0, 1.22, dir * 270, dir * 154, 0, 0.38);
    gDx = seg.x;
    gState.activity = 'walk';
    gState.activityTime = t;
    gState.expression = 'smug';
    gState.facing = (-dir) as 1 | -1;
    gState.moveSpeed = seg.v;
    gState.lookAt = { x: PET_X - dir * 95, y: GROUND_Y - 52 };
  } else if (t < 1.90) {
    // 站定后留足 0.68s 让 WalkContacts 把四条腿完全收拢成正面坐姿，再抬爪偷袭
    gDx = dir * 154;
    gState.activity = 'idle';
    gState.activityTime = t - 1.22;
    gState.expression = 'smug';
    gState.facing = (-dir) as 1 | -1;
    gState.lookAt = { x: PET_X - dir * 82, y: GROUND_Y - 40 };
  } else if (t < 2.30) {
    gDx = dir * 154;
    gState.activity = 'idle';
    gState.activityTime = t - 1.22;
    gState.expression = t < HANDOVER_CONTACT ? 'smug' : 'surprised';
    gState.facing = (-dir) as 1 | -1;
    const lift = ramp(t, 1.90, 2.02) * (1 - ramp(t, 2.15, 2.30));
    const reach = t < 2.00
      ? 0
      : t < HANDOVER_CONTACT
        ? ramp(t, 2.00, HANDOVER_CONTACT)
        : 1 - ramp(t, HANDOVER_CONTACT, 2.24);
    gState.handoverSwat = {
      side: (-dir) as 1 | -1,
      lift,
      reach,
      reachX: 72,
      liftY: -28,
      reachY: -30,
      lean: 10,
      crouch: 0.16 * lift,
      bean: 0.65,
    };
    gState.lookAt = { x: PET_X - dir * 75, y: GROUND_Y - 36 };
  } else if (t < 2.60) {
    const u = ramp(t, 2.24, 2.60);
    gDx = dir * lerp(154, 170, u);
    gState.activity = 'startled';
    gState.activityTime = t - 2.30;
    gState.expression = 'surprised';
    gState.facing = (-dir) as 1 | -1;
    gState.lookAt = { x: PET_X - dir * 140, y: GROUND_Y - 90 };
  } else if (t < 4.42) {
    gDx = dir * 170;
    gState.activity = t < 3.05 ? 'angry' : 'idle';
    gState.activityTime = t - 2.60;
    gState.expression = t < 2.95 ? 'angry' : 'smug';
    gState.facing = (-dir) as 1 | -1;
    gState.lookAt = t > 4.05
      ? { x: PET_X - dir * 160, y: GROUND_Y - 82 }
      : { x: PET_X - dir * 140, y: GROUND_Y - 88 };
  } else if (t < 6.02) {
    const seg = strollSegment(t, 4.42, 6.02, dir * 170, 0, 0.22, 0.36);
    gDx = seg.x;
    gState.activity = 'walk';
    gState.activityTime = t - 4.42;
    gState.expression = 'happy';
    gState.facing = (-dir) as 1 | -1;
    gState.moveSpeed = seg.v;
    gState.lookAt = { x: PET_X - dir * 80, y: GROUND_Y - 82 };
  } else {
    gDx = 0;
    gState.activity = 'idle';
    gState.activityTime = t - 6.02;
    gState.expression = 'happy';
    gState.facing = (-dir) as 1 | -1;
    gState.moveSpeed = 0;
    gState.lookAt = t > 6.32 ? { x: PET_X - dir * 20, y: GROUND_Y - 96 } : null;
  }

  if (t >= 3.08 && t < 4.20) {
    gBubble = {
      text: muted ? '🐾!' : gLines.claimPoke(fromName),
      tone: 'playful',
      shake: 0,
      alpha: bubbleAlpha(t, 3.08, 4.20),
    };
  }

  const impact = t >= HANDOVER_CONTACT && t < 2.48
    ? 1 - (t - HANDOVER_CONTACT) / (2.48 - HANDOVER_CONTACT)
    : 0;
  const angerMark = t >= 2.28 && t < 3.70
    ? Math.sin(Math.PI * clamp((t - 2.28) / 0.20, 0, 0.5)) * (t > 3.40 ? clamp(1 - (t - 3.40) / 0.30, 0, 1) : 1)
    : 0;

  return {
    resident: { dx: rDx, alpha: rAlpha, bubble: rBubble, state: rState },
    guest: { dx: gDx, alpha: gAlpha, bubble: gBubble, state: gState },
    impact,
    angerMark,
    highFive: 0,
    hearts: 0,
    fish: null,
  };
}

/** 剧本二：小鱼干贿赂（收脚捧出小鱼干 → 高抛划过头顶 → 开心小跳叼鱼下班 → 新猫得意上岗） */
function sampleFishBribe(
  tRaw: number,
  dir: 1 | -1,
  fromId: string,
  toId: string,
  muted: boolean,
): HandoverFrame {
  const t = clamp(tRaw, 0, 6.8);
  const fromName = getPet(fromId).name;
  const rLines = linesOf(fromId);
  const gLines = linesOf(toId);

  // —— 在岗猫 ——
  let rDx = 0;
  let rAlpha = 1;
  let rBubble: ActorSample['bubble'] = null;
  const rState = baseState(t, dir);

  if (t < 2.74) {
    rState.activity = 'idle';
    rState.expression = t < 1.95 ? 'attentive' : 'curious';
    rState.facing = t < 2.45 ? dir : (-dir) as 1 | -1;
    if (t >= 2.16) {
      const fu = (t - 2.16) / (2.74 - 2.16);
      const fx = dir * lerp(128, -106, easeInOut(fu));
      const fy = lerp(-26, -6, fu) - 116 * Math.sin(Math.PI * fu);
      rState.lookAt = { x: PET_X + fx, y: GROUND_Y + fy };
    } else {
      rState.lookAt = { x: PET_X + dir * 145, y: GROUND_Y - 76 };
    }
  } else if (t < 3.30) {
    rState.activity = 'idle';
    rState.expression = 'love';
    rState.facing = (-dir) as 1 | -1;
    rState.lookAt = { x: PET_X - dir * 106, y: GROUND_Y - 8 };
  } else if (t < 3.98) {
    const seg = strollSegment(t, 3.30, 3.98, 0, -dir * 82, 0.24, 0.30);
    rDx = seg.x;
    rState.activity = 'walk';
    rState.activityTime = t - 3.30;
    rState.expression = 'love';
    rState.facing = (-dir) as 1 | -1;
    rState.moveSpeed = seg.v;
    rState.lookAt = { x: PET_X - dir * (106 + rDx * 0.4), y: GROUND_Y - 10 };
  } else if (t < 4.18) {
    // 停步收脚并盯住脚前小鱼干，再低头一口叼起
    rDx = -dir * 82;
    rState.activity = 'idle';
    rState.activityTime = t - 3.98;
    rState.expression = 'love';
    rState.facing = (-dir) as 1 | -1;
    rState.lookAt = { x: PET_X - dir * 24, y: GROUND_Y - 8 };
  } else if (t < 4.44) {
    rDx = -dir * 82;
    rState.activity = 'eat';
    rState.activityTime = t - 4.18;
    rState.expression = 'love';
    rState.facing = (-dir) as 1 | -1;
    rState.lookAt = { x: PET_X - dir * 24, y: GROUND_Y - 8 };
  } else {
    const seg = strollSegment(t, 4.44, 5.92, -dir * 82, -dir * 260, 0.22, 0);
    rDx = seg.x;
    rState.activity = 'walk';
    rState.activityTime = t - 4.44;
    rState.expression = 'happy';
    rState.facing = (-dir) as 1 | -1;
    rState.moveSpeed = seg.v;
    rState.lookAt = { x: PET_X - dir * 120, y: GROUND_Y - 76 };
    if (t > 5.14) rAlpha = clamp(1 - (t - 5.14) / 0.72, 0, 1);
  }

  if (t >= 2.86 && t < 4.12) {
    rBubble = {
      text: muted ? '🐟♥!' : rLines.bribeHooked,
      tone: 'sweet',
      shake: 0,
      alpha: bubbleAlpha(t, 2.86, 4.12),
    };
  }

  // —— 接班猫 ——
  let gDx = dir * 270;
  let gAlpha = clamp(t / 0.34, 0, 1);
  let gBubble: ActorSample['bubble'] = null;
  const gState = baseState(t, (-dir) as 1 | -1);

  if (t < 1.22) {
    const seg = strollSegment(t, 0, 1.22, dir * 270, dir * 160, 0, 0.38);
    gDx = seg.x;
    gState.activity = 'walk';
    gState.activityTime = t;
    gState.expression = 'smug';
    gState.facing = (-dir) as 1 | -1;
    gState.moveSpeed = seg.v;
    gState.lookAt = { x: PET_X - dir * 115, y: GROUND_Y - 76 };
  } else if (t < 1.90) {
    // 站定留足 0.68s 收脚，避免抬爪时后脚仍留在侧身态
    gDx = dir * 160;
    gState.activity = 'idle';
    gState.activityTime = t - 1.22;
    gState.expression = 'smug';
    gState.facing = (-dir) as 1 | -1;
    gState.lookAt = { x: PET_X - dir * 115, y: GROUND_Y - 76 };
  } else if (t < 2.54) {
    // 抬爪把小鱼干稳稳捧出 → 高抛甩过头顶 → 自然收回
    gDx = dir * 160;
    gState.activity = 'idle';
    gState.activityTime = t - 1.22;
    gState.expression = 'smug';
    gState.facing = (-dir) as 1 | -1;
    const lift = ramp(t, 1.90, 2.12) * (1 - ramp(t, 2.34, 2.54));
    const reach = t < 2.12
      ? 0
      : t < 2.30
        ? ramp(t, 2.12, 2.30)
        : 1 - ramp(t, 2.30, 2.52);
    gState.handoverSwat = {
      side: (-dir) as 1 | -1,
      lift,
      reach,
      reachX: 52,
      liftY: -26,
      reachY: -54,
      lean: 7,
      bean: 0.55,
    };
    gState.lookAt = t < 2.16
      ? { x: PET_X - dir * 100, y: GROUND_Y - 72 }
      : { x: PET_X - dir * lerp(55, 225, clamp((t - 2.16) / 0.58, 0, 1)), y: GROUND_Y - 125 };
  } else if (t < 4.46) {
    gDx = dir * 160;
    gState.activity = 'idle';
    gState.activityTime = t - 2.54;
    gState.expression = t > 3.30 ? 'happy' : 'smug';
    gState.facing = (-dir) as 1 | -1;
    gState.lookAt = { x: PET_X - dir * (160 - rDx), y: GROUND_Y - 62 };
  } else if (t < 6.02) {
    const seg = strollSegment(t, 4.46, 6.02, dir * 160, 0, 0.24, 0.36);
    gDx = seg.x;
    gState.activity = 'walk';
    gState.activityTime = t - 4.46;
    gState.expression = 'happy';
    gState.facing = (-dir) as 1 | -1;
    gState.moveSpeed = seg.v;
    gState.lookAt = { x: PET_X - dir * 75, y: GROUND_Y - 80 };
  } else {
    gDx = 0;
    gState.activity = 'idle';
    gState.activityTime = t - 6.02;
    gState.expression = 'happy';
    gState.facing = (-dir) as 1 | -1;
    gState.moveSpeed = 0;
    gState.lookAt = t > 6.32 ? { x: PET_X - dir * 20, y: GROUND_Y - 96 } : null;
  }

  if (t >= 1.58 && t < 2.72) {
    gBubble = {
      text: muted ? '🐟~' : gLines.bribeOffer(fromName),
      tone: 'playful',
      shake: 0,
      alpha: bubbleAlpha(t, 1.58, 2.72),
    };
  } else if (t >= 4.40 && t < 5.58) {
    gBubble = {
      text: muted ? '✨🐾' : gLines.bribeSmug,
      tone: 'playful',
      shake: 0,
      alpha: bubbleAlpha(t, 4.40, 5.58),
    };
  }

  // —— 小鱼干道具（爪中亮鱼紧贴爪心 → 高抛弧线 → 落地弹跳 → 咬进嘴里） ——
  let fish: FishPropSample | null = null;
  if (t >= 1.90 && t < 2.16) {
    const u = ramp(t, 1.90, 2.16);
    fish = {
      mode: 'held',
      dx: dir * lerp(145, 128, u),
      dy: lerp(-12, -26, u),
      rot: -0.22 * u,
      sparkle: 0,
    };
  } else if (t >= 2.16 && t < 2.74) {
    const u = (t - 2.16) / (2.74 - 2.16);
    fish = {
      mode: 'toss',
      dx: dir * lerp(128, -106, easeInOut(u)),
      dy: lerp(-26, -6, u) - 116 * Math.sin(Math.PI * u),
      rot: -u * TAU * 1.15,
      sparkle: 0,
    };
  } else if (t >= 2.74 && t < 4.24) {
    const bounce = t < 3.00
      ? Math.abs(Math.sin(Math.PI * (t - 2.74) / 0.16)) * 7 * (1 - (t - 2.74) / 0.26)
      : 0;
    fish = {
      mode: 'ground',
      dx: -dir * 106,
      dy: -6 - bounce,
      rot: 0,
      sparkle: t < 3.40 ? clamp(1 - (t - 2.74) / 0.66, 0, 1) : 0,
    };
  } else if (t >= 4.24 && rAlpha > 0.02) {
    fish = { mode: 'mouth', dx: rDx, dy: 0, rot: -0.18, sparkle: 0 };
  }

  const hearts = t >= 2.78 && t < 3.66
    ? Math.sin(Math.PI * clamp((t - 2.78) / 0.88, 0, 1))
    : 0;

  return {
    resident: { dx: rDx, alpha: rAlpha, bubble: rBubble, state: rState },
    guest: { dx: gDx, alpha: gAlpha, bubble: gBubble, state: gState },
    impact: 0,
    angerMark: 0,
    highFive: 0,
    hearts,
    fish,
  };
}

/** 剧本三：双爪击掌交接（从容走近收脚 → 共同抬爪击掌停拍 → 温暖道别让座） */
function sampleHighFive(
  tRaw: number,
  dir: 1 | -1,
  fromId: string,
  toId: string,
  muted: boolean,
): HandoverFrame {
  const t = clamp(tRaw, 0, 6.4);
  const fromName = getPet(fromId).name;
  const toName = getPet(toId).name;
  const rLines = linesOf(fromId);
  const gLines = linesOf(toId);
  const meetAt = 2.34;

  // 击掌曲线：1.92s 柔和抬爪，2.34s 双爪肉垫轻拍，2.54s 小回弹停留，2.92s 收回
  const clapLift = t >= 1.92 && t < 2.92
    ? ramp(t, 1.92, 2.18) * (1 - ramp(t, 2.68, 2.92))
    : 0;
  let clapReach = 0;
  if (t >= 2.18 && t < meetAt) {
    clapReach = ramp(t, 2.18, meetAt);
  } else if (t >= meetAt && t < 2.54) {
    clapReach = lerp(1.0, 0.88, ramp(t, meetAt, 2.54));
  } else if (t >= 2.54 && t < 2.92) {
    clapReach = 0.88 * (1 - ramp(t, 2.54, 2.92));
  }
  const clapBlush = t >= 2.26 && t < 3.05
    ? 0.45 * Math.sin(Math.PI * clamp((t - 2.26) / 0.79, 0, 1))
    : 0;

  const makeClapSwat = (side: 1 | -1) =>
    clapLift > 0 || clapReach > 0
      ? {
          side,
          lift: clapLift,
          reach: clapReach,
          reachX: 69,
          liftY: -42,
          reachY: -50,
          lean: 9,
          bean: 0.85,
        }
      : null;

  // —— 在岗猫 ——
  let rDx = 0;
  let rAlpha = 1;
  let rBubble: ActorSample['bubble'] = null;
  const rState = baseState(t, dir);

  if (t < 3.45) {
    rState.activity = 'idle';
    rState.expression = t < 0.95 ? 'attentive' : 'happy';
    rState.facing = t < 3.15 ? dir : (-dir) as 1 | -1;
    rState.blush = clapBlush;
    rState.handoverSwat = makeClapSwat(dir);
    rState.lookAt = t < 3.15
      ? { x: PET_X + dir * 125, y: GROUND_Y - 76 }
      : { x: PET_X - dir * 100, y: GROUND_Y - 80 };
  } else {
    const seg = strollSegment(t, 3.45, 5.15, 0, -dir * 220, 0.24, 0);
    rDx = seg.x;
    rState.activity = 'walk';
    rState.activityTime = t - 3.45;
    rState.expression = 'happy';
    rState.facing = (-dir) as 1 | -1;
    rState.moveSpeed = seg.v;
    rState.lookAt = { x: PET_X - dir * 120, y: GROUND_Y - 80 };
    if (t > 4.40) rAlpha = clamp(1 - (t - 4.40) / 0.70, 0, 1);
  }

  if (t >= 2.72 && t < 3.92) {
    rBubble = {
      text: muted ? '👋♥' : rLines.hiFiveBye(toName),
      tone: 'sweet',
      shake: 0,
      alpha: bubbleAlpha(t, 2.72, 3.92),
    };
  }

  // —— 接班猫 ——
  let gDx = dir * 266;
  let gAlpha = clamp(t / 0.34, 0, 1);
  let gBubble: ActorSample['bubble'] = null;
  const gState = baseState(t, (-dir) as 1 | -1);

  if (t < 1.22) {
    const seg = strollSegment(t, 0, 1.22, dir * 266, dir * 146, 0, 0.38);
    gDx = seg.x;
    gState.activity = 'walk';
    gState.activityTime = t;
    gState.expression = 'happy';
    gState.facing = (-dir) as 1 | -1;
    gState.moveSpeed = seg.v;
    gState.lookAt = { x: PET_X - dir * 115, y: GROUND_Y - 76 };
  } else if (t < 3.98) {
    gDx = dir * 146;
    gState.activity = 'idle';
    gState.activityTime = t - 1.22;
    gState.expression = 'happy';
    gState.facing = (-dir) as 1 | -1;
    gState.blush = clapBlush;
    gState.handoverSwat = makeClapSwat((-dir) as 1 | -1);
    gState.lookAt = { x: PET_X - dir * (146 - rDx), y: GROUND_Y - 76 };
  } else if (t < 5.56) {
    const seg = strollSegment(t, 3.98, 5.56, dir * 146, 0, 0.24, 0.36);
    gDx = seg.x;
    gState.activity = 'walk';
    gState.activityTime = t - 3.98;
    gState.expression = 'happy';
    gState.facing = (-dir) as 1 | -1;
    gState.moveSpeed = seg.v;
    gState.lookAt = { x: PET_X - dir * 75, y: GROUND_Y - 80 };
  } else {
    gDx = 0;
    gState.activity = 'idle';
    gState.activityTime = t - 5.56;
    gState.expression = 'happy';
    gState.facing = (-dir) as 1 | -1;
    gState.moveSpeed = 0;
    gState.lookAt = t > 5.88 ? { x: PET_X - dir * 20, y: GROUND_Y - 96 } : null;
  }

  if (t >= 1.55 && t < 2.70) {
    gBubble = {
      text: muted ? '🐾✨' : gLines.hiFiveGreet(fromName),
      tone: 'playful',
      shake: 0,
      alpha: bubbleAlpha(t, 1.55, 2.70),
    };
  }

  const highFive = t >= meetAt && t < 2.95
    ? 1 - (t - meetAt) / (2.95 - meetAt)
    : 0;

  return {
    resident: { dx: rDx, alpha: rAlpha, bubble: rBubble, state: rState },
    guest: { dx: gDx, alpha: gAlpha, bubble: gBubble, state: gState },
    impact: 0,
    angerMark: 0,
    highFive,
    hearts: 0,
    fish: null,
  };
}

let nextHandoverId = 1;

const CUES_BY_STYLE: Record<HandoverStyle, { at: number; cue: HandoverAudioCue }[]> = {
  tailPoke: [
    { at: 0.22, cue: { actor: 'guest', sound: 'step', intensity: 0.36 } },
    { at: 0.56, cue: { actor: 'guest', sound: 'step', intensity: 0.38 } },
    { at: 0.90, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 1.24, cue: { actor: 'guest', sound: 'step', intensity: 0.28 } },
    { at: HANDOVER_CONTACT, cue: { actor: 'guest', sound: 'swat', intensity: 0.85 } },
    { at: 2.12, cue: { actor: 'resident', sound: 'yowl', intensity: 0.92 } },
    { at: 2.65, cue: { actor: 'resident', sound: 'hiss', intensity: 0.52 } },
    { at: 3.88, cue: { actor: 'resident', sound: 'annoyed', intensity: 0.62 } },
    { at: 4.38, cue: { actor: 'resident', sound: 'step', intensity: 0.34 } },
    { at: 4.74, cue: { actor: 'resident', sound: 'step', intensity: 0.36 } },
    { at: 5.10, cue: { actor: 'resident', sound: 'step', intensity: 0.32 } },
    { at: 4.62, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 5.02, cue: { actor: 'guest', sound: 'step', intensity: 0.36 } },
    { at: 5.42, cue: { actor: 'guest', sound: 'step', intensity: 0.32 } },
    { at: 6.42, cue: { actor: 'guest', sound: 'greet', intensity: 0.80 } },
  ],
  fishBribe: [
    { at: 0.22, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 0.58, cue: { actor: 'guest', sound: 'step', intensity: 0.36 } },
    { at: 0.94, cue: { actor: 'guest', sound: 'step', intensity: 0.30 } },
    { at: 2.16, cue: { actor: 'guest', sound: 'swat', intensity: 0.44 } },
    { at: 2.74, cue: { actor: 'resident', sound: 'pop', intensity: 0.52 } },
    { at: 2.82, cue: { actor: 'resident', sound: 'happy', intensity: 0.80 } },
    { at: 3.46, cue: { actor: 'resident', sound: 'step', intensity: 0.34 } },
    { at: 3.78, cue: { actor: 'resident', sound: 'step', intensity: 0.32 } },
    { at: 4.24, cue: { actor: 'resident', sound: 'crunch', intensity: 0.58 } },
    { at: 4.60, cue: { actor: 'resident', sound: 'step', intensity: 0.34 } },
    { at: 4.96, cue: { actor: 'resident', sound: 'step', intensity: 0.34 } },
    { at: 4.66, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 5.06, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 5.44, cue: { actor: 'guest', sound: 'step', intensity: 0.30 } },
    { at: 6.42, cue: { actor: 'guest', sound: 'greet', intensity: 0.80 } },
  ],
  highFive: [
    { at: 0.22, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 0.58, cue: { actor: 'guest', sound: 'step', intensity: 0.36 } },
    { at: 0.94, cue: { actor: 'guest', sound: 'step', intensity: 0.30 } },
    { at: 2.34, cue: { actor: 'guest', sound: 'tap', intensity: 0.72 } },
    { at: 2.36, cue: { actor: 'resident', sound: 'sparkle', intensity: 0.62 } },
    { at: 2.75, cue: { actor: 'resident', sound: 'happy', intensity: 0.76 } },
    { at: 3.65, cue: { actor: 'resident', sound: 'step', intensity: 0.34 } },
    { at: 4.02, cue: { actor: 'resident', sound: 'step', intensity: 0.34 } },
    { at: 4.38, cue: { actor: 'resident', sound: 'step', intensity: 0.30 } },
    { at: 4.18, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 4.58, cue: { actor: 'guest', sound: 'step', intensity: 0.34 } },
    { at: 4.98, cue: { actor: 'guest', sound: 'step', intensity: 0.30 } },
    { at: 5.98, cue: { actor: 'guest', sound: 'greet', intensity: 0.80 } },
  ],
};

interface AnimCue {
  at: number;
  actor: 'resident' | 'guest';
  trigger: PetTrigger;
}

const ANIM_CUES_BY_STYLE: Record<HandoverStyle, AnimCue[]> = {
  tailPoke: [
    { at: HANDOVER_CONTACT, actor: 'resident', trigger: 'tailFlick' },
    { at: HANDOVER_CONTACT, actor: 'resident', trigger: 'hop' },
    { at: HANDOVER_CONTACT, actor: 'resident', trigger: 'meow' },
    { at: 2.22, actor: 'guest', trigger: 'hop' },
    { at: 2.44, actor: 'resident', trigger: 'land' },
    { at: 2.56, actor: 'guest', trigger: 'land' },
    { at: 3.18, actor: 'guest', trigger: 'headTilt' },
    { at: 3.88, actor: 'resident', trigger: 'tailFlick' },
    { at: 6.42, actor: 'guest', trigger: 'meow' },
    { at: 6.42, actor: 'guest', trigger: 'nod' },
  ],
  fishBribe: [
    { at: 2.82, actor: 'resident', trigger: 'hop' },
    { at: 3.16, actor: 'resident', trigger: 'land' },
    { at: 4.20, actor: 'resident', trigger: 'nod' },
    { at: 6.42, actor: 'guest', trigger: 'meow' },
    { at: 6.42, actor: 'guest', trigger: 'nod' },
  ],
  highFive: [
    { at: 2.34, actor: 'resident', trigger: 'nod' },
    { at: 2.34, actor: 'guest', trigger: 'nod' },
    { at: 2.85, actor: 'resident', trigger: 'slowBlink' },
    { at: 5.98, actor: 'guest', trigger: 'meow' },
    { at: 5.98, actor: 'guest', trigger: 'headTilt' },
  ],
};

/** 主窗口侧的换班导演：按搭子性格匹配剧本，追踪位置、时间与音效触发点。 */
export class ShiftHandover {
  readonly id = nextHandoverId++;
  readonly style: HandoverStyle;
  readonly dir: 1 | -1;
  readonly wasOnLedge: boolean;
  time = 0;
  private x: number;
  private y: number;

  constructor(
    readonly fromId: string,
    readonly toId: string,
    world: World,
    readonly muted: boolean,
    style?: HandoverStyle,
  ) {
    this.style = style ?? pickHandoverStyle(fromId, toId);
    lastPickedStyle = this.style;
    this.wasOnLedge = world.onLedge;
    this.x = world.petScreenX;
    this.y = world.supportY;
    const area = world.area;
    const leftRoom = this.x - area.x;
    const rightRoom = area.x + area.w - this.x;
    // 优先让接班猫从较宽敞的一侧跑过来；右侧留得够宽时默认从右往左。
    this.dir = rightRoom >= 220 || rightRoom >= leftRoom ? 1 : -1;
  }

  get done(): boolean {
    return this.time >= handoverDuration(this.style);
  }

  step(dt: number, world: World): HandoverAudioCue[] {
    this.x = world.petScreenX;
    this.y = world.supportY;
    const prev = this.time;
    this.time = Math.min(handoverDuration(this.style), this.time + dt);
    const cues: HandoverAudioCue[] = [];
    for (const item of CUES_BY_STYLE[this.style]) {
      if (prev < item.at && this.time >= item.at) cues.push(item.cue);
    }
    return cues;
  }

  get overlay(): HandoverOverlayState {
    return {
      id: this.id,
      style: this.style,
      fromId: this.fromId,
      toId: this.toId,
      x: this.x,
      y: this.y,
      size: 1,
      dir: this.dir,
      time: this.time,
      muted: this.muted,
    };
  }
}

interface ActiveCast {
  id: number;
  style: HandoverStyle;
  fromId: string;
  toId: string;
  dir: 1 | -1;
  resident: PetRenderer;
  guest: PetRenderer;
  simTime: number;
  prevRDx: number;
  prevGDx: number;
}

/** 特效层侧的换班播放器：用两套实时渲染器同步推进并绘制双猫、道具与漫画气泡。 */
export class HandoverPlayer {
  private cast: ActiveCast | null = null;

  clear() {
    this.cast = null;
  }

  private ensure(state: HandoverOverlayState): ActiveCast {
    const cur = this.cast;
    if (
      cur &&
      cur.id === state.id &&
      cur.style === state.style &&
      cur.fromId === state.fromId &&
      cur.toId === state.toId
    ) {
      return cur;
    }
    const resident = getPet(state.fromId).createRenderer();
    const guest = getPet(state.toId).createRenderer();
    const initFrame = sampleHandover(0, state.dir, state.style, state.fromId, state.toId, state.muted);
    const guestStepDx = initFrame.guest.state.moveSpeed / 60;
    // 预热弹簧：在岗猫安稳坐着，接班猫以真实初速度大步走在路上。
    for (let i = 0; i < 45; i++) {
      resident.update(1 / 60, { ...initFrame.resident.state, time: (i - 45) / 60 }, 0);
    }
    for (let i = 0; i < 40; i++) {
      guest.update(1 / 60, { ...initFrame.guest.state, time: (i - 40) / 60 }, guestStepDx);
    }
    const next: ActiveCast = {
      id: state.id,
      style: state.style,
      fromId: state.fromId,
      toId: state.toId,
      dir: state.dir,
      resident,
      guest,
      simTime: 0,
      prevRDx: initFrame.resident.dx,
      prevGDx: initFrame.guest.dx,
    };
    this.cast = next;
    return next;
  }

  private advance(cast: ActiveCast, targetTime: number, muted: boolean): HandoverFrame {
    const target = clamp(targetTime, 0, handoverDuration(cast.style));
    if (target < cast.simTime - 0.05) {
      this.cast = null;
      return this.advance(this.ensure({
        id: cast.id, style: cast.style, fromId: cast.fromId, toId: cast.toId,
        x: 0, y: 0, dir: cast.dir, time: target, muted,
      }), target, muted);
    }
    let frame = sampleHandover(cast.simTime, cast.dir, cast.style, cast.fromId, cast.toId, muted);
    const animCues = ANIM_CUES_BY_STYLE[cast.style];
    while (cast.simTime < target - 1e-5) {
      const prevTime = cast.simTime;
      const stepDt = Math.min(1 / 60, target - cast.simTime);
      cast.simTime += stepDt;
      frame = sampleHandover(cast.simTime, cast.dir, cast.style, cast.fromId, cast.toId, muted);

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

  draw(ctx: CanvasRenderingContext2D, state: HandoverOverlayState) {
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

    // 诱饵小鱼干（接班猫爪中亮鱼 / 飞行弧线 / 落地弹跳 / 叼在在岗猫嘴里）
    if (frame.fish) {
      ctx.save();
      if (frame.fish.mode === 'mouth') {
        ctx.globalAlpha *= frame.resident.alpha;
        const m = cast.resident.anchors.mouth;
        const mx = state.x + (frame.resident.dx + m.x - PET_X - state.dir * 7) * s;
        const my = state.y + (m.y - GROUND_Y + 3) * s;
        ctx.translate(mx, my);
        ctx.scale(state.dir, 1);
        drawFishShape(ctx, 0, 0, frame.fish.rot, s * 0.85);
      } else {
        if (frame.fish.mode === 'held') ctx.globalAlpha *= frame.guest.alpha;
        const fx = state.x + frame.fish.dx * s;
        const fy = state.y + frame.fish.dy * s;
        ctx.save();
        ctx.translate(fx, fy);
        ctx.scale(state.dir, 1);
        drawFishShape(ctx, 0, 0, frame.fish.rot, s * (frame.fish.mode === 'held' ? 0.84 : 0.92));
        ctx.restore();
        if (frame.fish.sparkle > 0.01) drawFishSparkle(ctx, fx, fy - 6 * s, s, frame.fish.sparkle);
      }
      ctx.restore();
    }

    if (frame.impact > 0.01) {
      drawImpactBurst(ctx, state.x + state.dir * 72 * s, state.y - 34 * s, s, frame.impact);
    }

    if (frame.highFive > 0.01) {
      drawHighFiveBurst(ctx, state.x + state.dir * 73 * s, state.y - 48 * s, s, frame.highFive);
    }

    const headAnchor = (renderer: PetRenderer, dx: number): Vec2 => ({
      x: state.x + (dx + renderer.anchors.headTop.x - PET_X) * s,
      y: state.y + (renderer.anchors.headTop.y - GROUND_Y) * s,
    });

    if (frame.angerMark > 0.01) {
      const a = headAnchor(cast.resident, frame.resident.dx);
      const pulse = 1 + 0.08 * Math.sin(state.time * 18);
      drawAngerVein(
        ctx,
        a.x + state.dir * 32 * s,
        a.y + 18 * s,
        s * pulse,
        frame.angerMark,
      );
    }

    if (frame.hearts > 0.01) {
      const a = headAnchor(cast.resident, frame.resident.dx);
      drawFloatingHearts(ctx, a.x, a.y - 6 * s, s, frame.hearts, state.time);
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

export function drawImpactBurst(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, k: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.globalAlpha *= clamp(k, 0, 1);
  ctx.strokeStyle = '#ff8a3d';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  const expand = 1 - k;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    const r0 = 7 + expand * 10;
    const r1 = 17 + expand * 18;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 240, 180, 0.85)';
  ctx.beginPath();
  ctx.arc(0, 0, 6 * k, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawHighFiveBurst(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, k: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.globalAlpha *= clamp(k, 0, 1);
  const expand = 1 - k;
  // 金色星星放射
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU - 0.3;
    const d = 10 + expand * 22;
    const px = Math.cos(a) * d;
    const py = Math.sin(a) * d;
    ctx.fillStyle = i % 2 === 0 ? '#ffcf52' : '#ff85a8';
    ctx.beginPath();
    ctx.arc(px, py, (i % 2 === 0 ? 3.2 : 2.6) * (0.6 + 0.4 * k), 0, TAU);
    ctx.fill();
  }
  // 中心粉红小爱心
  ctx.translate(0, -10 - expand * 14);
  ctx.scale(0.85 + 0.25 * k, 0.85 + 0.25 * k);
  ctx.fillStyle = '#ff6b96';
  ctx.beginPath();
  ctx.moveTo(0, 4);
  ctx.bezierCurveTo(-7, -2, -7, -8, 0, -4);
  ctx.bezierCurveTo(7, -8, 7, -2, 0, 4);
  ctx.fill();
  ctx.restore();
}

function drawFishSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, k: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.globalAlpha *= clamp(k, 0, 1);
  ctx.fillStyle = '#ffe073';
  for (const [dx, dy, r] of [[-16, -6, 3], [16, -8, 2.6], [0, -16, 3.4]] as const) {
    ctx.beginPath();
    ctx.moveTo(dx, dy - r);
    ctx.lineTo(dx + r * 0.35, dy - r * 0.35);
    ctx.lineTo(dx + r, dy);
    ctx.lineTo(dx + r * 0.35, dy + r * 0.35);
    ctx.lineTo(dx, dy + r);
    ctx.lineTo(dx - r * 0.35, dy + r * 0.35);
    ctx.lineTo(dx - r, dy);
    ctx.lineTo(dx - r * 0.35, dy - r * 0.35);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawFloatingHearts(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, alpha: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.globalAlpha *= clamp(alpha, 0, 1);
  for (const [dx, phase, size] of [[-16, 0, 0.8], [16, 0.4, 0.72]] as const) {
    const floatY = -8 - ((t * 2.2 + phase) % 1) * 14;
    ctx.save();
    ctx.translate(dx, floatY);
    ctx.scale(size, size);
    ctx.fillStyle = '#ff6b96';
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.bezierCurveTo(-7, -2, -7, -8, 0, -4);
    ctx.bezierCurveTo(7, -8, 7, -2, 0, 4);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function drawAngerVein(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, alpha: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.globalAlpha *= clamp(alpha, 0, 1);
  ctx.strokeStyle = '#e64545';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    ctx.beginPath();
    ctx.moveTo(sx * 9, sy * 2.5);
    ctx.quadraticCurveTo(sx * 3.5, sy * 3.5, sx * 2.5, sy * 9);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawComicBubble(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  s: number,
  text: string,
  tone: 'angry' | 'playful' | 'sulk' | 'sweet',
  alpha: number,
) {
  ctx.save();
  ctx.globalAlpha *= clamp(alpha, 0, 1);
  const scale = clamp(s, 0.72, 1.15);
  ctx.font = `700 ${Math.round(13 * scale)}px "Microsoft YaHei UI", "PingFang SC", system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const padX = 10 * scale;
  const w = Math.max(46 * scale, ctx.measureText(text).width + padX * 2);
  const h = 26 * scale;
  const r = 10 * scale;
  const viewW = ctx.canvas.width / Math.max(0.1, ctx.getTransform().a);
  const cx = clamp(anchorX, w / 2 + 8, Math.max(w / 2 + 8, viewW - w / 2 - 8));
  const by = Math.max(8, anchorY - 14 * scale - h);
  const x0 = cx - w / 2;
  const y0 = by;

  ctx.shadowColor = 'rgba(28, 20, 24, 0.16)';
  ctx.shadowBlur = 8 * scale;
  ctx.shadowOffsetY = 2 * scale;
  ctx.fillStyle = tone === 'angry' ? '#fff3f0'
    : tone === 'sweet' ? '#fff4f8'
    : tone === 'playful' ? '#fffaf0' : '#f6f4f8';
  ctx.strokeStyle = tone === 'angry' ? '#e5534b'
    : tone === 'sweet' ? '#ea6c99'
    : tone === 'playful' ? '#e09a48' : '#8b8398';
  ctx.lineWidth = 1.6 * scale;

  ctx.beginPath();
  ctx.moveTo(x0 + r, y0);
  ctx.lineTo(x0 + w - r, y0);
  ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  ctx.lineTo(x0 + w, y0 + h - r);
  ctx.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  ctx.lineTo(cx + 5 * scale, y0 + h);
  ctx.lineTo(cx, y0 + h + 6 * scale);
  ctx.lineTo(cx - 5 * scale, y0 + h);
  ctx.lineTo(x0 + r, y0 + h);
  ctx.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  ctx.lineTo(x0, y0 + r);
  ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
  ctx.closePath();
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.stroke();

  ctx.fillStyle = tone === 'angry' ? '#c22e28'
    : tone === 'sweet' ? '#a62e5c'
    : tone === 'playful' ? '#6a4218' : '#4a4358';
  ctx.fillText(text, cx, y0 + h / 2 + 0.5 * scale);
  ctx.restore();
}
