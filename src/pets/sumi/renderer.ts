import { cupStroke } from '../../core/cup';
import { FLOWER_META, type FlowerSpecies } from '../../core/garden';
import { isLook } from '../../core/season';
import { drawSeasonSprig } from './season-sprig';
import { CAST_RELEASE, FISHING_SECONDS, SETTLE_END, TOSS_CONTACT, isTreasurePrize } from '../../core/fishing';
import { drawFishShape, MOUTH_FISH } from '../../core/fx';
import { CHEW_SPEED, GROOM_SPEED } from '../../core/rhythm';
import { clamp, damp, easeInOut, invLerp, lerp, noise1, rand, chance, Spring, Spring2, TAU } from '../../core/math';
import { GROUND_Y, PET_X, STAGE_H, STAGE_W } from '../../core/stage';
import { WalkContacts } from './contacts';
import { SmallGestures } from './gestures';
import { BED_HALF, drawBedLayer, rimAt } from './beds';
import { NestPose, type RimPaw } from './nest';
import { followMotion, trickPose, type TrickPose } from './tricks';
import {
  bubbleAt, drawDough, drawGum, drawHairball, drawMallet, drawMerit, drawMeritGlow, drawNotes, drawSlip, drawSoul, drawSoulThread,
  drawDizzyPupil, drawDizzyStars, drawStar, drawTable, drawTableFx, drawWoodenFish, slipHit, soulTarget, tableAloft,
  drawBreeze, drawChinUp, drawDrips, drawParasol, drawPins, drawRopeFx, pinHit,
} from './trick-props';
import { DRY_SPAN, MAX_REDRAWS, POP_AT, ROPE_SPAN, STUCK_SPAN } from '../../core/tricks';
import { Emotion } from './emotion';
import { actionLeg, drawProfileLeg, drawProfileTail, GAIT_OFFSET, legLoad, legPose, placeWalkSole, strideLeg, runAmount, RUN_STRIDE, STRIDE, SUMI_SCALE as S, walkingCarriage, walkingTail } from './gait';
import type { ProfileLeg } from './gait';
import { blendLeg, gallopCarriage, gallopTail } from './gallop';
import { drawInk, followCoat, inkTone, FOLLOW_SEAT, FOLLOW_SHAPE } from './follow-style';
import { followLeg, followPose, followRun, followStride, followTail } from './follow-gait';
import { leapCarriage, leapLeg, leapTail } from './leap';
import { stretchPawMark, stretchPose } from './stretch';
import { clipEarAccessory, HEAD_RX, HEAD_RY, makeEar, type CatEars } from './ear';
import { crownHeight, makeSkull } from './head';
import {
  BODY_STARS, SIDE_STARS, caramelDrips, drawBandAid, drawBrowGem, drawHairpinStrands, drawHeadStars, drawMarbleSwirl, drawMoonMark,
  drawRiceBib, drawRiceGrain, drawScarfBadge, drawScarfTails, drawSilkBow, drawSparkle, drawTassels, furRuff, heartPath, strokeTwistedCord, type NeckLine,
} from './signature';
import { coversHeadTop, drawStarCharm, drawWardrobe, drawWorkBadge, wearsSoftCap, type WardrobeEye, type WardrobeItem } from './wardrobe';
import { bendTail, mixColor, mixPoint, onProfile, torsoOutline, torsoProfile, turnToward, type Cubic } from './turn';
import { DEFAULT_BUILD, SUMI_COAT } from './coat';
import type { Build, Coat, Ramp } from './coat';
export { STRIDE } from './gait';
import type { Expression, FishingState, HitZone, PetAnchors, PetRenderer, PetState, PetTrigger, TreasureId, Vec2 } from '../types';

/**
 * 直接画在调用方画布上时，先把绘图状态恢复成新画布的默认值（保留变换、裁剪和整体透明度），
 * 结果才和以前画在干净的离屏画布上一致，不受调用方残留的线型、阴影等影响。
 */
function resetPaintState(ctx: CanvasRenderingContext2D) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 10;
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.filter = 'none';
  ctx.imageSmoothingEnabled = true;
}

/**
 * 黑猫「墨丸」渲染器
 * ------------------------------------------------------------
 * 全程序化矢量绘制，没有一张贴图：
 *  · 伪 3D 转头 —— 五官、耳朵分布在"球面"上，转头时近大远小
 *  · 弹簧二次运动 —— 头部滞后、耳朵抖动、铃铛摆动、被拎起时身体摆荡
 *  · 挤压与拉伸 —— 起跳拉长、落地压扁
 *  · 炸毛 —— 受惊时身体轮廓变成毛刺、尾巴膨胀
 *  · 招牌特征 —— 琥珀色大眼睛、红项圈小金铃
 */

/** 逗玩时伸出来的爪子放大多少，肉垫才看得清。 */
const PLAY_PAW = 0.24;

const ovalPath = (x: number, y: number, rx: number, ry: number) => {
  const p = new Path2D();
  p.ellipse(x, y, rx, ry, 0, 0, TAU);
  return p;
};

/** 脚掌椭圆的下沿略低于原点，整体上抬让脚底正好踩在地面线上 */
/** 同一个颜色的全透明版本。画布渐变不预乘透明度，直接渐变到「透明黑」会在浅色毛上拖出一圈灰。 */
const cleared = new Map<string, string>();
function clearOf(color: string): string {
  let out = cleared.get(color);
  if (out === undefined) {
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(color);
    const rgb = hex ? hex.slice(1, 4).map((v) => parseInt(v, 16)) : (color.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3);
    out = `rgba(${rgb.join(',')},0)`;
    cleared.set(color, out);
  }
  return out;
}

const FOOT_LIFT = 4;
const TAIL_POINTS = 11;
const STRIPE_SAMPLES = Array.from({ length: 9 }, (_, i) => {
  const u = i / 8;
  return { u, m: 1 - u, taper: Math.sin(clamp(u * 0.85 + 0.15, 0, 1) * Math.PI * 0.85) };
});
/** 颊毛内侧，刚好是鼠标戳得到的位置。头以这一小块毛为支点轻轻磨蹭。 */
const CHEEK = { x: 45, y: 12 };

const PROFILE = {
  torso: { x: -6, y: -60, rx: 60, ry: 25 },
  head: { x: 51, y: -113 },
  tailRoot: { x: -50, y: -76 },
};

/**
 * 侧身坐下：前腿撑住，躯干绕肩部向后转，臀部落到地上；肩膀同时微微后移、抬起，坐直。
 * 走 → 坐：先侧身坐稳再转成正面；坐 → 走：先侧过身再起立迈步。
 */
const SIT = {
  pivot: { x: 28, y: -62 },
  drop: { x: -11, y: -4 },
  angle: 0.62,
  /** 坐直后颈部竖起，头落在前胸正上方 */
  head: { x: 11, y: 12 },
};
/** 这些动作要立刻转身，不先坐稳（受惊、追逐、扑、被拎……） */
/** 站着转身的动作：经过正面时仍由四条腿站着，不闪成坐姿 */
const STANDING_TURN: ReadonlySet<string> = new Set(['chase', 'prepLeap', 'leap']);
const SIT_URGENT = new Set<PetState['activity']>([
  'chase', 'dragged', 'falling', 'pounce', 'leap', 'startled', 'angry', 'hunt', 'prepLeap', 'peek', 'cardboardBox', 'nuzzle', 'ledgeHang', 'bellyUp',
]);

/** 无描边风格（参考软萌 3D 质感）：轮廓线全透明，部件之间靠明暗和柔和投影区分 */
const OUTLINE = 'rgba(0,0,0,0)';

/** 小毛毯配色：奶油赤陶、鼠尾草绿、豆沙粉、芥末黄 */
const BLANKETS = [
  { light: '#fbf3e4', base: '#f1e2c8', shade: '#dcc6a4', stripe: '#d9826b', cuff: '#f7ecd9', stitch: 'rgba(120,90,60,0.22)', edge: 'rgba(120,90,60,0.45)' },
  { light: '#eef4e6', base: '#d4e3c8', shade: '#b2c8a3', stripe: '#fffaf0', cuff: '#e3eedb', stitch: 'rgba(70,95,60,0.22)', edge: 'rgba(70,95,60,0.45)' },
  { light: '#fde9ea', base: '#f3cdd1', shade: '#dba9b0', stripe: '#fff6ef', cuff: '#f9dfe1', stitch: 'rgba(130,70,80,0.20)', edge: 'rgba(130,70,80,0.45)' },
  { light: '#fff1cf', base: '#f3cf7a', shade: '#d9ad4f', stripe: '#fff7e3', cuff: '#f8dd98', stitch: 'rgba(130,95,30,0.22)', edge: 'rgba(130,95,30,0.45)' },
] as const;

type EyeMode = 'open' | 'happy' | 'sleep' | 'heart';
type MouthMode = 'w' | 'smile' | 'o' | 'hiss' | 'flat';

interface ExprParams {
  eye: EyeMode;
  lid: number; // 上眼睑闭合度 0~1
  slant: number; // +1 生气（内眼角下压），-1 委屈
  eyeScale: number;
  dilation: number; // 瞳孔放大 0~1
  ear: number; // 0 竖起，1 飞机耳
  mouth: MouthMode;
  mouthOpen: number;
  whiskerDroop: number;
}

const EXPR: Record<Expression, ExprParams> = {
  neutral: { eye: 'open', lid: 0.1, slant: 0, eyeScale: 1, dilation: 0.38, ear: 0, mouth: 'w', mouthOpen: 0, whiskerDroop: 0 },
  attentive: { eye: 'open', lid: 0.1, slant: 0, eyeScale: 1.02, dilation: 0.48, ear: -0.06, mouth: 'w', mouthOpen: 0, whiskerDroop: 0 },
  curious: { eye: 'open', lid: 0, slant: 0, eyeScale: 1.06, dilation: 0.7, ear: -0.12, mouth: 'w', mouthOpen: 0, whiskerDroop: -0.12 },
  happy: { eye: 'happy', lid: 0, slant: 0, eyeScale: 1, dilation: 0.5, ear: 0.05, mouth: 'smile', mouthOpen: 0, whiskerDroop: -0.05 },
  blissful: { eye: 'happy', lid: 0, slant: 0, eyeScale: 1, dilation: 0.5, ear: 0.3, mouth: 'smile', mouthOpen: 0, whiskerDroop: 0.08 },
  love: { eye: 'heart', lid: 0, slant: 0, eyeScale: 1.08, dilation: 0.5, ear: 0.05, mouth: 'smile', mouthOpen: 0.25, whiskerDroop: -0.05 },
  sleepy: { eye: 'open', lid: 0.58, slant: 0, eyeScale: 1, dilation: 0.45, ear: 0.22, mouth: 'flat', mouthOpen: 0, whiskerDroop: 0.12 },
  asleep: { eye: 'sleep', lid: 1, slant: 0, eyeScale: 1, dilation: 0.4, ear: 0.3, mouth: 'w', mouthOpen: 0, whiskerDroop: 0.15 },
  surprised: { eye: 'open', lid: 0, slant: 0, eyeScale: 1.15, dilation: 0.08, ear: 0.45, mouth: 'o', mouthOpen: 0.45, whiskerDroop: -0.2 },
  hunt: { eye: 'open', lid: 0.06, slant: 0.15, eyeScale: 1.08, dilation: 1, ear: -0.1, mouth: 'flat', mouthOpen: 0, whiskerDroop: -0.18 },
  angry: { eye: 'open', lid: 0.34, slant: 1, eyeScale: 1, dilation: 0.12, ear: 1, mouth: 'hiss', mouthOpen: 1, whiskerDroop: -0.25 },
  smug: { eye: 'open', lid: 0.52, slant: -0.25, eyeScale: 1, dilation: 0.3, ear: 0.38, mouth: 'flat', mouthOpen: 0, whiskerDroop: 0 },
  sad: { eye: 'open', lid: 0.25, slant: -1, eyeScale: 1.04, dilation: 0.85, ear: 0.6, mouth: 'flat', mouthOpen: 0, whiskerDroop: 0.3 },
};

interface TailStyle {
  base: number;
  curl: number;
  hook: number;
  amp: number;
  freq: number;
}

export class SumiRenderer implements PetRenderer {
  private readonly b: Build;
  private readonly restingSkull: Path2D;
  private followAmt = 0;
  private joy = 0;
  private following = false;
  private slope = 0;
  private prance: ReturnType<typeof followPose> | null = null;
  private pranceWeight = 0;
  /** 跟随时的团子身材：跑、坐、逗玩都用同一套比例、底色和描边。 */
  private chibi = 0;
  private readonly sideTail: Vec2[] = [];
  private readonly originalCoat: Coat;
  private coatWeight = 0;
  constructor(private coat: Coat = SUMI_COAT) {
    this.originalCoat = coat;
    this.b = { ...DEFAULT_BUILD, ...coat.build };
    this.restingSkull = makeSkull(this.b);
    // 墨丸坐姿下半身半宽 37，悬爪离脚底中心 49；更宽的体型（如大橘的梨形身材）按多出的半宽往外让，保持同样的离身间隙。
    const seatHalfW = 37 * this.b.bodyW * (1 + this.b.bodyPear * 0.45);
    this.closePawGap = 49 + Math.max(0, seatHalfW - 37) * S;
  }

  readonly closePawGap: number;

  readonly nuzzle = { reach: 64, minY: GROUND_Y - 118, maxY: GROUND_Y - 62, cheek: { x: PET_X, y: GROUND_Y - 90 } };
  anchors: PetAnchors = {
    headTop: { x: PET_X, y: GROUND_Y - 170 },
    head: { x: PET_X, y: GROUND_Y - 100 },
    mouth: { x: PET_X, y: GROUND_Y - 90 },
  };

  private st!: PetState;
  private t = 0;

  // —— 弹簧 ——
  private turn = new Spring(-0.3, 70, 12);
  private squash = new Spring(1, 340, 11);
  private head = new Spring2(0, -106, 240, 19);
  private tilt = new Spring(0, 110, 10);
  private chin = new Spring(0, 155, 18); // 猫自身的俯仰角，正值为低头
  private earL = new Spring(0, 280, 9);
  private earR = new Spring(0, 280, 9);
  private pupil = new Spring2(0, 0, 580, 36);
  private bell = new Spring(0, 70, 3.2);
  /** 迎风量 0~1：跑动时长巾尾被风拉直 */
  private wind = 0;
  private swing = new Spring(0, 50, 7.6);
  private landing = 0;
  private brakeTime = 0;
  private brakeLoad = 0;
  private brace = 0;
  private pawL = new Spring2(-14, -6, 300, 22);
  private pawR = new Spring2(14, -6, 300, 22);

  // —— 平滑参数 ——
  private lie = 0;
  private crouch = 0;
  private threatLean = 0;
  private cupLean = 0;
  private cupArmSide: -1 | 0 | 1 = 0;
  // —— 钓鱼 ——
  /** 最近一次钓鱼状态。被拖走或摔下窗沿时，用它把鱼竿和鱼线在 0.2 秒内淡出，而不是凭空消失。 */
  private fishing: FishingState | null = null;
  private fishingFade = 0;
  /** 鱼竿与竖直方向的夹角（朝鱼线一侧为正）和弯曲度，都经过阻尼，抛竿、扬竿再快也不会跳帧。 */
  private rodPhi = 0.95;
  private rodBend = 0;
  /** 本帧画出来的竿尖（设备像素）。鱼线从这里出发，和竿子严丝合缝。 */
  private rodTip: DOMPoint | null = null;
  /** 换阶段时鱼线末端和钓获所在的位置，下一段动画从这里接着走。 */
  private fishingPhase: FishingState['phase'] | null = null;
  private lineEnd: Vec2 | null = null;
  private lineFrom: Vec2 | null = null;
  private prizeAt: Vec2 | null = null;
  private prizeFrom: Vec2 | null = null;
  /** 本帧是否在散步（普通散步、走向水杯、走向纸箱），决定脚掌按步幅还是按坐姿落地 */
  private strollGait = false;
  private wrap = 0;
  /** 小毛毯：显示的覆盖高度、淡出、往下滑的距离、配色；snug 为盖好后缩紧的程度；tuckTail 让尾巴从毯子侧边伸出来。 */
  private blanket = 0;
  private blanketAlpha = 0;
  private blanketSlide = 0;
  private blanketColor = 0;
  private snug = 0;
  private tuckTail = 0;
  /** 举腿舔毛：腿举起的程度、哪条腿、被撞见僵住的程度、埋头舔的那一下 */
  private legUp = 0;
  /** 举腿和翻肚皮的进度。动作被打断后从当前位置匀速走回 0，姿势再做缓动。 */
  private legOut = 0;
  private bellyOut = 0;
  private legSide: 1 | -1 = 1;
  private legFreeze = 0;
  private legDip = 0;
  /** 腿上刚被舔过的那一小片湿亮，每舔一下亮一点，慢慢干掉 */
  private legShine = 0;
  private legStroke = false;
  /** 舔的时候腿贴着嘴；僵住时腿留在原处，头转回正面 */
  private legAnchor: Vec2 | null = null;
  private coverEyes = 0;
  private washPaw = 0;
  private washSide: 1 | -1 = 1;
  private washPhase = 0;
  private dangle = 0;
  private spread = 0;
  private puff = 0;
  private lid = 0.1;
  /** 打瞌睡"小鸡啄米"：头和眼皮越沉越快，沉到底猛地一抬、眼皮撑开一条缝，再接着往下沉 */
  private dozeSink = 0;
  private dozeSag = 0;
  private dozeJerk = -1;
  private dozeSinkDur = 3.2;
  private dozeHold = 0;
  private slant = 0;
  private eyeScale = 1;
  private eyeFold = 0;
  private smileCurve = 1;
  private dilation = 0.4;
  private attention = 0;
  private readonly emotion = new Emotion();
  private mouthOpen = 0;
  private whiskerDroop = 0;
  private tail: TailStyle = { base: -0.35, curl: -0.16, hook: 0, amp: 0.18, freq: 1.6 };
  private tailPhase = 0;
  private tailFollow = Array.from({ length: TAIL_POINTS }, () => ({ x: 0, y: 0 }));
  private tailReady = false;
  /** 步态周期相位 0..1 */
  private walkPhase = 0;
  private contacts = new WalkContacts();
  private stretch = stretchPose(-1);
  private stretchTime = -1;
  private stretchWeight = 0;
  private legHandoff: { legs: ProfileLeg[]; side: number; t: number; dur: number } | null = null;
  /** 走路姿态混合度（平滑起步/停步） */
  private walkAmt = 0;
  private strollLoad = 0;
  private glance = 0;
  /** 0 = 正面坐姿，1 = 侧身走路（转身过渡） */
  private profile = 0;
  private bodyYaw = 0; // -1 左侧，0 正面，1 右侧。换向时经过中间姿势。
  /** 侧身时坐下的程度：0 站着，1 臀部着地坐直。正面视图本身就是坐姿。 */
  private sit = 1;
  private sitK = 1;
  private sitCos = Math.cos(SIT.angle);
  private sitSin = -Math.sin(SIT.angle);
  private tailFacing = -1;
  get sitting() { return this.sit; }
  private readonly nest = new NestPose();
  get facingFront() { return this.profile < 0.12; }
  private threatT = 0;
  /** 需要满帧才顺滑的小动作。敲键盘的爪子不算：打字时它几乎不停，平静帧率已经够看清起落。 */
  get gestureInMotion() {
    return (this.eyeFold < 0.98 && (this.blink >= 0 || (this.nextBlink > 0 && this.nextBlink < 0.06))) ||
      this.flick >= 0 || this.gestures.active || this.hop >= 0 || this.stampT >= 0 || this.swatT >= 0 ||
      Math.max(Math.abs(this.earL.velocity), Math.abs(this.earR.velocity)) > 1.5;
  }
  get poseInMotion() {
    // 忽略阻尼曲线末端的微动，猫放稳脚后便可切回静息帧率。
    const moving = (amount: number) => amount > 0.02 && amount < 0.98;
    return moving(this.followAmt) || this.nest.moving || this.landing > 0 || this.brakeTime > 0 || this.contacts.active || moving(this.profile) || moving(this.sit) || moving(this.lie) ||
      moving(this.coverEyes) || moving(this.washPaw) ||
      Math.abs(this.surfLean) > 0.03 || this.surfSlip > 0.03 || this.hangAmt > 0.02 || Math.abs(this.rightRoll) > 0.02 || this.bellyRoll > 0.02 ||
      (this.blanketAlpha > 0 && this.blanketSlide > 0) || (!this.st?.legLick && this.legUp > 0.02) ||
      (!this.trick && (this.sag.drop !== 0 || this.sag.swing !== 0));
  }
  private get bodySide() { return this.bodyYaw < 0 ? -1 : 1; }
  /** 探头程度：-1 躲在左边外、1 躲在右边外 */
  private peekAmt = 0;
  /** 0 走 → 1 跑 */
  private runAmt = 0;
  private gallopWeight = 0;
  private gallopPose = gallopCarriage(0);
  private leapAmt = 0;
  private lastLeap: NonNullable<PetState['leap']> = { stage: 'land', t: 1, rise: 0 };
  private leapPose = leapCarriage(this.lastLeap);
  private skidAmt = 0;
  private slowT = 0;
  /** 追逐中腾空（接鱼 / 扑高处） */
  private airAmt = 0;
  private surfLean = 0;
  private surfSlip = 0;
  private hangAmt = 0;
  /** 窗沿动作：身体垂到窗沿下面多少、绕窗沿上哪一点摆了多少。中途打断时自己收回来。 */
  private sag = { drop: 0, swing: 0, pivot: 0 };
  private hangSide: 1 | -1 = 1;
  private rightRoll = 0;
  private rightHeadLead = 0;
  private rightTwist = 0;
  private bellyRoll = 0;
  private bellySide: 1 | -1 = 1;
  private bellyKick = 0;
  private bellyLick = 0;
  private bellyPeekEye: -1 | 0 | 1 = 0;
  private bellyRub = 0;
  private breath = 0;
  private lastMove = 0;

  // —— 计时器 ——
  private blink = -1;
  private blinkDur = 0.16;
  private nextBlink = 2;
  private hop = -1;
  private meow = -1;
  private blep = -1;
  private gestures = new SmallGestures();
  private trick: TrickPose | null = null;
  private gum: ReturnType<typeof bubbleAt> | null = null;
  private lips: Vec2 = { x: 0, y: 0 };
  private gazeX = 0;
  private gazeY = 0;
  private gazeFacing = -1;
  private flick = -1;
  private tiltT = -1;
  private tiltDir = 1;
  private tapSide = 1;
  private tapL = 0;
  private tapR = 0;
  /** 回车盖章、拍萤火虫 */
  private stampT = -1;
  private stampSide: 1 | -1 = 1;
  private stampStart = { x: 0, y: 0 };
  private swatStart = { x: 0, y: 0 };
  private movingTarget?: Vec2;
  pawContact: PetRenderer['pawContact'] = null;
  private swatT = -1;
  private swatTarget = { x: 0, y: 0 };

  // —— 本帧几何 ——
  private g = {
    bodyH: 74,
    chestShear: 0,
    chestStretch: 1,
    botW: 37,
    topW: 23,
    bodyX: 0,
    headX: 0,
    headY: -106,
    headAngle: 0,
    faceY: 0,
    hopY: 0,
    psi: 0,
    tailPts: Array.from({ length: TAIL_POINTS }, () => ({ x: 0, y: 0 })),
    tailFront: 0,
    groomPaw: 0, // -1/1 = 哪只爪子举到脸前；0 = 无
    beanL: 0,
    beanR: 0,
    footL: { x: -26, y: -5 },
    footR: { x: 26, y: -5 },
    pivotY: -80,
    /** 侧身姿态（未镜像，朝 +x）：四条腿的 根/关节/脚掌，和身体起伏 */
    legs: [] as ProfileLeg[],
    torsoY: 0,
    torsoPitch: 0,
    torsoStretch: 1,
    shoulderRoll: 0,
    shoulderY: 0,
    hipRoll: 0,
  };

  private off?: HTMLCanvasElement;
  private haunchFur?: CanvasRenderingContext2D;
  private stripeEdge?: Float64Array;
  private treasureAlpha = 0;

  trigger(t: PetTrigger, impactSpeed = 850) {
    switch (t) {
      case 'hop':
        this.hop = 0;
        this.squash.impulse(-2.5);
        this.head.y.impulse(260);
        break;
      case 'land': {
        const load = clamp(impactSpeed / 1750, 0, 1);
        if (this.leapAmt > 0.1 && this.lastLeap.stage === 'air') {
          // 前腿屈曲已经吸收了落地冲击，头和耳朵稍后跟下来。
          this.head.y.impulse(48);
        } else {
          // 脚先触地，身体在随后几帧继续下沉。轻放和高处跌落共用同一条弹簧曲线。
          this.landing = 0.38;
          this.squash.velocity = -1.1 - 4.6 * load;
          this.head.y.impulse(28 + 95 * load);
        }
        // 轻放时耳尖只略微下垂，重落时铃铛才大幅摆动。
        const droop = 1.5 + 6 * load;
        this.earL.impulse(droop * (1 - this.bodyYaw * 0.2));
        this.earR.impulse(droop * (1 + this.bodyYaw * 0.2));
        this.bell.impulse(1.4 + 6.6 * load);
        break;
      }
      case 'tap':
        this.tapSide *= -1;
        if (this.tapSide > 0) this.tapR = 1;
        else this.tapL = 1;
        this.bell.impulse(rand(-2, 2));
        if (chance(0.15)) this.flick = 0;
        break;
      case 'slowBlink':
        // 碰巧已经开始眨眼时，从当前开合程度放慢。
        this.blink = this.blink < 0 ? 0 : (this.blink / this.blinkDur) * 0.75;
        this.blinkDur = 0.75;
        this.nextBlink = rand(3, 6);
        break;
      case 'earTwitch': {
        const impulse = !this.st || this.st.workGaze !== null ? rand(5, 8) : rand(14, 22);
        (chance(0.5) ? this.earL : this.earR).impulse(impulse * (chance(0.5) ? 1 : -1));
        break;
      }
      case 'tailFlick':
        this.flick = 0;
        break;
      case 'blep':
        this.blep = 0;
        break;
      case 'meow':
        this.meow = 0;
        break;
      case 'headTilt':
        this.tiltT = 0;
        this.tiltDir = chance(0.5) ? 1 : -1;
        break;
      case 'nod':
        // 跟着打字节奏点一下头
        this.head.y.impulse(70);
        break;
      case 'stamp':
        this.stampT = 0;
        break;
      case 'resettle':
      case 'dream':
      case 'listen':
      case 'shake':
        this.gestures.start(t);
        break;
    }
  }

  swat(x: number, y: number, movingTarget?: Vec2) {
    this.movingTarget = movingTarget;
    this.swatStart = this.restPad(true, x >= PET_X);
    // 画布坐标 → 猫的局部坐标
    this.swatTarget = { x: (x - PET_X) / S, y: (y - GROUND_Y) / S + FOOT_LIFT };
    this.swatT = 0;
  }

  // ═════════════════════════════ 更新 ═════════════════════════════

  update(dt: number, s: PetState, groundDx = s.moveSpeed * dt) {
    this.st = s;
    this.followAmt = clamp(this.followAmt + (s.follow ? dt : -dt) / 0.26, 0, 1);
    const vertical = (s.follow?.vertical ?? 0) * invLerp(20, 220, Math.abs(s.moveSpeed));
    this.slope = damp(this.slope, vertical, 13, dt);
    const running = !!s.follow && s.activity === 'chase';
    if (running !== this.following) {
      // 起跑弹出去，刹停时身子往下一墩，头和耳朵再跟着晃一下。
      this.squash.impulse(running ? 1.5 : -1.7);
      if (!running && s.follow) this.head.y.impulse(70);
      this.following = running;
    }
    if (vertical === 0 && Math.abs(this.slope) < 0.001) this.slope = 0;
    this.t += dt;
    const t = this.t;
    const a = s.activity;
    const at = s.activityTime;
    const ex = EXPR[s.expression];
    const play = a === 'idle' ? s.follow?.play : undefined;
    const trick = this.trick = play ? trickPose(followMotion(play), play.side, this.b.pawScale)
      : a !== 'trick' ? null : s.deskGesture
      ? trickPose({ id: 'desk', gesture: s.deskGesture, time: at }, s.facing, this.b.pawScale)
      : s.trick && s.trick.time > 0 ? trickPose(s.trick, s.facing, this.b.pawScale) : null;
    this.pawContact = null;
    this.landing = Math.max(0, this.landing - dt);
    // 离开猫窝时轻轻一蹦跨出来；被拎走、掉下去这些有自己的动作。
    const nest = this.nest;
    if (nest.update(dt, s, this.breath) && !s.airborne && a !== 'dragged' && a !== 'falling' && a !== 'leap') this.hop = 0;
    const approaching = 1 - easeInOut(invLerp(0.025, 0.18, s.touchdownIn ?? Infinity));
    this.brace = damp(this.brace, this.landing > 0.21 ? 1 : approaching, 30, dt);
    const yawn = a === 'yawn' ? Math.sin(Math.PI * clamp(at / 1.8, 0, 1)) ** 2 : nest.yawn;
    const chew = a === 'eat' ? Math.cos(2 * at * CHEW_SPEED + 1.25) : 0;
    // 从走路直接过来时，转正坐好才开始抬爪。
    if (a !== 'threatClose') this.threatT = 0;
    else if (this.threatT > 0 || this.facingFront) this.threatT += dt;
    this.threatLean = damp(this.threatLean, a === 'threatClose' ? 1 : 0, a === 'threatClose' ? 7 : 19, dt);
    const activeStretchTime = s.walkStretch !== undefined
      ? s.walkStretch
      : a === 'stretch'
        ? at - 0.42
        : undefined;
    if (activeStretchTime !== undefined) {
      this.stretchTime = activeStretchTime;
      this.stretchWeight = 1;
      this.stretch = stretchPose(this.stretchTime);
    } else if (this.stretchWeight > 0) {
      // A stroke, a vanishing ledge or the laser can take over at any point in the bow.
      this.stretchWeight = Math.max(0, this.stretchWeight - dt / 0.32);
      const w = this.stretchWeight;
      this.stretch = stretchPose(this.stretchTime, w * w * (3 - 2 * w));
    }
    const stretch = this.stretch;
    const headPet = s.headPet;
    const comfort = headPet?.settle ?? 0;
    const mood = this.emotion;
    mood.update(dt, s);
    const gesture = this.gestures;
    gesture.update(dt, s, this.sit, this.profile, this.eyeFold);
    const cupPrank = s.ledgePrank;
    this.surfLean = damp(this.surfLean, s.ledgeSurf?.lean ?? 0, 14, dt);
    this.surfSlip = damp(this.surfSlip, s.ledgeSurf?.slip ?? 0, 16, dt);
    const surfing = Math.max(Math.abs(this.surfLean), this.surfSlip);
    const lh = a === 'ledgeHang' ? s.ledgeHang : null;
    if (lh) this.hangSide = lh.side;
    const hangDrop = lh ? 1 - easeInOut(lh.climb) : 0;
    this.hangAmt = damp(this.hangAmt, hangDrop, lh ? 18 : 14, dt);
    const sag = this.sag;
    if (trick) {
      sag.drop = trick.drop;
      sag.swing = trick.swing;
      sag.pivot = trick.pivot;
    } else if (sag.drop || sag.swing) {
      sag.drop = Math.abs(sag.drop) < 0.2 ? 0 : damp(sag.drop, 0, 15, dt);
      sag.swing = Math.abs(sag.swing) < 0.002 ? 0 : damp(sag.swing, 0, 15, dt);
    }
    const ar = a === 'falling' ? s.airRighting : null;
    let rollT = 0;
    let headLeadT = 0;
    let twistT = 0;
    if (ar) {
      const p = ar.progress;
      const dir = ar.dir;
      if (p < 0.30) {
        const u = easeInOut(p / 0.30);
        rollT = dir * Math.PI * 0.96 * u;
      } else if (p < 0.78) {
        const uHead = easeInOut(clamp((p - 0.30) / 0.28, 0, 1));
        const uBody = easeInOut(clamp((p - 0.36) / 0.42, 0, 1));
        rollT = dir * Math.PI * 0.96 * (1 - uBody);
        headLeadT = -rollT * uHead * 0.88;
        twistT = Math.sin(Math.PI * uBody);
      }
    }
    const rightRate = ar ? 22 : 16;
    this.rightRoll = damp(this.rightRoll, rollT, rightRate, dt);
    this.rightHeadLead = damp(this.rightHeadLead, headLeadT, rightRate, dt);
    this.rightTwist = damp(this.rightTwist, twistT, rightRate, dt);
    const bt = a === 'bellyUp' ? s.bellyTrap : null;
    if (bt) {
      this.bellySide = bt.side;
      this.bellyPeekEye = bt.peekEye;
    } else {
      this.bellyPeekEye = 0;
    }
    // 被打断时也从静止慢慢翻回来，不在第一帧猛地弹正。
    this.bellyOut = bt ? bt.roll : Math.max(0, this.bellyOut - dt / 0.34);
    this.bellyRoll = damp(this.bellyRoll, easeInOut(this.bellyOut), bt ? 14 : 26, dt);
    this.bellyKick = damp(this.bellyKick, bt?.phase === 'kick' ? 1 : 0, 22, dt);
    this.bellyLick = damp(this.bellyLick, bt?.phase === 'lick' ? 1 : 0, 16, dt);
    this.bellyRub = damp(this.bellyRub, bt?.rub ?? 0, 14, dt);
    this.updateFishing(dt, s);
    const fishing = s.fishing;
    const cupStaring = a === 'cupPush' && cupPrank != null &&
      (cupPrank.phase === 'stare' || cupPrank.phase === 'push1' || cupPrank.phase === 'pause' ||
        cupPrank.phase === 'push2' || cupPrank.phase === 'push3');
    const cupPushing = a === 'cupPush' && cupPrank != null &&
      (cupPrank.phase === 'push1' || cupPrank.phase === 'push2' || cupPrank.phase === 'push3') && !!cupPrank.tip;
    const showTreasure = !!(
      s.displayTreasure &&
      !nest.visible &&
      !s.fishing &&
      s.airborne <= 0.5 &&
      Math.abs(s.moveSpeed) < 5 &&
      (a === 'idle' || a === 'loaf' || a === 'sleep' || a === 'groom')
    );
    this.treasureAlpha = damp(this.treasureAlpha, showTreasure ? 1 : 0, 9, dt);
    const cupStrokeReach = cupPushing
      ? cupStroke(cupPrank.progress, cupPrank.phase === 'push3')
      : null;
    const swat = s.handoverSwat;
    const leanTarget = swat
      ? Math.max(swat.lift, swat.reach)
      : cupPushing && cupStrokeReach ? Math.max(cupStrokeReach.lift, cupStrokeReach.reach) : 0;
    this.cupLean = damp(this.cupLean, leanTarget, cupPushing || swat ? 12 : 18, dt);
    if (swat) this.cupArmSide = swat.side;
    else if (cupPushing) this.cupArmSide = cupPrank.paw;
    else if (this.cupLean <= 0.01) this.cupArmSide = 0;

    // —— 全身姿态 ——
    const lieReady = clamp(1 - (this.profile - 0.12) / 0.42, 0, 1);
    const lying = nest.holding ? nest.curl : (a === 'sleep' || a === 'loaf') ? lieReady : 0;
    this.lie = damp(this.lie, lying, 4.5, dt);
    const chaseIdle = a === 'chase' && Math.abs(s.moveSpeed) < 25 && !s.spin && s.airborne < 1;
    const cupCrouch = a === 'cupPush' && cupPrank?.phase === 'peek' ? 0.72 * cupPrank.peek
      : a === 'cupPush' && cupPrank?.phase === 'push3' ? 0.24
      : a === 'cupPush' && cupPrank?.phase !== 'walk' ? 0.14 : 0;
    const sniff = s.boxSniff ?? 0;
    // 钓鱼：蹲低一点、微前倾地坐着；咬钩和凑近闻虫子时更低。
    const fishCrouch = !fishing ? 0
      : fishing.phase === 'walk' || fishing.phase === 'getup' ? 0
      : fishing.phase === 'windup' ? 0.04
      : fishing.phase === 'cast' ? 0.12
      : fishing.phase === 'wait' ? 0.08 + fishing.dip * 0.28
      : fishing.phase === 'bite' ? 0.26
      : fishing.phase === 'yank' ? 0
      : fishing.phase === 'fly' ? 0.04
      : fishing.phase === 'inspect' ? 0.28
      : fishing.phase === 'toss' ? 0.18
      : fishing.phase === 'stare' ? 0.08
      : 0.06;
    const swatCrouch = swat ? (swat.crouch ?? 0) : 0;
    const stretchCrouch = a === 'stretch'
      ? clamp(this.stretch.bow * 0.20 + this.stretch.gather * 0.12, 0, 0.24)
      : 0;
    const frontCrouch = clamp(1 - (this.profile - 0.14) / 0.44, 0, 1);
    const frontalCrouchT =
      a === 'hunt' || a === 'prepLeap' ? 1 : a === 'threatClose' ? 0.34 : a === 'peek' ? 0.75 : chaseIdle ? 0.45 : a === 'eat' ? 0.35 : a === 'angry' ? 0.3 : Math.max(cupCrouch, sniff * 0.86, fishCrouch, swatCrouch, surfing * 0.45);
    const crouchT = Math.max(frontalCrouchT * frontCrouch, stretchCrouch);
    this.crouch = damp(this.crouch, crouchT, a === 'hunt' ? 4 : a === 'prepLeap' ? 9 : a === 'threatClose' ? 8 : 7, dt);
    // 站在窗口顶上时尾巴垂下去，不卷到身前；转身坐定后再顺势绕过来
    this.wrap = damp(this.wrap, (a === 'sleep' || a === 'loaf') && !s.ledge && !nest.holding ? lieReady : 0, 3, dt);
    this.updateBlanket(dt, s);
    const ll = a === 'legLick' ? s.legLick : null;
    if (ll) this.legSide = ll.side;
    this.legOut = ll ? ll.lift : Math.max(0, this.legOut - dt / 0.36);
    this.legUp = damp(this.legUp, easeInOut(this.legOut), ll ? 14 : 26, dt);
    this.legFreeze = damp(this.legFreeze, ll?.freeze ?? 0, 12, dt);
    this.legDip = damp(this.legDip, ll && ll.freeze < 0.3 && ll.lift >= 1 ? Math.max(0, -Math.sin(ll.lickTime * GROOM_SPEED)) ** 2 : 0, 18, dt);
    // 舌头碰到腿的那一拍，舔痕亮一下
    const stroke = this.legDip > 0.6;
    if (stroke && !this.legStroke) this.legShine = Math.min(1, this.legShine + 0.45);
    this.legStroke = stroke;
    this.legShine = Math.max(0, this.legShine - dt * 0.35);
    this.dangle = damp(this.dangle, a === 'dragged' ? 1 : 0, 9, dt);
    const boxLeaping = a === 'cardboardBox' && s.airborne > 4;
    this.spread = damp(this.spread, a === 'falling' || a === 'pounce' || (a === 'leap' && !s.leap) || boxLeaping ? 1 : 0, 10, dt);
    this.peekAmt = damp(this.peekAmt, s.peek, 6, dt);
    this.puff = damp(this.puff, a === 'startled' ? 1 : a === 'angry' ? 0.65 : 0, a === 'startled' || a === 'angry' ? 14 : 1.5, dt);

    // —— 表情参数 ——
    // 打瞌睡：眼皮越来越沉
    if (s.doze > 0.35) {
      if (this.dozeJerk < 0) {
        this.dozeSink = Math.min(1, this.dozeSink + dt / this.dozeSinkDur);
        // 沉到底先真睡过去一小会儿，再一激灵醒过来
        if (this.dozeSink >= 1 && (this.dozeHold += dt) > 0.6) {
          this.dozeJerk = 0;
          this.dozeHold = -rand(0, 1);
          if (chance(0.6)) this.trigger('earTwitch');
        }
      } else {
        this.dozeJerk += dt;
        this.dozeSink = damp(this.dozeSink, 0.08, 10, dt);
        if (this.dozeJerk > 0.45) {
          this.dozeJerk = -1;
          this.dozeSinkDur = rand(2.4, 4.4);
        }
      }
    } else {
      this.dozeSink = damp(this.dozeSink, 0, 3, dt);
      this.dozeJerk = -1;
    }
    this.dozeSag = this.dozeSink ** 2.2; // 越到后面越撑不住，下沉越快
    const calmExpr = s.expression === 'neutral' || s.expression === 'attentive';
    const softStroll = (this.b.glossyEyes || this.b.eyeSparkle === 'soft') && this.b.lidBias < 0.12 && this.b.eyeStyle !== 'almond';
    const strollingLid = a === 'walk' && s.expression === 'neutral' ? (softStroll ? 0.24 : 0.42) : 0;
    const lid = ex.lid - mood.glance * 0.44 + mood.recover * 0.29 + mood.hiss * 0.14;
    this.lid = damp(this.lid, Math.max(lid, calmExpr && this.b.lidBias > 0 ? 0.10 + this.b.lidBias : 0, strollingLid, s.doze * Math.min(1, 0.80 + 0.24 * this.dozeSag)), 12, dt);
    const folded = ex.eye === 'happy' || ex.eye === 'sleep';
    // 先让瞳孔抬起来看手，再把圆眼收成两道弧。松手时沿同一条曲线睁眼。
    const rawClose = headPet ? clamp((comfort - 0.40) / 0.47, 0, 1) : Number(folded);
    const close = headPet ? rawClose * rawClose * (3 - 2 * rawClose) : rawClose;
    // 逗玩的笑眼要么睁圆要么弯起来，半闭着会显得不高兴。
    this.eyeFold = turnToward(this.eyeFold, Math.max(close, gesture.afterglow, yawn, stretch.squint, easeInOut(this.coverEyes), trick?.fold ?? 0), dt, 7);
    if (trick?.id === 'follow' && trick.fold > 0) {
      this.eyeFold = Math.max(this.eyeFold, trick.fold);
      this.smileCurve = 1;
    }
    if (trick?.id === 'follow' && !close) this.eyeFold = Math.max(trick.fold, this.eyeFold - 14 * dt);
    if (folded || headPet || stretch.squint > 0) this.smileCurve = damp(this.smileCurve, ex.eye === 'sleep' && !headPet ? 0 : 1, 15, dt);
    this.slant = damp(this.slant, ex.slant !== 0 ? ex.slant : calmExpr ? this.b.slantBias * (a === 'walk' ? 0.5 : 1) : 0, 10, dt);
    this.eyeScale = damp(this.eyeScale, ex.eyeScale + mood.listen * 0.055 - mood.recover * 0.13, 12, dt);
    this.whiskerDroop = damp(this.whiskerDroop, ex.whiskerDroop - comfort * 0.33, 6, dt);
    let mouthT = Math.max(ex.mouthOpen, stretch.yawn, trick?.id === 'follow' ? 0 : trick?.mouth ?? 0);
    if (this.meow >= 0) mouthT = Math.max(mouthT, Math.sin(Math.PI * clamp(this.meow / 0.5, 0, 1)) * 0.75);
    if (a === 'chase' && s.airborne > 2) mouthT = Math.max(mouthT, 0.6); // 张嘴接鱼
    if (fishing?.phase === 'fly' && fishing.prize === 'fish') {
      mouthT = Math.max(mouthT, easeInOut(clamp((fishing.progress - 0.3) / 0.45, 0, 1)) * 0.78);
    }
    if (fishing?.phase === 'getup' && fishing.prize === 'fish') {
      mouthT = Math.max(mouthT, 0.22);
    }
    if (bt?.phase === 'lick') {
      mouthT = Math.max(mouthT, Math.max(0, Math.sin(bt.kickT * 9)) * 0.45);
    }
    if (a === 'yawn') mouthT = Math.sin(Math.PI * clamp(at / 1.8, 0, 1)) * 1.1;
    if (nest.yawn > 0) mouthT = nest.yawn * 1.1;
    if (a === 'stretch') {
      // 先让身体进入弓背阶段，再让嘴巴跟着哈欠峰值打开，收尾时一起合上。
      mouthT = this.stretch.yawn * 0.78;
    }
    if (a === 'eat') mouthT = Math.abs(Math.sin(at * CHEW_SPEED)) * 0.5;
    if (a === 'angry') mouthT *= 0.22 + 0.78 * mood.hiss;
    if (a === 'startled') mouthT *= 1 + 0.5 * mood.flinch - 0.93 * mood.recover;
    this.mouthOpen = damp(this.mouthOpen, mouthT, 18, dt);
    // 跑起来张嘴笑，停下后还要喘两口才合上。
    const joyful = !!s.follow && s.expression === 'curious' && (a === 'chase' ? Math.abs(s.moveSpeed) > 120 : a === 'idle' && this.joy > 0.02 && at < 1.5);
    const smile = trick?.id === 'follow' ? trick.mouth : !play && joyful ? 1 : 0;
    this.joy = damp(this.joy, smile, play ? 20 : joyful ? 9 : 5, dt);
    if (!joyful && this.joy < 0.01) this.joy = 0;

    // —— 眨眼 ——
    this.nextBlink -= dt;
    if (!trick && !cupStaring && !mood.glance && !mood.flinch && s.doze < 0.45 && this.nextBlink <= 0 && this.blink < 0) {
      // 本帧已经过去的时间不计入新眨眼，避免低帧率下直接跳到半闭眼。
      this.blink = 0;
      const slow = s.expression === 'blissful' || (a === 'petted' && chance(0.5));
      this.blinkDur = slow ? 0.7 : 0.19;
      this.nextBlink = chance(0.18) ? 0.25 : rand(2.2, 6);
    } else if (this.blink >= 0) {
      this.blink += dt;
      if (this.blink > this.blinkDur) this.blink = -1;
    }

    // —— 计时器推进 ——
    const adv = (v: number, max: number) => (v < 0 ? v : v + dt > max ? -1 : v + dt);
    this.hop = adv(this.hop, 0.34);
    this.meow = adv(this.meow, 0.5);
    this.blep = adv(this.blep, 1.4);
    this.flick = adv(this.flick, 0.7);
    this.tiltT = adv(this.tiltT, 1.6);
    if (this.stampT === 0) {
      this.stampSide = this.swatT >= 0 ? (this.swatTarget.x >= 0 ? -1 : 1) : s.facing;
      this.stampStart = this.restPad(true, this.stampSide > 0);
    }
    this.stampT = a === 'typing' ? adv(this.stampT, 0.4) : -1;
    this.swatT = this.movingTarget && a !== 'typing' ? -1 : adv(this.swatT, a === 'typing' ? 0.36 : 0.32);
    if (this.swatT < 0) this.movingTarget = undefined;
    this.tapL = Math.max(0, this.tapL - dt * 7);
    this.tapR = Math.max(0, this.tapR - dt * 7);

    // —— 走路循环 ——
    // 步态相位按"走过的距离"推进：一个完整步态周期 = 身体前进 STRIDE（局部单位），
    // 这样支撑相的脚掌能精确抵消窗口移动，看起来是踩在地上而不是在滑。
    const speed = Math.abs(s.moveSpeed);
    const cupWalking = (a === 'cupPush' && cupPrank?.phase === 'walk') || (a === 'fishing' && s.fishing?.phase === 'walk');
    const boxWalking = a === 'cardboardBox' && speed > 0;
    const heistMoving = (a === 'heist' || a === 'garden') && speed > 3;
    const strolling = a === 'walk' || a === 'nuzzle' || cupWalking || boxWalking || a === 'stretch' || heistMoving;
    const press = s.nuzzle?.press ?? trick?.rub ?? 0;
    const rubWave = Math.sin((play?.time ?? at) * 7.6);
    const rubAngle = s.facing * (0.20 + 0.13 * rubWave);
    const moving = strolling || a === 'chase';
    this.runAmt = damp(this.runAmt, (a === 'chase' && !s.spin) || heistMoving ? s.follow ? followRun(speed) : runAmount(speed) : 0, 6, dt);
    // 高速追逐被叫停时保留侧身，让前爪先撑住，后腿赶上后再坐下。
    const stopping = (a === 'idle' || a === 'loaf' || a === 'chase') && speed < 25 && !s.spin && s.airborne <= 0;
    if (stopping && Math.abs(this.lastMove) > 240 && this.profile > 0.8 && this.runAmt > 0.4 && this.g.legs.length === 4) {
      this.brakeTime = 0.28;
      this.legHandoff = { legs: this.g.legs.slice(), side: this.bodySide, t: 0, dur: 0.12 };
    }
    this.brakeTime = stopping ? Math.max(0, this.brakeTime - dt) : 0;
    const slowing = a === 'chase' && !s.spin && !s.skid && s.airborne <= 0
      ? clamp((Math.abs(this.lastMove) - speed) / Math.max(1, 2500 * dt), 0, 1) * invLerp(90, 320, speed) : 0;
    this.brakeLoad = damp(this.brakeLoad, this.brakeTime > 0.12 ? 1 : 0.55 * slowing, 18, dt);
    this.skidAmt = damp(this.skidAmt, Math.max(s.skid, this.brakeLoad), s.skid > 0 || this.brakeTime > 0 ? 20 : 8, dt);
    this.airAmt = damp(this.airAmt, a === 'chase' && s.airborne > 2 ? 1 : 0, 14, dt);
    const normalStride = lerp(STRIDE, RUN_STRIDE, this.runAmt);
    // 跟随时换成短腿的小步子，跨大屏时加大每一跃的距离。脚步始终由位移推进。
    const stride = s.follow ? followStride(speed) : normalStride;
    this.walkPhase = (this.walkPhase + Math.abs(groundDx) / (S * stride)) % 1;
    const lp = s.leap;
    this.leapAmt = damp(this.leapAmt, lp ? 1 : 0, lp ? 20 : 12, dt);
    if (this.leapAmt < 0.001) this.leapAmt = 0;
    if (lp) {
      this.lastLeap = lp;
      this.leapPose = leapCarriage(lp);
    }
    this.walkAmt = damp(this.walkAmt, moving && speed > 3 ? 1 : 0, speed > 3 ? 10 : 7, dt);
    const walkAmt = this.walkAmt;
    this.gallopWeight = this.runAmt * walkAmt * (1 - this.skidAmt) * (1 - this.airAmt) * (1 - this.followAmt);
    if (this.gallopWeight < 0.0001) this.gallopWeight = 0;
    if (this.gallopWeight > 0) this.gallopPose = gallopCarriage(this.walkPhase);
    // 进入散步就转成侧身（途中停下张望也保持侧身，结束散步才转回正面）
    // 追着追着慢下来时，先侧身等一拍。目标多半又会动，立刻坐正会来回闪。
    // 目标就在头顶时不等，坐正仰头，嘴才接得到掉下来的鱼。
    this.slowT = a === 'chase' && speed <= 25 ? this.slowT + dt : 0;
    const lingering = s.follow
      ? (a === 'chase' && speed > 3) || (a === 'idle' && at < 0.14 && this.sit === 0)
      : a === 'chase' && this.slowT < 0.5 && this.profile > 0.5 && !!s.lookAt && Math.abs(s.lookAt.x - PET_X) > 60;
    const profileT = this.brakeTime > 0 ? 1 : s.nuzzle ? (speed > 1 || s.nuzzle.turn > 0 ? 1 - Math.max(press, s.nuzzle.turn) : 0)
      : a === 'walk' || a === 'stretch' || cupWalking || boxWalking || boxLeaping || lp || heistMoving || s.spin || lingering || (a === 'chase' && (speed > 25 || s.skid > 0 || s.airborne > 2)) ? 1 : 0;
    const fishingGather = a === 'fishing' && s.fishing?.phase === 'ready' && this.rodReveal(s.fishing) <= 0.01;
    const calmSeated = a === 'idle' || a === 'trick' || a === 'loaf' || a === 'sleep' || a === 'groom' || a === 'legLick' || a === 'yawn'
      || a === 'typing' || a === 'petted' || a === 'eat' || a === 'sulk' || a === 'facepaw' || fishingGather;
    // 纵向仍能看见脸和四肢：略收侧身，向上时抬头、前爪探高，向下时俯身。
    let yawTarget = s.facing * profileT * (1 - 0.24 * Math.abs(this.slope));
    // 走 → 坐：侧身收拢脚、坐下的同时平滑转回正面。坐 → 走：转身过程中提前自然起身，不停顿成两段。
    const urgent = SIT_URGENT.has(a) || s.spin || s.airborne > 2;
    const previousSit = this.sit;
    if (profileT === 0) {
      // 前爪往胸下收的同时臀部就开始往下落。迈到一半停下时，前爪还远就落得慢些，等它收回来再坐实。
      const ahead = urgent || !this.contacts.active ? 0 : Math.max(0, ...this.g.legs.map(leg => leg.fore ? leg.foot.x - leg.root.x : 0));
      const settle = lerp(1, 0.12, clamp((ahead - 6) / 14, 0, 1));
      if (speed <= 3) this.sit = Math.min(1, this.sit + dt * settle / (urgent ? 0.20 : 0.42));
      // 臀部快着地才转正面。侧身坐稳之前先转，躯干会缩成一团，前爪还留在前方，看着像劈叉。
      // 跟随时爪子始终收在短身下，可以更早转正，避免坐下前又伸一次腰。
      if (!urgent) yawTarget = this.sit > (s.follow ? 0.28 : 0.72) ? 0 : this.bodyYaw;
    } else if (urgent || this.profile > 0.45 || profileT < 1) {
      const riseRate = urgent ? 1 / 0.18 : clamp((this.profile - 0.45) / 0.40, 0.35, 1) / 0.36;
      this.sit = Math.max(0, this.sit - dt * riseRate);
    }
    // 腿还举着或肚皮还朝上时先收回来，再转身站起。
    if (profileT > 0 && !urgent && Math.max(this.legUp, this.bellyRoll) > 0.3) yawTarget = this.bodyYaw;
    const previousSide = this.bodySide;
    this.bodyYaw = turnToward(this.bodyYaw, yawTarget, dt, this.turnRate);
    this.profile = Math.abs(this.bodyYaw);
    // 正面视图本身就是坐姿：转回正面时补齐坐下的进度。
    if (this.profile < 0.02 && profileT === 0) this.sit = 1;
    const sk = this.sit * this.sit * (3 - 2 * this.sit);
    this.sitK = sk;
    this.pranceWeight = easeInOut(this.followAmt) * (1 - sk);
    this.chibi = easeInOut(this.followAmt) * (1 - this.lie);
    if (this.chibi !== this.coatWeight) {
      this.coatWeight = this.chibi;
      this.coat = followCoat(this.originalCoat, this.chibi);
    }
    this.prance = this.pranceWeight > 0 ? followPose(this.walkPhase, this.runAmt, walkAmt, this.skidAmt, this.slope, stride) : null;
    this.sitCos = Math.cos(SIT.angle * sk);
    this.sitSin = -Math.sin(SIT.angle * sk);
    // 坐稳后视线换边不用把尾巴也从身后抽到另一侧。
    const lookingAround = (a === 'idle' || a === 'trick') && this.profile === 0 && this.sit === 1;
    if (!this.tailReady) this.tailFacing = s.facing;
    const tailTarget = lookingAround ? (this.tailFacing < 0 ? -1 : 1) : s.facing;
    this.tailFacing = turnToward(this.tailFacing, tailTarget, dt, profileT > 0 ? 5.2 : 3.4);
    // 上半身的动作随速度连续收小，散步途中停住时自然转为张望姿态。
    const pace = easeInOut(clamp(speed / 36, 0, 1));
    // 脚掌仍按实际位移落地，肩颈稍后卸力，停稳后再抬头张望。
    this.strollLoad = damp(this.strollLoad, strolling ? walkAmt * pace : 0, 16, dt);
    this.glance = damp(this.glance, strolling ? 1 - pace : 0, 10, dt);
    const carriage = walkingCarriage(this.walkPhase, this.strollLoad);
    const glance = this.glance;

    // —— 转头 ——
    const look = s.lookAt;
    const work = s.workGaze !== null;
    const dx = look ? look.x - this.anchors.head.x : 0;
    const dy = look ? look.y - this.anchors.head.y : 0;
    // 保留方向，距离越远越缓。大屏两个远角之间也能看出瞳孔在转。
    const reach = work ? 135 + Math.hypot(dx, dy) : 200;
    const eyeLift = s.workGaze ?? 0;
    const lx = clamp(dx / reach, -1, 1) * (1 - 0.30 * eyeLift);
    const ly = clamp(dy / reach - 0.42 * eyeLift, -1, 1);
    // 安静坐着才用整张脸回应注视。工作时侧耳幅度更小。
    const watching = look && a === 'idle' && (calmExpr || s.expression === 'curious')
      ? (work ? 0.38 : 1) * (1 - s.doze) : 0;
    const shift = watching * clamp(Math.hypot(lx - this.pupil.x.value, ly * 0.8 - this.pupil.y.value), 0, 1);
    // 眼神落定后，瞳孔再慢半拍收回来。工作和追逐仍跟随原表情。
    // 没有目标时偶尔瞥向一旁，短暂停住后收回。沿用现有时钟，不另开定时器。
    const free = !look && !work && !headPet && a === 'idle' && calmExpr && !s.doze;
    const phase = t % 5.9;
    const idlePeek = free ? easeInOut(invLerp(2.4, 2.54, phase)) * (1 - easeInOut(invLerp(3.09, 3.43, phase))) : 0;
    const glanceSide = Math.floor(t / 5.9) % 2 === 0 ? -1 : 1;
    const notice = !work ? Math.max(shift, idlePeek * 0.46) : 0;
    this.attention = damp(this.attention, notice, notice > this.attention ? 24 : 3.6, dt);
    const focus = mood.glance * 0.43 + mood.listen * 0.2 + mood.recover * 0.47;
    this.dilation = damp(this.dilation, ex.dilation + focus + shift * 0.38 + this.attention * 0.23, shift > 0.2 ? 12 : 6, dt);
    // 视线先抵达，耳朵跟着瞳孔转，颈部最后跟上。追逐和工作注视保留原来的响应速度。
    const following = !work && (watching > 0 || gesture.listen > 0.01);
    this.gazeX = following ? damp(this.gazeX, this.pupil.x.value, 13, dt) : lx;
    this.gazeY = following ? damp(this.gazeY, ly, 10, dt) : ly;
    this.gazeFacing = following ? damp(this.gazeFacing, s.facing, 9, dt) : s.facing;
    const listenSide = this.gazeX / (0.35 + Math.abs(this.gazeX));
    let turnT = work ? s.facing * 0.06 + lx * 0.38 : this.gazeFacing * 0.28 + this.gazeX * 0.4;
    turnT += watching * this.gazeX * 0.29;
    if (strolling) {
      const forward = s.facing * (0.62 + carriage.turn);
      turnT = lerp(forward, s.facing * 0.28 + this.gazeX * 0.62, glance);
    }
    if (a === 'stretch') {
      const stretchTurn = clamp(this.stretch.gather * 0.10 + this.stretch.bow * 0.36 + this.stretch.release * 0.16, 0, 0.50);
      turnT = s.facing * (0.28 + stretchTurn) + lx * 0.18;
    }
    turnT = lerp(turnT, this.bodyYaw * 0.76 + lx * 0.11, Math.max(this.gallopWeight, this.leapAmt));
    if (this.prance) turnT = lerp(turnT, this.bodyYaw * 0.40 + lx * 0.16, this.pranceWeight);
    // 蹭脸时把鼻尖稍稍转开，给光标让出脸颊。
    turnT = lerp(turnT, -s.facing * 0.34, press);
    turnT = lerp(turnT, s.facing * 0.29, stretch.squint);
    if (headPet) turnT = lerp(turnT, headPet.side * 0.24, comfort);
    if (a === 'pounce' || a === 'leap' || boxLeaping) turnT = s.facing * 0.85;
    if (cupStaring) turnT = clamp(lx * 0.85, -0.88, 0.88);
    if (a === 'cupPush' && cupPrank?.phase === 'peek') turnT = cupPrank.paw * 0.42 + lx * 0.48;
    if (a === 'threatClose') turnT = 0.12 + lx * 0.75;
    // 坐在窗沿角上钓鱼：保持软萌 3/4 侧颜望向窗外水面；盯飞走的小鱼干、被骗瞪人或转身吃鱼时转头。
    if (a === 'fishing' && fishing && fishing.phase !== 'walk') {
      if (fishing.phase === 'fly') turnT = clamp(lx * 0.72, -0.85, 0.85);
      else if (fishing.phase === 'stare' && fishing.poked && fishing.time > 0.7) turnT = clamp(lx * 0.85, -0.85, 0.85);
      else if (fishing.phase === 'getup') {
        turnT = fishing.prize === 'fish'
          ? clamp(-fishing.side * 0.45 + lx * 0.3, -0.85, 0.85)
          : clamp(fishing.side * 0.3 * (1 - fishing.progress) + lx * 0.4, -0.85, 0.85);
      } else if (fishing.phase === 'inspect' || fishing.phase === 'toss') {
        turnT = clamp(fishing.side * 0.62 + lx * 0.22, -0.85, 0.85);
      } else {
        turnT = clamp(fishing.side * 0.56 + lx * 0.25, -0.85, 0.85);
      }
    }
    if (a === 'peek') turnT = s.facing * 0.55 + lx * 0.3;
    if (a === 'sulk') turnT = s.facing * (0.95 - 1.21 * mood.turnBack);
    if (a === 'sleep') turnT = s.facing * 0.15;
    if (nest.holding) turnT = lerp(turnT, -0.3 * nest.side, nest.curl);
    if (a === 'dragged') turnT = lx * 0.3;
    // 举腿舔毛：脸转向大腿；被撞见时转过来盯着你
    // 舔：转成 3/4 侧脸对着腿；被撞见：转过来正对着你
    if (a === 'legLick') turnT = lerp(this.legSide * 0.74 * this.legUp, clamp(lx * 0.7, -0.6, 0.6), this.legFreeze);
    if (s.spin) turnT = s.facing * 0.98;
    if (trick) turnT = lerp(turnT, trick.turn, trick.weight);
    this.turn.stiffness = s.spin ? 420 : work ? 48 : 70;
    this.turn.target = clamp(turnT, -0.92, 0.92);
    this.turn.update(dt);
    const psi = this.turn.value * 0.5;

    // —— 瞳孔 ——
    if (play && trick) this.pupil.setTarget(lerp(lx, trick.gazeX, trick.weight), lerp(ly * 0.8, trick.gazeY, trick.weight));
    else if (trick) this.pupil.setTarget(trick.gazeX, trick.gazeY);
    else if (headPet) this.pupil.setTarget(headPet.side * 0.56, -0.60 * comfort - 0.22);
    else if (this.prance && look) this.pupil.setTarget(lx * 0.62, ly * 0.53);
    else if (a === 'sulk') this.pupil.setTarget(s.facing * (0.32 - 1.18 * mood.glance), 0.2 - 0.48 * mood.glance);
    else if (look || work) this.pupil.setTarget(lx, work ? ly : ly * 0.8);
    else this.pupil.setTarget(
      lerp(noise1(t * 0.4, 1) * 0.5, glanceSide * 0.58, idlePeek),
      lerp(noise1(t * 0.3, 2) * 0.3, -0.23, idlePeek),
    );
    this.pupil.update(dt);

    // 走路每周期平滑起伏两次；奔跑时有腾空，身体一蹿一蹿
    const gaitBob =
      carriage.heave + (Math.cos(this.walkPhase * TAU * 2) - 1) * 0.6 * (walkAmt - this.strollLoad) * (1 - this.runAmt) -
      Math.abs(Math.sin(this.walkPhase * TAU)) * 3 * this.runAmt * walkAmt;
    const bob = this.carriageValue('height', gaitBob);
    this.breath += dt * (a === 'sleep' ? 1.6 : 2.2) * this.b.breathRate;
    const breathe = Math.sin(this.breath) * (a === 'sleep' ? 0.028 : 0.014 * (this.b.breathRate < 0.9 ? 1.35 : 1));

    // —— 身体尺寸 ——
    const g = this.g;
    g.psi = psi;
    g.bodyH = lerp(74 * this.b.bodyH, 46, this.lie) - this.crouch * 16 * (1 - this.leapAmt) + this.dangle * 8 - walkAmt * 5 + gaitBob * (1 - this.leapAmt) + comfort * 3 - this.snug * 3 - this.bellyRoll * 10;
    g.botW = lerp(37, 47, this.lie) * this.b.bodyW * (1 + this.b.bodyPear * 0.45) + this.crouch * 5 - this.dangle * 5 - this.snug * 1.5 + this.bellyRoll * 8;
    g.topW = lerp(23, 31, this.lie) * this.b.bodyW * (1 - this.b.bodyPear * 0.14) + this.bellyRoll * 4;
    if (this.chibi > 0) {
      // 坐下来也是跑步时那只矮胖团子，不会一停就抽条。
      g.bodyH *= lerp(1, FOLLOW_SEAT.height, this.chibi);
      g.botW *= lerp(1, FOLLOW_SEAT.base - 0.26 * this.b.bodyPear, this.chibi);
      g.topW *= lerp(1, FOLLOW_SEAT.top, this.chibi);
    }
    const wiggle = a === 'hunt' && at > 0.7 ? Math.sin(t * 19) * 3.2 * (1 - this.leapAmt) : 0;
    // 走路：身体略微前倾 + 随落脚左右转移重心
    const walkLean = (this.bodyYaw * 2.5 + Math.sin(this.walkPhase * TAU * 2) * 0.8) * walkAmt;
    const cupPeek = a === 'cupPush' && cupPrank?.phase === 'peek' ? cupPrank.peek : 0;
    const cupPushShift = cupPushing && cupStrokeReach ? cupPrank.paw * (6 + 5 * cupStrokeReach.reach) : 0;
    let fishLean = 0;
    if (fishing) {
      const fSide = fishing.side;
      const fu = fishing.progress;
      switch (fishing.phase) {
        case 'ready': fishLean = fSide * 3 * easeInOut(fu); break;
        case 'windup': fishLean = -fSide * 3 * easeInOut(fu); break;
        case 'cast':
          fishLean = fSide * (fu < CAST_RELEASE
            ? lerp(-3, 5, fu / CAST_RELEASE)
            : lerp(5, 3, (fu - CAST_RELEASE) / (1 - CAST_RELEASE)));
          break;
        case 'wait': fishLean = fSide * (3 + 3.5 * fishing.dip); break;
        case 'bite': fishLean = fSide * 6; break;
        case 'yank': fishLean = -fSide * 5 * Math.sin(Math.PI * clamp(fu / 0.75, 0, 1)); break;
        case 'fly': fishLean = fSide * lerp(-2, 1, fu); break;
        case 'inspect': fishLean = fSide * 5; break;
        case 'toss': fishLean = fSide * (3 + 4 * Math.sin(Math.PI * clamp(fu / (TOSS_CONTACT * 2), 0, 1))); break;
        case 'stare': fishLean = fishing.poked ? -fSide * 2 : fSide * 1; break;
      }
    }
    const swatLean = swat ? swat.side * (swat.lean ?? 8) * Math.max(swat.lift * 0.35, swat.reach) : 0;
    g.bodyX = -this.turn.value * 3 + wiggle * 0.4 + walkLean - 1 * this.threatLean + cupPushShift + (cupPrank ? cupPrank.paw * 14 * cupPeek : 0) + fishLean + swatLean + this.surfLean * 9 + Math.sin(t * 17) * 2.5 * this.bellyRub * this.bellyRoll + Math.sin(t * 28) * 1.8 * this.bellyKick;
    g.bodyX += 3.8 * gesture.rump - gesture.side * (4.5 * gesture.weight + 1.4 * gesture.toes);
    g.bodyH -= 2.2 * gesture.weight + 3 * gesture.rise;
    if (trick) {
      g.bodyX += trick.shift;
      g.bodyH -= trick.dip;
    }
    g.hopY = this.hop >= 0 ? -Math.sin((Math.PI * this.hop) / 0.34) * 18 : 0;
    if (this.prance) g.hopY -= this.prance.lift * this.pranceWeight;

    // —— 头 ——
    // bodyH 已包含走路下沉；头再往前探一点，带着身体走
    let headTX = this.turn.value * 5 + this.gazeX * 3 + walkLean * 1.6 + (cupPrank ? cupPrank.paw * 24 * cupPeek : 0) + swatLean * 0.65;
    const headLift = HEAD_RY * 1.04 * (this.b.headScale - 1);
    let headTY = -g.bodyH - 32 + this.gazeY * 3 - headLift + 22 * cupPeek;
    headTX -= gesture.side * gesture.weight * 5.5;
    headTY -= gesture.afterglow * (1 - comfort) * 4;
    if (a === 'eat') {
      headTX += s.facing * 10;
      headTY += 12 + 3.6 * chew;
    }
    headTY -= 8 * yawn;
    if (a === 'sleep') headTY += 9 + this.snug * 2;
    if (a === 'stretch' && at < 1.5) headTY += 10;
    if (headPet) {
      // 初碰先让半步，然后伸颈把额头顶回鼠标。停住时只留很小的呼吸起伏。
      const give = at < 0.26 ? Math.sin(Math.PI * at / 0.26) : 0;
      headTX += comfort * (16 * headPet.side + 3 * headPet.sweep + 1.2 * Math.sin(at * 1.9));
      headTY += give * 4 + comfort * (3.2 * headPet.push - 10 - 3.2 * headPet.rub - 1.6 * Math.sin(this.breath));
    } else if (a === 'petted') headTX += Math.sin(t * 2.3) * 5;
    if (a === 'groom') headTY += 4;
    if (this.legUp > 0.01) {
      // 脸埋向举起的大腿内侧，一下一下地舔；僵住时抬起头
      // 头凑到腿边，每一下顺着大腿内侧往上捋；僵住时退回一点，正对着你
      const lick = this.legUp * (1 - this.legFreeze);
      headTX += this.legSide * (13 + 3 * this.legDip) * lick + this.legSide * 5 * this.legUp * this.legFreeze;
      headTY += (8 - 9 * this.legDip) * lick + 2 * this.legUp * this.legFreeze;
    }
    headTX += 5.5 * this.threatLean;
    headTY += 13 * this.coverEyes;
    if (fishing && fishing.phase !== 'walk') {
      if (fishing.phase === 'inspect') { headTX += fishing.side * 8; headTY += 8; }
      else if (fishing.phase === 'bite') { headTX += fishing.side * 4; headTY += 3; }
      else if (fishing.phase === 'yank') { headTX -= fishing.side * 4; headTY -= 4; }
      else if (fishing.phase === 'fly' && fishing.prize === 'fish' && fishing.progress > 0.6) {
        const lean = easeInOut(clamp((fishing.progress - 0.6) / 0.4, 0, 1));
        headTX += fishing.side * 5 * lean;
        headTY -= 3 * lean;
      } else if (fishing.phase === 'getup' && fishing.prize === 'fish') {
        headTY += Math.sin(Math.PI * clamp(fishing.progress / 0.55, 0, 1)) * 4;
      }
    }
    headTY += s.doze * (6 + 9 * this.dozeSag); // 打瞌睡：头一点一点往下掉，猛一抬再沉
    if (a === 'dragged') headTY -= 4;
    headTY += 6 * this.hangAmt;
    headTX -= this.peekAmt * 44;
    headTY += Math.abs(this.peekAmt) * 12;
    // 侧身时颈部向前舒展，换重后回收。停步时下巴和视线一起抬起。
    const pf = this.profile;
    if (pf > 0.001) {
      // 奔跑时头压低往前冲；急刹时往后仰；腾空时抬头张嘴
      const runHead = -8 * this.skidAmt + 12 * this.brakeLoad;
      const sitHead = this.seated(PROFILE.head.x, PROFILE.head.y);
      sitHead.x += SIT.head.x * this.sitK;
      sitHead.y += SIT.head.y * this.sitK;
      const profileX = this.bodySide * (sitHead.x + runHead + carriage.forward) + lx * (2 + 3 * glance);
      const profileY = sitHead.y - headLift * 0.8 + gaitBob * 0.36 + carriage.down + ly * (2 + 3 * glance) - 1.3 * glance + this.crouch * 10 * (1 - stretch.bow) * (1 - this.leapAmt);
      headTX = lerp(headTX, profileX, pf);
      headTY = lerp(headTY, profileY + 11 * (this.runAmt - this.gallopWeight) - 8 * this.airAmt, pf);
      headTY += 7 * this.brakeLoad;
      headTX += this.bodyYaw * (10 * stretch.bow - 4 * stretch.gather + 4 * stretch.release);
      headTY += pf * (51 * stretch.bow + 3.5 * stretch.gather - 5 * stretch.yawn - 4 * stretch.release);
    }
    headTY += 8 * gesture.rise - 4 * gesture.listen;
    headTX += this.bodySide * 3.5 * gesture.rise;
    headTX += s.facing * sniff * 22;
    headTY += sniff * 32;
    if (press > 0 && look) {
      // 在绘制用的坐标系内反求头心，使左右镜像都由颊毛触到真实光标。
      const cos = Math.cos(rubAngle), sin = Math.sin(rubAngle);
      const hs = this.b.headScale;
      const dx = (s.facing * CHEEK.x * cos - CHEEK.y * sin) * hs;
      const dy = (s.facing * CHEEK.x * sin + CHEEK.y * cos) * hs;
      const sq = this.squash.value;
      const targetX = (look.x - PET_X) * Math.sqrt(sq) / S - dx;
      const targetY = ((look.y - GROUND_Y + s.airborne) / S - g.hopY + FOOT_LIFT) / sq - dy;
      headTX = lerp(headTX, clamp(targetX, -58, 58), press);
      headTY = lerp(headTY, clamp(targetY + rubWave * 3, -146, -72), press);
    }
    headTX += s.facing * (6 * mood.hiss - 5 * mood.flinch + 4 * mood.recover - 7 * mood.turnBack);
    headTX += mood.nudge * (headPet?.side ?? s.facing) * 5;
    headTY += 5 * mood.hiss - 6 * mood.flinch + 5 * mood.recover - 4 * mood.listen - 5 * mood.nudge;
    if (trick) {
      headTX += trick.headX;
      headTY += trick.headY;
    }
    if (nest.holding) {
      const rest = nest.headRest(HEAD_RY * this.b.headScale);
      headTX = lerp(headTX, rest.x, nest.curl);
      headTY = lerp(headTY + 3 * Math.max(nest.press.l, nest.press.r), rest.y + nest.lift, nest.curl);
    }
    if (this.prance) {
      headTX = lerp(headTX, this.bodyYaw * this.prance.headX, this.pranceWeight);
      headTY = lerp(headTY, this.prance.headY, this.pranceWeight);
    }
    this.head.setTarget(headTX, headTY);
    this.head.update(dt);
    g.headX = this.head.x.value + this.bodyYaw * this.carriageValue('headX') + 4.5 * gesture.head;
    g.headY = this.head.y.value + pf * this.carriageValue('headY');
    // 肩膀跟着脸颊探出，脚留在地上。这样抬头蹭高一点的光标时，下巴和项圈仍然连着。
    const lean = Math.max(press, comfort, trick?.weight ?? 0);
    const shearT = -lean * (g.headX - g.bodyX) * 0.70 / g.bodyH - 0.12 * this.threatLean - 0.095 * gesture.shoulder - this.surfLean * 0.14;
    g.chestShear = damp(g.chestShear, shearT, 16, dt);
    const neckLift = Math.max(0, -g.headY - 27 - g.bodyH);
    g.chestStretch = damp(g.chestStretch, 1 + lean * neckLift / g.bodyH, 16, dt);

    let tiltT = a === 'idle' && calmExpr && this.profile < 0.15 ? this.b.headTiltBias : 0;
    if (s.expression === 'curious') tiltT = 0.14 * s.facing;
    tiltT = lerp(tiltT, this.b.headTiltBias + this.gazeX * (s.expression === 'curious' ? 0.17 : 0.07), watching * Math.abs(this.gazeX));
    if (this.tiltT >= 0) tiltT = (work ? 0.12 : 0.24) * this.tiltDir * Math.sin(Math.PI * clamp(this.tiltT / 1.6, 0, 1));
    if (headPet) tiltT = comfort * (headPet.side * 0.39 + 0.115 * headPet.sweep + 0.055 * Math.sin(at * 2.1));
    else if (a === 'petted') tiltT = Math.sin(t * 2.3) * 0.2;
    if (a === 'sleep') tiltT = 0.22 * s.facing;
    if (nest.holding) tiltT = lerp(tiltT + 0.05 * (nest.press.r - nest.press.l), -0.13 * nest.side, nest.curl);
    if (s.boxSniff !== undefined) tiltT = s.facing * (0.12 + 0.24 * sniff);
    if (a === 'groom') tiltT = 0.18 * s.facing + Math.sin(at * GROOM_SPEED) * 0.05;
    // 下巴往腿上贴、头顶往外歪；僵住时只剩一点点歪
    if (a === 'legLick') tiltT = this.legSide * (-(0.2 + 0.08 * this.legDip) * (1 - this.legFreeze) + 0.07 * this.legFreeze) * this.legUp;
    if (a === 'threatClose') tiltT = -0.065 + Math.sin(at * 1.6) * 0.022;
    if (cupStaring && (cupPrank.phase === 'stare' || cupPrank.phase === 'pause')) tiltT = -cupPrank.paw * 0.06;
    if (fishing && fishing.phase !== 'walk') {
      const fSide = fishing.side;
      if (fishing.phase === 'wait') tiltT = fSide * (0.055 + 0.025 * Math.sin(fishing.time * 1.1));
      else if (fishing.phase === 'windup') tiltT = -fSide * 0.08;
      else if (fishing.phase === 'bite') tiltT = fSide * 0.1;
      else if (fishing.phase === 'yank') tiltT = -fSide * 0.12;
      else if (fishing.phase === 'inspect') tiltT = fSide * 0.16;
      else if (fishing.phase === 'stare') tiltT = fishing.poked ? -fSide * 0.08 : fSide * 0.14;
    }
    if (a === 'yawn') tiltT = -0.12 * s.facing * yawn;
    if (this.dangle > 0.01 || a === 'falling') tiltT -= this.swing.value * 0.65;
    if (s.windowSlip !== null) tiltT = 0.18 * s.facing * Math.sin(s.windowSlip * TAU);
    if (a === 'sulk') tiltT = (-0.12 + 0.32 * mood.turnBack) * s.facing;
    tiltT += 0.21 * mood.tilt + 0.14 * s.facing * mood.recover + 0.13 * mood.nudge * (headPet?.side ?? s.facing);
    if (Math.abs(this.peekAmt) > 0.05) tiltT = -this.peekAmt * 0.3;
    if (s.doze > 0.05) tiltT += s.doze * (0.09 + 0.1 * this.dozeSag) * s.facing;
    if (swat) tiltT += swat.side * 0.08 * swat.reach;
    tiltT += 0.21 * listenSide * gesture.listen - 0.08 * gesture.side * gesture.weight - this.surfLean * 0.12;
    if (lh) tiltT = lh.calm ? -lh.side * 0.14 : Math.sin(t * 11) * 0.08;
    if (this.bellyRoll > 0.02) {
      tiltT = bt?.phase === 'busted' ? this.bellySide * 0.16 : -this.bellySide * 0.24 * this.bellyRoll;
    }
    if (trick) tiltT = lerp(tiltT, trick.tilt, trick.weight);
    this.tilt.target = lerp(tiltT, rubAngle, press);
    this.tilt.update(dt);
    this.chin.target = pf * (carriage.pitch + glance * (ly * 0.21 - 0.035)) + (work ? (1 - pf) * ly * 0.085 : 0);
    this.chin.target += watching * (1 - pf) * this.gazeY * 0.12;
    this.chin.target += 0.16 * this.slope;
    this.chin.target += gesture.rise * 0.14 - gesture.listen * 0.09 - gesture.afterglow * (1 - comfort) * 0.16;
    this.chin.target += 0.06 * chew - 0.31 * yawn;
    if (trick) this.chin.target += trick.chin;
    this.chin.target += pf * (0.16 * stretch.bow - 0.26 * stretch.yawn - 0.065 * stretch.release);
    if (a === 'threatClose') this.chin.target += 0.06;
    if (s.doze > 0.05) this.chin.target += s.doze * 0.07 * this.dozeSag;
    if (cupStaring) this.chin.target -= 0.04;
    if (cupPeek > 0) this.chin.target += 0.30 * cupPeek;
    if (fishing && fishing.phase !== 'walk') {
      if (fishing.phase === 'wait' || fishing.phase === 'bite') this.chin.target += 0.07 + 0.05 * fishing.dip;
      else if (fishing.phase === 'yank' || fishing.phase === 'fly') this.chin.target -= fishing.prize === 'fish' && fishing.phase === 'fly' ? 0.16 : 0.12;
      else if (fishing.phase === 'inspect') this.chin.target += 0.22;
    }
    if (headPet) this.chin.target -= comfort * (0.41 + 0.09 * headPet.rub - 0.12 * headPet.push);
    this.chin.update(dt);
    // 侧身换向时，颈部经过身体中线，再把俯仰投影到另一侧。
    const neckFacing = clamp(g.headX / (PROFILE.head.x * 0.75), -1, 1) * (1 - comfort);
    g.headAngle = this.tilt.value + neckFacing * this.chin.value - this.bodyYaw * this.carriageValue('pitch') * 0.57 + this.rightHeadLead;
    g.headAngle += 0.145 * gesture.head;
    if (this.prance) g.headAngle += this.prance.nod * neckFacing * this.pranceWeight;
    g.faceY = 22 * this.chin.value;

    // 铃跟随项圈挂点。颈部前伸时铃落在后面，颈部回收时摆过中线。
    const speedChange = s.moveSpeed - this.lastMove;
    this.lastMove = s.moveSpeed;
    if (this.prance) {
      this.bell.target = -this.bodyYaw * (0.23 + 0.14 * Math.sin(this.walkPhase * TAU));
      this.bell.damping = 13;
      this.bell.impulse(-clamp(speedChange * 0.008, -2, 2));
    } else if (strolling) {
      this.bell.target = clamp(s.moveSpeed * 0.0013 + this.head.x.velocity * 0.005, -0.30, 0.30);
      this.bell.damping = 11;
      this.bell.impulse(speedChange * 0.02);
    } else {
      this.bell.target = clamp(-s.moveSpeed * 0.004, -0.6, 0.6);
      this.bell.damping = 3.2;
      // 冲量随速度变化量累积，避免高帧率时同一次急停把铃甩得更远。
      this.bell.impulse(-speedChange * 0.036);
    }
    if (trick) this.bell.target += trick.bell;
    this.bell.update(dt);
    this.wind = damp(this.wind, clamp((Math.abs(s.moveSpeed) - 30) / 260 + Math.abs(s.airborne) / 90, 0, 1), 5, dt);

    // —— 耳朵 ——
    let earT = ex.ear + (calmExpr ? this.b.earRestBias : 0);
    if (a === 'startled') earT = 0.67 + 0.26 * mood.flinch - 0.78 * mood.recover;
    if (a === 'angry') earT = 0.53 + 0.47 * mood.hiss;
    if (a === 'typing') earT = -0.12;
    if (a === 'walk') earT = Math.min(earT, -0.06);
    if (a === 'chase') earT = 0.3 * this.runAmt + 0.6 * this.skidAmt - 0.15 * (1 - this.runAmt);
    if (this.prance) earT = lerp(earT, -0.05 + this.prance.ear + 0.4 * this.skidAmt, this.pranceWeight);
    if (a === 'dragged') earT = 0.55;
    if (a === 'peek') earT = -0.15;
    if (a === 'cupPush' && cupPrank?.phase === 'peek') earT = -0.18;
    if (fishing && fishing.phase !== 'walk') {
      if (fishing.phase === 'bite' || (fishing.phase === 'wait' && fishing.dip > 0.05)) earT = Math.min(earT, -0.14);
      else if (fishing.phase === 'inspect') earT = Math.max(earT, 0.18);
      else if (fishing.phase === 'stare' && fishing.poked) earT = Math.max(earT, 0.45);
    }
    if (a === 'prepLeap') earT = 0.25;
    if (surfing > 0.05) earT += surfing * 0.38;
    if (lh) earT = lh.calm ? -0.06 : 0.62;
    if (ar) earT = ar.phase === 'brace' ? 0.2 : 0.65;
    if (bt) earT = bt.phase === 'kick' ? 0.55 : bt.phase === 'busted' ? -0.14 : 0.12;
    const earLag = clamp(neckFacing * this.chin.velocity * 0.085 + this.tilt.velocity * 0.055, -0.12, 0.12);
    earT += 0.20 * stretch.bow + 0.10 * stretch.yawn + 0.25 * yawn;
    if (wearsSoftCap(s.wardrobe?.item)) earT += 0.18;
    if (trick) earT += trick.ears;
    // 两只耳廓朝同一个目标旋转。由已经转动的眼睛带动，耳尖略迟一拍。
    const listen = this.pupil.x.value * (watching * (0.24 + shift * 0.20) + gesture.listen * 0.42 + idlePeek * 0.22);
    this.earL.target = earT + earLag - listen + (s.facing < 0 ? press * 0.18 : 0);
    this.earR.target = earT - earLag + listen + (s.facing > 0 ? press * 0.18 : 0);
    this.earL.target += 0.35 * gesture.shoulder + gesture.twitch * (gesture.side < 0 ? 0.64 : 0.10);
    this.earR.target -= 0.35 * gesture.shoulder - gesture.twitch * (gesture.side > 0 ? 0.64 : 0.10);
    this.earL.target -= this.threatLean * 0.14; // 留一只耳朵听你的动静。
    if (headPet) {
      // 靠手的耳朵先往旁边让，另一只仍朝前听。弹簧让换边时耳尖比头晚一拍。
      const soften = comfort * (0.19 + 0.13 * headPet.rub);
      this.earL.target += soften - comfort * headPet.side * 0.43;
      this.earR.target += soften + comfort * headPet.side * 0.43;
    }
    const swivel = mood.glance * 0.74 + mood.listen * 0.34 + mood.recover * 0.32;
    this.earL.target -= swivel * (s.facing > 0 ? 1 : 0.15);
    this.earR.target -= swivel * (s.facing < 0 ? 1 : 0.15);
    this.earL.update(dt);
    this.earR.update(dt);

    // —— 被拎起摆荡 ——
    this.swing.target = a === 'dragged' ? 0.54 * Math.tanh(s.dragVelocity.x / 850) : 0;
    this.swing.damping = a === 'dragged' ? 7.6 : 13;
    this.swing.update(dt);
    g.pivotY = -g.bodyH - 4;

    // —— 挤压拉伸 ——
    if (this.hangAmt > 0.1) this.squash.target = 1 + 0.10 * this.hangAmt;
    else if (ar) this.squash.target = ar.phase === 'brace' ? 0.96 : 1 + 0.15 * this.rightTwist;
    else if (s.windowSlip !== null) this.squash.target = 1 + 0.1 * Math.sin(Math.PI * s.windowSlip);
    else if (a === 'dragged') this.squash.target = 1.12;
    else if (lp) this.squash.target = 1;
    else if (a === 'pounce' || a === 'leap' || boxLeaping || this.airAmt > 0.5) this.squash.target = 1.12;
    else this.squash.target = 1 + breathe * (1 - this.profile);
    if (trick) this.squash.target += trick.bounce;
    // 屁股落座时墩一下，再弹回来。
    if (s.follow && !urgent && previousSit < 0.9 && this.sit >= 0.9) this.squash.velocity -= 2.4;
    if (s.follow?.crouch) this.squash.target = 0.84;
    this.squash.damping = this.landing > 0 || trick ? 19 : 11;
    this.squash.update(dt);

    // —— 爪子 ——
    // 走向水杯 / 纸箱也是真正的散步：脚掌按步幅落地，而不是被拽回坐姿位置。
    this.strollGait = boxWalking || cupWalking || a === 'walk' || a === 'stretch' || ((a === 'heist' || a === 'garden') && speed > 3 && speed < 150);
    // 停下后（发呆、趴卧、梳理、盯杯子、刚坐定钓鱼）先把错开的脚收拢，再切回坐姿。
    const gathering = calmSeated || (a === 'cupPush' && !cupPushing && cupPrank?.phase !== 'peek');
    const plantedWalk = this.strollGait || (gathering && this.contacts.active);
    if (plantedWalk !== this.contacts.active) {
      if (this.profile > 0.15 && g.legs.length === 4) {
        this.legHandoff = { legs: g.legs.slice(), side: previousSide, t: 0, dur: this.stretchWeight > 0 ? 0.26 : 0.18 };
      }
      if (!plantedWalk) this.contacts.clear();
    }
    this.updatePaws(dt, s, plantedWalk ? 0 : walkAmt);
    this.updateProfileLegs(walkAmt, bob, carriage.shoulderY, dt, groundDx, plantedWalk);

    // —— 尾巴 ——
    this.updateTail(dt, s, wiggle, strolling || !moving ? this.strollLoad : walkAmt);

    // —— 锚点（画布坐标） ——
    const anchorX = PET_X + this.hangSide * 10 * this.hangAmt * S;
    const baseY = GROUND_Y - s.airborne + (64 * this.hangAmt + this.sag.drop) * S + (g.hopY - FOOT_LIFT) * S;
    const scaleX = S / Math.sqrt(this.squash.value);
    const hx = anchorX + g.headX * scaleX;
    const hy = baseY + g.headY * S * this.squash.value;
    this.anchors.head = { x: hx, y: hy };
    this.anchors.headTop = { x: hx, y: hy - 46 * S - 22 };
    const mouth = this.lips = this.headPoint(Math.sin(psi) * 46, 14 + g.faceY);
    // 碎片留在最后一个完整泡泡的位置，不跟着缩头后退。
    if (trick?.id !== 'bubblegum') this.gum = null;
    else if (trick.t < POP_AT) this.gum = bubbleAt(mouth, trick.side, trick.gum);
    this.anchors.mouth = { x: anchorX + mouth.x * scaleX, y: baseY + mouth.y * S * this.squash.value };
    const cheek = this.headPoint(s.facing * CHEEK.x, CHEEK.y);
    this.nuzzle.cheek = { x: anchorX + cheek.x * scaleX, y: baseY + cheek.y * S * this.squash.value };
  }

  /** 将头部局部坐标转换成猫身坐标，供铃铛挂点和嘴部交互共用。 */
  private headPoint(x: number, y: number): Vec2 {
    const g = this.g;
    const c = Math.cos(g.headAngle), s = Math.sin(g.headAngle);
    x *= this.b.headScale;
    y *= this.b.headScale;
    return { x: g.headX + x * c - y * s, y: g.headY + x * s + y * c };
  }

  private carriageValue(key: keyof typeof this.gallopPose, rest = 0) {
    return lerp(lerp(rest, this.gallopPose[key], this.gallopWeight), this.leapPose[key], this.leapAmt);
  }

  private updateProfileLegs(walkAmt: number, bob: number, shoulderY: number, dt: number, groundDx: number, plantedWalk: boolean) {
    const g = this.g;
    g.legs.length = 0;
    if (this.profile === 0 && !plantedWalk && !(this.prance && this.standingTurn)) return;
    const ph = this.walkPhase;
    const run = this.runAmt;
    g.torsoY = bob;
    g.torsoPitch = Math.sin(ph * TAU * 2 + 0.8) * 0.013 * walkAmt * (1 - run)
      + Math.sin(ph * TAU) * 0.05 * run * walkAmt + 0.12 * this.skidAmt + 0.08 * this.airAmt;
    g.torsoPitch = this.carriageValue('pitch', g.torsoPitch);
    g.torsoPitch -= 0.17 * this.brakeLoad;
    g.torsoY += 4 * this.brakeLoad;
    g.torsoPitch -= 0.49 * this.stretch.bow;
    g.torsoY += 11 * this.stretch.bow + 2.4 * this.stretch.gather - 2 * this.stretch.release;
    g.torsoStretch = this.carriageValue('length', 1 + Math.sin(ph * TAU + 1.2) * 0.06 * run * walkAmt);
    if (this.prance) {
      g.torsoY = lerp(g.torsoY, this.prance.back, this.pranceWeight);
      g.torsoPitch = lerp(g.torsoPitch, this.prance.pitch, this.pranceWeight);
      g.torsoStretch = lerp(g.torsoStretch, this.prance.stretch, this.pranceWeight);
    }
    const support = (offset: number) => legLoad(legPose(ph, offset)) * walkAmt * (1 - run);
    g.shoulderRoll = support(GAIT_OFFSET.foreR);
    g.shoulderY = shoulderY;
    g.hipRoll = support(GAIT_OFFSET.hindR);

    const motion = { walking: plantedWalk, phase: ph, amount: walkAmt, run, skid: this.skidAmt, air: this.airAmt, bob: g.torsoY, pitch: g.torsoPitch, shoulderY };
    const groundChase = this.st.activity === 'chase' ? (1 - this.skidAmt) * (1 - this.airAmt) : 0;
    for (const near of [false, true]) {
      for (const fore of [false, true]) {
        const prance = this.prance && followLeg(fore, near, this.prance);
        let leg = prance && this.pranceWeight === 1 ? prance : strideLeg(fore, near, motion, groundChase, this.gallopWeight, this.gallopPose);
        if (prance && this.pranceWeight < 1) {
          leg = blendLeg(leg, prance, this.pranceWeight);
          leg.bean = (prance.bean ?? 0) * this.pranceWeight;
        }
        if (this.leapAmt > 0) leg = blendLeg(leg, leapLeg(fore, near, this.lastLeap, this.leapPose), this.leapAmt);
        const turned = this.turnLeg(leg);
        if (fore) turned.toeSpread = this.stretch.toes * this.profile;
        g.legs.push(turned);
      }
    }
    if (plantedWalk) this.placeWalkingFeet(dt, groundDx);
    const handoff = this.legHandoff;
    if (handoff) {
      handoff.t = Math.min(1, handoff.t + dt / handoff.dur);
      if (handoff.t < 1 && handoff.side === this.bodySide) {
        const mix = handoff.t ** 2 * (3 - 2 * handoff.t);
        g.legs = g.legs.map((leg, i) => ({ ...blendLeg(handoff.legs[i], leg, mix), planted: false, toeSpread: leg.toeSpread }));
      } else this.legHandoff = null;
    }
    const sk = this.sitK;
    if (sk > 0 && g.legs.length === 4) {
      g.legs = g.legs.map(leg => {
        if (leg.fore) {
          // 前爪不挪：用当前脚掌位置解出坐直后的前腿，只混合肩、肘和腕。
          const turned = this.turnLeg(this.seatedLeg(true, leg.near));
          const seat = actionLeg(true, leg.near, turned.root, leg.foot, leg.pawAngle,
            Math.atan2(leg.foot.x - turned.root.x, leg.foot.y - turned.root.y) + 0.04);
          const mixed = blendLeg(leg, seat, sk);
          mixed.foot = leg.foot;
          return { ...mixed, walking: sk < 0.5 && leg.walking, walkBlend: leg.walking ? 1 - sk : 0, toeSpread: leg.toeSpread };
        }
        // 后脚坐下时往前收到臀下，不再算作踩住的支撑脚。
        const seat = this.turnLeg(this.seatedLeg(false, leg.near));
        return { ...blendLeg(leg, seat, sk), walking: sk < 0.5 && leg.walking, walkBlend: leg.walking ? 1 - sk : 0, planted: leg.planted && sk <= 0, toeSpread: leg.toeSpread };
      });
    }
  }

  private get turnRate() {
    const walking = this.st.activity === 'walk' && this.sit === 0;
    if (this.st.spin) return 11;
    // 全速折返时身体要赶在脚步前面转过去
    if (this.st.activity === 'chase' && Math.abs(this.st.moveSpeed) > 150) return 6;
    if (!walking) return 3.7;
    const rate = Math.abs(this.st.moveSpeed) <= 3 ? 2.9 : 3.7;
    if (this.bodyYaw * this.st.facing >= 0) return rate;
    // 行进中掉头：先把迈开的脚收到身下，身体再转过去，不会脚还劈着、脸已经朝前。
    const spread = Math.max(0, ...this.g.legs.map(leg => Math.abs(leg.foot.x)));
    return rate * lerp(1, 0.42, clamp((spread - 34) / 22, 0, 1));
  }

  private placeWalkingFeet(dt: number, groundDx: number) {
    const { legs } = this.g;
    const p = this.profile, d = this.bodySide, sq = this.squash.value;
    const scaleX = 1 / Math.sqrt(sq);
    const walking = this.strollGait;
    const stretchTime = this.st.walkStretch !== undefined
      ? this.st.walkStretch
      : this.st.activity === 'stretch'
        ? this.st.activityTime - 0.42
        : undefined;
    const reaching = stretchTime !== undefined && stretchTime >= 0;
    const cruising = walking && p > 0.90 && d * this.st.moveSpeed > 12;
    // During a pivot plant under the shoulder/hip's next position. A foot aimed at
    // the old side of the stride would already be behind the body on touchdown.
    const pivoting = walking && !cruising && !reaching && (Math.abs(this.st.moveSpeed) > 3 ||
      (this.sit === 0 && Math.abs(this.bodyYaw - this.st.facing) > 0.12));
    const landingYaw = turnToward(this.bodyYaw, walking ? this.st.facing : this.sit > 0.72 ? 0 : this.bodyYaw, walking ? 0.16 : 0.08, this.turnRate);
    const sittingDown = !walking && this.sit > 0;
    // Physical paw identity is independent of which pair is nearer to the viewer after a turn.
    const ordered = d > 0 ? legs : [legs[2], legs[3], legs[0], legs[1]];
    const goals = ordered.map(leg => {
      const { fore, near, foot } = leg;
      const seatPad = this.restPad(fore, near !== (d > 0));
      // 洗脸、捂脸时起身，举着的爪子先算落在胸前的地上，身体才有前腿撑着站起来。
      const seat = { x: (seatPad.x - (sittingDown && fore ? d * 6 : 0)) * scaleX, y: Math.max(0, seatPad.y + (fore ? 8.5 : 9)) * sq };
      const key = fore ? (near ? 'foreR' : 'foreL') : (near ? 'hindR' : 'hindL');
      const stride = { x: d * foot.x * scaleX, y: foot.y * sq, angle: leg.pawAngle };
      const floor = (near ? 4 : 2.5) * sq;
      const lane = near ? 0 : fore ? 1.5 : -6.5;
      const sideRest = { x: d * ((fore ? 18 : -25) + lane) * scaleX, y: floor };
      const mark = reaching && fore ? stretchPawMark(near, stretchTime) : undefined;
      // 坐下转正面时，脚往转到位以后的位置迈，落地时身体刚好跟上。
      const place = walking ? { x: stride.x, y: lerp(seat.y, floor, p) } : mixPoint(seat, sideRest, Math.min(p, Math.abs(landingYaw)));
      if (pivoting) {
        place.x = seat.x * (1 - Math.abs(landingYaw)) + landingYaw * (fore ? 36 : -44) * scaleX
          + clamp(this.st.moveSpeed / S * 0.13, -16, 16);
      }
      if (mark !== undefined) place.x = d * mark * scaleX;
      // 坐下时后脚随臀部收到身下，只有前爪需要自己迈步收拢。
      const hold = (reaching && mark === undefined) || (sittingDown && !fore);
      return { seat, stride, place, hold, socketX: d * leg.root.x * scaleX, swing: legPose(this.walkPhase, GAIT_OFFSET[key]).swing };
    });
    // A cat can pause with its feet staggered. It gathers them closer as it sits down.
    const tolerance = reaching ? 0.65 : !walking ? 4.5 : pivoting || p < 0.90 ? 6 : 29;
    const mode = cruising ? 'cruise' : pivoting ? 'pivot' : 'gather';
    const soles = this.contacts.update(dt, groundDx / S, goals, mode, tolerance, cruising && this.legHandoff !== null);
    ordered.forEach((leg, i) => {
      const sole = soles[i], foot = { x: sole.x * d / scaleX, y: sole.y / sq };
      placeWalkSole(leg, foot, sole.angle, sole.planted, walking && !reaching);
    });
    if (!walking && p === 0 && soles.every((f, i) => f.planted &&
      (this.sit >= 1 || Math.hypot(f.x - goals[i].seat.x, f.y - goals[i].seat.y) <= tolerance))) {
      this.contacts.clear();
      legs.length = 0;
    }
  }

  private updatePaws(dt: number, s: PetState, walkAmt: number) {
    const cupPrank = s.ledgePrank;
    const g = this.g;
    const a = s.activity;
    const at = s.activityTime;
    const t = this.t;
    const tx = this.turn.value * 6;
    const hug = this.b.seat === 'hug';
    const pawX = this.b.seat === 'mochi' ? 10.5 : hug ? 10 : 14;
    const pawY = hug ? -8 : -6;
    let l = { x: -pawX + tx, y: pawY };
    let r = { x: pawX + tx, y: pawY };
    g.groomPaw = 0;
    g.beanL = 0;
    g.beanR = 0;

    if (walkAmt > 0.001) {
      const fl = legPose(this.walkPhase, GAIT_OFFSET.foreL);
      const fr = legPose(this.walkPhase, GAIT_OFFSET.foreR);
      // 前爪整体往前伸一点，配合身体前倾
      l.x += this.bodyYaw * (fl.dx + 4) * walkAmt;
      r.x += this.bodyYaw * (fr.dx + 4) * walkAmt;
      l.y -= fl.lift * 6 * walkAmt;
      r.y -= fr.lift * 6 * walkAmt;
    }
    if (a === 'typing' || this.tapL > 0 || this.tapR > 0) {
      l = { x: -17 + tx, y: -8 - this.tapL * 14 };
      r = { x: 17 + tx, y: -8 - this.tapR * 14 };
      g.beanL = this.tapL;
      g.beanR = this.tapR;
    }
    if (a === 'petted') {
      // 轻轻踩奶。鼠标停住时幅度收小，来回挠才会有一点节奏。
      const k = s.headPet ? Math.sin(at * 4.6) : Math.sin(t * 6.5);
      const knead = s.headPet ? s.headPet.settle ** 2 * (0.38 + 0.55 * s.headPet.rub) : 1;
      g.beanL = Math.max(0, k) * knead;
      g.beanR = Math.max(0, -k) * knead;
      l.y -= g.beanL * 7;
      r.y -= g.beanR * 7;
    }
    if (a === 'threatClose' && s.closeThreatTip) {
      // 先从胸前把右爪自然抬高悬停一拍，再慢慢落到 × 正上方做试探点按。左爪稳稳踩住窗沿。
      const at = this.threatT;
      const lift = easeInOut(invLerp(0.08, 0.48, at));
      const reach = easeInOut(invLerp(0.30, 0.82, at));
      const lower = easeInOut(invLerp(1.12, 1.62, at));
      const sq = this.squash.value, tip = s.closeThreatTip;
      const pawRy = 7.4 * this.b.pawScale;
      // 稳稳悬停一拍后，循环“轻抬蓄势 → 停顿观察 → 缓缓试探下压”的小动作。
      let tease = 0.6 + 0.7 * Math.sin(at * 2.6);
      if (at > 2.45) {
        const u = ((at - 2.45) % 2.6) / 2.6;
        const up = easeInOut(invLerp(0.0, 0.36, u));
        const down = easeInOut(invLerp(0.52, 0.84, u));
        const liftWave = up * (1 - down);
        const tremor = u > 0.84 ? 0.35 * Math.sin(at * 20) : 0;
        tease = -1.1 + liftWave * 3.8 + tremor;
      }
      const aimX = (tip.x - PET_X) * Math.sqrt(sq) / S;
      const aimY = ((tip.y - GROUND_Y + s.airborne) / S + FOOT_LIFT - g.hopY) / sq - pawRy - tease * lower;
      const highX = aimX - 2.5;
      const highY = aimY - 26;
      r.x = lerp(lerp(r.x, 26, lift), lerp(highX, aimX, lower), reach);
      r.y = lerp(lerp(r.y, -30, lift), lerp(highY, aimY, lower), reach) - 3.5 * Math.sin(Math.PI * reach);
      g.beanR = 0.2 * lift; // 离开坐姿原位后让 lines 腿线干净让位给 drawThreatLimb
    }
    // 转正坐稳后才抬爪，否则爪子会先浮在还侧着的胸口上。
    const seated = this.profile < 0.10;
    this.coverEyes = turnToward(this.coverEyes, a === 'facepaw' && seated ? 1 : 0, dt, 2.4);
    this.washPaw = turnToward(this.washPaw, a === 'groom' && seated ? 1 : 0, dt, 2.8);
    // 收爪时保留最后一次舔毛的相位，新动作的计时从零开始。
    if (a === 'groom') {
      this.washSide = s.facing;
      this.washPhase = at * GROOM_SPEED;
    }
    if (this.coverEyes > 0) {
      const eyeX = Math.sin(this.b.eyeSpread) * 46 * 0.82;
      const eyeY = 3 + this.b.eyeY;
      const liftL = easeInOut(this.coverEyes);
      const liftR = easeInOut(clamp((this.coverEyes - 0.07) / 0.93, 0, 1));
      l = mixPoint(l, this.headPoint(-eyeX, eyeY), liftL);
      r = mixPoint(r, this.headPoint(eyeX, eyeY), liftR);
      g.groomPaw = 2;
      // 手腕向内扣住眼睛，肉垫只在翻爪的途中露一下。
      g.beanL = 0.62 * Math.sin(Math.PI * liftL);
      g.beanR = 0.62 * Math.sin(Math.PI * liftR);
    }
    if (this.swatT >= 0 && a !== 'typing') {
      // 拍萤火虫：猛地伸出去，再收回来
      const k = this.swatT;
      const reach = k < 0.1 ? Math.sin((Math.PI / 2) * (k / 0.1)) : 1 - (k - 0.1) / 0.22;
      const side = this.swatTarget.x >= 0 ? 1 : -1;
      const rest = side > 0 ? r : l;
      const p = { x: lerp(rest.x, this.swatTarget.x, reach), y: lerp(rest.y, this.swatTarget.y, reach) };
      if (side > 0) r = p;
      else l = p;
      g.groomPaw = side;
      if (side > 0) g.beanR = 1;
      else g.beanL = 1;
    }
    if (this.washPaw > 0) {
      const side = this.washSide;
      const mouth = this.headPoint(Math.sin(g.psi) * 46, 14 + g.faceY);
      const lift = easeInOut(this.washPaw);
      const aim = { x: mouth.x + side * (8 + 3 * Math.cos(this.washPhase)), y: mouth.y + 12 + 5 * Math.sin(this.washPhase) };
      const p = mixPoint(side > 0 ? r : l, aim, lift);
      if (side > 0) r = p;
      else l = p;
      g.groomPaw = side;
      if (side > 0) g.beanR = lift;
      else g.beanL = lift;
    }
    if (a === 'stretch' && at < 1.6) {
      l = { x: -36, y: -3 };
      r = { x: 36, y: -3 };
    }
    if (a === 'hunt') {
      l = { x: -20 + tx, y: -4 };
      r = { x: 20 + tx, y: -4 };
    }
    if (this.lie > 0.5) {
      l = { x: -11 + tx, y: -3 };
      r = { x: 11 + tx, y: -3 };
    }
    const { side, step, toes } = this.gestures;
    if (step > 0 || toes > 0) {
      const paw = side > 0 ? r : l;
      paw.x += side * (9 * step + 12 * toes * (1 - this.snug));
      paw.y -= 10 * step + 4 * toes;
      if (side > 0) g.beanR = 0.46 * step + 0.52 * toes;
      else g.beanL = 0.46 * step + 0.52 * toes;
    }
    if (a === 'eat') {
      l = { x: -12 + tx, y: -5 };
      r = { x: 12 + tx, y: -5 };
    }
    if (a === 'cupPush' && cupPrank?.tip) {
      const finalPush = cupPrank.phase === 'push3';
      const { lift, reach } = cupStroke(cupPrank.progress, finalPush);
      const side = cupPrank.paw;
      const hand = side > 0 ? r : l;
      const sq = this.squash.value;
      const { offsetY } = this.pawShape(false);
      const aimX = (cupPrank.tip.x - PET_X) * Math.sqrt(sq) / S;
      const aimY = ((cupPrank.tip.y - GROUND_Y + s.airborne) / S + FOOT_LIFT - g.hopY) / sq - offsetY;
      hand.x = lerp(lerp(hand.x, side * 30, lift), aimX, reach);
      hand.y = lerp(lerp(hand.y, -24, lift), aimY, reach);
      g.groomPaw = side;
      if (side > 0) g.beanR = lift * 0.72;
      else g.beanL = lift * 0.72;
    }
    if (a === 'cupPush' && cupPrank?.phase === 'peek') {
      const k = cupPrank.peek;
      const shift = cupPrank.paw * 8 * k;
      l = { x: -14 + tx + shift, y: -4 + k * 2 };
      r = { x: 14 + tx + shift, y: -4 + k * 2 };
      if (cupPrank.paw > 0) r.y += k * 4;
      else l.y += k * 4;
    }
    if (s.handoverSwat) {
      const sw = s.handoverSwat;
      const hand = sw.side > 0 ? r : l;
      const liftX = sw.side * 24;
      const liftY = sw.liftY ?? -26;
      const reachX = sw.side * (sw.reachX ?? 56);
      const reachY = sw.reachY ?? -32;
      const arc = Math.sin(Math.PI * clamp(sw.reach, 0, 1));
      hand.x = lerp(lerp(hand.x, liftX, sw.lift), reachX, sw.reach);
      hand.y = lerp(lerp(hand.y, liftY, sw.lift), reachY, sw.reach) - 4 * arc;
      g.groomPaw = sw.side;
      const beanAmt = (sw.bean ?? 0.65) * Math.max(sw.lift * 0.75, sw.reach);
      if (sw.side > 0) g.beanR = Math.max(g.beanR, beanAmt);
      else g.beanL = Math.max(g.beanL, beanAmt);
    }
    // 悬空：爪子垂下 / 张开
    // 前爪比躯干晚半拍，转向时内侧爪略收，外侧爪伸长。
    const trail = clamp(this.swing.velocity * 2.4, -8, 8);
    const tuck = this.swing.value * 9;
    l.x = lerp(l.x, -14 + trail, this.dangle);
    l.y = lerp(l.y, -23 + tuck + 1.5 * Math.sin(t * 4), this.dangle);
    r.x = lerp(r.x, 14 + trail, this.dangle);
    r.y = lerp(r.y, -23 - tuck + 1.5 * Math.sin(t * 4 + 1.8), this.dangle);
    l.x = lerp(l.x, -36, this.spread);
    l.y = lerp(l.y, -40, this.spread);
    r.x = lerp(r.x, 36, this.spread);
    r.y = lerp(r.y, -40, this.spread);
    const brace = this.spread * this.brace;
    l.x = lerp(l.x, -23, brace);
    r.x = lerp(r.x, 23, brace);
    l.y = lerp(l.y, -5, brace);
    r.y = lerp(r.y, -5, brace);
    if (this.dangle > 0.3 || this.spread > 0.3) {
      g.beanL = Math.max(g.beanL, this.spread);
      g.beanR = Math.max(g.beanR, this.spread);
    }

    const surfing = Math.max(Math.abs(this.surfLean), this.surfSlip);
    if (surfing > 0.05) {
      l.x -= surfing * 10;
      r.x += surfing * 10;
      l.y += surfing * 1.5;
      r.y += surfing * 1.5;
    }

    const ar = a === 'falling' ? s.airRighting : null;
    if (ar) {
      if (ar.phase === 'twist') {
        l = mixPoint(l, { x: -16, y: -42 }, 0.72);
        r = mixPoint(r, { x: 16, y: -42 }, 0.72);
      } else if (ar.phase === 'brace') {
        l = { x: -22, y: -4 };
        r = { x: 22, y: -4 };
      }
    }

    const lh = a === 'ledgeHang' ? s.ledgeHang : null;
    if (this.hangAmt > 0.01) {
      l = mixPoint(l, { x: -16 - this.hangSide * 3, y: -66 }, this.hangAmt);
      r = mixPoint(r, { x: 16 - this.hangSide * 3, y: -66 }, this.hangAmt);
      g.beanL = Math.max(g.beanL, 0.35 * this.hangAmt);
      g.beanR = Math.max(g.beanR, 0.35 * this.hangAmt);
    }

    const bt = a === 'bellyUp' ? s.bellyTrap : null;
    if (this.bellyRoll > 0.02) {
      const curlL = { x: -24, y: -42 + Math.sin(t * 5) * 2 * this.bellyRub };
      const curlR = { x: 24, y: -42 - Math.sin(t * 5) * 2 * this.bellyRub };
      const hugL = { x: -12, y: -34 };
      const hugR = { x: 12, y: -34 };
      let targetL = mixPoint(curlL, hugL, this.bellyKick);
      let targetR = mixPoint(curlR, hugR, this.bellyKick);
      if (this.bellyLick > 0.01) {
        const aim = this.headPoint(this.bellySide * 10, 18);
        if (this.bellySide > 0) targetR = mixPoint(targetR, aim, this.bellyLick);
        else targetL = mixPoint(targetL, aim, this.bellyLick);
      }
      l = mixPoint(l, targetL, this.bellyRoll);
      r = mixPoint(r, targetR, this.bellyRoll);
      g.beanL = Math.max(g.beanL, 0.72 * this.bellyRoll);
      g.beanR = Math.max(g.beanR, 0.72 * this.bellyRoll);
    }

    if (s.windowSlip !== null) {
      // 踩空时左右爪轮流往上捞两下，末段一起往下伸，准备接地。
      const phase = s.windowSlip;
      const paddle = Math.sin(phase * Math.PI) * Math.sin(phase * 2 * TAU);
      const brace = clamp((phase - 0.72) / 0.28, 0, 1);
      l.x = lerp(l.x - 6 * paddle, -22, brace);
      r.x = lerp(r.x - 6 * paddle, 22, brace);
      l.y = lerp(l.y - 19 * paddle, -5, brace);
      r.y = lerp(r.y + 19 * paddle, -5, brace);
    }
    const fishing = s.fishing;
    if (fishing) {
      const hold = this.rodReveal(fishing);
      if (hold > 0.01) {
        // 两只小前爪一上一下稳稳抱住竹竿：外侧前爪靠前握竿身，内侧前爪沿竿柄下端托住。
        const side = fishing.side;
        const u = fishing.progress;
        const easeOut = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 3;
        const baseX = 22 + (this.b.bodyW - 1) * 14;
        const baseY = -24 * Math.min(1, this.b.bodyH);
        let dx = 0, dy = 0;
        switch (fishing.phase) {
          case 'windup':
            dx = -5 * easeInOut(u);
            dy = -6 * easeInOut(u);
            break;
          case 'cast':
            if (u < CAST_RELEASE) {
              const e = easeOut(u / CAST_RELEASE);
              dx = lerp(-5, 6, e);
              dy = lerp(-6, 2, e);
            } else {
              const e = easeInOut((u - CAST_RELEASE) / (1 - CAST_RELEASE));
              dx = lerp(6, 0, e);
              dy = lerp(2, 0, e);
            }
            break;
          case 'wait':
            dx = 2.5 * fishing.dip;
            dy = Math.sin(fishing.time * 1.6) * 0.8 + 2.5 * fishing.dip;
            break;
          case 'bite': {
            const bt = easeInOut(clamp(fishing.time / 0.15, 0, 1));
            dx = 4 * bt;
            dy = 4 * bt;
            break;
          }
          case 'yank': {
            const yk = Math.sin(Math.PI * clamp(u / 0.7, 0, 1));
            dx = -6 * yk;
            dy = -9 * yk;
            break;
          }
        }
        const lead = { x: side * (baseX + dx), y: baseY + dy };
        const dirX = side * Math.sin(this.rodPhi);
        const dirY = -Math.cos(this.rodPhi);
        const support = { x: lead.x - dirX * 13, y: lead.y - dirY * 13 };
        if (side > 0) {
          r = mixPoint(r, lead, hold);
          l = mixPoint(l, support, hold);
        } else {
          l = mixPoint(l, lead, hold);
          r = mixPoint(r, support, hold);
        }
      }
      if (fishing.phase === 'toss') {
        // 虫子落在窗角外侧爪边：先蓄力，在 TOSS_CONTACT 瞬间一爪拨向水面，再顺势收回。
        const side = fishing.side;
        const u = fishing.progress;
        const wind = Math.sin(Math.PI * clamp(u / TOSS_CONTACT, 0, 1)) * (u < TOSS_CONTACT ? 1 : 0);
        const reach = u < TOSS_CONTACT
          ? 0
          : Math.sin(Math.PI * clamp((u - TOSS_CONTACT) / (1 - TOSS_CONTACT), 0, 1));
        const swing = u < TOSS_CONTACT
          ? { x: side * lerp(14, 10, wind), y: lerp(-6, -12, wind) }
          : { x: side * lerp(38, 44, clamp((u - TOSS_CONTACT) / 0.25, 0, 1)), y: lerp(-7, -12, clamp((u - TOSS_CONTACT) / 0.25, 0, 1)) };
        const paw = u < TOSS_CONTACT
          ? swing
          : mixPoint(side > 0 ? r : l, swing, reach);
        if (side > 0) {
          r = paw;
          g.beanR = Math.max(g.beanR, reach * 0.55);
        } else {
          l = paw;
          g.beanL = Math.max(g.beanL, reach * 0.55);
        }
      }
    }
    this.pawL.setTarget(l.x, l.y);
    this.pawR.setTarget(r.x, r.y);
    // 被抓包时同一只前爪迅速缩向嘴边，随后恢复舔毛的柔软弹性。
    const retract = a === 'groom' && this.threatLean > 0.025;
    this.pawR.x.stiffness = this.pawR.y.stiffness = retract ? 800 : 300;
    this.pawR.x.damping = this.pawR.y.damping = retract ? 47 : 22;
    this.pawL.update(dt);
    this.pawR.update(dt);
    if (this.trick) {
      const { left, right, hush, palm: cover } = this.trick;
      if (hush) {
        const palm = cover > 0 ? right : left;
        palm.x = lerp(palm.x, this.lips.x, hush);
        palm.y = lerp(palm.y, this.lips.y, hush);
      }
      const pose = (paw: Spring2, rest: Vec2, to: typeof left) => {
        if (!to.weight) return;
        paw.x.snap(lerp(rest.x, to.x, to.weight));
        paw.y.snap(lerp(rest.y, to.y, to.weight));
      };
      pose(this.pawL, l, left);
      pose(this.pawR, r, right);
      const { gripL, gripR } = this.trick;
      for (const [paw, grip] of [[this.pawL, gripL], [this.pawR, gripR]] as const) {
        if (!grip.weight) continue;
        const at = this.fromLedge(grip.x, grip.y);
        paw.x.snap(lerp(paw.x.value, at.x, grip.weight));
        paw.y.snap(lerp(paw.y.value, at.y, grip.weight));
      }
      g.beanL = left.bean * left.weight;
      g.beanR = right.bean * right.weight;
    }
    if (a === 'typing') {
      if (this.swatT >= 0) this.typingStrike('swat', this.swatT, dt);
      if (this.stampT >= 0) this.typingStrike('stamp', this.stampT, dt);
    }
    if (this.brace > 0.001 && this.spread > 0.001 && a !== 'dragged') {
      // 接地时前爪先撑住，肩膀随后卸力。
      const support = (1 - Math.exp(-dt * 75 * this.brace)) * invLerp(0, 0.12, this.spread);
      for (const paw of [this.pawL, this.pawR]) paw.y.value = lerp(paw.y.value, -5, support);
    }
    // 走路时爪子直接贴着步态轨迹，不走弹簧（弹簧滞后会让支撑脚在地上打滑）
    if (walkAmt > 0.001) {
      this.pawL.x.value = lerp(this.pawL.x.value, l.x, walkAmt);
      this.pawL.y.value = lerp(this.pawL.y.value, l.y, walkAmt);
      this.pawR.x.value = lerp(this.pawR.x.value, r.x, walkAmt);
      this.pawR.y.value = lerp(this.pawR.y.value, r.y, walkAmt);
    }

    // 后脚
    const hl = legPose(this.walkPhase, GAIT_OFFSET.hindL);
    const hr = legPose(this.walkPhase, GAIT_OFFSET.hindR);
    const wig = a === 'hunt' && at > 0.7 ? Math.sin(t * 19) * 2.5 : 0;
    g.footL = {
      x: lerp(lerp(-26, -32, this.lie), -18, this.dangle) + wig + lerp(0, -12, this.spread) + this.bodyYaw * hl.dx * walkAmt - surfing * 8,
      y: lerp(-5 - hl.lift * 5 * walkAmt, 10, this.dangle) + this.lie * 2,
    };
    g.footR = {
      x: lerp(lerp(26, 32, this.lie), 18, this.dangle) + wig + lerp(0, 12, this.spread) + this.bodyYaw * hr.dx * walkAmt + surfing * 8,
      y: lerp(-5 - hr.lift * 5 * walkAmt, 10, this.dangle) + this.lie * 2,
    };
    if (this.hangAmt > 0.01) {
      if (lh?.calm) {
        g.footL = mixPoint(g.footL, { x: -15, y: 14 + Math.sin(t * 2.2) * 2 }, this.hangAmt);
        g.footR = mixPoint(g.footR, { x: 15, y: 14 - Math.sin(t * 2.2) * 2 }, this.hangAmt);
      } else {
        const kickFreq = 13 + (lh?.urgency ?? 0) * 9;
        const kick = Math.sin(t * kickFreq);
        g.footL = mixPoint(g.footL, { x: -16 + Math.cos(t * kickFreq) * 6, y: 18 + kick * 14 }, this.hangAmt);
        g.footR = mixPoint(g.footR, { x: 16 - Math.cos(t * kickFreq) * 6, y: 18 - kick * 14 }, this.hangAmt);
      }
    }
    const trick = this.trick;
    if (trick) {
      for (const [foot, step] of [[g.footL, trick.stepL], [g.footR, trick.stepR]] as const) {
        foot.x += step.x;
        foot.y += step.y;
      }
    }
    if (this.bellyRoll > 0.02) {
      const curlFL = { x: -28, y: -12 };
      const curlFR = { x: 28, y: -12 };
      const kt = bt?.kickT ?? t;
      const kw = Math.sin(kt * 26);
      const kickFL = { x: -14 + Math.cos(kt * 26) * 3, y: -22 + kw * 13 };
      const kickFR = { x: 14 - Math.cos(kt * 26) * 3, y: -22 - kw * 13 };
      g.footL = mixPoint(g.footL, mixPoint(curlFL, kickFL, this.bellyKick), this.bellyRoll);
      g.footR = mixPoint(g.footR, mixPoint(curlFR, kickFR, this.bellyKick), this.bellyRoll);
    }
  }

  /** 窗沿上的一点 → 猫身坐标。爪子抓着窗沿不动，身体在下面晃。 */
  private fromLedge(x: number, y: number): Vec2 {
    const { drop, swing, pivot } = this.sag, sq = this.squash.value;
    const c = Math.cos(swing), sn = Math.sin(swing);
    const dx = x - pivot;
    return { x: (dx * c + y * sn + pivot) * Math.sqrt(sq), y: (y * c - dx * sn - drop) / sq };
  }

  /** 接触动作有明确的落点，按轨迹直接放置，避免再过一次爪子弹簧产生滞后。 */
  private typingStrike(kind: 'stamp' | 'swat', time: number, dt: number) {
    const stamp = kind === 'stamp';
    const side = stamp ? this.stampSide : this.swatTarget.x >= 0 ? 1 : -1;
    const paw = side > 0 ? this.pawR : this.pawL;
    const start = stamp ? this.stampStart : this.swatStart;
    const hit = stamp ? 0.20 : 0.13;
    const lift = easeInOut(invLerp(0, stamp ? 0.125 : 0.045, time));
    const reach = easeInOut(invLerp(stamp ? 0.125 : 0.035, hit, time));
    const release = easeInOut(invLerp(hit + 0.055, stamp ? 0.4 : 0.36, time));
    const sq = this.squash.value;
    const target = this.movingTarget;
    const x = stamp ? side * 26 / S : target ? (target.x - PET_X) / S : this.swatTarget.x;
    const y = stamp ? FOOT_LIFT - 10 / S : target ? (target.y - GROUND_Y) / S + FOOT_LIFT : this.swatTarget.y;
    const raised = { x: start.x + side * (stamp ? 6 : -3), y: start.y - (stamp ? 23 : 7) };
    const strike = mixPoint(mixPoint(start, raised, lift), { x: x * Math.sqrt(sq), y: (y - this.g.hopY) / sq }, reach);
    paw.x.snap(lerp(strike.x, paw.x.target, release));
    paw.y.snap(lerp(strike.y, paw.y.target, release) - (stamp ? 4 : 6) * Math.sin(release * Math.PI));
    const bean = lift * (1 - release) * (stamp ? 1 - 0.75 * reach : 1);
    if (side > 0) this.g.beanR = bean;
    else this.g.beanL = bean;
    if (!stamp) this.g.groomPaw = side;
    if (time >= hit && time - dt < hit) {
      this.pawContact = { kind, x: PET_X + paw.x.value * S / Math.sqrt(sq),
        y: GROUND_Y + (this.g.hopY - FOOT_LIFT + paw.y.value * sq) * S };
    }
  }

  private updateTail(dt: number, s: PetState, wiggle: number, stepAmount: number) {
    const a = s.activity;
    const ex = s.expression;
    let st: TailStyle = { base: -0.35, curl: -0.17, hook: 0, amp: 0.16, freq: 1.6 };
    if (a === 'walk' || a === 'nuzzle') st = { base: -1.05, curl: -0.04, hook: -0.45, amp: 0.1, freq: 1.6 };
    if (ex === 'happy' || ex === 'love' || a === 'petted' || a === 'eat')
      st = { base: -1.25, curl: -0.02, hook: -0.55, amp: 0.12, freq: 5 };
    if (a === 'typing') st = { base: -0.55, curl: -0.12, hook: -0.2, amp: 0.14, freq: 2.2 };
    if (a === 'hunt' || a === 'prepLeap') st = { base: 0.12, curl: -0.03, hook: 0, amp: 0.05, freq: 2 };
    if (a === 'angry') st = { base: -0.3, curl: -0.05, hook: 0, amp: 0.5, freq: 6 };
    if (s.headPet) st = { base: -1.18, curl: -0.02, hook: -0.5, amp: 0.07 + s.headPet.rub * 0.05, freq: 2.2 + s.headPet.rub * 2.2 };
    if (a === 'sulk') st = { base: -0.25, curl: -0.06, hook: 0.2, amp: 0.35, freq: 2.6 };
    if (a === 'startled' || a === 'stretch') st = { base: -0.95, curl: -0.04, hook: -0.1, amp: 0.05, freq: 8 };
    if (a === 'dragged') st = { base: 1.35, curl: 0.03, hook: 0.15, amp: 0.3, freq: 2 };
    if (a === 'falling' || a === 'pounce' || a === 'leap') st = { base: -1.1, curl: 0.05, hook: 0, amp: 0.2, freq: 5 };
    const arTail = a === 'falling' ? s.airRighting : null;
    if (arTail && arTail.phase !== 'brace') st = { base: -0.6, curl: 0.08, hook: 0, amp: 0.65, freq: 11 };
    if (ex === 'sad') st = { base: 0.35, curl: 0.04, hook: 0.1, amp: 0.06, freq: 1 };
    // 坐在窗口顶上：尾巴从边缘垂下去，像钟摆一样慢慢晃，尾尖微微卷起
    const busy = a === 'walk' || a === 'leap' || a === 'prepLeap' || a === 'pounce' || a === 'falling' || a === 'dragged' || a === 'ledgeHang';
    if (s.ledge && !busy) {
      st = a === 'threatClose'
        ? { base: 1.32, curl: 0.035, hook: -0.58, amp: 0.40, freq: 1.05 }
        : { base: 1.32, curl: 0.035, hook: -0.5, amp: 0.32, freq: 0.75 };
    }
    const surfTail = Math.max(Math.abs(this.surfLean), this.surfSlip);
    if (surfTail > 0.12 && s.ledge && !busy) {
      st = { base: -0.75 - this.surfLean * 0.55, curl: 0.06, hook: -0.2, amp: 0.32 + this.surfSlip * 0.25, freq: 5.5 + this.surfSlip * 4 };
    }
    if (this.hangAmt > 0.1) {
      const lhTail = a === 'ledgeHang' ? s.ledgeHang : null;
      st = lhTail?.calm
        ? { base: 1.38, curl: 0.03, hook: -0.45, amp: 0.22, freq: 1.2 }
        : { base: 1.25, curl: 0.05, hook: 0, amp: 0.45, freq: 8.5 };
    }
    if (this.bellyRoll > 0.1) {
      const btTail = a === 'bellyUp' ? s.bellyTrap : null;
      if (btTail?.phase === 'kick') st = { base: 0.2, curl: -0.08, hook: 0, amp: 0.55, freq: 9 };
      else if (btTail?.baiting) st = { base: -0.15, curl: -0.08, hook: -0.25, amp: 0.26, freq: 2.8 };
      else st = { base: -0.25, curl: -0.1, hook: -0.3, amp: 0.14, freq: 1.4 };
    }
    // 坐在窗沿角钓鱼：尾巴在身后窗沿上方自然卷起轻摇，不再垂成第三条腿。
    if (a === 'fishing' && s.fishing && s.fishing.phase !== 'walk') {
      const f = s.fishing;
      switch (f.phase) {
        case 'bite':
        case 'windup':
        case 'cast':
          st = { base: -0.85, curl: -0.06, hook: -0.35, amp: 0.24, freq: 3.2 };
          break;
        case 'yank':
        case 'fly':
          st = { base: -1.15, curl: -0.03, hook: -0.5, amp: 0.16, freq: 4.5 };
          break;
        case 'inspect':
        case 'toss':
          st = { base: -0.25, curl: -0.08, hook: 0.1, amp: 0.3, freq: 2.8 };
          break;
        case 'stare':
          st = { base: -0.3, curl: -0.06, hook: 0.15, amp: f.poked ? 0.45 : 0.12, freq: f.poked ? 4.8 : 1.0 };
          break;
        default:
          st = { base: -0.45, curl: -0.15, hook: -0.25, amp: 0.14 + f.dip * 0.12, freq: 1.1 + f.dip * 1.4 };
      }
    }

    if (this.sag.drop > 20) st = { base: 1.4, curl: 0.03, hook: -0.4, amp: 0.26, freq: 1.1 };
    else if (this.trick?.id === 'tightrope') st = { base: -0.85 + this.trick.tail, curl: -0.05, hook: -0.35, amp: 0.3, freq: 1.8 };
    if (this.trick && !s.ledge) {
      st.base = -0.49 + this.trick.tail;
      st.curl = -0.135;
      st.hook = -0.16;
    }
    if (s.follow && !s.ledge && (this.trick?.id === 'follow' || a === 'idle' || a === 'chase')) {
      // 坐着也翘着跑步时那条卷尾巴，尾尖往外勾。
      st = { base: -0.30 + 0.7 * (this.trick?.tail ?? 0), curl: -0.155, hook: 2.0, amp: ex === 'happy' ? 0.2 : 0.13, freq: ex === 'happy' ? 2.2 : 1.2 };
    }
    const r = 5;
    this.tail.base = damp(this.tail.base, st.base, r, dt);
    this.tail.curl = damp(this.tail.curl, st.curl, r, dt);
    this.tail.hook = damp(this.tail.hook, st.hook, r, dt);
    this.tail.amp = damp(this.tail.amp, st.amp, r, dt);
    this.tail.freq = damp(this.tail.freq, st.freq, r, dt);
    this.tailPhase += dt * this.tail.freq;

    const g = this.g;
    const side = -this.tailFacing;
    const points = g.tailPts, N = points.length;
    const segLen = 8.6;
    const flickAmp = 0.24 * this.gestures.tail + (this.flick >= 0 ? Math.sin(this.flick * 22) * 0.5 * (1 - this.flick / 0.7)
      * easeInOut(Math.min(1, this.flick / 0.075)) : 0);

    // 坐姿、环抱和盖毯子的尾巴共用一组关节，只求当前参与混合的姿势。
    if (this.profile < 1) {
      let x = 28 + this.puff * 6 + 5 * this.chibi, y = -14, ang = this.tail.base;
      let wrapX = 34, wrapY = -6, wrapAngle = Math.PI * 0.92;
      let tuckX = 30, tuckY = -3, tuckAngle = 0.05;
      for (let i = 0; i < N; i++) {
        const k = i / N, tip = i / (N - 1);
        if (i > 0) {
          const wave = Math.sin(this.tailPhase * TAU - i * 0.55) * this.tail.amp * k * 1.3;
          ang += this.tail.curl + wave * 0.35 + (i > N - 4 ? this.tail.hook / 3 : 0) + flickAmp * k * 0.4;
          x += Math.cos(ang) * segLen;
          y += Math.sin(ang) * segLen;
        }
        let px = x, py = y;
        if (this.wrap > 0) {
          if (i > 0) {
            wrapAngle += 0.075 + Math.sin(this.tailPhase * 0.6 * TAU - i * 0.4) * 0.02 * tip + flickAmp * 0.5 * tip ** 3;
            wrapX += Math.cos(wrapAngle) * segLen * 0.92;
            wrapY += Math.sin(wrapAngle) * segLen * 0.3 - 0.3;
          }
          let targetX = wrapX, targetY = wrapY;
          if (this.tuckTail > 0.001) {
            if (i > 0) {
              tuckAngle += i > 6 ? -0.36 + Math.sin(this.tailPhase * 0.5 * TAU) * 0.08 * tip + flickAmp * 0.4 * tip : 0.015;
              tuckX += Math.cos(tuckAngle) * segLen * 0.95;
              tuckY += Math.sin(tuckAngle) * segLen * 0.95;
            }
            targetX = lerp(wrapX, tuckX, this.tuckTail);
            targetY = lerp(wrapY, tuckY, this.tuckTail);
          }
          px = lerp(x, targetX, this.wrap);
          py = lerp(y, targetY, this.wrap);
        }
        points[i].x = px * side + g.bodyX + wiggle;
        points[i].y = py;
      }
    }
    if (this.profile > 0.001) {
      // 散步时高举尾巴，奔跑时从同一根部向后伸平。
      const rootY = g.torsoY - (PROFILE.tailRoot.x + 8) * g.torsoPitch - g.hipRoll * 1.6;
      let x = -PROFILE.tailRoot.x, y = PROFILE.tailRoot.y + g.torsoY, ang = -0.32;
      for (let i = 0; i < N; i++) {
        if (i > 0 && this.runAmt > 0.001) {
          const k = i / N;
          const wave = Math.sin(this.tailPhase * TAU * 0.5 - i * 0.45) * 0.07 * k;
          ang += 0.015 + wave + (i > N - 4 ? -0.05 : 0) + flickAmp * k * 0.4;
          x += Math.cos(ang) * 11;
          y += Math.sin(ang) * 11;
        }
        const k = i / (N - 1);
        const walk = walkingTail(k, rootY, this.walkPhase, stepAmount, flickAmp);
        // 驻足时尾尖仍在轻摆，节奏独立于已经停住的步态相位。
        walk.x += this.glance * k ** 3 * 3.8 * Math.sin(this.breath * 1.6 - k);
        // The tip curls a beat after the haunch lifts.
        walk.x += this.stretch.tail * (9 * Math.sin(Math.PI * k) - 13 * k ** 3) + 5 * this.stretch.release * k * k;
        walk.y -= this.stretch.tail * k * (7 - 10 * k * k);
        let sideX = lerp(walk.x, x, this.runAmt), sideY = lerp(walk.y, y, this.runAmt);
        if (this.gallopWeight > 0) {
          const tail = gallopTail(k, this.walkPhase, this.gallopPose, flickAmp);
          sideX = lerp(sideX, tail.x, this.gallopWeight);
          sideY = lerp(sideY, tail.y, this.gallopWeight);
        }
        if (this.leapAmt > 0) {
          const tail = leapTail(k, this.leapPose, flickAmp);
          sideX = lerp(sideX, tail.x, this.leapAmt);
          sideY = lerp(sideY, tail.y, this.leapAmt);
        }
        if (this.sitK > 0) {
          // 侧身坐下时尾巴自然从臀后向上微弯，避免藏在腿/躯干背后突然消失或穿模。
          const root = this.seated(-50, -72);
          const rx = -root.x, ry = root.y;
          const sway = Math.sin(this.tailPhase * TAU * 0.5) * 3.5 + flickAmp * 10;
          const bezier = (u: number, a: number, b: number, c: number, d: number) =>
            (1 - u) ** 3 * a + 3 * (1 - u) ** 2 * u * b + 3 * (1 - u) * u * u * c + u ** 3 * d;
          const fx = bezier(k, rx, rx + 18, rx + 32, rx + 16 + sway);
          const fy = bezier(k, ry, ry + 4, ry - 26, ry - 64 - sway * 0.4);
          sideX = lerp(sideX, fx, this.sitK);
          sideY = lerp(sideY, fy, this.sitK);
        }
        if (this.prance) {
          const tail = followTail(k, this.prance, flickAmp);
          sideX = lerp(sideX, tail.x, this.pranceWeight);
          sideY = lerp(sideY, tail.y, this.pranceWeight);
        }
        const point = points[i];
        const tailSide = -this.bodySide;
        if (this.chibi > 0 && this.profile < 1) {
          this.sideTail[i] = { x: sideX * tailSide, y: sideY };
          continue;
        }
        point.x = this.profile === 1 ? sideX * tailSide : lerp(point.x, sideX * tailSide, this.profile);
        point.y = this.profile === 1 ? sideY : lerp(point.y, sideY, this.profile);
      }
      if (this.chibi > 0 && this.profile < 1) bendTail(points, this.sideTail, this.profile);
    }
    if (this.nest.holding && this.nest.curl > 0) {
      // 搭在窝沿外的尾巴，只有尾尖慢悠悠地晃。
      const sway = Math.sin(this.breath * 0.62) + this.gestures.twitch * 0.8;
      const w = easeInOut(clamp(this.nest.curl / 0.85, 0, 1));
      for (let i = 0; i < N; i++) {
        const p = points[i], at = this.nest.tailAt(i / (N - 1), sway);
        p.x = lerp(p.x, at.x, w);
        p.y = lerp(p.y, at.y, w);
      }
    }
    // 先合成完整姿势，再让尾尖滞后约 45ms。尾根始终贴住臀部。
    for (let i = 1; i < N; i++) {
      const p = points[i], prev = this.tailFollow[i];
      const k = i / (N - 1);
      const lag = this.tailReady ? Math.exp(-dt / (0.045 * k * k)) : 0;
      prev.x = p.x = lerp(p.x, prev.x, lag);
      prev.y = p.y = lerp(p.y, prev.y, lag);
    }
    this.tailReady = true;
    g.tailFront = clamp((this.wrap - 0.4) / 0.35, 0, 1);
  }

  // ═════════════════════════════ 命中检测 ═════════════════════════════

  // ═════════════════════════════ 举腿舔毛 ═════════════════════════════

  /** 从胯部举过头顶的那条后腿：大腿鼓起、小腿收细，最上面的脚掌朝外露出粉色肉垫。头画在它前面，像脸埋在腿上。 */
  /** 嘴在猫自身坐标里的位置（和舔爪动作用的是同一个点） */
  private legMouth(): Vec2 {
    const g = this.g;
    return this.headPoint(Math.sin(g.psi) * 46, 15 + g.faceY);
  }

  /** 舔的那一下：舌头从嘴角伸出来，搭在大腿内侧（画在腿上面） */
  private drawLegTongue(ctx: CanvasRenderingContext2D) {
    const lick = this.legDip * this.legUp * (1 - this.legFreeze);
    if (lick < 0.02) return;
    const d = this.legSide;
    const m = this.legMouth();
    const hs = this.b.headScale;
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(this.g.headAngle);
    ctx.scale(hs, hs);
    ctx.fillStyle = this.coat.tongue;
    ctx.beginPath();
    ctx.ellipse(d * (2.5 + 4 * lick), 1.2 + 1.2 * lick, 2.4 + 3 * lick, 1.9 + 1.2 * lick, -d * (0.55 + 0.25 * lick), 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(150,40,60,0.35)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(d * 1.5, 1.2);
    ctx.lineTo(d * (3 + 5 * lick), 1.2 + 2.2 * lick);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(d * (3.5 + 4 * lick), 0.6 + lick, 1.2 * lick, 0.55 * lick, -d * 0.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  private drawRaisedLeg(ctx: CanvasRenderingContext2D) {
    const g = this.g;
    const k = this.legUp;
    const d = this.legSide;
    const hs = this.b.headScale;
    const pk = this.b.pawScale;
    // 大腿根：屁股侧面向外撇开的一团，和躯干同一套光照
    const haunch = {
      x: g.bodyX + d * g.botW * lerp(0.55, 0.8, k),
      y: -g.bodyH * lerp(0.18, 0.24, k),
      rx: g.botW * lerp(0.38, 0.36, k),
      ry: g.bodyH * lerp(0.3, 0.44, k),
      rot: d * lerp(0, 0.5, k),
    };
    const width = (u: number) => lerp(13, 8.8, u) * (0.92 + 0.08 * pk);
    const kl = { x: 0, y: -haunch.ry * 0.4 };
    const knee = {
      x: haunch.x + kl.x * Math.cos(haunch.rot) - kl.y * Math.sin(haunch.rot),
      y: haunch.y + kl.x * Math.sin(haunch.rot) + kl.y * Math.cos(haunch.rot),
    };
    // 腿从大腿根立起来，正好擦过嘴边：舔的时候嘴贴着腿的内侧；僵住时腿留在原处，头转回来
    // 抬腿时先在头外侧举起来，随着头转过来再贴到嘴边；放下时反过来，腿不会从脸前扫过
    const mouth = this.legMouth();
    const outside = g.bodyX + d * (HEAD_RX * hs + 14);
    const settle = k * k * k;
    const target = { x: lerp(outside, mouth.x, settle), y: mouth.y };
    if (this.legFreeze < 0.25 || !this.legAnchor) this.legAnchor = target;
    const anchor = this.legAnchor;
    const headLift = HEAD_RY * 1.04 * (hs - 1);
    const headBaseY = -g.bodyH - 32 - headLift;
    const passY = anchor.y;
    const passX = anchor.x + d * (width(0.55) + 1.5);
    const topY = headBaseY - HEAD_RY * hs * 0.95;
    const reach = (topY - knee.y) / Math.min(-1, passY - knee.y);
    const top = { x: knee.x + (passX - knee.x) * reach + d * 4, y: topY };
    const folded = { x: knee.x + d * 7, y: -7 };
    const foot = { x: lerp(folded.x, top.x, k) + d * 26 * Math.sin(Math.PI * k) * (1 - k), y: lerp(folded.y, top.y, k) };
    const bend = { x: lerp(knee.x, foot.x, 0.5) + d * 3 * k, y: lerp(knee.y, foot.y, 0.5) };
    const at = (u: number) => ({
      x: (1 - u) ** 2 * knee.x + 2 * (1 - u) * u * bend.x + u * u * foot.x,
      y: (1 - u) ** 2 * knee.y + 2 * (1 - u) * u * bend.y + u * u * foot.y,
    });
    const tangent = (u: number) => {
      const x = 2 * (1 - u) * (bend.x - knee.x) + 2 * u * (foot.x - bend.x);
      const y = 2 * (1 - u) * (bend.y - knee.y) + 2 * u * (foot.y - bend.y);
      const l = Math.hypot(x, y) || 1;
      return { x: x / l, y: y / l };
    };
    const N = 14;
    const left: Vec2[] = [], right: Vec2[] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, p = at(u), t = tangent(u), w = width(u);
      left.push({ x: p.x - t.y * w, y: p.y + t.x * w });
      right.push({ x: p.x + t.y * w, y: p.y - t.x * w });
    }
    const band = (from: number) => {
      const path = new Path2D();
      if (from === 0) {
        const t0 = tangent(0), w0 = width(0);
        path.moveTo(right[0].x, right[0].y);
        path.quadraticCurveTo(knee.x - t0.x * w0 * 1.6, knee.y - t0.y * w0 * 1.6, left[0].x, left[0].y);
      } else path.moveTo(left[from].x, left[from].y);
      for (let i = from; i <= N; i++) path.lineTo(left[i].x, left[i].y);
      const end = at(1), te = tangent(1), we = width(1);
      path.quadraticCurveTo(end.x + te.x * we * 1.6, end.y + te.y * we * 1.6, right[N].x, right[N].y);
      for (let i = N; i >= from; i--) path.lineTo(right[i].x, right[i].y);
      path.closePath();
      return path;
    };
    const leg = band(0);
    const alpha = clamp(k * 7, 0, 1);
    const shade = this.coat.crease ? 0.22 : 0.42;
    const bodyFur = (target = ctx) => this.furFill(target, g.bodyX, -g.bodyH * 0.5, Math.max(g.botW, g.bodyH * 0.6) * 1.6);

    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.save();
    this.softShadow(ctx, 5, shade, 1.2);
    ctx.fillStyle = bodyFur();
    ctx.fill(leg);
    ctx.restore();
    if (this.coat.feet) {
      // 袜子：沿着腿从身体毛色平滑过渡到脚的颜色
      const fc = this.feetTone.front[1];
      const rgba = (a: number) => `rgba(${(fc >> 16) & 255},${(fc >> 8) & 255},${fc & 255},${a})`;
      const g0 = at(0.46), g1 = at(0.74);
      const sock = ctx.createLinearGradient(g0.x, g0.y, g1.x, g1.y);
      sock.addColorStop(0, rgba(0));
      sock.addColorStop(0.6, rgba(0.75));
      sock.addColorStop(1, rgba(1));
      ctx.fillStyle = sock;
      ctx.fill(leg);
    }
    // 腿朝向脸的那一侧：一道毛流线，舔过的地方湿亮
    ctx.save();
    ctx.clip(leg);
    const inner = (u: number, inset: number) => {
      const p = at(u), t = tangent(u), w = width(u) * inset;
      // 朝头的一侧 = 法线指向 -d
      const nx = -t.y, ny = t.x;
      const sgn = nx * -d >= 0 ? 1 : -1;
      return { x: p.x + nx * w * sgn, y: p.y + ny * w * sgn };
    };
    ctx.strokeStyle = this.coat.sheen;
    ctx.globalAlpha *= 0.3;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 2; i <= N - 2; i++) {
      const q = inner(i / N, 0.55);
      if (i === 2) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
    if (this.legShine > 0.02) {
      ctx.globalAlpha = alpha * this.legShine * 0.85;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 1.3;
      for (const [u0, u1, inset] of [[0.42, 0.56, 0.5], [0.5, 0.62, 0.2]] as const) {
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) {
          const q = inner(lerp(u0, u1, i / 6), inset);
          if (i === 0) ctx.moveTo(q.x, q.y);
          else ctx.lineTo(q.x, q.y);
        }
        ctx.stroke();
      }
    }
    ctx.restore();

    // 脚掌：脚底朝外，粉色肉垫；被撞见时脚趾吓得张开
    const tip = tangent(1);
    const ang = Math.atan2(tip.y, tip.x) + Math.PI / 2;
    const spread = 1 + 0.32 * this.legFreeze;
    ctx.save();
    ctx.translate(foot.x + tip.x * 4, foot.y + tip.y * 4);
    ctx.rotate(ang);
    ctx.save();
    this.softShadow(ctx, 3, shade * 0.8, 0.8);
    ctx.fillStyle = this.furFill(ctx, 0, 0, 12, this.feetTone);
    ctx.beginPath();
    ctx.ellipse(0, 0, 9.6 * pk * (1 + 0.1 * this.legFreeze), 9.4 * pk, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    const beans = clamp((k - 0.55) / 0.3, 0, 1);
    if (beans > 0) {
      ctx.globalAlpha *= beans;
      ctx.fillStyle = this.coat.bean;
      ctx.beginPath();
      ctx.ellipse(0, 2.6 * pk, 4.2 * pk, 3.4 * pk, 0, 0, TAU);
      ctx.fill();
      for (const [x, y] of [[-5, -2.4], [-1.8, -5.3], [1.8, -5.3], [5, -2.4]]) {
        ctx.beginPath();
        ctx.ellipse(x * pk * spread, (y - (spread - 1) * 2) * pk, 1.7 * pk, 2 * pk, x * 0.06 * spread, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
    // 膝部沿用整条腿的毛色，到腹线前渐隐，透出坐姿原有的腹毛和前爪。
    if (!this.haunchFur) {
      const swatch = document.createElement('canvas');
      swatch.width = swatch.height = 64;
      this.haunchFur = swatch.getContext('2d')!;
    }
    const fur = this.haunchFur;
    const radius = Math.max(haunch.rx, haunch.ry) + 1;
    const x = haunch.x - radius, y = haunch.y - radius;
    const size = radius * 2, scale = fur.canvas.width / size;
    fur.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
    fur.globalCompositeOperation = 'copy';
    fur.fillStyle = bodyFur(fur);
    fur.fillRect(x, y, size, size);
    const fade = fur.createLinearGradient(0, knee.y + width(0) * 0.8, 0, -g.bodyH * 0.045);
    fade.addColorStop(0, '#000');
    fade.addColorStop(0.25, 'rgba(0,0,0,0.85)');
    fade.addColorStop(0.75, 'rgba(0,0,0,0.15)');
    fade.addColorStop(1, 'transparent');
    fur.globalCompositeOperation = 'destination-in';
    fur.fillStyle = fade;
    fur.fillRect(x, y, size, size);
    ctx.beginPath();
    ctx.ellipse(haunch.x, haunch.y, haunch.rx, haunch.ry, haunch.rot, 0, TAU);
    ctx.clip();
    ctx.drawImage(fur.canvas, x, y, size, size);
    ctx.restore();
  }

  // ═════════════════════════════ 小毛毯 ═════════════════════════════

  /** 跟随大脑给的覆盖高度；猫醒来、毯子被收走时往下滑着淡出。 */
  private updateBlanket(dt: number, s: PetState) {
    const bl = s.blanket;
    if (bl) {
      this.blanket = damp(this.blanket, bl.cover, bl.cover > this.blanket ? 16 : 7, dt);
      this.blanketAlpha = Math.min(1, this.blanketAlpha + dt * 6);
      this.blanketSlide = 0;
      this.blanketColor = bl.color;
    } else if (this.blanketAlpha > 0) {
      // 先整块滑到脚边堆成一条，再淡出。半透明的毯子会把身体透出来。
      this.blanketSlide = Math.min(1, this.blanketSlide + dt / 0.5);
      this.blanketAlpha = 1 - easeInOut(clamp((this.blanketSlide - 0.66) / 0.34, 0, 1));
      if (this.blanketSlide >= 1) this.blanket = this.blanketAlpha = 0;
    }
    this.snug = damp(this.snug, bl?.tucked ? 1 : 0, bl?.tucked ? 1.8 : 5, dt);
    this.tuckTail = damp(this.tuckTail, bl && bl.cover > 0.45 ? 1 : 0, 3.2, dt);
  }

  /** 毯子盖到的最高处：塞在下巴底下，头画在毯子上面，所以边缘藏得住。 */
  private blanketTop(): number {
    const g = this.g;
    return g.headY + HEAD_RY * this.b.headScale * 0.42;
  }

  blanketReach(point: Vec2): number | null {
    const s = this.st;
    if (!s || this.lie < 0.8 || this.profile > 0.2 || this.nest.visible) return null;
    const g = this.g;
    const lx = (point.x - PET_X) / S;
    const ly = (point.y - (GROUND_Y - s.airborne)) / S + FOOT_LIFT - g.hopY;
    if (Math.abs(lx - g.bodyX) > g.botW * 1.12 + 22) return null;
    const bottom = FOOT_LIFT;
    const top = this.blanketTop();
    if (ly > bottom + 46 || ly < top - 36) return null;
    return clamp((bottom - ly) / (bottom - top), 0, 1);
  }

  private drawBlanket(ctx: CanvasRenderingContext2D) {
    const alpha = this.blanketAlpha;
    if (this.blanket < 0.01 || alpha <= 0.01) return;
    const slide = this.blanketSlide;
    const k = this.blanket * (1 - easeInOut(clamp(slide / 0.7, 0, 1)));
    const g = this.g;
    const pal = BLANKETS[this.blanketColor % BLANKETS.length];
    // 被拎起来时毯子从脚下掉出去
    const bottom = FOOT_LIFT + 44 * this.dangle * slide * slide;
    const top = lerp(bottom - 7, this.blanketTop(), k);
    const cx = g.bodyX;
    const bw = (g.botW * 1.12 + 11) * (0.86 + 0.14 * k);
    const tw = lerp(bw * 0.92, g.topW + 15, k);
    const h = Math.max(4, bottom - top);
    const breathe = this.snug * Math.sin(this.breath) * 0.6;

    // 轮廓：上沿从胸口微微拱起，两侧顺着身体垂下来，下摆在地上铺开一点
    const path = new Path2D();
    path.moveTo(cx - tw, top + 5);
    path.quadraticCurveTo(cx, top - 6 - breathe, cx + tw, top + 5);
    path.bezierCurveTo(cx + tw + 9, top + h * 0.35, cx + bw + 4, bottom - h * 0.3, cx + bw + 6, bottom - 3);
    path.quadraticCurveTo(cx + bw + 7, bottom + 2.5, cx + bw - 2, bottom + 2.5);
    // 下摆：几道软软的波浪
    const waves = 6;
    for (let i = 1; i <= waves; i++) {
      const x0 = cx + bw - 2 - ((2 * bw - 4) * i) / waves;
      const xm = x0 + (2 * bw - 4) / waves / 2;
      path.quadraticCurveTo(xm, bottom + (i % 2 ? 4.5 : 1.5), x0, bottom + 2.5);
    }
    path.quadraticCurveTo(cx - bw - 7, bottom + 2.5, cx - bw - 6, bottom - 3);
    path.bezierCurveTo(cx - bw - 4, bottom - h * 0.3, cx - tw - 9, top + h * 0.35, cx - tw, top + 5);
    path.closePath();

    ctx.save();
    ctx.globalAlpha *= alpha;
    // 底色 + 柔和投影，把毯子和身体分开
    ctx.save();
    this.softShadow(ctx, 7, 0.28, 1.5);
    const fill = ctx.createLinearGradient(cx, top - 6, cx, bottom + 4);
    fill.addColorStop(0, pal.light);
    fill.addColorStop(0.55, pal.base);
    fill.addColorStop(1, pal.shade);
    ctx.fillStyle = fill;
    ctx.fill(path);
    ctx.restore();

    ctx.save();
    ctx.clip(path);
    // 两侧和下摆的阴影：毯子是搭在身上的，边缘往下垂
    const side = ctx.createRadialGradient(cx, top + h * 0.2, Math.max(4, tw * 0.5), cx, top + h * 0.35, bw * 1.25);
    side.addColorStop(0, 'rgba(0,0,0,0)');
    side.addColorStop(1, 'rgba(60,40,30,0.22)');
    ctx.fillStyle = side;
    ctx.fillRect(cx - bw - 12, top - 10, bw * 2 + 24, h + 20);

    // 条纹：顺着身体的弧度弯
    const curve = (y: number, lift: number) => {
      ctx.beginPath();
      ctx.moveTo(cx - bw - 12, y);
      ctx.quadraticCurveTo(cx, y - lift, cx + bw + 12, y);
    };
    const lift = (y: number) => 8 * (1 - (y - top) / (h + 6));
    ctx.strokeStyle = pal.stripe;
    for (const f of [0.38, 0.5, 0.74]) {
      const y = top + h * f;
      ctx.lineWidth = f === 0.5 ? 1.6 : 3.6;
      curve(y, lift(y));
      ctx.stroke();
    }

    // 针织纹理：一行行小 V 字针脚
    ctx.strokeStyle = pal.stitch;
    ctx.lineWidth = 0.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const rowGap = 3.6;
    const colGap = 4.2;
    for (let y = top + 8; y < bottom + 4; y += rowGap) {
      const l = lift(y);
      for (let x = cx - bw - 8; x < cx + bw + 8; x += colGap) {
        const u = (x - cx) / (bw + 12);
        const yy = y - l * (1 - u * u);
        ctx.moveTo(x - 1.5, yy - 1.3);
        ctx.lineTo(x, yy + 0.9);
        ctx.lineTo(x + 1.5, yy - 1.3);
      }
    }
    ctx.stroke();

    // 两道垂下来的褶子
    ctx.strokeStyle = 'rgba(70,45,35,0.10)';
    ctx.lineWidth = 4;
    for (const d of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + d * tw * 0.45, top + 6);
      ctx.quadraticCurveTo(cx + d * bw * 0.62, top + h * 0.55, cx + d * bw * 0.55, bottom + 3);
      ctx.stroke();
    }

    // 上沿翻折的罗纹边
    const cuff = new Path2D();
    cuff.moveTo(cx - tw - 3, top + 4);
    cuff.quadraticCurveTo(cx, top - 7 - breathe, cx + tw + 3, top + 4);
    cuff.lineTo(cx + tw + 4, top + 11);
    cuff.quadraticCurveTo(cx, top + 1 - breathe, cx - tw - 4, top + 11);
    cuff.closePath();
    ctx.fillStyle = pal.cuff;
    ctx.fill(cuff);
    ctx.save();
    ctx.clip(cuff);
    ctx.strokeStyle = pal.stitch;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let x = cx - tw - 4; x <= cx + tw + 4; x += 3) {
      const u = (x - cx) / (tw + 4);
      const y0 = top + 5 - 9 * (1 - u * u) * 0.65;
      ctx.moveTo(x, y0 - 4);
      ctx.lineTo(x, y0 + 7);
    }
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    // 下摆两角各缀一颗小毛球
    if (k > 0.35) {
      const pom = clamp((k - 0.35) / 0.3, 0, 1);
      for (const d of [-1, 1]) {
        const px = cx + d * (bw + 5), py = bottom - 1;
        ctx.fillStyle = pal.stripe;
        ctx.beginPath();
        ctx.arc(px, py, 3.4 * pom, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath();
        ctx.arc(px - 1, py - 1.2, 1.3 * pom, 0, TAU);
        ctx.fill();
      }
    }
    // 细细的边线，在白色标题栏上也看得清
    ctx.strokeStyle = pal.edge;
    ctx.lineWidth = 0.9;
    ctx.stroke(path);
    ctx.restore();
  }

  crownAt(point: Vec2, holding: boolean): number | null {
    if (!this.st) return null;
    const g = this.g, sq = this.squash.value, hs = this.b.headScale;
    // 逆转绘制时的移动、挤压、倾头、幼猫头身比。猫抬高下巴时，手仍可停在原地。
    const dx = (point.x - PET_X) * Math.sqrt(sq) / S - g.headX;
    const dy = ((point.y - GROUND_Y + this.st.airborne) / S + FOOT_LIFT - g.hopY) / sq - g.headY;
    const cos = Math.cos(g.headAngle), sin = Math.sin(g.headAngle);
    const x = (dx * cos + dy * sin) / hs;
    const y = (dy * cos - dx * sin) / hs;
    if (Math.abs(x) > (holding ? 48 : 43) || y > (holding ? 23 : 2)) return null;
    const hairline = -HEAD_RY * Math.sqrt(Math.max(0, 1 - (x / HEAD_RX) ** 2));
    if (y < hairline - (holding ? 11 : 8)) return null;
    return clamp(x / 36, -1, 1);
  }

  hitTest(x: number, y: number): HitZone | null {
    const zone = this.bodyHit(x, y), trick = this.trick;
    if (!zone || !trick) return zone;
    // 引体向上卡住时，点哪儿都算托它一把。走钢丝时点哪边，就从哪边扶。
    if (trick.id === 'chinUp' && !trick.helped && trick.t >= STUCK_SPAN[0] && trick.t < STUCK_SPAN[1]) return 'lift';
    if (trick.id === 'tightrope' && trick.t >= ROPE_SPAN[0] && trick.t < ROPE_SPAN[1]) return 'nudge';
    return zone;
  }

  private bodyHit(x: number, y: number): HitZone | null {
    const s = this.st;
    if (!s) return null;
    const g = this.g;
    let lx = (x - PET_X) / S - this.hangSide * 10 * this.hangAmt;
    let ly = (y - (GROUND_Y - s.airborne)) / S + FOOT_LIFT - 64 * this.hangAmt;
    if (this.trick?.id === 'airDry' && this.trick.t >= DRY_SPAN[0] && this.trick.t < DRY_SPAN[1] && pinHit(lx, ly)) return 'pin';
    if (this.sag.drop || this.sag.swing) {
      const { drop, swing, pivot } = this.sag;
      const c = Math.cos(swing), sn = Math.sin(swing), dx = lx - pivot;
      lx = dx * c + ly * sn + pivot;
      ly = ly * c - dx * sn - drop;
    }
    if (this.bellyRoll > 0.05) {
      const ang = -this.bellySide * 0.46 * this.bellyRoll;
      const ty = ly - 4 * this.bellyRoll;
      const c = Math.cos(ang), sn = Math.sin(ang);
      const rx = lx * c - ty * sn;
      const ry = lx * sn + ty * c;
      lx = rx;
      ly = ry;
    }
    const sq = this.squash.value;
    const hy = g.headY * sq + g.hopY;
    const inEll = (cx: number, cy: number, rx: number, ry: number) => ((lx - cx) / rx) ** 2 + ((ly - cy) / ry) ** 2 <= 1;
    const hs = this.b.headScale;
    if (this.gum && this.gum.radius > 3 && this.trick?.gum &&
        Math.hypot(lx * Math.sqrt(sq) - this.gum.x, (ly - g.hopY) / sq - this.gum.y) <= this.gum.radius) return 'gum';
    if (this.trick) {
      const px = lx * Math.sqrt(sq), py = (ly - g.hopY) / sq;
      const soul = soulTarget(this.trick, this.lips);
      if (soul && Math.hypot(px - soul.x, py - soul.y) <= 20) return 'soul';
      if (slipHit(this.trick, px, py) && (s.trick?.redraws ?? 0) < MAX_REDRAWS) return 'slip';
    }
    if (inEll(g.headX, hy - 6 * hs, 54 * hs, 52 * hs)) return 'head';
    if (this.bellyRoll > 0.65 && inEll(g.bodyX, -g.bodyH * 0.46 * sq + g.hopY, g.botW * 0.92, g.bodyH * 0.46 * sq)) {
      return 'belly';
    }
    if (this.trick && [this.pawL, this.pawR].some(paw =>
      inEll(paw.x.value / Math.sqrt(sq), paw.y.value * sq + g.hopY, 12 * this.b.pawScale, 10 * this.b.pawScale))) return 'body';
    if (this.nest.holding) {
      if (inEll(24 * this.nest.side * this.nest.curl, -34, 58, 52)) return 'body';
      if (Math.abs(lx) < BED_HALF && ly > rimAt(lx) - 6 && ly < 8) return 'body';
    }
    const p = this.profile, torso = PROFILE.torso;
    const cy = lerp(-g.bodyH * g.chestStretch / 2, torso.y + g.torsoY, p);
    const cx = lerp(g.bodyX - g.chestShear * g.bodyH / 2, torso.x * this.bodySide, p);
    const slope = this.stretch.bow > 0 ? -(lx * this.bodySide + 8) * g.torsoPitch * p : 0;
    if (inEll(cx, (cy + slope) * sq + g.hopY, lerp(g.botW + 8, torso.rx, p), lerp(g.bodyH * g.chestStretch / 2 + 8, torso.ry, p) * sq)) return 'body';
    for (const p of g.tailPts) {
      if (Math.hypot(lx - p.x, ly - (p.y * sq + g.hopY)) < 10) return 'tail';
    }
    return null;
  }

  // ═════════════════════════════ 绘制 ═════════════════════════════

  /**
   * 不透明时直接画在目标画布上，省掉一整块离屏画布的清空和回贴。
   * 只有整只猫要半透明（串门/换班的淡入淡出）时才先画到离屏画布再整体贴回，
   * 这样身体各部件重叠处不会透出叠加的深浅；离屏画布只包住猫所在的舞台区域，
   * 在铺满桌面的特效层里也不会变成整屏大小。
   */
  draw(ctx: CanvasRenderingContext2D) {
    if (!this.st) return;
    if (ctx.globalAlpha >= 0.999) {
      ctx.save();
      resetPaintState(ctx);
      this.paint(ctx);
      ctx.restore();
      return;
    }
    // 舞台区域（四周留出钓线、钓获飞出的余量）换算到设备像素，和画布求交
    const m = ctx.getTransform();
    const canvas = ctx.canvas;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [sx, sy] of [[-STAGE_W, -STAGE_H / 2], [STAGE_W * 2, -STAGE_H / 2], [-STAGE_W, STAGE_H * 1.5], [STAGE_W * 2, STAGE_H * 1.5]]) {
      const x = m.a * sx + m.c * sy + m.e, y = m.b * sx + m.d * sy + m.f;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(canvas.width, Math.ceil(x1)); y1 = Math.min(canvas.height, Math.ceil(y1));
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) return;
    // 只增不减，避免每帧重新分配；每次只清空用到的那一块
    const off = this.off ??= document.createElement('canvas');
    if (off.width < w) off.width = w;
    if (off.height < h) off.height = h;
    const o = off.getContext('2d')!;
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.clearRect(0, 0, w, h);
    o.setTransform(m.a, m.b, m.c, m.d, m.e - x0, m.f - y0);
    this.paint(o);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(off, 0, 0, w, h, x0, y0, w, h);
    ctx.restore();
  }

  private paint(o: CanvasRenderingContext2D) {
    // 钓上来的东西和「吃」动作的小鱼干在同一层（猫身后），交接时不会换层闪一下。
    this.drawPrize();
    this.rodTip = null;
    this.drawDisplayedTreasure(o);
    this.drawCat(o);
    this.drawFocusReward(o);
    this.drawFishingLine(o);
  }

  // ═════════════════════════════ 钓鱼 ═════════════════════════════

  /** 记住最近的钓鱼状态，被打断时淡出；鱼竿角度和弯曲经过阻尼。 */
  private updateFishing(dt: number, s: PetState) {
    const live = s.fishing;
    if (live) {
      if (live.phase !== this.fishingPhase) {
        // 换阶段：记下鱼线末端和钓获此刻的位置，下一段从这里接着走。
        this.lineFrom = this.lineEnd;
        this.prizeFrom = this.prizeAt;
        this.fishingPhase = live.phase;
      }
      this.fishing = live;
      this.fishingFade = 1;
    } else if (this.fishing) {
      // 钓到的小鱼干已经交给「吃」动作：鱼竿早已收好，直接结束。
      const handedOff = this.fishing.phase === 'getup' && this.fishing.prize === 'fish' && s.activity === 'eat';
      this.fishingFade = handedOff ? 0 : Math.max(0, this.fishingFade - dt / 0.2);
      if (this.fishingFade <= 0) {
        this.fishing = null;
        this.fishingPhase = null;
        this.lineEnd = this.lineFrom = this.prizeAt = this.prizeFrom = null;
      }
    }
    const f = this.fishing;
    if (!f) return;
    const u = f.progress;
    const easeOut = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 3;
    let phi = 0.95, bend = 0;
    switch (f.phase) {
      case 'windup': phi = lerp(0.95, 0.58, easeInOut(u)); break;
      case 'cast': phi = u < CAST_RELEASE ? lerp(0.58, 1.22, easeOut(u / CAST_RELEASE)) : lerp(1.22, 0.95, easeInOut((u - CAST_RELEASE) / (1 - CAST_RELEASE))); break;
      case 'wait': phi = 0.95 + 0.018 * Math.sin(f.time * 1.3) + f.dip * 0.14; bend = f.dip * 0.35; break;
      case 'bite': phi = 0.95 + 0.25 * easeInOut(clamp(f.time / 0.2, 0, 1)); bend = 0.9 * easeInOut(clamp(f.time / 0.2, 0, 1)); break;
      // 扬竿不扬到竖直：竿尖始终在身体外侧，挂在线上的钓获不会扫到猫身上（宽体型的大橘也留出余量）。
      case 'yank': phi = u < 0.45 ? lerp(1.2, 0.8, easeOut(u / 0.45)) : lerp(0.8, 0.86, easeInOut((u - 0.45) / 0.55)); bend = lerp(0.9, -0.25, easeOut(u / 0.3)) * (1 - easeInOut(clamp((u - 0.3) / 0.7, 0, 1))); break;
      case 'fly': phi = lerp(0.86, 0.95, easeInOut(u)); break;
      case 'stare': phi = 0.86 + 0.09 * easeInOut(clamp(f.time / 0.6, 0, 1)); break;
      case 'reel': phi = 0.95; break;
    }
    // 竿子轻、反应快，阻尼取得高一些；只为抹平阶段交界和被打断时的跳变。
    this.rodPhi = damp(this.rodPhi, phi, 26, dt);
    this.rodBend = damp(this.rodBend, bend, 22, dt);
  }

  /** 鱼竿露出来多少：掏竿时从爪子里伸出来，收竿时缩回去。 */
  private rodReveal(f: FishingState) {
    const u = f.progress;
    switch (f.phase) {
      case 'walk':
      case 'getup': return 0;
      case 'ready': return easeInOut(clamp((u - SETTLE_END * 0.6) / (1 - SETTLE_END * 0.6), 0, 1));
      case 'fly': return f.prize === 'none' ? 1 : 1 - easeInOut(clamp((u - 0.35) / 0.6, 0, 1));
      case 'inspect':
      case 'toss': return 0;
      case 'reel': return 1 - easeInOut(clamp((u - 0.5) / 0.5, 0, 1));
      default: return 1;
    }
  }

  /** 竿子画在猫自己的坐标系里，握点就是握竿爪子此刻的实际位置。 */
  private drawRod(ctx: CanvasRenderingContext2D) {
    const f = this.fishing;
    if (!f) return;
    const reveal = this.rodReveal(f);
    if (reveal <= 0.01) return;
    const side = f.side;
    const paw = side > 0 ? this.pawR : this.pawL;
    const grip = { x: paw.x.value, y: paw.y.value };
    const phi = this.rodPhi;
    const dir = { x: side * Math.sin(phi), y: -Math.cos(phi) };
    const normal = { x: side * Math.cos(phi), y: Math.sin(phi) }; // 朝下、朝外，鱼拽竿子的方向
    const len = 112 * reveal;
    const bend = this.rodBend;
    const butt = { x: grip.x - dir.x * 19 * reveal, y: grip.y - dir.y * 19 * reveal };
    const tip = {
      x: grip.x + dir.x * len * (1 - 0.08 * Math.abs(bend)) + normal.x * bend * len * 0.24,
      y: grip.y + dir.y * len * (1 - 0.08 * Math.abs(bend)) + normal.y * bend * len * 0.24,
    };
    const mid = {
      x: grip.x + dir.x * len * 0.5 + normal.x * bend * len * 0.1,
      y: grip.y + dir.y * len * 0.5 + normal.y * bend * len * 0.1,
    };
    ctx.save();
    ctx.globalAlpha *= this.fishingFade;
    ctx.lineCap = 'round';
    // 竹竿：深色描边 + 竹黄色主体，从粗到细；两节竹节。
    const stroke = (w: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(butt.x, butt.y);
      ctx.quadraticCurveTo(mid.x, mid.y, tip.x, tip.y);
      ctx.stroke();
    };
    stroke(3.6, 'rgba(78,52,24,0.85)');
    stroke(2.2, '#d6ad6a');
    ctx.strokeStyle = 'rgba(110,74,32,0.7)';
    ctx.lineWidth = 0.9;
    for (const k of [0.38, 0.68]) {
      const p = { x: lerp(lerp(butt.x, mid.x, k), lerp(mid.x, tip.x, k), k), y: lerp(lerp(butt.y, mid.y, k), lerp(mid.y, tip.y, k), k) };
      ctx.beginPath();
      ctx.moveTo(p.x - normal.x * 1.6, p.y - normal.y * 1.6);
      ctx.lineTo(p.x + normal.x * 1.6, p.y + normal.y * 1.6);
      ctx.stroke();
    }
    // 竿尖的小线圈
    ctx.fillStyle = '#5b3d1c';
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 1.1, 0, TAU);
    ctx.fill();
    ctx.restore();
    this.rodTip = ctx.getTransform().transformPoint(new DOMPoint(tip.x, tip.y));
  }

  /** 舞台坐标里的竿尖；鱼竿还没画出来时为 null。 */
  private rodTipStage(ctx: CanvasRenderingContext2D): Vec2 | null {
    if (!this.rodTip) return null;
    const p = ctx.getTransform().inverse().transformPoint(this.rodTip);
    return { x: p.x, y: p.y };
  }

  /** 钓上来的东西此刻在哪（舞台坐标），以及是否还挂在线上。 */
  private prizePose(f: FishingState, end: Vec2 | null): { at: Vec2; rot: number; hanging: boolean } | null {
    if (f.prize === 'none') return null;
    const u = f.progress;
    const landAt = { x: f.land.x, y: f.land.y - (f.prize === 'fish' ? 6 : 4) };
    const mouthAt = { x: this.anchors.mouth.x + f.side * MOUTH_FISH.dx, y: this.anchors.mouth.y + MOUTH_FISH.dy };
    const hangRot = f.prize === 'fish' ? f.side * (Math.PI / 2) : Math.PI;
    const holdRot = f.side * MOUTH_FISH.rot;
    switch (f.phase) {
      case 'yank': {
        if (!end) return null;
        const wiggle = Math.sin(f.time * 26) * 0.35 * (1 - u);
        return { at: { x: end.x, y: end.y + (f.prize === 'fish' ? 24 : 12) }, rot: hangRot + wiggle, hanging: true };
      }
      case 'fly': {
        const e = easeInOut(u);
        if (f.prize === 'fish') {
          const from = this.prizeFrom ?? mouthAt;
          // 小鱼干从窗外划出一道轻快的弧线，在猫身前直接落进张开的嘴里。
          const at = { x: lerp(from.x, mouthAt.x, e), y: lerp(from.y, mouthAt.y, e) - 95 * Math.sin(Math.PI * e) };
          return { at, rot: lerp(hangRot, holdRot, e) - f.side * Math.PI * Math.sin(Math.PI * e) * (1 - e), hanging: false };
        }
        const from = this.prizeFrom ?? landAt;
        // 虫子只是轻轻一荡，落到腿上。
        const at = { x: lerp(from.x, landAt.x, e), y: lerp(from.y, landAt.y, e) - 24 * Math.sin(Math.PI * e) };
        return { at, rot: hangRot * (1 - e) - f.side * TAU * 0.75 * Math.sin(Math.PI * e) * (1 - e), hanging: false };
      }
      case 'getup':
        return f.prize === 'fish' || isTreasurePrize(f.prize) ? { at: f.prize === 'fish' ? mouthAt : landAt, rot: f.prize === 'fish' ? holdRot : 0, hanging: false } : null;
      case 'inspect':
        return { at: { x: landAt.x + Math.sin(f.time * 9) * 0.5, y: landAt.y }, rot: Math.sin(f.time * 5) * 0.08, hanging: false };
      case 'toss': {
        if (u < TOSS_CONTACT) return { at: landAt, rot: 0, hanging: false };
        const k = clamp((u - TOSS_CONTACT) / (0.9 - TOSS_CONTACT), 0, 1);
        if (k >= 1) return null; // 已经落回水里
        // 从腿上被拨出去，划一道小弧线掉回窗外的水里。
        const at = { x: lerp(landAt.x, f.splash.x, k), y: lerp(landAt.y, f.splash.y, k * k) - 26 * Math.sin(Math.PI * Math.min(k * 1.6, 1)) };
        return { at, rot: f.side * k * TAU, hanging: false };
      }
      default:
        return null;
    }
  }

  /** 钓上来的小鱼干和虫子都画在猫身前，飞入嘴里和落腿时不会被猫遮挡。 */
  private drawPrize() {
    this.prizeAt = null;
  }

  private drawDisplayedTreasure(ctx: CanvasRenderingContext2D) {
    const treasure = this.st.displayTreasure;
    if (!treasure || this.treasureAlpha <= 0.01) return;
    const x = PET_X - 68;
    const y = GROUND_Y - 7;
    ctx.save();
    ctx.globalAlpha = 0.22 * this.treasureAlpha;
    ctx.fillStyle = '#241b2b';
    ctx.beginPath();
    ctx.ellipse(x, GROUND_Y - 1, 13, 3.2, 0, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 0.94 * this.treasureAlpha;
    drawTreasureShape(ctx, treasure, x, y, Math.sin(this.t * 0.8) * 0.035, this.t);
    ctx.restore();
  }

  private drawFocusReward(ctx: CanvasRenderingContext2D) {
    const reward = this.st.focusReward ?? 0;
    if (reward <= 0.01) return;
    const rise = (1 - reward) * 26;
    const fx = PET_X + 54;
    const fy = GROUND_Y - 124 - rise + Math.sin(this.t * 6) * 3;
    ctx.save();
    ctx.globalAlpha = Math.min(1, reward * 2.5);
    ctx.shadowColor = 'rgba(255, 212, 86, 0.9)';
    ctx.shadowBlur = 12;
    drawFishShape(ctx, fx, fy, Math.sin(this.t * 4) * 0.08, 0.56, this.st.facing);
    ctx.restore();
  }

  private paintPrize(ctx: CanvasRenderingContext2D, f: FishingState, pose: { at: Vec2; rot: number; hanging: boolean }, emerging: boolean) {
    if (f.prize === 'none') return;
    ctx.save();
    ctx.globalAlpha *= this.fishingFade;
    if (emerging) {
      // 从水里冒出来：水面以下的部分看不见。
      ctx.beginPath();
      ctx.rect(pose.at.x - 60, pose.at.y - 80, 120, f.float.y - (pose.at.y - 80));
      ctx.clip();
    }
    if (f.prize === 'fish') drawFishShape(ctx, pose.at.x, pose.at.y, pose.rot, 1, f.side);
    else if (f.prize === 'bug') drawBug(ctx, pose.at.x, pose.at.y, pose.rot, f.time, pose.hanging || f.phase === 'toss');
    else drawTreasureShape(ctx, f.prize, pose.at.x, pose.at.y, pose.rot, f.time);
    ctx.restore();
  }

  /** 画在猫前面：鱼线、浮漂、涟漪和水花，全部由阶段与时间推出来，不另存粒子。 */
  private drawFishingLine(ctx: CanvasRenderingContext2D) {
    const f = this.fishing;
    if (!f) return;
    const tip = this.rodTipStage(ctx);
    const water = f.float;
    const u = f.progress;
    const hang = (len: number) => tip && { x: tip.x + Math.sin(f.time * 3.1) * 1.2, y: tip.y + len };
    let end: Vec2 | null = null;
    let sag = 4;
    let underwater = false;
    switch (f.phase) {
      case 'ready':
      case 'windup':
        end = hang(13 * this.rodReveal(f));
        sag = 0;
        break;
      case 'cast':
        if (u < CAST_RELEASE || !tip) {
          end = hang(13);
          sag = 0;
        } else {
          const e = easeInOut((u - CAST_RELEASE) / (1 - CAST_RELEASE));
          const from = { x: tip.x, y: tip.y + 13 };
          end = { x: lerp(from.x, water.x, e), y: lerp(from.y, water.y, e) - 30 * Math.sin(Math.PI * e) };
          sag = 10 * (1 - e);
        }
        break;
      case 'wait':
        end = { x: water.x, y: water.y + Math.sin(f.time * 2.4) * 0.7 + f.dip * 7 };
        break;
      case 'bite':
        end = { x: water.x, y: water.y + f.dip * 13 };
        sag = 0;
        underwater = f.dip > 0.5;
        break;
      case 'yank': {
        const from = this.lineFrom ?? { x: water.x, y: water.y + 13 };
        const target = hang(12);
        const e = 1 - (1 - u) ** 3;
        end = target ? { x: lerp(from.x, target.x, e), y: lerp(from.y, target.y, e) } : from;
        sag = 0;
        break;
      }
      case 'fly':
      case 'stare':
        end = tip && { x: tip.x + Math.sin(f.time * 5) * 4 * Math.exp(-f.time * 1.4), y: tip.y + 12 * this.rodReveal(f) };
        sag = 0;
        break;
      case 'reel': {
        const target = hang(12 * this.rodReveal(f));
        const from = this.lineFrom ?? target;
        const e = easeInOut(clamp(u / 0.5, 0, 1));
        end = from && target ? { x: lerp(from.x, target.x, e), y: lerp(from.y, target.y, e) } : target;
        sag = 4 * (1 - e);
        break;
      }
      default:
        end = null;
    }
    this.lineEnd = end;
    if (f.prize !== 'none') {
      const pose = this.prizePose(f, end);
      this.prizeAt = pose?.at ?? null;
      if (pose) this.paintPrize(ctx, f, pose, f.phase === 'yank');
    }
    ctx.save();
    ctx.globalAlpha *= this.fishingFade;
    this.drawRipples(ctx, f);
    if (tip && end && this.rodReveal(f) > 0.01) {
      const mid = { x: (tip.x + end.x) / 2, y: (tip.y + end.y) / 2 + sag };
      ctx.lineCap = 'round';
      // 浅色描边垫底：深色窗口上也看得见鱼线。
      for (const [w, c] of [[1.9, 'rgba(255,255,255,0.45)'], [0.85, 'rgba(46,40,52,0.85)']] as const) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(tip.x, tip.y);
        ctx.quadraticCurveTo(mid.x, mid.y, end.x, end.y);
        ctx.stroke();
      }
      const floating = f.phase === 'wait' || f.phase === 'bite' || (f.phase === 'cast' && u >= 0.999);
      // 竿子刚掏出来时浮漂跟着渐显，不先贴在肚皮上冒出来。
      if (f.phase === 'ready') ctx.globalAlpha *= clamp((this.rodReveal(f) - 0.3) / 0.3, 0, 1);
      if (!underwater) drawFloat(ctx, end, floating ? water.y : null);
    }
    ctx.restore();
  }

  /** 水面涟漪与水花：入水、轻啄、咬钩、扬竿、虫子落水时各来一下。 */
  private drawRipples(ctx: CanvasRenderingContext2D, f: FishingState) {
    const ring = (at: Vec2, r: number, alpha: number) => {
      if (alpha <= 0.01) return;
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = `rgba(255,255,255,${0.55 * alpha})`;
      ctx.beginPath();
      ctx.ellipse(at.x, at.y + 1, r, r * 0.3, 0, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = `rgba(70,130,190,${0.6 * alpha})`;
      ctx.stroke();
    };
    const drops = (at: Vec2, t: number, n: number, power: number) => {
      if (t < 0 || t > 0.55) return;
      ctx.fillStyle = `rgba(120,180,230,${0.8 * (1 - t / 0.55)})`;
      for (let i = 0; i < n; i++) {
        const a = Math.PI * (0.18 + 0.64 * (i / Math.max(1, n - 1)));
        const v = power * (0.75 + 0.25 * Math.sin(i * 7.3));
        const x = at.x + Math.cos(a) * v * t * 1.4;
        const y = at.y - Math.sin(a) * v * t + 70 * t * t;
        ctx.beginPath();
        ctx.arc(x, y, 1.3, 0, TAU);
        ctx.fill();
      }
    };
    const water = f.float;
    if (f.phase === 'wait' || f.phase === 'bite') {
      // 浮漂四周一圈圈慢慢散开的涟漪；轻啄和咬钩时更密更大。
      for (let i = 0; i < 2; i++) {
        const k = ((f.time * 0.55 + i * 0.5) % 1);
        ring(water, 5 + k * 14, (1 - k) * (0.45 + f.dip));
      }
      if (f.phase === 'wait') {
        drops(water, f.time, 5, 30);
        ring(water, 4 + f.time * 40, 1 - f.time / 0.6);
      }
      if (f.phase === 'bite') ring(water, 4 + f.time * 36, 1 - f.time / 0.5);
    }
    if (f.phase === 'yank') {
      drops(water, f.time, 7, 46);
      ring(water, 5 + f.time * 44, 1 - f.time / 0.45);
    }
    if (f.phase === 'toss') {
      const since = f.time - 0.9 * FISHING_SECONDS.toss;
      if (since >= 0) {
        drops(f.splash, since, 5, 32);
        ring(f.splash, 4 + since * 40, 1 - since / 0.5);
      }
    }
  }

  private stageFrame: DOMMatrix | null = null;

  private drawCat(ctx: CanvasRenderingContext2D) {
    this.stageFrame = ctx.getTransform();
    const s = this.st;
    const g = this.g;
    const a = s.activity;

    // 地面阴影（不随身体缩放）
    if (a !== 'dragged' && a !== 'falling' && a !== 'leap' && a !== 'ledgeHang') {
      const lift = s.follow ? Math.max(0, -this.sag.drop) * S : 0;
      const k = clamp(1 - (s.airborne + lift) / 160, 0.35, 1) * clamp(1 - this.sag.drop / 34, 0, 1);
      ctx.save();
      ctx.translate(PET_X, GROUND_Y + 1);
      // 柔和的地面阴影：外圈一层很淡的环境阴影，脚下再压一小块接触阴影，边缘全部渐隐
      const w = lerp(lerp(50 * (1 + this.lie * 0.2), 84, this.profile), BED_HALF * 1.02, clamp(this.nest.pop.value, 0, 1)) * S * k;
      const h = lerp(8, 5, this.profile) * k;
      const a = lerp(0.22, 0.16, this.profile) * k;
      const pool = (sx: number, sy: number, alpha: number, mid: number) => {
        ctx.save();
        ctx.scale(sx, sy);
        const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        shade.addColorStop(0, `rgba(28,22,30,${alpha})`);
        shade.addColorStop(mid, `rgba(28,22,30,${alpha * 0.55})`);
        shade.addColorStop(1, 'rgba(28,22,30,0)');
        ctx.fillStyle = shade;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
      };
      pool(w, h, a * 0.75, 0.45);
      pool(w * 0.62, h * 0.5, a * 1.1, 0.5);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(PET_X, GROUND_Y - s.airborne);
    ctx.scale(S, S);
    ctx.translate(0, g.hopY - FOOT_LIFT);

    // 呼噜时的细微震动：低频、平滑的轻颤。原先 60 rad/s 的抖动在 60 帧下每帧相位跳约 1 弧度，
    // 亚像素来回跳会让整圈轮廓的抗锯齿边缘闪烁，双猫一起呼噜时（串门贴贴）尤其明显。
    if (s.purring && !s.headPet) ctx.translate(Math.sin(this.t * 13) * 0.18, 0);

    // 被拎起：绕后颈摆荡
    if (Math.abs(this.swing.value) > 0.001 || this.dangle > 0.01) {
      ctx.translate(0, g.pivotY);
      ctx.rotate(this.swing.value);
      ctx.translate(0, -g.pivotY);
    }

    // 窗沿冲浪：以脚底为轴反向配平
    if (Math.abs(this.surfLean) > 0.005) ctx.rotate(this.surfLean * 0.14);

    // 窗沿挂边：前爪扒边为轴左右微晃，身体垂出窗外
    if (this.hangAmt > 0.005) {
      const lh = a === 'ledgeHang' ? s.ledgeHang : null;
      const sway = Math.sin(this.t * (lh?.calm ? 2.4 : 7.5)) * (lh?.calm ? 0.03 : 0.075) * this.hangAmt;
      ctx.translate(this.hangSide * 10 * this.hangAmt, 0);
      ctx.rotate(sway);
      ctx.translate(0, 64 * this.hangAmt);
    }

    if (this.nest.visible) this.drawBed(ctx, 'back');
    const ledgeAct = this.trick;
    if (ledgeAct?.id === 'airDry') drawBreeze(ctx, ledgeAct);
    if (ledgeAct?.id === 'tightrope' && ledgeAct.fell) drawParasol(ctx, ledgeAct);
    ctx.save();
    if (this.sag.drop || this.sag.swing) {
      const { drop, swing, pivot } = this.sag;
      ctx.translate(pivot, 0);
      ctx.rotate(swing);
      ctx.translate(-pivot, drop);
    }

    // 空中翻正反射：绕躯干质心翻滚 + 扭身期轻微收窄模拟立体透视
    if (Math.abs(this.rightRoll) > 0.005) {
      const cy = -g.bodyH * 0.55 - 12;
      ctx.translate(0, cy);
      ctx.rotate(this.rightRoll);
      if (this.rightTwist > 0.01) ctx.scale(1 - 0.18 * this.rightTwist, 1);
      ctx.translate(0, -cy);
    }

    // 斜着跑、上下跑时整只猫朝行进方向倾过去，影子留在脚下。
    if (this.prance && this.slope) {
      ctx.translate(0, -40);
      ctx.rotate(this.bodyYaw * this.slope * 0.3 * this.pranceWeight);
      ctx.translate(0, 40);
    }

    // 挤压拉伸（以脚底为原点）
    const sq = this.squash.value;
    ctx.scale(1 / Math.sqrt(sq), sq);
    // 举腿舔毛：坐在屁股上，整只猫往另一侧仰一点
    if (this.legUp > 0.01) ctx.rotate(-this.legSide * 0.07 * this.legUp);
    // 肚皮陷阱：侧倒仰躺露出肚皮
    if (this.bellyRoll > 0.01) {
      ctx.translate(0, 4 * this.bellyRoll);
      ctx.rotate(this.bellySide * 0.46 * this.bellyRoll);
    }

    if (ledgeAct?.id === 'tightrope' && !ledgeAct.fell) drawParasol(ctx, ledgeAct);
    if (this.trick?.id === 'woodenFish') drawMeritGlow(ctx, this.trick, { x: g.headX, y: g.headY });
    if (this.nest.holding) {
      this.drawNestled(ctx);
      ctx.restore();
      ctx.restore();
      return;
    }
    if (g.tailFront < 1) this.drawTail(ctx);
    // 转身初段近侧腿仍收在身体下方：先以实色画在躯干后方避免胸口透出半透明腿影，侧身展开后再平滑叠到前方。
    const pf = this.profile;
    const legsBack = this.standingTurn ? 1 : easeInOut(clamp((pf - 0.08) / 0.16, 0, 1));
    const nearFront = easeInOut(clamp((pf - lerp(0.28, 0.38, this.chibi)) / lerp(0.22, 0.08, this.chibi), 0, 1));
    this.drawLegs(ctx, false, legsBack);
    if (nearFront < 0.999) this.drawLegs(ctx, true, legsBack, this.chibi);
    // 睡梦中后脚从臀后探出，裹着毯子时缩在里面。让身体遮住靠内的脚踝。
    const kick = this.gestures.toes * this.lie * (1 - this.snug);
    if (kick > 0.01) {
      const d = this.gestures.side;
      const hip = g.bodyX * 0.5 + d * g.botW * (this.b.seat === 'lines' ? 1.12 : 0.86);
      const toe = hip + d * (19 * kick - 12);
      ctx.save();
      ctx.translate(toe, -5 - 4 * kick);
      ctx.rotate(-d * 0.38 * kick);
      ctx.fillStyle = this.furFill(ctx, -d * 9, 0, 14, this.feetTone);
      ctx.beginPath();
      ctx.ellipse(-d * 9, 0, 14, 6 * this.b.pawScale, 0, 0, TAU);
      ctx.fill();
      this.drawPaw(ctx, 0, 0, 0.78 * kick);
      ctx.restore();
    }
    // 线条腿：大腿画在身体后面，让轮廓下部自然向两侧鼓出
    if (!this.standingTurn && this.b.seat === 'lines') this.drawThighs(ctx);
    const contour = pf > 0 ? this.profileContour() : null;
    const neck = this.neckLine(contour);
    if (this.coat.accessory.kind === 'heroScarf') {
      drawScarfTails(ctx, neck, this.coat.accessory.trim, this.t, this.wind, clamp(this.bell.value + this.swing.value, -0.6, 0.6), this.lie, this.tailFacing);
    }
    const torso = this.drawTorso(ctx, contour);
    this.drawBellyPatch(ctx);
    // 正坐时饭兜贴着胸口，道具和举起的爪子都压在它上面；一开始侧身就改到近侧前腿外面画
    const bib = this.coat.accessory.kind === 'riceBib';
    if (bib && pf <= 0.04) this.drawBibCloth(ctx, neck);
    if (this.trick?.id === 'knead') drawDough(ctx, this.trick);
    if (this.trick?.id === 'starMagic' && !this.trick.flight) drawStar(ctx, this.trick);
    if (this.trick?.id === 'woodenFish') drawWoodenFish(ctx, this.trick);
    if (this.trick?.id === 'tableFlip' && !tableAloft(this.trick)) drawTable(ctx, this.trick);
    if (this.profile > 0.5) this.drawRod(ctx);
    this.drawLegs(ctx, true, nearFront * legsBack);
    if (bib && pf > 0.04) this.drawBibCloth(ctx, neck);
    if (this.b.seat === 'pads' || this.b.seat === 'mochi') {
      if (this.trick?.id === 'follow' && this.trick.front) this.drawArms(ctx);
      else if (this.cupLean > 0.01) this.drawArms(ctx, this.cupArmSide);
    }
    if (this.standingTurn) {
      // 正面经过时仍由步行腿承重，不再叠画坐姿的前臂和脚掌。
      if (this.profile <= 0.5) this.drawRod(ctx);
    } else if (this.b.seat === 'pads') {
      if (this.profile <= 0.5) this.drawRod(ctx);
      this.drawTrappedCursor(ctx);
      this.drawPads(ctx, false);
      if (this.threatLimbActive) this.drawThreatLimb(ctx);
    } else {
      // 后脚在最后面一层，前腿和前爪压在上面，底部读成「前爪在前、后脚在后」
      this.drawPads(ctx, false, 'hind');
      if (this.b.seat === 'legs' || this.b.seat === 'lines') this.drawArms(ctx);
      if (this.b.seat === 'hug') this.drawHugArms(ctx);
      if (this.threatLimbActive) this.drawThreatLimb(ctx);
      if (this.b.chestTuft && !this.b.mane) this.drawBibOver(ctx);
      if (this.profile <= 0.5) this.drawRod(ctx);
      this.drawTrappedCursor(ctx);
      this.drawPads(ctx, false, 'fore');
    }
    if (g.tailFront > 0) {
      ctx.save();
      ctx.globalAlpha *= g.tailFront;
      this.drawTail(ctx);
      ctx.restore();
    }
    if (this.b.mane) this.drawMane(ctx);
    this.drawBlanket(ctx);
    this.drawCollar(ctx, contour, torso, neck);
    if (this.nest.visible) this.drawBed(ctx, 'front');
    if (this.trick?.dizzy) drawDizzyStars(ctx, this.trick, g.headX, g.headY, false);
    this.drawHead(ctx);
    if (this.trick?.dizzy) drawDizzyStars(ctx, this.trick, g.headX, g.headY, true);
    // 举起的腿压在头的外侧（脸颊、那边的耳朵），嘴贴在腿的内侧边上，舌头再盖在腿上
    if (this.legUp > 0.02) {
      this.drawRaisedLeg(ctx);
      this.drawLegTongue(ctx);
    } else this.legAnchor = null;
    const p = this.trick;
    if (p?.id === 'soulOut') drawSoulThread(ctx, p, this.lips, this.restPad(true, p.side > 0));
    if (!this.standingTurn) this.drawPads(ctx, true);
    if (p?.id === 'bubblegum' && this.gum) drawGum(ctx, p, this.gum);
    if (p?.id === 'starMagic' && p.flight) drawStar(ctx, p);
    if (p?.id === 'groove') drawNotes(ctx, p);
    if (p?.id === 'woodenFish') drawMerit(ctx, p, this.lips);
    if (p?.id === 'soulOut') drawSoul(ctx, p, this.lips);
    if (p?.id === 'tableFlip') {
      if (tableAloft(p)) drawTable(ctx, p);
      drawTableFx(ctx, p, { x: g.headX, y: g.headY });
    }
    if (p?.id === 'hairballFortune') {
      const [, light, shade] = this.coat.body.front;
      drawHairball(ctx, p, this.lips, mixColor(shade, 0xc4a078, 0.4), mixColor(light, 0xffffff, 0.5));
      drawSlip(ctx, p);
    }
    if (p?.id === 'airDry') drawDrips(ctx, p, { x: g.bodyX, y: -g.bodyH * 0.5 }, [this.restPad(false, false), this.restPad(false, true)]);
    ctx.restore();
    // 夹子、计数和欢呼贴着窗沿，不跟着身体晃。
    if (p?.id === 'airDry') drawPins(ctx, p);
    if (p?.id === 'chinUp') drawChinUp(ctx, p);
    if (p?.id === 'tightrope') drawRopeFx(ctx, p);

    ctx.restore();
  }

  // ═════════════════════════════ 猫窝 ═════════════════════════════

  /** 窝自己站在地上，不跟着猫蹦、呼吸和摇晃。 */
  private drawBed(ctx: CanvasRenderingContext2D, layer: 'back' | 'front') {
    const { pop, squish, bed } = this.nest;
    if (!this.stageFrame || pop.value <= 0.02) return;
    ctx.save();
    ctx.setTransform(this.stageFrame);
    ctx.translate(PET_X, GROUND_Y);
    ctx.scale(S, S);
    // 撑开时先扁后鼓，压下去时往两边胀。
    const k = pop.value, q = squish.value;
    ctx.scale(k * (1 + 0.02 * q), Math.max(0.02, k * (1 - 0.045 * q)));
    ctx.translate(0, -FOOT_LIFT);
    drawBedLayer(ctx, bed, layer);
    ctx.restore();
  }

  /** 窝里的猫：身子在窝沿后面，下巴、爪子和尾巴搭在窝沿前面。 */
  private drawNestled(ctx: CanvasRenderingContext2D) {
    const n = this.nest, c = n.curl;
    const paws: { paw: RimPaw; hind: boolean }[] = n.forePaws().map(paw => ({ paw, hind: false }));
    const hind = n.hindPaw();
    if (hind) paws.push({ paw: hind, hind: true });

    ctx.save();
    // 沉进窝里的下半身不能从窝底漏出来。
    ctx.beginPath();
    ctx.rect(-170, -260, 340, 258);
    ctx.clip();
    this.drawTail(ctx);
    ctx.save();
    ctx.translate(0, 30 * c - n.lift);
    const neck = this.neckLine(null), wear = this.coat.accessory;
    const worn = 1 - easeInOut(clamp((c - 0.45) / 0.4, 0, 1));
    if (wear.kind === 'heroScarf' && worn > 0) {
      ctx.save();
      ctx.globalAlpha *= worn;
      drawScarfTails(ctx, neck, wear.trim, this.t, this.wind, clamp(this.bell.value, -0.6, 0.6), c, this.tailFacing);
      ctx.restore();
    }
    const torso = this.drawTorso(ctx, null);
    ctx.restore();
    if (c > 0) this.drawLoafBack(ctx);
    if (c < 0.98) {
      ctx.save();
      ctx.translate(0, -n.lift);
      ctx.globalAlpha *= worn;
      if (wear.kind === 'riceBib') this.drawBibCloth(ctx, neck);
      this.drawCollar(ctx, null, torso, neck);
      ctx.restore();
    }
    ctx.restore();
    for (const { paw, hind } of paws) if (!paw.over && paw.show > 0) this.drawRimPaw(ctx, paw, hind);
    this.drawBed(ctx, 'front');
    // 尾巴翻过窝沿垂下来：窝沿以下的这一段画在窝前面。
    if (c > 0.6) {
      ctx.save();
      ctx.beginPath();
      const out = Math.sign(n.side) || 1;
      ctx.moveTo(out * 82, 20);
      for (let x = 82; x <= BED_HALF; x += 5) ctx.lineTo(out * x, rimAt(x) - 4);
      ctx.lineTo(out * BED_HALF, -90);
      ctx.lineTo(out * 160, -90);
      ctx.lineTo(out * 160, 20);
      ctx.closePath();
      ctx.clip();
      this.softShadow(ctx, 3, 0.25, 1.5);
      this.drawTail(ctx);
      ctx.restore();
    }
    for (const { paw, hind } of paws) if (paw.over) this.drawRimPaw(ctx, paw, hind);
    ctx.save();
    ctx.translate(0, -n.lift);
    this.drawHead(ctx);
    if (n.bubble > 0.02) this.drawNoseBubble(ctx);
    ctx.restore();
  }

  /** 蜷起来的后背：从坐姿的身体里慢慢鼓出来，圆成一座小丘。 */
  private drawLoafBack(ctx: CanvasRenderingContext2D) {
    const g = this.g, n = this.nest, c = n.curl, d = n.side;
    const w = Math.sqrt(this.b.bodyW), puffed = this.b.mane || this.b.chestTuft ? 1.05 : 1;
    const breath = Math.sin(this.breath) * c;
    const half = lerp(28, 62 * w * puffed, c);
    const top = lerp(-36, -79 * puffed, c) - 1.8 * breath;
    const cx = lerp(g.bodyX, 23 * d, c);
    // 靠头那边是肩，另一边是圆滚滚的屁股。
    const at = (u: number, y: number) => ({ x: cx + u * half, y });
    const shape = smoothClosed([
      at(-0.96, -16), at(-1, lerp(-24, -38, c)), at(-0.86, lerp(-30, -57, c)), at(-0.5, lerp(top, top * 0.95, c)), at(0, top),
      at(0.5, lerp(top, top * 0.95, c)), at(0.86, lerp(-30, -57, c)), at(1, lerp(-24, -38, c)), at(0.96, -16), at(0, -4),
    ]);
    this.edgeShade(ctx, shape);
    ctx.save();
    ctx.clip(shape);
    ctx.fillStyle = this.furFill(ctx, cx, top * 0.52, half * 1.02);
    ctx.fillRect(-170, -120, 340, 130);
    // 花纹借用侧身那一套：头朝哪边，前肩就在哪边。
    const flat = Math.abs(d);
    if (flat > 0.05) {
      ctx.save();
      ctx.globalAlpha *= c * flat;
      ctx.translate(cx, top + 87 + 1);
      ctx.scale(-d * half / 58, 1);
      ctx.translate(5, 0);
      this.drawSideTorsoMarkings(ctx);
      ctx.restore();
    }
    // 毛尖受光的背脊，和蜷起来的大腿那道弧。
    const light = ctx.createRadialGradient(cx + 10 * d, top + 6, 2, cx + 6 * d, top + 16, 40);
    light.addColorStop(0, this.coat.sheen);
    light.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = light;
    ctx.globalAlpha *= c;
    ctx.fillRect(-170, -120, 340, 130);
    ctx.restore();
    ctx.save();
    ctx.clip(shape);
    ctx.globalAlpha *= c * flat;
    ctx.strokeStyle = this.coat.crease ?? 'rgba(0,0,0,0.22)';
    ctx.lineCap = 'round';
    const hx = cx + 27 * d, hip = new Path2D();
    hip.moveTo(hx - 25 * d, -24);
    hip.bezierCurveTo(hx - 27 * d, -48, hx - 10 * d, -58, hx + 6 * d, -56);
    for (const [width, alpha] of [[7, 0.16], [3.6, 0.3], [1.4, 0.55]] as const) {
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.lineWidth = width;
      ctx.stroke(hip);
      ctx.restore();
    }
    ctx.restore();
    // 贴着窝里那一圈的影子，身子才像陷进去的。
    ctx.save();
    ctx.clip(shape);
    const sink = ctx.createLinearGradient(0, -42, 0, -16);
    sink.addColorStop(0, 'rgba(40,20,30,0)');
    sink.addColorStop(1, `rgba(40,20,30,${0.3 * c})`);
    ctx.fillStyle = sink;
    ctx.fillRect(-170, -42, 340, 40);
    ctx.restore();
  }

  /** 搭在窝沿上的爪子；后脚朝外露着肉垫，做梦时蹬两下 */
  private drawRimPaw(ctx: CanvasRenderingContext2D, paw: RimPaw, hind: boolean) {
    const k = this.b.pawScale;
    ctx.save();
    ctx.translate(paw.x, paw.y);
    if (hind) {
      const d = Math.sign(this.nest.side) || 1, kick = this.gestures.toes;
      ctx.rotate(d * (0.2 + 0.3 * kick));
      ctx.translate(d * 3 * kick, -3 * kick);
      this.edgeShade(ctx, ovalPath(0, 0, 12.5 * k, 10.5 * k));
      ctx.save();
      this.softShadow(ctx, 3, 0.25, 1.2);
      ctx.fillStyle = this.furFill(ctx, 0, 0, 13, this.feetTone);
      ctx.fill(ovalPath(0, 0, 12.5 * k, 10.5 * k));
      ctx.restore();
      ctx.fillStyle = this.coat.bean;
      ctx.beginPath();
      ctx.ellipse(0, 3, 5 * k, 3.9 * k, 0, 0, TAU);
      for (const [x, y] of [[-6.4, -1.6], [-2.4, -4.8], [2.4, -4.8], [6.4, -1.6]]) {
        ctx.moveTo(x * k + 1.9, y * k);
        ctx.ellipse(x * k, y * k, 1.9 * k, 2.1 * k, 0, 0, TAU);
      }
      ctx.fill();
    } else {
      // 手臂从窝里伸出来，手腕软软地弯在窝沿上。
      const arm = new Path2D();
      arm.moveTo(-8.5 * k, -9);
      arm.bezierCurveTo(-10.5 * k, -1, -11.5 * k, 9, 0, 9.4);
      arm.bezierCurveTo(11.5 * k, 9, 10.5 * k, -1, 8.5 * k, -9);
      arm.quadraticCurveTo(0, -14, -8.5 * k, -9);
      arm.closePath();
      this.edgeShade(ctx, arm);
      ctx.save();
      this.softShadow(ctx, 3.5, 0.28, 1.4);
      ctx.fillStyle = this.furFill(ctx, 0, 0, 13, this.feetTone);
      ctx.fill(arm);
      ctx.restore();
      ctx.strokeStyle = this.coat.pawLine;
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      for (const x of [-3.4, 3.4]) {
        ctx.beginPath();
        ctx.moveTo(x * k, 3.4);
        ctx.lineTo(x * k * 1.04, 7.6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** 睡熟了的鼻涕泡 */
  private drawNoseBubble(ctx: CanvasRenderingContext2D) {
    const n = this.nest, d = -(Math.sign(n.side) || 1);
    const nose = this.headPoint(Math.sin(this.g.psi) * 46 + d * 3, 11);
    const r = 9 * n.bubble, x = nose.x + d * (r * 0.86 + 1), y = nose.y + r * 0.5;
    ctx.save();
    ctx.lineCap = 'round';
    if (n.burstAt > 0) {
      ctx.globalAlpha *= 1 - n.burstAt;
      ctx.strokeStyle = 'rgba(140,196,226,0.95)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.3, r0 = r * (0.9 + n.burstAt * 0.5);
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
        ctx.lineTo(x + Math.cos(a) * (r0 + 3.5), y + Math.sin(a) * (r0 + 3.5));
        ctx.stroke();
      }
    } else {
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.75)');
      g.addColorStop(0.6, 'rgba(196,229,246,0.42)');
      g.addColorStop(1, 'rgba(120,184,220,0.72)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(96,160,200,0.6)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.ellipse(x - r * 0.38, y - r * 0.42, r * 0.2, r * 0.13, -0.7, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawBellyPatch(ctx: CanvasRenderingContext2D) {
    if (this.bellyRoll <= 0.12 || this.profile >= 0.4) return;
    const g = this.g;
    const col = this.coat.bib ?? this.coat.underside[0];
    ctx.save();
    ctx.translate(g.bodyX, -g.bodyH * 0.45);
    ctx.globalAlpha *= 0.55 * this.bellyRoll * (1 - clamp(this.profile / 0.4, 0, 1));
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.ellipse(0, 0, g.botW * 0.54, g.bodyH * 0.34, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = this.coat.crease ?? 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.globalAlpha *= 0.55;
    for (const dy of [-7, 1, 9]) {
      ctx.beginPath();
      ctx.moveTo(-6, dy);
      ctx.quadraticCurveTo(0, dy + 2.5, 6, dy);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawTrappedCursor(ctx: CanvasRenderingContext2D) {
    const fc = this.st.activity === 'bellyUp' ? this.st.bellyTrap?.fakeCursor : null;
    if (!fc || fc.alpha <= 0.01) return;
    const g = this.g;
    const cx = lerp(g.bodyX + this.bellySide * 2, (fc.x - PET_X) / S, 0.35);
    const cy = lerp(-g.bodyH * 0.46, (fc.y - GROUND_Y) / S + FOOT_LIFT, 0.35);
    ctx.save();
    ctx.globalAlpha *= fc.alpha;
    ctx.translate(cx, cy);
    ctx.rotate(fc.rot);
    ctx.scale(1.05, 1.05);
    ctx.beginPath();
    ctx.moveTo(-5, -9);
    ctx.lineTo(-5, 8);
    ctx.lineTo(-0.8, 4.2);
    ctx.lineTo(2, 10.6);
    ctx.lineTo(4.6, 9.5);
    ctx.lineTo(1.9, 3.2);
    ctx.lineTo(7.2, 3.2);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1.2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  /** 给接下来的填充加一层柔和的接触阴影（代替描边，把叠在身体上的部件区分开） */
  private softShadow(ctx: CanvasRenderingContext2D, blur = 6, alpha = 0.55, dy = 1.5) {
    const k = ctx.getTransform().d; // shadow 参数不受变换影响，按当前缩放换算成设备像素
    ctx.shadowColor = `rgba(0,0,0,${alpha})`;
    ctx.shadowBlur = blur * k;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = dy * k;
  }

  private furFill(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, tone = this.coat.body) {
    const grad = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.45, r * 0.1, cx, cy, r * 1.15);
    const ramp = (i: number) => mixColor(tone.front[i], tone.side[i], this.profile);
    grad.addColorStop(0, ramp(0));
    grad.addColorStop(0.55, ramp(1));
    grad.addColorStop(1, ramp(2));
    return grad;
  }

  private get feetTone(): { front: Ramp; side: Ramp } {
    return this.coat.feet ?? this.coat.body;
  }

  private seatPoint(x: number, y: number): Vec2 {
    const g = this.g;
    return { x: g.bodyX + x + y * g.chestShear, y: y * g.chestStretch };
  }

  private sidePoint(x: number, y: number): Vec2 {
    const g = this.g;
    const along = (x + 8) * g.torsoStretch;
    const p = this.seated(along - 8, y + g.torsoY - along * g.torsoPitch);
    return { x: this.bodySide * p.x, y: p.y };
  }

  /** 站姿侧身坐标（朝 +x、未镜像）→ 坐下后的位置 */
  private seated(x: number, y: number): Vec2 {
    const k = this.sitK;
    if (k <= 0) return { x, y };
    const P = SIT.pivot, c = this.sitCos, s = this.sitSin;
    const dx = x - P.x, dy = y - P.y;
    return { x: P.x + SIT.drop.x * k + dx * c - dy * s, y: P.y + SIT.drop.y * k + dx * s + dy * c };
  }

  private unseated(x: number, y: number): Vec2 {
    const k = this.sitK;
    if (k <= 0) return { x, y };
    const P = SIT.pivot, c = this.sitCos, s = this.sitSin;
    const dx = x - P.x - SIT.drop.x * k, dy = y - P.y - SIT.drop.y * k;
    return { x: P.x + dx * c + dy * s, y: P.y - dx * s + dy * c };
  }

  /** 侧身坐姿的四条腿：前腿撑直在胸下，后腿折起，跗关节平贴地面，脚尖朝前。 */
  private seatedLeg(fore: boolean, near: boolean, planted?: Vec2): ProfileLeg {
    const lane = near ? 0 : fore ? 1.5 : -6.5;
    const rootLane = near ? 0 : -2;
    const floor = near ? 4 : 2.5;
    if (fore) {
      // 前爪留在落点上，只是肩膀往后坐、前腿竖直起来。
      const root = this.seated(34 + rootLane, -66);
      const foot = planted ?? { x: root.x + 4 + lane, y: floor };
      return actionLeg(true, near, root, foot, 0, Math.atan2(foot.x - root.x, foot.y - root.y) + 0.04);
    }
    // 股骨朝前下方折到膝，胫骨折回到臀下偏前的跗关节，消除过度尖锐的蝴蝶结扭折。
    const root = this.seated(-44 + rootLane, -65);
    const x = root.x + (near ? 0 : -3);
    return {
      walking: false, fore: false, near, root,
      knee: { x: x + 15, y: Math.min(root.y + 4, floor - 21) },
      joint: { x: x + 4, y: floor - 11 },
      foot: { x: x + 20, y: floor },
      pawAngle: 0,
    };
  }

  private get standingTurn() {
    return (this.strollGait || STANDING_TURN.has(this.st.activity)) && this.sit === 0 && this.profile < 0.55;
  }

  private profileContour() {
    const g = this.g;
    const arch = this.carriageValue('arch');
    const hip = g.hipRoll * 2.1 + arch;
    const walkShape = 1 - Math.max(this.runAmt, this.skidAmt, this.airAmt);
    // 取后脑内的固定点，变回躯干坐标。下巴转动时，颈毛也随之移动。
    const napeAt = this.headPoint(-38 * this.bodySide, 18);
    const nape = this.unseated(napeAt.x * this.bodySide, napeAt.y);
    const napeRestX = PROFILE.head.x - 38, napeRestY = PROFILE.head.y + 18;
    const backX = nape.x;
    const neckX = walkShape * clamp((backX + 8) / g.torsoStretch - 8 - napeRestX, -10, 10);
    const neckY = walkShape * clamp(nape.y - g.torsoY + (backX + 8) * g.torsoPitch - napeRestY, -9, 9);
    const napeX = lerp(45, napeRestX, walkShape) + neckX;
    const napeY = lerp(-86, napeRestY, walkShape) + neckY;
    const withersX = lerp(8, 2, walkShape) + 0.25 * neckX;
    const withersY = lerp(-73, -81, walkShape) + 0.82 * g.shoulderY - 1.8 * g.shoulderRoll - arch * 0.66;
    const withers = { x: withersX, y: lerp(withersY, -82, this.pranceWeight) };
    const curves = torsoProfile({ x: napeX, y: napeY }, withers, hip,
      g.shoulderY, { x: neckX, y: neckY }, walkShape);
    if (this.prance) {
      // 跟跑时腰腹上提，背线从肩胛向后展开。保留八段曲线定位花纹和项圈。
      const k = this.pranceWeight;
      const round = (i: number, target: Cubic) => {
        for (let j = 0; j < 6; j++) curves[i][j] = lerp(curves[i][j], target[j], k);
      };
      // 从背脊到腿根连续地收圆，收腿的时候腰背稍微拱起。
      const fat = 5 * FOLLOW_SHAPE.chub;
      const top = -86 - this.prance.arch;
      round(1, [-6, withers.y, -16, top, -30, top]);
      round(2, [-46 - fat * 0.6, top, -56 - fat, -75, -56 - fat, -62]);
      round(3, [-56 - fat, -51 + fat * 0.4, -49 - fat * 0.5, -45 + fat, -40, -44 + fat]);
      round(4, [-30, -43 + fat, -23, -40 + fat * 1.2, -13, -38 + fat * 1.2]);
      round(5, [-1, -35 + fat, 10, -34 + fat * 0.7, 23, -34 + fat * 0.4]);
      curves[6][1] = lerp(curves[6][1], -34, k);
    }
    if (this.b.bodyPear > 0) {
      const belly = 12 * this.b.bodyPear * walkShape;
      curves[4][1] += belly * 0.8;
      curves[4][3] += belly;
      curves[4][5] += belly * 1.1;
      curves[5][1] += belly * 0.85;
    }
    return curves;
  }

  // 同一条轮廓从坐姿的胸、腹、臀部展开到步行的对应位置。
  private drawTorso(ctx: CanvasRenderingContext2D, curves: Cubic[] | null) {
    const g = this.g, p = this.profile, d = this.bodySide;
    let body: Path2D;
    if (p === 1 && curves) {
      body = new Path2D();
      const nape = this.sidePoint(curves[7][4], curves[7][5]);
      body.moveTo(nape.x, nape.y);
      for (const [x1, y1, x2, y2, x, y] of curves) {
        const a = this.sidePoint(x1, y1), b = this.sidePoint(x2, y2), c = this.sidePoint(x, y);
        body.bezierCurveTo(a.x, a.y, b.x, b.y, c.x, c.y);
      }
      body.closePath();
    } else {
      // 坐着转身时，侧影的腹底和臀部贴到地面上，淡出中的腿就一直被身体盖住。
      const floorPull = this.sitK * clamp((1 - p) / 0.5, 0, 1);
      const clearance = lerp(29, 17, this.chibi) * easeInOut(clamp(1 - p / 0.55, 0, 1)) * (this.standingTurn ? 1 : this.pranceWeight);
      // 转身、离地时屁股两边往上收圆，不会变成一块方砖。
      const curl = 15 * this.chibi * Math.max(easeInOut(clamp(p / 0.2, 0, 1)), this.trick?.feet ?? 0);
      body = smoothClosed(torsoOutline(g.bodyH, g.topW, g.botW, this.puff, curves, (seat, side) => {
        const front = this.seatPoint(d * seat.x, seat.y);
        const low = invLerp(-g.bodyH, 0, seat.y);
        front.y -= clearance * low;
        if (curl) front.y -= curl * low * Math.min(1, Math.abs(seat.x) / g.botW) ** 3;
        // 站着时臀部不再摊开，收窄些，腿才像长在身体下面。
        front.x = lerp(front.x, g.bodyX, 0.26 * clearance / 29 * low);
        if (!side) return front;
        const at = this.sidePoint(side.x, side.y);
        if (floorPull > 0) at.y += (2 - at.y) * floorPull * clamp((at.y + 36) / 28, 0, 1);
        return mixPoint(front, at, p);
      }, this.chibi));
    }
    this.edgeShade(ctx, body);
    ctx.save();
    ctx.clip(body);
    if (p < 1) {
      ctx.save();
      ctx.transform(1, 0, g.chestShear, g.chestStretch, 0, 0);
      ctx.fillStyle = this.furFill(ctx, g.bodyX, -g.bodyH * 0.5, Math.max(g.botW, g.bodyH * 0.6));
      ctx.fillRect(-160, -200, 320, 240);
      ctx.save();
      ctx.globalAlpha *= (1 - p);
      ctx.translate(g.bodyX + this.turn.value * 6 - g.topW * 0.22, -g.bodyH * 0.58);
      ctx.scale(g.topW * 1.15, g.bodyH * 0.42);
      const chestLight = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      chestLight.addColorStop(0, this.coat.sheen);
      chestLight.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = chestLight;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
      ctx.restore();
      ctx.save();
      // 团子转身快，正侧两套花纹在同一小段里交接，中间不留半透明的色块。
      ctx.globalAlpha *= 1 - easeInOut(clamp((p - lerp(0.08, 0.38, this.chibi)) / lerp(0.26, 0.08, this.chibi), 0, 1));
      this.drawSeatedCharms(ctx);
      this.drawSeatedTorsoMarkings(ctx);
      this.drawStockings(ctx);
      if (this.b.seat !== 'pads' && this.b.seat !== 'lines') this.drawHaunches(ctx);
      if (this.b.seat === 'lines') this.drawLegLines(ctx);
      else if (this.b.chestTuft && !this.b.mane) this.drawBib(ctx);
      // 下巴下方投在胸口的柔和环境闭塞阴影，跟随颈部拉伸与倾斜移动
      const ao = this.seatPoint(this.turn.value * 4, -g.bodyH + 5);
      const chinAo = ctx.createRadialGradient(ao.x, ao.y - 4, 2, ao.x, ao.y, g.topW * 1.25);
      const chinTone = this.coat.crease ?? 'rgba(0,0,0,0.28)';
      chinAo.addColorStop(0, chinTone);
      chinAo.addColorStop(0.65, clearOf(chinTone).replace(/0\)$/, '0.07)'));
      chinAo.addColorStop(1, clearOf(chinTone));
      ctx.fillStyle = chinAo;
      ctx.beginPath();
      ctx.ellipse(ao.x, ao.y, g.topW * 1.25, 16, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    if (p === 0) { ctx.restore(); return body; }
    ctx.scale(d, 1);
    if (this.sitK > 0) {
      ctx.translate(SIT.pivot.x + SIT.drop.x * this.sitK, SIT.pivot.y + SIT.drop.y * this.sitK);
      ctx.transform(this.sitCos, this.sitSin, -this.sitSin, this.sitCos, 0, 0);
      ctx.translate(-SIT.pivot.x, -SIT.pivot.y);
    }
    ctx.translate(-8, g.torsoY);
    ctx.transform(g.torsoStretch, -g.torsoPitch * g.torsoStretch, 0, 1, 0, 0);
    ctx.translate(8, 0);
    ctx.globalAlpha *= lerp(p, easeInOut(clamp((p - 0.38) / 0.08, 0, 1)), this.chibi);
    const gradient = ctx.createLinearGradient(-12, -87, 1, -37);
    gradient.addColorStop(0, this.coat.torso[0]);
    gradient.addColorStop(0.55, this.coat.torso[1]);
    gradient.addColorStop(1, this.coat.torso[2]);
    ctx.fillStyle = gradient;
    ctx.fillRect(-160, -200, 320, 240);

    // 腹底的一束灰紫反光随躯干一起动，腿交错时仍能读出腰线。
    const underside = ctx.createLinearGradient(-42, -45, 31, -40);
    underside.addColorStop(0, this.coat.underside[0]);
    underside.addColorStop(0.44, this.coat.underside[1]);
    underside.addColorStop(1, this.coat.underside[2]);
    ctx.fillStyle = underside;
    ctx.save();
    // 坐直后腹底转到身前，这束反光会读成一条多出来的腿，随坐下淡掉。
    ctx.globalAlpha *= (1 - 0.85 * this.sitK) * (1 - this.pranceWeight);
    ctx.beginPath();
    ctx.moveTo(-45, -47);
    ctx.bezierCurveTo(-24, -59, -18, -55, -4, -49);
    ctx.bezierCurveTo(11, -43, 23, -38, 36, -44);
    ctx.lineTo(38, -28);
    ctx.lineTo(-46, -28);
    ctx.fill();
    ctx.restore();
    this.drawSideTorsoMarkings(ctx);
    ctx.restore();
    return body;
  }

  private restPad(fore: boolean, right: boolean): Vec2 {
    if (!fore) {
      const hind = right ? this.g.footR : this.g.footL;
      if (this.b.seat !== 'lines') return hind;
      const loose = this.trick?.feet ?? 0;
      const suspended = Math.max(this.dangle, this.spread, loose);
      // 悬空时从臀下露出的脚尖也作为侧身腿的收脚目标，两个视角共用同一个着力点。
      const tucked = { x: this.g.bodyX * 0.5 + (right ? 1 : -1) * this.g.botW * 0.62, y: -4 };
      const pad = mixPoint(hind, tucked, suspended);
      if (loose && this.trick) {
        const step = right ? this.trick.stepR : this.trick.stepL;
        pad.x += step.x + (right ? 9 : -9) * loose;
        pad.y += step.y;
      }
      pad.x += this.dangle * clamp(this.swing.velocity * 3, -8, 8);
      pad.y += this.dangle * (right ? 1 : -1) * this.swing.value * 7;
      return pad;
    }
    const paw = right ? this.pawR : this.pawL;
    return { x: paw.x.value, y: paw.y.value };
  }

  /** 以同一只爪子的脚底为准，把坐姿的脚掌和走路的关节链对齐。 */
  private turnLeg(leg: ProfileLeg): ProfileLeg {
    const p = this.profile, d = this.bodySide;
    if (p === 1) return leg;
    let pad = this.restPad(leg.fore, leg.near !== (d > 0));
    if (leg.fore && this.contacts.active) pad = { x: pad.x, y: Math.max(-8.5, pad.y) };
    // 侧身腿淡出的同时把脚掌收进正面坐姿的身体轮廓里，不在地面上留下半透明的脚。
    const tuck = 4 * (1 - easeInOut(clamp((p - 0.08) / 0.22, 0, 1)));
    // 坐着转身时，后腿的根部和脚尖都收在躯干轮廓以内，淡出时不会从腰侧或身边露出来。
    const fold = leg.fore ? 0 : this.sitK;
    const sole = { x: d * pad.x * (1 - 0.34 * fold), y: pad.y + (leg.fore ? 8.5 : 9) - tuck };
    const hip = { x: d * this.g.bodyX + sole.x * 0.60, y: -this.g.bodyH * lerp(0.59, 0.34, fold) };
    // Leave clearance above the hind toe box as the hock turns into the seated view.
    const wb = leg.walkBlend ?? (leg.walking ? 1 : 0);
    const ankleHeight = !leg.fore ? lerp(12, 16, wb) : 12;
    return { ...leg,
      // 经过正面时先收起肉垫再换领跑爪，避免一帧内从右爪跳到左爪。
      bean: leg.bean && leg.bean * easeInOut(invLerp(0.20, 0.58, p)),
      root: mixPoint(hip, leg.root, p),
      knee: mixPoint(mixPoint(hip, sole, 0.47), leg.knee, p),
      joint: mixPoint({ x: sole.x, y: sole.y - ankleHeight }, leg.joint, p),
      foot: mixPoint(sole, leg.foot, p), pawAngle: leg.pawAngle * p,
    };
  }

  private drawLegs(ctx: CanvasRenderingContext2D, near: boolean, alpha: number, ink = near ? 0 : this.chibi) {
    if (alpha <= 0.005 || !this.g.legs.length) return;
    // 藏在身后的腿一直带着描边，经过正面时才不会糊成一团。
    const edgeFade = Math.max(ink, easeInOut(clamp((this.profile - 0.24) / lerp(0.40, 0.22, this.chibi), 0, 1)));
    ctx.save();
    // 坐着转到接近正面时，腿全在躯干后面，只留脚边一截，肩胯不从腰侧透出来。
    if (this.sitK > 0.5 && this.profile < 0.28) {
      ctx.beginPath();
      ctx.rect(-160, -this.g.bodyH * 0.30, 320, 120);
      ctx.clip();
    }
    ctx.scale(this.bodySide, 1);
    ctx.globalAlpha *= alpha;
    for (const leg of this.g.legs) if (leg.near === near) drawProfileLeg(ctx, leg, this.coat, edgeFade, this.chibi);
    ctx.restore();
  }

  private drawPads(ctx: CanvasRenderingContext2D, aboveHead: boolean, only?: 'hind' | 'fore') {
    const g = this.g, p = this.profile, d = this.bodySide;
    const suspended = Math.max(this.dangle, this.spread);
    const revealAt = lerp(0.30, 0.08, suspended);
    const opacity = 1 - easeInOut(clamp((p - revealAt) / 0.16, 0, 1));
    if (!opacity) return;
    ctx.save();
    ctx.globalAlpha *= opacity;
    ctx.strokeStyle = OUTLINE;
    for (const fore of [false, true]) for (const right of [false, true]) {
      if (only && fore !== (only === 'fore')) continue;
      if (fore && right && this.threatLimbActive) continue;
      const pad = this.restPad(fore, right);
      const act = fore && this.trick?.front ? this.trick : null;
      const mallet = act?.id === 'woodenFish' && act.side === (right ? 1 : -1) ? act : null;
      const raised = fore && (!!act || g.groomPaw === 2 || g.groomPaw === (right ? 1 : -1) || pad.y < g.headY + HEAD_RY + 10);
      if (raised !== aboveHead) continue;
      const leg = g.legs.find(l => l.fore === fore && l.near === (right !== (d > 0)));
      const center = leg ? mixPoint(pad, { x: d * leg.foot.x, y: leg.foot.y - (fore ? 8.5 : 9) }, clamp(p / 0.35, 0, 1)) : pad;
      if (fore) {
        // 线条腿：爪子在原位时不画（腿线和趾缝就是爪子），离开原位才画出来
        const lift = this.b.seat === 'lines' ? 1 - this.pawRest(right) : 1;
        if (lift <= 0.01) continue;
        ctx.save();
        ctx.globalAlpha *= lift;
        if (aboveHead) {
          const side = right ? 1 : -1;
          const gesture = Math.max(this.coverEyes, side === this.washSide ? this.washPaw : 0, act && act.id !== 'follow' ? (right ? act.reachR : act.reachL) : 0);
          if (gesture > 0 && !this.st.handoverSwat && this.st.activity !== 'cupPush') this.drawCheekForearm(ctx, center, side, gesture);
        }
        if (mallet) drawMallet(ctx, mallet, center);
        const bean = right ? g.beanR : g.beanL;
        if (this.trick && !this.trick.ledge && this.chibi > 0) {
          const big = 1 + PLAY_PAW * this.chibi * clamp(bean * 1.5, 0, 1);
          ctx.translate(center.x, center.y);
          ctx.scale(big, big);
          ctx.translate(-center.x, -center.y);
        }
        this.drawPaw(ctx, center.x, center.y, bean);
        ctx.restore();
      } else this.drawFoot(ctx, center);
    }
    ctx.restore();
  }

  /** 捂脸和洗脸时肘部靠着胸口，折起的前臂自然挡住下巴和胡须。 */
  private drawCheekForearm(ctx: CanvasRenderingContext2D, paw: Vec2, side: number, gesture: number) {
    const g = this.g;
    const lift = easeInOut(clamp((-paw.y - g.bodyH * 0.48) / 16, 0, 1));
    if (lift === 0) return;
    // 爪子伸到脸外侧时，前臂从胸口斜着抬出来，慢慢接上后面那截上臂，不露肘部的切口。
    const out = easeInOut(clamp((side * paw.x - 34) / 14, 0, 1));
    const elbow = this.seatPoint(side * (g.topW * 0.72 + 7 - 9 * out), -g.bodyH * 0.63);
    const ex = lerp(paw.x, elbow.x, lift);
    const ey = lerp(Math.min(elbow.y, paw.y + 40 * this.b.bodyH), elbow.y + 4, out);
    const k = this.b.pawScale;
    const fur = ctx.createLinearGradient(ex, ey, paw.x, paw.y - 1);
    fur.addColorStop(0, mixColor(0, this.coat.body.front[1], out).replace('rgb(', 'rgba(').replace(')', ',0)'));
    fur.addColorStop(lerp(0.5, 0.6, out), mixColor(this.coat.body.front[1], this.coat.body.side[1], this.profile));
    fur.addColorStop(lerp(0.74, 0.86, out), mixColor(this.feetTone.front[1], this.feetTone.side[1], this.profile));
    fur.addColorStop(1, mixColor(this.feetTone.front[0], this.feetTone.side[0], this.profile));
    ctx.save();
    ctx.globalAlpha *= lift * easeInOut(gesture);
    ctx.strokeStyle = fur;
    ctx.lineWidth = 13.5 * k;
    ctx.lineCap = 'round';
    if (out < 1) this.softShadow(ctx, 3.4, 0.25 * (1 - out), 1);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.quadraticCurveTo(ex + side * 3, (ey + paw.y) * 0.5, paw.x, paw.y);
    ctx.stroke();
    ctx.restore();
  }

  private drawFoot(ctx: CanvasRenderingContext2D, p: Vec2) {
    if (this.lie > 0.85) return;
    const seat = this.b.seat;
    // 团子坐、线条腿：坐着时后脚藏在大腿下面，只有被拎起或张开爪子时才露出来
    const shown = seat === 'mochi' || seat === 'lines' ? clamp(Math.max(this.dangle, this.spread, this.trick?.feet ?? 0) * 1.5, 0, 1) : 1;
    if (!shown) return;
    ctx.save();
    ctx.globalAlpha *= (1 - clamp((this.lie - 0.6) / 0.25, 0, 1)) * shown;
    const k = this.b.pawScale;
    const side = Math.sign(p.x) || 1;
    const front = 1 - this.profile;
    if (seat === 'pads') {
      ctx.fillStyle = this.furFill(ctx, p.x, p.y, 15, this.feetTone);
      this.softShadow(ctx, 5, 0.5, -1);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - (k - 1) * 4, 15 * k, 9 * k, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      return;
    }
    if (seat === 'hug') {
      const x = p.x + side * 1 * front, y = p.y + 2.5 * front;
      const path = new Path2D();
      path.ellipse(x, y, 11 * k, 6.2 * k, side * 0.24 * front, 0, TAU);
      ctx.fillStyle = this.furFill(ctx, x, y - 2, 12, this.feetTone);
      this.softShadow(ctx, 3, this.coat.crease ? 0.18 : 0.35, 1);
      ctx.fill(path);
      ctx.shadowColor = 'rgba(0,0,0,0)';
      this.drawToes(ctx, x, y, side * 0.24 * front, 0.9);
      ctx.restore();
      return;
    }
    if (seat === 'lines') {
      // 正面：后脚从大腿下方朝前伸出，只露脚尖；转成侧身时回到步态的落脚点
      const x = p.x, y = p.y;
      const path = new Path2D();
      path.ellipse(x, y, 8.2 * k, 5.8 * k, side * 0.14 * front, 0, TAU);
      ctx.fillStyle = this.furFill(ctx, x, y - 1, 10, this.feetTone);
      this.softShadow(ctx, 3, this.coat.crease ? 0.2 : 0.4, 1);
      ctx.fill(path);
      ctx.shadowColor = 'rgba(0,0,0,0)';
      const body = this.coat.body.front[1];
      const light = ((body >> 16 & 255) + (body >> 8 & 255) + (body & 255)) / 3 > 128;
      const glow = ctx.createRadialGradient(x - side, y - 3 * k, 0, x, y - 2 * k, 7 * k);
      glow.addColorStop(0, `rgba(255,255,255,${light ? 0.38 : 0.08})`);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.fill(path);
      this.drawToes(ctx, x, y + 1.2, side * 0.14 * front, 0.72);
      ctx.restore();
      return;
    }
    // 后脚比前爪小一圈、往外斜，退到大腿阴影里
    const x = p.x + side * 5 * front, y = p.y + 1.5 * front;
    const path = new Path2D();
    path.ellipse(x, y, 12 * k, 6.8 * k, side * 0.3 * front, 0, TAU);
    ctx.fillStyle = this.furFill(ctx, x, y, 14, this.feetTone);
    ctx.fill(path);
    ctx.fillStyle = `rgba(0,0,0,${0.16 * front})`;
    ctx.fill(path);
    ctx.restore();
  }

  private pawShape(tucked: boolean) {
    const { seat, pawScale: k } = this.b;
    // 团子坐：前爪是胸口下面探出来的两颗小圆爪；立柱：爪子就是前腿的末端
    const rx = (tucked ? 10 : seat === 'mochi' ? 9.5 : seat === 'hug' ? 8 : 10.5) * k;
    const ry = (tucked ? 6 : seat === 'pads' ? 8.5 : seat === 'hug' ? 5.6 : 7) * k;
    return { rx, ry, offsetY: -(k - 1) * 3 + (seat === 'pads' || tucked ? 0 : 1.5) };
  }

  private drawPaw(ctx: CanvasRenderingContext2D, x: number, y: number, bean: number) {
    const tucked = this.lie > 0.5 && this.st.activity !== 'groom';
    const seat = this.b.seat;
    const { rx, ry, offsetY } = this.pawShape(tucked);
    const py = y + offsetY;
    ctx.save();
    ctx.fillStyle = this.furFill(ctx, x, py, 11, seat === 'mochi' ? this.coat.body : this.feetTone);
    if (seat === 'pads') this.softShadow(ctx, 5, 0.6, -1);
    else this.softShadow(ctx, 3, 0.22, 1.2);
    ctx.beginPath();
    ctx.ellipse(x, py, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    if (seat === 'hug' && bean <= 0.25 && !tucked) {
      this.drawToes(ctx, x, py, 0, 0.8);
      return;
    }
    if (bean > 0.25) {
      // 抬起时露出粉色肉垫
      ctx.save();
      ctx.globalAlpha *= clamp((bean - 0.25) * 2, 0, 1);
      ctx.fillStyle = this.coat.bean;
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 4, 3, 0, 0, TAU);
      ctx.fill();
      for (const dx of [-5, 0, 5]) {
        ctx.beginPath();
        ctx.arc(x + dx, y - 3.5 - (dx === 0 ? 1.2 : 0), 1.9, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (!tucked) {
      ctx.strokeStyle = this.coat.pawLine;
      ctx.lineWidth = 1.2;
      for (const dx of [-3, 3]) {
        ctx.beginPath();
        ctx.moveTo(x + dx, y + 1);
        ctx.lineTo(x + dx, y + 6);
        ctx.stroke();
      }
    }
  }

  private drawTail(ctx: CanvasRenderingContext2D) {
    const pts = this.g.tailPts;
    if (pts.length < 2) return;
    drawProfileTail(ctx, pts, this.runAmt, 1 + this.puff * 0.9, this.profile, this.coat, this.t, this.chibi);
  }

  private drawBibCloth(ctx: CanvasRenderingContext2D, neck: NeckLine) {
    drawRiceBib(ctx, neck, this.coat.accessory.trim, this.bell.value, 1 - 0.34 * this.lie);
  }

  /** 项圈两端始终按画面从左到右排列，铃铛与它一起从胸前绕向下巴。 */
  private neckLine(contour: Cubic[] | null): NeckLine {
    const g = this.g, d = this.bodySide, p = this.profile;
    const depth = 4, y = -g.bodyH + depth;
    const w = lerp(g.topW, g.botW, Math.sin(depth / g.bodyH * Math.PI / 2) ** 0.75);
    let left = this.seatPoint(-w, y), mid = this.seatPoint(0, y + 11), right = this.seatPoint(w, y);
    if (contour) {
      // 项圈从颈背绕到喉下。侧身迈步时两端取自身躯的同一帧轮廓。
      const nape = onProfile(contour, 0.42), throat = onProfile(contour, 6.94);
      const back = this.sidePoint(nape.x, nape.y), front = this.sidePoint(throat.x, throat.y);
      const chest = mixPoint(nape, throat, 0.64);
      left = mixPoint(left, d > 0 ? back : front, p);
      mid = mixPoint(mid, this.sidePoint(chest.x, chest.y + 7), p);
      right = mixPoint(right, d > 0 ? front : back, p);
    }
    const turn = Math.sin(g.psi);
    // 项坠和副挂环各占项圈曲线上的一个点，低头时随项圈一起被下巴遮住。
    const u = 0.5 + turn * 0.23 + this.bodyYaw * 0.12;
    if (this.chibi > 0) {
      // 大头会挡住原来的项圈。让项坠跟着下巴下缘，保留每只猫的标志。
      const chin = this.headPoint(-10 * this.bodyYaw, HEAD_RY);
      const hook = mixPoint(mixPoint(left, mid, u), mixPoint(mid, right, u), u);
      const shift = clamp(chin.y + 2 - hook.y, 0, 23) * this.chibi;
      // 项圈往下挪时两端跟着胸口变宽，不会悬在毛上。
      const lower = clamp((depth + shift) / g.bodyH, 0, 1);
      const spread = lerp(g.topW, g.botW, Math.sin(lower * Math.PI / 2) ** 0.75) / w;
      left.x = mid.x + (left.x - mid.x) * lerp(spread, 1, p); right.x = mid.x + (right.x - mid.x) * lerp(spread, 1, p);
      left.y += shift; mid.y += shift; right.y += shift;
      // 侧跑时背脊会伸缩，领口随下颌转动，两端始终藏在脸颊后。
      const wrap = this.pranceWeight * p;
      const nape = this.headPoint(-39 * d, 19);
      const throat = this.headPoint(17 * d, HEAD_RY - 4);
      left = mixPoint(left, d > 0 ? nape : throat, wrap);
      mid = mixPoint(mid, this.headPoint(-20 * d, HEAD_RY + 14), wrap);
      right = mixPoint(right, d > 0 ? throat : nape, wrap);
    }
    return { left, mid, right, d, p, u, hook: mixPoint(mixPoint(left, mid, u), mixPoint(mid, right, u), u) };
  }

  private drawCollar(ctx: CanvasRenderingContext2D, contour: Cubic[] | null, torso: Path2D, neck = this.neckLine(contour)) {
    const kind = this.coat.accessory.kind;
    const star = this.st.wardrobe?.item === 'starCharm';
    const badge = this.st.wardrobe?.item === 'workBadge';
    if (kind === 'none' && !star && !badge) return;
    const { left, mid, right, d, p, u, hook } = neck;
    const at = (t: number) => mixPoint(mixPoint(left, mid, t), mixPoint(mid, right, t), t);
    const pendants = () => {
      // 工牌挂在铃铛后面：铃铛正好盖住挂扣。
      const covered = kind === 'silkBow' || kind === 'heroScarf';
      if (badge && !covered) drawWorkBadge(ctx, at(lerp(u, 0, 0.42)), at(lerp(u, 1, 0.42)), hook.x, hook.y, this.bell.value);
      this.drawBell(ctx, hook.x, hook.y, neck);
      // 大蝴蝶结和三角巾会把工牌整个盖住，这时工牌挂到它们外面、略低一点
      if (badge && covered) drawWorkBadge(ctx, at(lerp(u, 0, 0.42)), at(lerp(u, 1, 0.42)), hook.x, hook.y + 9, this.bell.value);
      if (star) {
        const charm = kind === 'none' ? hook : at(lerp(u, 1, 0.46));
        drawStarCharm(ctx, charm.x, charm.y, this.bell.value);
      }
    };

    if (kind === 'scarf') {
      const [hi, midC, dark] = this.coat.accessory.trim;
      ctx.save();
      ctx.save();
      ctx.clip(torso);
      // 显式构造绕颈围巾闭合轮廓，以便安全裁剪并绘制细腻斜织条纹
      const rHalf = lerp(8.6, 6.8, p);
      const wrapTop: Vec2[] = [], wrapBot: Vec2[] = [];
      const steps = 14;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps, m = 1 - u;
        const px = m * m * left.x + 2 * m * u * mid.x + u * u * (right.x);
        const py = m * m * left.y + 2 * m * u * (mid.y + 1) + u * u * (right.y);
        const tx = 2 * m * (mid.x - left.x) + 2 * u * (right.x - mid.x);
        const ty = 2 * m * ((mid.y + 1) - left.y) + 2 * u * (right.y - (mid.y + 1));
        const len = Math.hypot(tx, ty) || 1;
        const nx = -ty / len, ny = tx / len;
        const swell = rHalf * (1 + 0.14 * Math.sin(u * Math.PI));
        wrapTop.push({ x: px + nx * swell, y: py + ny * swell });
        wrapBot.push({ x: px - nx * swell, y: py - ny * swell });
      }
      const wrapBand = new Path2D();
      wrapBand.moveTo(wrapTop[0].x, wrapTop[0].y);
      for (let i = 1; i <= steps; i++) wrapBand.lineTo(wrapTop[i].x, wrapTop[i].y);
      // 两端多画出去一截，由躯干轮廓裁掉，绕到颈后的地方不露缺角
      wrapBand.lineTo(wrapTop[steps].x + 9, wrapTop[steps].y - 5);
      wrapBand.lineTo(wrapBot[steps].x + 9, wrapBot[steps].y - 5);
      for (let i = steps; i >= 0; i--) wrapBand.lineTo(wrapBot[i].x, wrapBot[i].y);
      wrapBand.lineTo(wrapBot[0].x - 9, wrapBot[0].y - 5);
      wrapBand.lineTo(wrapTop[0].x - 9, wrapTop[0].y - 5);
      wrapBand.closePath();

      this.softShadow(ctx, 3.5, 0.24, 1.5);
      const wg = ctx.createLinearGradient(mid.x, mid.y - 6, mid.x, mid.y + 8);
      wg.addColorStop(0, midC);
      wg.addColorStop(0.65, this.coat.accessory.band);
      wg.addColorStop(1, dark);
      ctx.fillStyle = wg;
      ctx.fill(wrapBand);
      ctx.shadowColor = 'rgba(0,0,0,0)';

      ctx.save();
      ctx.clip(wrapBand);
      // 柔和的斜织学院风米白条纹
      ctx.strokeStyle = hi;
      ctx.lineCap = 'round';
      for (const u of [0.10, 0.31, 0.52, 0.73, 0.93]) {
        const m = 1 - u;
        const px = m * m * left.x + 2 * m * u * mid.x + u * u * right.x;
        const py = m * m * left.y + 2 * m * u * (mid.y + 1) + u * u * right.y;
        ctx.globalAlpha = 0.94;
        ctx.strokeStyle = hi;
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.moveTo(px - 2.8, py - 11);
        ctx.lineTo(px + 2.8, py + 11);
        ctx.stroke();
        // 米白宽条正中压一道酒红细线
        ctx.strokeStyle = this.coat.accessory.trim[3];
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      // 围巾上缘一层浅柔高光
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(left.x, left.y - 2.8);
      ctx.quadraticCurveTo(mid.x, mid.y - 2.2, right.x, right.y - 2.8);
      ctx.stroke();
      ctx.restore();
      ctx.restore();

      // 垂下的双尾柔软毛线围巾（斜角剪裁 + 针织横纹 + 精致流苏穗）
      ctx.globalAlpha = 1;
      ctx.translate(hook.x + (p > 0.3 ? d * 5 : 4), hook.y + 1);
      ctx.rotate(this.bell.value * 0.32);
      ctx.scale(1.26, 1.26 * (1 - 0.3 * this.lie));
      for (const [ang, len, col] of [[-0.24, 22, midC], [0.16, 17, dark]] as const) {
        ctx.save();
        ctx.rotate(ang);
        const tail = new Path2D();
        tail.moveTo(-4.3, 0);
        tail.lineTo(4.3, 0);
        tail.quadraticCurveTo(5.3, len * 0.55, 4.7, len - 2.5);
        tail.lineTo(-4.7, len - 2.5);
        tail.quadraticCurveTo(-5.3, len * 0.55, -4.3, 0);
        tail.closePath();
        this.softShadow(ctx, 2.5, 0.22, 1.2);
        const tg = ctx.createLinearGradient(-4, 0, 4, len);
        tg.addColorStop(0, midC);
        tg.addColorStop(1, col);
        ctx.fillStyle = tg;
        ctx.fill(tail);
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.save();
        ctx.clip(tail);
        ctx.fillStyle = hi;
        ctx.globalAlpha *= 0.9;
        ctx.fillRect(-6, len - 8.2, 12, 2.4);
        ctx.fillRect(-6, len - 14.4, 12, 2.4);
        ctx.fillStyle = this.coat.accessory.trim[3];
        ctx.fillRect(-6, len - 5.4, 12, 0.9);
        ctx.fillRect(-6, len - 11.6, 12, 0.9);
        ctx.restore();
        // 底部毛线小流苏穗
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.15;
        ctx.lineCap = 'round';
        for (const fx of [-3.4, -1.7, 0, 1.7, 3.4]) {
          ctx.beginPath();
          ctx.moveTo(fx, len - 2.8);
          ctx.lineTo(fx * 1.05, len + 1.1);
          ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
      drawScarfBadge(ctx, hook.x + (p > 0.3 ? d * 5 : 4), hook.y + 1);
      pendants();
      return;
    }

    ctx.save();
    // 项圈两端绕到颈毛后面。围巾尾和吊坠单独垂在边缘外。
    ctx.clip(torso);
    ctx.lineCap = 'round';
    const band = new Path2D();
    band.moveTo(left.x, left.y);
    band.quadraticCurveTo(mid.x, mid.y, right.x, right.y);
    if (kind === 'none') {
      // 自带细编绳的星星戴在没有常驻项圈的猫身上时，挂环位于绳子中央。
      ctx.strokeStyle = this.coat.accessory.band;
      ctx.lineWidth = 3.2;
      ctx.stroke(band);
      ctx.translate(0, -0.45);
      ctx.strokeStyle = 'rgba(255,242,202,0.68)';
      ctx.lineWidth = 0.95;
      ctx.setLineDash([1.6, 2.2]);
      ctx.stroke(band);
      ctx.restore();
      pendants();
      return;
    }
    if (kind === 'koban') {
      strokeTwistedCord(ctx, neck, this.coat.accessory.band, this.coat.accessory.bandShade);
      ctx.restore();
      drawTassels(ctx, neck, u, this.coat.accessory.band, '#9c1f2e', this.bell.value, this.t);
      pendants();
      return;
    }
    if (p > 0) {
      ctx.save();
      ctx.translate(0, p);
      ctx.strokeStyle = this.coat.accessory.bandShade;
      ctx.globalAlpha *= p;
      ctx.lineWidth = 8.5;
      ctx.stroke(band);
      ctx.restore();
    }
    ctx.strokeStyle = this.coat.accessory.band;
    ctx.lineWidth = kind === 'heroScarf' ? lerp(12, 11, p) : lerp(6, 6.8, p);
    ctx.stroke(band);
    if (kind === 'heroScarf') {
      // 绕了两圈的布：一道压褶、一道受光边
      ctx.strokeStyle = this.coat.accessory.bandShade;
      ctx.globalAlpha *= 0.55;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(left.x, left.y + 1.2);
      ctx.quadraticCurveTo(mid.x - 3, mid.y - 1.4, right.x, right.y + 2);
      ctx.stroke();
      ctx.globalAlpha /= 0.55;
    }
    // 项圈上缘丝缎反光 + 可选车缝线/绳纹质感
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.20)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(left.x, left.y - 1.5);
    ctx.quadraticCurveTo(mid.x, mid.y - 1.5, right.x, right.y - 1.5);
    ctx.stroke();
    if (this.coat.collarStyle === 'stitched') {
      ctx.strokeStyle = 'rgba(255,248,235,0.45)';
      ctx.lineWidth = 0.8;
      ctx.setLineDash([2.2, 3.2]);
      ctx.stroke(band);
      ctx.setLineDash([]);
    } else if (this.coat.collarStyle === 'cord') {
      ctx.strokeStyle = 'rgba(255,232,200,0.34)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([2.8, 3.4]);
      ctx.stroke(band);
      ctx.setLineDash([]);
    }
    ctx.restore();

    if (kind === 'pearl') {
      // 绕脖一串圆润珠光小珍珠（每颗独立珠光渐变与高光点）
      for (const u of [0.18, 0.34, 0.5, 0.66, 0.82]) {
        const m = 1 - u;
        const px = m * m * left.x + 2 * m * u * mid.x + u * u * right.x;
        const py = m * m * left.y + 2 * m * u * mid.y + u * u * right.y;
        const pg = ctx.createRadialGradient(px - 0.8, py - 0.9, 0.3, px, py, 2.7);
        pg.addColorStop(0, '#ffffff');
        pg.addColorStop(0.55, '#fdf7ff');
        pg.addColorStop(1, '#cfc5e2');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(px, py, 2.6, 0, TAU);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath();
        ctx.arc(px - 0.85, py - 0.85, 0.7, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
    pendants();
  }

  private drawBell(ctx: CanvasRenderingContext2D, x: number, y: number, neck: NeckLine) {
    const kind = this.coat.accessory.kind;
    if (kind === 'none' || kind === 'scarf' || kind === 'riceBib') return;
    if (kind === 'bow') { this.drawBow(ctx, x, y, 0); return; }
    if (kind === 'crookedBow') { this.drawBow(ctx, x + 1, y + lerp(4.5, 1.5, this.profile), 0.26, lerp(1.62, 1.34, this.profile), true); return; }
    if (kind === 'silkBow') { drawSilkBow(ctx, neck, this.coat.accessory.trim, this.bell.value, this.t, this.lie); return; }
    if (kind === 'bandana') { this.drawBandana(ctx, x, y); return; }
    if (kind === 'heroScarf') { this.drawBandana(ctx, x, y + 2, lerp(1.34, 1.1, this.profile)); return; }
    if (kind === 'koban') { this.drawKoban(ctx, x, y); return; }
    if (kind === 'pearl') { this.drawPearlDrop(ctx, x, y); return; }
    if (kind === 'fishTag') { this.drawFishTag(ctx, x, y); return; }
    const [hi, mid, dark, line] = this.coat.accessory.trim;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.bell.value);
    // 顶部金属小吊环
    ctx.strokeStyle = mid;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 1.2, 2.0, 0, TAU);
    ctx.stroke();
    ctx.translate(0, 7);
    this.softShadow(ctx, 2.5, 0.25, 1.2);
    const grad = ctx.createRadialGradient(-2.2, -2.4, 0.8, 0, 0, 7);
    grad.addColorStop(0, '#fffce0');
    grad.addColorStop(0.28, hi);
    grad.addColorStop(0.66, mid);
    grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.strokeStyle = line;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, TAU);
    ctx.fill();
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-5.2, -0.4);
    ctx.quadraticCurveTo(0, 0.4, 5.2, -0.4);
    ctx.stroke();
    // 顶部金属高光弧 + 底部暖色反光
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.beginPath();
    ctx.ellipse(-2.3, -2.9, 1.8, 1.0, -0.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = line;
    ctx.beginPath();
    ctx.arc(0, 2.6, 1.35, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** 长毛大围脖：双层云朵蓬松轮廓，环绕下巴下方与胸口 */
  private drawMane(ctx: CanvasRenderingContext2D) {
    const g = this.g, d = this.bodySide, p = this.profile;
    const center = mixPoint(this.seatPoint(Math.sin(g.psi) * 6, -g.bodyH + 4), this.headPoint(d * 5, 34), p);
    const rx = lerp(g.topW * 1.20, 24, p);
    const ry = lerp(27, 21, p) * (1 - 0.30 * this.lie);
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate(-g.chestShear * 0.35 * (1 - p) + d * p * -0.16);
    // 一整片垂到胸口的长毛，外缘挑出几缕毛尖；里面用几道软毛缝分层，不描整圈边
    const ruff = furRuff(0, -2, rx, ry, 9, 0.21, 0.6, this.t * 1.6);
    this.softShadow(ctx, 6, 0.13, 1.8);
    const fur = ctx.createRadialGradient(0, -10, 4, 0, -2, rx * 1.2);
    fur.addColorStop(0, '#ffffff');
    fur.addColorStop(0.66, '#fffdf9');
    fur.addColorStop(1, '#eee1d1');
    ctx.fillStyle = fur;
    ctx.fill(ruff);
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.lineCap = 'round';
    ctx.save();
    ctx.clip(ruff);
    for (const [u, k0, k1, w] of [
      [0.16, 0.62, 1.04, 1.5], [0.30, 0.50, 0.98, 1.7], [0.43, 0.58, 1.06, 1.6], [0.57, 0.52, 1.00, 1.7], [0.71, 0.60, 1.04, 1.6], [0.85, 0.58, 1.02, 1.5],
      [0.23, 0.36, 0.72, 1.2], [0.50, 0.34, 0.74, 1.3], [0.78, 0.38, 0.72, 1.2],
    ]) {
      const a = u * Math.PI, lean = (u - 0.5) * 0.10;
      const x0 = -Math.cos(a) * rx * k0, y0 = Math.sin(a) * ry * k0 - 2;
      const x1 = -Math.cos(a + lean) * rx * k1 * 0.97, y1 = Math.sin(a + lean) * ry * k1 + 1.5;
      this.drawTaperedStroke(ctx, x0, y0, lerp(x0, x1, 0.5) - Math.cos(a) * 1.6, lerp(y0, y1, 0.5), x1, y1, w * 0.35, w * 0.75, '#cdb79f', 0.42);
    }
    ctx.restore();
    ctx.restore();
  }

  /** 用可变宽度的叶形软笔触替代生硬线条，表现自然毛斑 */
  private drawTaperedStroke(
    ctx: CanvasRenderingContext2D,
    x0: number, y0: number, cx: number, cy: number, x1: number, y1: number,
    w0: number, w1: number, color: string, alpha = 0.78,
  ) {
    // 左边直接落笔，右边记下来倒序闭合。同一只猫的所有斑纹共用这段缓冲。
    const right = this.stripeEdge ??= new Float64Array(STRIPE_SAMPLES.length * 2);
    ctx.beginPath();
    for (let i = 0; i < STRIPE_SAMPLES.length; i++) {
      const { u, m, taper } = STRIPE_SAMPLES[i];
      const px = m * m * x0 + 2 * m * u * cx + u * u * x1;
      const py = m * m * y0 + 2 * m * u * cy + u * u * y1;
      const tx = 2 * m * (cx - x0) + 2 * u * (x1 - cx);
      const ty = 2 * m * (cy - y0) + 2 * u * (y1 - cy);
      const len = Math.hypot(tx, ty) || 1;
      const nx = -ty / len, ny = tx / len;
      const r = lerp(w0, w1, u) * taper;
      if (i === 0) ctx.moveTo(px + nx * r, py + ny * r);
      else ctx.lineTo(px + nx * r, py + ny * r);
      right[2 * i] = px - nx * r;
      right[2 * i + 1] = py - ny * r;
    }
    for (let i = right.length - 2; i >= 0; i -= 2) ctx.lineTo(right[i], right[i + 1]);
    ctx.closePath();
    ctx.save();
    ctx.globalAlpha *= alpha;
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, color);
    grad.addColorStop(0.75, color);
    grad.addColorStop(1, clearOf(color));
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  /** 浅色毛在白色标题栏上会糊成一片，垫一圈很淡的轮廓阴影 */
  private edgeShade(ctx: CanvasRenderingContext2D, shape: Path2D, ink = 3.2) {
    drawInk(ctx, shape, this.coat, this.chibi, ink);
    const k = this.coat.edgeShade;
    if (this.coat.rimLight) {
      ctx.save();
      ctx.strokeStyle = this.coat.rimLight;
      ctx.lineWidth = 1.65;
      ctx.lineJoin = 'round';
      ctx.stroke(shape);
      ctx.restore();
    }
    if (!k) return;
    ctx.save();
    ctx.strokeStyle = `rgba(70,48,36,${k})`;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke(shape);
    ctx.restore();
  }

  /** 暹罗面罩：以口鼻为中心，随转头在脸的球面上移动 */
  private drawMask(ctx: CanvasRenderingContext2D, skull: Path2D, psi: number, faceY = 0) {
    if (!this.coat.points) return;
    ctx.save();
    this.clipSkull(ctx, skull, faceY);
    this.paintMask(ctx, psi, 0, 0);
    ctx.restore();
  }

  /**
   * 花纹随五官一起俯仰平移，但裁剪区必须留在头骨原位：
   * 否则低头时色块整体下滑，头顶会露出一条底色（像戴了条白头巾）。
   */
  private clipSkull(ctx: CanvasRenderingContext2D, skull: Path2D, faceY: number) {
    ctx.translate(0, -faceY);
    ctx.clip(skull);
    ctx.translate(0, faceY);
  }

  /** 头部花纹（双色开脸、三花色块、虎斑额纹与腮纹）：裁剪到头骨内部 */
  private drawFaceMarkings(ctx: CanvasRenderingContext2D, skull: Path2D, psi: number, faceY = 0) {
    const m = this.coat.markings;
    if (!m?.face && !m?.tabby) return;
    ctx.save();
    this.clipSkull(ctx, skull, faceY);
    this.paintFaceMarkings(ctx, psi, 0, 0);
    ctx.restore();
  }

  /** 在头骨坐标（含 (ox, oy) 偏移，用于眼睑同步）绘制脸部斑纹与开脸 */
  private paintFaceMarkings(ctx: CanvasRenderingContext2D, psi: number, ox: number, oy: number) {
    const m = this.coat.markings;
    if (!m) return;
    const sx = (a: number) => Math.sin(psi + a) * 50 + ox;
    const k = ctx.getTransform().d;

    if (m.face?.kind === 'bicolor') {
      const f = m.face;
      const sp = f.spread ?? 1;
      const cx = sx(0);
      const peakY = f.peakY + oy;
      ctx.save();
      if (f.softness) {
        ctx.shadowColor = f.color;
        ctx.shadowBlur = f.softness * k;
      }
      const grad = ctx.createRadialGradient(cx, oy - 12, 8, cx, oy, HEAD_RX * 1.15);
      grad.addColorStop(0, f.color);
      grad.addColorStop(0.75, f.color);
      grad.addColorStop(1, f.shade ?? f.color);
      ctx.fillStyle = grad;

      if (f.mode === 'whiteBlaze') {
        // 奶牛猫：自鼻梁向两颊与下巴展开的倒 V 白脸
        ctx.beginPath();
        ctx.moveTo(cx, peakY);
        ctx.quadraticCurveTo(sx(0.24 * sp), 4 + oy, sx(0.56 * sp), 26 + oy);
        ctx.quadraticCurveTo(sx(0.76 * sp), 44 + oy, sx(0.92 * sp), 64 + oy);
        ctx.lineTo(sx(-0.92 * sp), 64 + oy);
        ctx.quadraticCurveTo(sx(-0.76 * sp), 44 + oy, sx(-0.56 * sp), 26 + oy);
        ctx.quadraticCurveTo(sx(-0.24 * sp), 4 + oy, cx, peakY);
        ctx.closePath();
        ctx.fill();
      } else if (f.bangs === 'heart') {
        // 加白橘猫：双圆弧心形小橘帽，沿眉弓上方柔和分开，保留蓬松白颊
        if (f.drips) {
          // 焦糖从帽沿往下淌：两颊外侧各几滴，长短错开，避开眼睛
          const drip = new Path2D();
          const rows = [[-1.02, 12, 8], [-0.80, 10, 15], [-0.62, 6, 9], [0.62, 6, 11], [0.80, 10, 17], [1.02, 12, 9]];
          caramelDrips(drip, rows.map(([a, y, len]) => [sx(a), y + oy, 3.3 * clamp(Math.cos(psi + a) * 1.5, 0.45, 1), len] as const));
          // 糖浆滴边缘要利落，不跟着帽沿一起羽化
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0)';
          ctx.fill(drip);
          // 滴头上的一点糖浆反光
          ctx.fillStyle = 'rgba(255,240,206,0.80)';
          for (const [a, y, len] of rows) {
            if (Math.cos(psi + a) < 0.3) continue;
            ctx.beginPath();
            ctx.ellipse(sx(a) - 1, y + len * 0.74 + oy, 0.75, 1.7, 0.1, 0, TAU);
            ctx.fill();
          }
          ctx.restore();
        }
        ctx.beginPath();
        ctx.moveTo(cx, -88 + oy);
        ctx.lineTo(cx, peakY + 4);
        ctx.bezierCurveTo(sx(0.14 * sp), peakY - 12, sx(0.52 * sp), -8 + oy, sx(0.74 * sp), 8 + oy);
        ctx.quadraticCurveTo(sx(0.92 * sp), 12 + oy, 120 + ox, (f.drips ? 24 : 12) + oy);
        ctx.lineTo(120 + ox, -88 + oy);
        ctx.lineTo(-120 + ox, -88 + oy);
        ctx.lineTo(-120 + ox, (f.drips ? 24 : 12) + oy);
        ctx.quadraticCurveTo(sx(-0.92 * sp), 12 + oy, sx(-0.74 * sp), 8 + oy);
        ctx.bezierCurveTo(sx(-0.52 * sp), -8 + oy, sx(-0.14 * sp), peakY - 12, cx, peakY + 4);
        ctx.lineTo(cx, -88 + oy);
        ctx.closePath();
        ctx.fill();
      } else {
        // 正八字布偶：两侧彩色帽沿对称倒 V 向下包住头顶、眉弓与外侧眼周，下颊保持雪白蓬松
        ctx.beginPath();
        ctx.moveTo(cx, -88 + oy);
        ctx.lineTo(cx, peakY);
        ctx.quadraticCurveTo(sx(0.24 * sp), -2 + oy, sx(0.60 * sp), 12 + oy);
        ctx.quadraticCurveTo(sx(0.84 * sp), 17 + oy, 120 + ox, 18 + oy);
        ctx.lineTo(120 + ox, -88 + oy);
        ctx.lineTo(-120 + ox, -88 + oy);
        ctx.lineTo(-120 + ox, 18 + oy);
        ctx.quadraticCurveTo(sx(-0.84 * sp), 17 + oy, sx(-0.60 * sp), 12 + oy);
        ctx.quadraticCurveTo(sx(-0.24 * sp), -2 + oy, cx, peakY);
        ctx.lineTo(cx, -88 + oy);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    } else if (m.face?.kind === 'tuxedoQuirky') {
      // 奶牛猫搞怪斜刘海 + 嘴角俏皮小黑痣
      const f = m.face;
      const cx = sx(-0.08);
      const peakY = f.peakY + oy;
      ctx.save();
      const grad = ctx.createRadialGradient(sx(0), 12 + oy, 4, sx(0), 14 + oy, HEAD_RX * 0.9);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.7, f.color);
      grad.addColorStop(1, '#e6eaf2');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, peakY);
      ctx.quadraticCurveTo(sx(0.28), 2 + oy, sx(0.62), 25 + oy);
      ctx.quadraticCurveTo(sx(0.80), 44 + oy, sx(0.94), 64 + oy);
      ctx.lineTo(sx(-0.94), 64 + oy);
      ctx.quadraticCurveTo(sx(-0.78), 40 + oy, sx(-0.54), 21 + oy);
      ctx.quadraticCurveTo(sx(-0.24), 4 + oy, cx, peakY);
      ctx.closePath();
      ctx.fill();
      if (f.smudge) {
        // 嘴角旁一颗俏皮小黑痣（清晰圆润，微带柔和边缘）
        ctx.fillStyle = f.shade ?? '#1d1c26';
        ctx.beginPath();
        ctx.ellipse(sx(0.19), 14.2 + oy, 2.7, 1.9, -0.25, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (m.face?.kind === 'calico') {
      const f = m.face;
      ctx.save();
      ctx.shadowBlur = 3.2 * k;
      // 左侧橘色大块（沿左额头与太阳穴柔顺包住左耳根，内含细腻暖橘虎斑暗纹）
      const lg = ctx.createRadialGradient(sx(-0.58), -20 + oy, 4, sx(-0.52), -16 + oy, 46);
      lg.addColorStop(0, f.leftColor);
      lg.addColorStop(1, f.leftShade ?? f.leftColor);
      ctx.shadowColor = f.leftColor;
      ctx.fillStyle = lg;
      const leftPatch = new Path2D();
      leftPatch.moveTo(sx(-0.06), -78 + oy);
      leftPatch.quadraticCurveTo(sx(-0.08), -32 + oy, sx(-0.22), -15 + oy);
      leftPatch.quadraticCurveTo(sx(-0.48), -4 + oy, sx(-0.70), 8 + oy);
      leftPatch.quadraticCurveTo(sx(-0.92), 16 + oy, -110 + ox, 18 + oy);
      leftPatch.lineTo(-110 + ox, -78 + oy);
      leftPatch.closePath();
      ctx.fill(leftPatch);
      if (f.calicoTabby) {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.clip(leftPatch);
        this.drawTaperedStroke(ctx, sx(-0.34), -36 + oy, sx(-0.48), -24 + oy, sx(-0.62), -12 + oy, 1.8, 0.25, f.calicoTabby, 0.82);
        this.drawTaperedStroke(ctx, sx(-0.52), -26 + oy, sx(-0.68), -14 + oy, sx(-0.82), -4 + oy, 1.6, 0.25, f.calicoTabby, 0.72);
        ctx.restore();
      }

      // 右侧炭黑块（柔和包裹右太阳穴与右耳根）
      const rg = ctx.createRadialGradient(sx(0.60), -22 + oy, 4, sx(0.56), -18 + oy, 42);
      rg.addColorStop(0, f.rightColor);
      rg.addColorStop(1, f.rightShade ?? f.rightColor);
      ctx.shadowColor = f.rightColor;
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(sx(0.14), -78 + oy);
      ctx.quadraticCurveTo(sx(0.20), -36 + oy, sx(0.34), -18 + oy);
      ctx.quadraticCurveTo(sx(0.56), -5 + oy, sx(0.76), 12 + oy);
      ctx.quadraticCurveTo(sx(0.96), 21 + oy, 110 + ox, 22 + oy);
      ctx.lineTo(110 + ox, -78 + oy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const tabby = m.tabby;
    if (tabby) {
      // 浅色眼圈（绘在头骨与眼睑之内，眨眼/半眯眼完全零穿帮）
      if (tabby.eyeRings) {
        ctx.save();
        ctx.globalAlpha *= 0.44;
        for (const side of [-1, 1]) {
          const ex = Math.sin(side * this.b.eyeSpread + psi) * 46 + ox;
          const ey = -1 + this.b.eyeY + oy;
          const ring = ctx.createRadialGradient(ex, ey, 9 * this.b.eyeSize, ex, ey, 18 * this.b.eyeSize);
          ring.addColorStop(0, tabby.eyeRings);
          ring.addColorStop(0.55, tabby.eyeRings);
          ring.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = ring;
          ctx.beginPath();
          ctx.ellipse(ex, ey, 18 * this.b.eyeSize, 16 * this.b.eyeSize, 0, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }

      // 浅色口鼻垫：先铺一层柔和淡底色，虎斑猫嘴套更有立体感
      if (tabby.muzzlePad) {
        ctx.save();
        const mx = sx(0), my = 15 + oy;
        const pad = ctx.createRadialGradient(mx, my, 2, mx, my, 20);
        pad.addColorStop(0, tabby.muzzlePad);
        pad.addColorStop(0.58, tabby.muzzlePad);
        pad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha *= 0.85;
        ctx.fillStyle = pad;
        ctx.beginPath();
        ctx.ellipse(mx, my, 20, 14, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }

      const fh = tabby.forehead ?? 1;
      if (fh > 0) {
        const capOnly = tabby.style === 'capOnly';
        ctx.save();
        if (capOnly && m.face?.kind === 'bicolor' && m.face.mode === 'colorCap') {
          // 加白橘猫：额纹只落在有色的帽沿上
          const sp = m.face.spread ?? 1;
          const cx = sx(0), py = m.face.peakY + oy;
          const capPath = new Path2D();
          capPath.moveTo(cx, -88 + oy);
          capPath.lineTo(cx, py + 4);
          capPath.bezierCurveTo(sx(0.14 * sp), py - 12, sx(0.52 * sp), -8 + oy, sx(0.74 * sp), 8 + oy);
          capPath.lineTo(120 + ox, 12 + oy);
          capPath.lineTo(120 + ox, -88 + oy);
          capPath.lineTo(-120 + ox, -88 + oy);
          capPath.lineTo(-120 + ox, 12 + oy);
          capPath.lineTo(sx(-0.74 * sp), 8 + oy);
          capPath.bezierCurveTo(sx(-0.52 * sp), -8 + oy, sx(-0.14 * sp), py - 12, cx, py + 4);
          capPath.closePath();
          ctx.clip(capPath);
        }

        const topY = capOnly ? -41 + oy : -38 + oy;
        const botY = capOnly ? -27 + oy : -21 + oy;
        const fa = (capOnly ? 0.34 : tabby.strength ?? 0.64) * Math.min(1.2, fh);
        ctx.shadowColor = tabby.color;
        ctx.shadowBlur = 1.1 * k;
        // 柔和的头顶绒毛暗晕 + 优雅清晰的猫科额头「M」字虎斑
        const crown = ctx.createRadialGradient(sx(0), topY + 2, 2, sx(0), topY + 4, 22);
        crown.addColorStop(0, tabby.softColor ?? tabby.color);
        crown.addColorStop(1, clearOf(tabby.softColor ?? tabby.color));
        ctx.save();
        ctx.globalAlpha *= capOnly ? 0.12 : 0.16;
        ctx.fillStyle = crown;
        ctx.fillRect(sx(0) - 24, topY - 20, 48, 48);
        ctx.restore();

        // 橘猫的三瓣纹、狸花的山形纹和美短的两道卷纹随头骨转动。
        const style = tabby.crown;
        const stripe = (a: number, y: number, b: number, cy: number, c: number, end: number, width: number, opacity = 1) =>
          this.drawTaperedStroke(ctx, sx(a), y + oy, sx(b), cy + oy, sx(c), end + oy, width, 0.45, tabby.color, fa * opacity);
        if (style === 'petals') stripe(0, -42, 0, -25, 0, -19, 3.8);
        else if (style === 'tiger') stripe(0, -45, 0, -31, 0, -26, 2.8);
        else if (!style) this.drawTaperedStroke(ctx, sx(0), topY - 1, sx(0), (topY + botY) * 0.52, sx(0), botY + 1.5, 2, 0.3, tabby.color, fa);
        for (const side of [-1, 1]) {
          if (style === 'petals') {
            stripe(side * 0.25, -39, side * 0.24, -28, side * 0.125, -23, 3.3, 0.85);
            continue;
          }
          if (style === 'tiger') {
            stripe(side * 0.29, -42, side * 0.13, -32, side * 0.105, -17, 3.6);
            stripe(side * 0.13, -22, side * 0.065, -29, 0, -28, 2.5);
            stripe(side * 0.53, -36, side * 0.48, -27, side * 0.28, -21, 2.4, 0.84);
            continue;
          }
          if (style === 'marble') {
            stripe(side * 0.085, -42, side * 0.03, -28, side * 0.22, -19, 3.9);
            stripe(side * 0.43, -38, side * 0.12, -31, side * 0.39, -22, 4.1, 0.8);
            continue;
          }
          // 内侧额纹：从额顶微向眉心柔顺收拢
          this.drawTaperedStroke(ctx,
            sx(side * 0.15), topY + 0.5,
            sx(side * 0.12), (topY + botY) * 0.48,
            sx(side * 0.08), botY + 0.5,
            1.75, 0.25, tabby.color, fa * 0.88,
          );
          if (!capOnly) {
            // 外侧眉额纹：顺着头骨弧度自然平缓收束，不向外撇成八字
            this.drawTaperedStroke(ctx,
              sx(side * 0.28), topY + 2.5,
              sx(side * 0.25), (topY + botY) * 0.48,
              sx(side * 0.19), botY - 1.0,
              1.55, 0.25, tabby.color, fa * 0.68,
            );
          }
        }

        // 脸颊叶形虎斑纹（仅常规虎斑与美短）
        if (!capOnly) {
          for (const side of [-1, 1]) {
            this.drawTaperedStroke(ctx,
              sx(side * 0.95), 7 + oy,
              sx(side * 0.78), 5.5 + oy,
              sx(side * 0.62), 6.5 + oy,
              1.9, 0.25, tabby.color, fa * 0.75,
            );
            this.drawTaperedStroke(ctx,
              sx(side * 0.93), 16 + oy,
              sx(side * 0.76), 13.5 + oy,
              sx(side * 0.59), 13 + oy,
              1.7, 0.25, tabby.color, fa * 0.68,
            );
          }
        }
        ctx.restore();
      }
    }
  }

  /** 坐姿正面躯干斑纹（奶牛背心、布偶/加白披肩、三花大色块、虎斑肋纹与颈链） */
  private drawSeatedTorsoMarkings(ctx: CanvasRenderingContext2D) {
    const m = this.coat.markings;
    if (!m) return;
    const g = this.g;
    const turn = Math.sin(g.psi) * 8;

    if (m.body?.kind === 'tuxedo') {
      const cw = m.body.chestWidth ?? 0.56;
      const top = this.seatPoint(turn * 0.4, -g.bodyH + 2);
      const midL = this.seatPoint(-g.topW * cw + turn * 0.5, -g.bodyH * 0.46);
      const midR = this.seatPoint(g.topW * cw + turn * 0.5, -g.bodyH * 0.46);
      const botL = this.seatPoint(-9 + turn * 0.3, 4);
      const botR = this.seatPoint(9 + turn * 0.3, 4);
      ctx.save();
      ctx.fillStyle = m.body.color;
      ctx.beginPath();
      ctx.moveTo(top.x - 11, top.y);
      ctx.lineTo(top.x + 11, top.y);
      ctx.bezierCurveTo(midR.x + 3, midR.y - 8, botR.x, midR.y, botR.x, botR.y);
      ctx.lineTo(botL.x, botL.y);
      ctx.bezierCurveTo(botL.x, midL.y, midL.x - 3, midL.y - 8, top.x - 11, top.y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (m.body?.kind === 'saddle') {
      const fs = m.body.frontShoulder ?? 0.3;
      const k = ctx.getTransform().d;
      ctx.save();
      ctx.shadowColor = m.body.color;
      ctx.shadowBlur = 3.5 * k;
      for (const d of [-1, 1]) {
        const sTop = this.seatPoint(d * g.topW * lerp(0.88, 0.58, fs), -g.bodyH + 3);
        const sIn = this.seatPoint(d * g.topW * lerp(0.92, 0.60, fs), -g.bodyH * lerp(0.64, 0.45, fs));
        const sBot = this.seatPoint(d * g.botW * 1.15, -g.bodyH * lerp(0.32, 0.14, fs));
        const sOut = this.seatPoint(d * g.botW * 1.35, -g.bodyH - 4);
        const grad = ctx.createLinearGradient(sIn.x, sIn.y, sOut.x, sIn.y);
        grad.addColorStop(0, m.body.color);
        grad.addColorStop(1, m.body.shade ?? m.body.color);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(sTop.x, sTop.y);
        ctx.quadraticCurveTo(sIn.x, sIn.y, sBot.x, sBot.y);
        ctx.lineTo(sOut.x, sBot.y);
        ctx.lineTo(sOut.x, sOut.y);
        ctx.closePath();
        ctx.fill();

        if (m.tabby?.style === 'capOnly') {
          ctx.save();
          ctx.clip();
          ctx.strokeStyle = m.tabby.color;
          ctx.globalAlpha *= 0.55;
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          for (const f of [0.76, 0.58]) {
            const p0 = this.seatPoint(d * g.botW * 1.05, -g.bodyH * f);
            const p1 = this.seatPoint(d * g.topW * 0.62, -g.bodyH * (f - 0.08));
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.quadraticCurveTo((p0.x + p1.x) / 2, p0.y + 2, p1.x, p1.y);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      ctx.restore();
    } else if (m.body?.kind === 'calico') {
      const k = ctx.getTransform().d;
      ctx.save();
      ctx.shadowBlur = 2.5 * k;
      // 左侧肩部大橘块
      ctx.shadowColor = m.body.orange;
      ctx.fillStyle = m.body.orange;
      const oTop = this.seatPoint(-g.topW * 0.45, -g.bodyH + 2);
      const oIn = this.seatPoint(-g.topW * 0.35, -g.bodyH * 0.52);
      const oBot = this.seatPoint(-g.botW * 1.15, -g.bodyH * 0.22);
      const oPatch = new Path2D();
      oPatch.moveTo(oTop.x, oTop.y);
      oPatch.quadraticCurveTo(oIn.x + 4, oIn.y, oBot.x, oBot.y);
      oPatch.lineTo(-90, oBot.y);
      oPatch.lineTo(-90, -g.bodyH - 10);
      oPatch.closePath();
      ctx.fill(oPatch);
      if (m.body.calicoTabby) {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.clip(oPatch);
        for (const f of [0.68, 0.46]) {
          const p0 = this.seatPoint(-g.botW * 1.0, -g.bodyH * f);
          const p1 = this.seatPoint(-g.topW * 0.42, -g.bodyH * (f - 0.08));
          this.drawTaperedStroke(ctx, p0.x, p0.y, (p0.x + p1.x) / 2, p0.y + 2, p1.x, p1.y, 1.9, 0.3, m.body.calicoTabby, 0.78);
        }
        ctx.restore();
      }

      // 右侧下腹深炭黑块
      ctx.shadowColor = m.body.dark;
      ctx.fillStyle = m.body.dark;
      const dTop = this.seatPoint(g.topW * 0.72, -g.bodyH * 0.68);
      const dIn = this.seatPoint(g.botW * 0.36, -g.bodyH * 0.34);
      const dBot = this.seatPoint(g.botW * 0.95, 2);
      ctx.beginPath();
      ctx.moveTo(dTop.x, dTop.y);
      ctx.quadraticCurveTo(dIn.x - 4, dIn.y, dBot.x, dBot.y);
      ctx.lineTo(90, dBot.y);
      ctx.lineTo(90, dTop.y - 10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const tabby = m.tabby;
    if (tabby && tabby.style !== 'capOnly') {
      ctx.save();
      const k = ctx.getTransform().d;
      const col = tabby.softColor ?? tabby.color;
      const w = tabby.style === 'classic' ? 2.9 : 2.3;
      const ribAlpha = (tabby.strength ?? 0.66) * (1 - 0.32 * this.lie);
      ctx.shadowColor = col;
      ctx.shadowBlur = 1.2 * k;
      for (const d of [-1, 1]) {
        for (const f of [0.70, 0.50, 0.30]) {
          const p0 = this.seatPoint(d * g.botW * 1.14, -g.bodyH * f);
          const p1 = this.seatPoint(d * g.botW * 0.44, -g.bodyH * (f - 0.08));
          this.drawTaperedStroke(ctx, p0.x, p0.y, (p0.x + p1.x) / 2, p0.y + 3, p1.x, p1.y, w, 0.25, col, ribAlpha);
        }
      }
      if (tabby.style === 'classic' && this.coat.accessory.kind !== 'scarf') {
        // 美短经典胸前双道「项链纹」
        ctx.strokeStyle = col;
        ctx.lineCap = 'round';
        ctx.globalAlpha *= 0.68 * (1 - 0.3 * this.lie);
        ctx.lineWidth = 2.2;
        for (const f of [0.80, 0.68]) {
          const l = this.seatPoint(-g.topW * 0.66 + turn * 0.3, -g.bodyH * f);
          const mid = this.seatPoint(turn * 0.4, -g.bodyH * (f - 0.10));
          const r = this.seatPoint(g.topW * 0.66 + turn * 0.3, -g.bodyH * f);
          ctx.beginPath();
          ctx.moveTo(l.x, l.y);
          ctx.quadraticCurveTo(mid.x, mid.y, r.x, r.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  /** 侧身散步/奔跑躯干斑纹（在标准侧身坐标 x∈[-66,54], y∈[-87,-34] 内绘制） */
  private drawSideTorsoMarkings(ctx: CanvasRenderingContext2D) {
    const m = this.coat.markings;
    if (!m) return;
    this.drawSideCharms(ctx);
    const k = ctx.getTransform().d;

    if (m.body?.kind === 'tuxedo') {
      ctx.save();
      ctx.fillStyle = m.body.color;
      ctx.beginPath();
      ctx.moveTo(46, -76);
      ctx.bezierCurveTo(40, -60, 30, -54, 14, -54);
      ctx.bezierCurveTo(-4, -54, -16, -60, -28, -54);
      ctx.bezierCurveTo(-36, -50, -44, -48, -54, -48);
      ctx.lineTo(-54, -22);
      ctx.lineTo(66, -22);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (m.body?.kind === 'saddle') {
      const fs = m.body.frontShoulder ?? 0.3;
      const drop = lerp(-62, -55, fs);
      const grad = ctx.createLinearGradient(0, -90, 0, drop + 8);
      grad.addColorStop(0, m.body.shade ?? m.body.color);
      grad.addColorStop(1, m.body.color);
      ctx.save();
      ctx.shadowColor = m.body.color;
      ctx.shadowBlur = 4.5 * k;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-58, -94);
      ctx.lineTo(54, -94);
      ctx.lineTo(48, lerp(-70, -58, fs));
      ctx.bezierCurveTo(28, drop, 6, drop + 2, -16, drop - 2);
      ctx.bezierCurveTo(-36, drop - 5, -50, drop + 3, -64, -58);
      ctx.closePath();
      ctx.fill();
      if (m.face?.kind === 'bicolor' && m.face.drips) {
        // 背上的焦糖也往侧腹淌
        const drip = new Path2D();
        caramelDrips(drip, [[26, drop - 1, 3, 9], [12, drop - 1, 2.6, 6], [-3, drop - 2, 3, 11], [-19, drop - 3, 2.6, 7]]);
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.fillStyle = m.body.color;
        ctx.fill(drip);
        ctx.restore();
      }
      if (m.tabby?.style === 'capOnly') {
        ctx.clip();
        for (const sx of [20, 4, -12, -28]) {
          this.drawTaperedStroke(ctx, sx + 4, -90, sx - 1, -74, sx - 5, -56, 2.6, 0.3, m.tabby.color, 0.42);
        }
      }
      ctx.restore();
    } else if (m.body?.kind === 'calico') {
      ctx.save();
      ctx.shadowBlur = 3.0 * k;
      // 沿脊背自然垂下的三花色块（前肩橘块、中背炭黑块、后臀橘块）
      ctx.shadowColor = m.body.orange;
      ctx.fillStyle = m.body.orange;
      const fPatch = new Path2D();
      fPatch.moveTo(4, -94);
      fPatch.lineTo(42, -94);
      fPatch.quadraticCurveTo(36, -62, 18, -56);
      fPatch.quadraticCurveTo(2, -55, 4, -94);
      fPatch.closePath();
      ctx.fill(fPatch);

      const bPatch = new Path2D();
      bPatch.moveTo(-64, -94);
      bPatch.lineTo(-34, -94);
      bPatch.quadraticCurveTo(-34, -62, -52, -58);
      bPatch.quadraticCurveTo(-68, -58, -64, -94);
      bPatch.closePath();
      ctx.fill(bPatch);
      if (m.body.calicoTabby) {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.clip(fPatch);
        this.drawTaperedStroke(ctx, 28, -92, 23, -76, 17, -60, 2.2, 0.3, m.body.calicoTabby, 0.72);
        this.drawTaperedStroke(ctx, 16, -92, 13, -76, 10, -62, 1.9, 0.3, m.body.calicoTabby, 0.64);
        ctx.restore();
      }

      ctx.shadowColor = m.body.dark;
      ctx.fillStyle = m.body.dark;
      ctx.beginPath();
      ctx.moveTo(-36, -94);
      ctx.lineTo(6, -94);
      ctx.quadraticCurveTo(4, -60, -16, -56);
      ctx.quadraticCurveTo(-36, -58, -36, -94);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const tabby = m.tabby;
    if (tabby && tabby.style !== 'capOnly') {
      ctx.save();
      const col = tabby.softColor ?? tabby.color;
      ctx.shadowColor = col;
      ctx.shadowBlur = 1.2 * k;
      if (tabby.style === 'classic') {
        // 美短侧身标志性「靶心漩涡」置于前后腿之间的开阔侧腹，不被腿部遮断
        ctx.save();
        ctx.globalAlpha *= tabby.strength ?? 0.72;
        // 背脊一道深色中线，旋纹从侧腹打开
        const spine = ctx.createLinearGradient(0, -92, 0, -74);
        spine.addColorStop(0, tabby.color);
        spine.addColorStop(0.5, tabby.color);
        spine.addColorStop(1, clearOf(tabby.color));
        ctx.save();
        ctx.globalAlpha *= 0.55;
        ctx.fillStyle = spine;
        ctx.fillRect(-64, -94, 118, 20);
        ctx.restore();
        drawMarbleSwirl(ctx, -9, -60, col);
        ctx.restore();
        for (const [sx, w] of [[31, 3], [21, 2.6], [-39, 2.8], [-50, 2.8]]) {
          this.drawTaperedStroke(ctx, sx + 4, -90, sx - 1, -68, sx - 6, -46, w, 0.4, col, 0.86);
        }
      } else {
        // 鱼骨虎斑：柔和背脊暗线 + 渐细弧形肋纹
        const spine = ctx.createLinearGradient(0, -90, 0, -76);
        spine.addColorStop(0, col);
        spine.addColorStop(1, clearOf(col));
        ctx.save();
        ctx.globalAlpha *= 0.36;
        ctx.fillStyle = spine;
        ctx.fillRect(-62, -92, 114, 18);
        ctx.restore();
        for (const sx of [28, 14, 0, -14, -28, -42]) {
          this.drawTaperedStroke(ctx, sx + 4, -90, sx - 3, -68, sx - 7, -46, 2.7, 0.35, col, tabby.strength ?? 0.74);
        }
        if (tabby.strength) for (const sx of [21, 7, -7, -21, -35]) {
          // 主纹之间从背脊探出的短纹，花色更密更野
          this.drawTaperedStroke(ctx, sx + 3, -90, sx, -78, sx - 3, -66, 1.8, 0.3, col, tabby.strength * 0.8);
        }
      }
      ctx.restore();
    }
  }

  /** 面罩渐变，(ox, oy) 是当前坐标系相对脸部坐标的偏移 */
  private paintMask(ctx: CanvasRenderingContext2D, psi: number, ox: number, oy: number) {
    const points = this.coat.points;
    if (!points) return;
    if (points.shape === 'butterfly') {
      // 蝶形：鼻梁一道收到眉心，两翼托住眼睛外侧，下缘包住口鼻和下巴。沿脸的球面转动。
      const sx = (a: number) => Math.sin(psi + a) * 48 + ox;
      const wing = (k: number) => {
        const w = new Path2D(), y = (v: number) => 8 + (v - 8) * k + oy;
        const a = (v: number) => sx(v * k);
        w.moveTo(a(0), y(-15));
        w.bezierCurveTo(a(0.14), y(-15), a(0.24), y(-20), a(0.46), y(-20));
        w.bezierCurveTo(a(0.78), y(-20), a(0.90), y(-4), a(0.80), y(9));
        w.bezierCurveTo(a(0.72), y(20), a(0.50), y(25), a(0.36), y(29));
        w.bezierCurveTo(a(0.20), y(34), a(-0.20), y(34), a(-0.36), y(29));
        w.bezierCurveTo(a(-0.50), y(25), a(-0.72), y(20), a(-0.80), y(9));
        w.bezierCurveTo(a(-0.90), y(-4), a(-0.78), y(-20), a(-0.46), y(-20));
        w.bezierCurveTo(a(-0.24), y(-20), a(-0.14), y(-15), a(0), y(-15));
        w.closePath();
        return w;
      };
      // 只取投影不画本体：把图形移到画面外，让羽化过的影子落回脸上，毛色边缘才是软的
      const m = ctx.getTransform(), k = Math.hypot(m.a, m.b), away = 600;
      ctx.save();
      ctx.shadowOffsetX = m.a * away;
      ctx.shadowOffsetY = m.b * away;
      ctx.translate(-away, 0);
      ctx.fillStyle = '#000';
      for (const [size, blur, tone] of [[0.97, 9, points.mask[1]], [0.76, 11, points.mask[0]]] as const) {
        ctx.shadowColor = tone;
        ctx.shadowBlur = blur * k;
        ctx.fill(wing(size));
      }
      ctx.restore();
      return;
    }
    const cx = Math.sin(psi) * 44, cy = 6;
    const r = points.maskRadius * (0.85 + 0.15 * Math.cos(psi));
    ctx.save();
    ctx.translate(cx + ox, cy + oy);
    ctx.scale(points.maskWidth ?? 1, 0.92);
    const mask = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    mask.addColorStop(0, points.mask[0]);
    mask.addColorStop(0.42, points.mask[0]);
    mask.addColorStop(0.72, points.mask[1]);
    mask.addColorStop(1, points.mask[2]);
    ctx.fillStyle = mask;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    // 鼻梁与口鼻中心微聚焦，面罩过渡更有质感
    const noseBridge = ctx.createRadialGradient(0, 3, 0, 0, 2, r * 0.52);
    noseBridge.addColorStop(0, points.mask[0]);
    noseBridge.addColorStop(1, clearOf(points.mask[0]));
    ctx.globalAlpha *= 0.28;
    ctx.fillStyle = noseBridge;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  }

  /** 正面坐姿时，躯干下缘透出两条深色前腿 */
  private drawStockings(ctx: CanvasRenderingContext2D) {
    const points = this.coat.points;
    // 趴下、揣手时前腿收进身体底下，看不到"袜子"
    const stand = 1 - clamp(this.lie / 0.45, 0, 1);
    if (!points || !stand || points.stockings === 'none') return;
    for (const paw of [this.pawL, this.pawR]) {
      const x = paw.x.value + this.g.bodyX, y = paw.y.value;
      if (this.b.seat === 'lines') {
        ctx.save();
        ctx.globalAlpha *= stand * this.pawRest(paw === this.pawR);
        ctx.translate(x, y + 2);
        ctx.scale(10.6 * this.b.pawScale, 27);
        const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        shade.addColorStop(0, points.stockings);
        shade.addColorStop(0.42, points.stockings);
        shade.addColorStop(1, clearOf(points.stockings));
        ctx.fillStyle = shade;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
        continue;
      }
      ctx.save();
      ctx.globalAlpha *= stand;
      const grad = ctx.createLinearGradient(0, y - 46, 0, y);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, points.stockings);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(x, y - 14, 11, 34, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  /** 领结：两片丝绸折翼 + 可选飘逸小尾巴 + 中间一个结，跟着项圈挂点摆 */
  private drawBow(ctx: CanvasRenderingContext2D, x: number, y: number, tilt = 0, size = 1, dots = false) {
    const [hi, mid, dark, knot] = this.coat.accessory.trim;
    ctx.save();
    ctx.translate(x, y + size);
    ctx.rotate(this.bell.value * 0.4 + tilt);
    ctx.scale(size, size);
    if (this.b.bowTails) {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.rotate(side * 0.28);
        const tailGrad = ctx.createLinearGradient(0, 0, side * 5, 13);
        tailGrad.addColorStop(0, dark);
        tailGrad.addColorStop(0.55, mid);
        tailGrad.addColorStop(1, hi);
        ctx.fillStyle = tailGrad;
        ctx.beginPath();
        ctx.moveTo(side * 0.5, 1);
        ctx.lineTo(side * 4.8, 11.5);
        ctx.lineTo(side * 2.4, 9.8);
        ctx.lineTo(side * 0.4, 12.0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    this.softShadow(ctx, 2.2, 0.22, 1.0);
    for (const side of [-1, 1]) {
      const wing = ctx.createLinearGradient(0, -6, side * 12, 6);
      wing.addColorStop(0, hi);
      wing.addColorStop(0.45, mid);
      wing.addColorStop(1, dark);
      ctx.fillStyle = wing;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(side * 5, -9, side * 13, -8.5, side * 13, -1);
      ctx.bezierCurveTo(side * 13, 6.5, side * 5, 8, 0, 0);
      ctx.fill();
      ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(side * 2.5, -2.5);
      ctx.quadraticCurveTo(side * 6.5, -5.2, side * 10.5, -4.0);
      ctx.stroke();
      ctx.strokeStyle = dark;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(side * 3, -1);
      ctx.quadraticCurveTo(side * 7, -2.5, side * 10, -3.5);
      ctx.moveTo(side * 3, 1);
      ctx.quadraticCurveTo(side * 7, 2.5, side * 10, 3.5);
      ctx.stroke();
      if (dots) {
        ctx.fillStyle = 'rgba(255,250,244,0.94)';
        for (const [dx, dy, r] of [[5.4, -2.6, 0.85], [9.7, -4.6, 0.95], [11, 0.2, 1], [7.4, 1.1, 0.9], [10, 4, 0.8], [5.2, 3.2, 0.65]]) {
          ctx.beginPath();
          ctx.arc(side * dx, dy, r, 0, TAU);
          ctx.fill();
        }
      }
    }
    const kg = ctx.createRadialGradient(-1, -1.2, 0.4, 0, 0, 4.2);
    kg.addColorStop(0, mid);
    kg.addColorStop(1, knot);
    ctx.fillStyle = kg;
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.5, 4.2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.beginPath();
    ctx.ellipse(-1.0, -1.5, 1.2, 1.5, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** 三角小丝巾 / 口水巾：无描边软萌 3D 质感 + 立体褶皱与金线镶边 + 平安扣结 */
  private drawBandana(ctx: CanvasRenderingContext2D, x: number, y: number, size = 1) {
    const [hi, mid, dark] = this.coat.accessory.trim;
    const d = this.bodySide;
    const shift = this.profile * d * 2;
    ctx.save();
    ctx.translate(x + shift, y - 1);
    ctx.rotate(this.bell.value * 0.3);
    ctx.scale(size, size * (1 - 0.25 * this.lie));
    const cloth = new Path2D();
    cloth.moveTo(-14, -1);
    cloth.quadraticCurveTo(0, 3.8, 14, -1);
    cloth.quadraticCurveTo(9.8, 11.8, 0, 18.0);
    cloth.quadraticCurveTo(-9.8, 11.8, -14, -1);
    cloth.closePath();
    this.softShadow(ctx, 3, 0.24, 1.4);
    const grad = ctx.createLinearGradient(-8, -1, 8, 17);
    grad.addColorStop(0, hi);
    grad.addColorStop(0.5, mid);
    grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.fill(cloth);
    ctx.shadowColor = 'rgba(0,0,0,0)';
    // 两侧布料轻微垂褶阴影 + 精致金线滚边
    ctx.save();
    ctx.clip(cloth);
    ctx.strokeStyle = 'rgba(80,18,12,0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-2, 4);
    ctx.quadraticCurveTo(-3.5, 10, -1, 15.5);
    ctx.moveTo(2.4, 4.2);
    ctx.quadraticCurveTo(3.8, 9.5, 1.4, 14.5);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,228,158,0.62)';
    ctx.lineWidth = 1.05;
    ctx.setLineDash([2.0, 2.2]);
    ctx.beginPath();
    ctx.moveTo(-11.5, 2.2);
    ctx.quadraticCurveTo(-7.2, 11.0, 0, 15.8);
    ctx.quadraticCurveTo(7.2, 11.0, 11.5, 2.2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-8, 3.5);
    ctx.quadraticCurveTo(0, 6.2, 8, 3.5);
    ctx.stroke();
    const coin = ctx.createRadialGradient(-0.7, 0.6, 0.3, 0, 1.3, 2.7);
    coin.addColorStop(0, '#fff7c4');
    coin.addColorStop(0.55, '#f6c94e');
    coin.addColorStop(1, '#b87612');
    ctx.fillStyle = coin;
    ctx.beginPath();
    ctx.arc(0, 1.3, 2.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** 招财小判金币挂牌（三花，红绳吊环 + 浮雕内框 + 金属光泽） */
  private drawKoban(ctx: CanvasRenderingContext2D, x: number, y: number) {
    const [hi, mid, dark] = this.coat.accessory.trim;
    ctx.save();
    ctx.translate(x, y + 1);
    ctx.rotate(this.bell.value * 0.8);
    ctx.scale(1.28, 1.28);
    // 红色编织挂绳环
    ctx.strokeStyle = this.coat.accessory.band;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 3.2);
    ctx.stroke();
    ctx.translate(0, 9.0);
    this.softShadow(ctx, 2.5, 0.25, 1.2);
    const coin = new Path2D();
    coin.roundRect(-5.4, -7.4, 10.8, 14.8, 5.0);
    const grad = ctx.createLinearGradient(-4, -7, 4, 7);
    grad.addColorStop(0, '#fff7c2');
    grad.addColorStop(0.35, hi);
    grad.addColorStop(0.68, mid);
    grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.fill(coin);
    ctx.shadowColor = 'rgba(0,0,0,0)';
    // 内圈压印边框与横刻纹
    ctx.strokeStyle = 'rgba(130,82,12,0.42)';
    ctx.lineWidth = 0.75;
    const inner = new Path2D();
    inner.roundRect(-3.8, -5.6, 7.6, 11.2, 3.5);
    ctx.stroke(inner);
    for (const yy of [-2.4, 0, 2.4]) {
      ctx.beginPath();
      ctx.moveTo(-2.2, yy);
      ctx.lineTo(2.2, yy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.56)';
    ctx.beginPath();
    ctx.ellipse(-2.0, -3.9, 1.1, 2.1, -0.32, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** 宝石吊坠（布偶珍珠颈链中心，金属爪镶帽 + 多切面晶莹蓝宝石高光） */
  private drawPearlDrop(ctx: CanvasRenderingContext2D, x: number, y: number) {
    const [hi, mid, dark] = this.coat.accessory.trim;
    ctx.save();
    ctx.translate(x, y + 1);
    ctx.rotate(this.bell.value * 0.55);
    ctx.translate(0, 6.8);
    // 顶部精致银白小镶托
    ctx.fillStyle = '#e7e2f2';
    ctx.beginPath();
    ctx.roundRect(-2.0, -6.8, 4.0, 2.2, 1.0);
    ctx.fill();
    this.softShadow(ctx, 2.5, 0.22, 1.2);
    const gem = new Path2D();
    gem.moveTo(0, -5.6);
    gem.bezierCurveTo(4.9, -1.5, 4.9, 5.1, 0, 6.1);
    gem.bezierCurveTo(-4.9, 5.1, -4.9, -1.5, 0, -5.6);
    gem.closePath();
    const grad = ctx.createRadialGradient(-1, -1.5, 0.5, 0, 1.2, 6.2);
    grad.addColorStop(0, hi);
    grad.addColorStop(0.5, mid);
    grad.addColorStop(0.88, dark);
    grad.addColorStop(1, '#122c66');
    ctx.fillStyle = grad;
    ctx.fill(gem);
    ctx.shadowColor = 'rgba(0,0,0,0)';
    // 底部宝石内部折光反光 + 锐利星点高光
    ctx.fillStyle = 'rgba(205,246,255,0.52)';
    ctx.beginPath();
    ctx.ellipse(0.6, 3.2, 1.9, 1.2, -0.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath();
    ctx.arc(-1.3, -1.4, 1.4, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** 迷你小金鱼名牌（加白橘猫，黄铜小挂环 + 鳃线尾纹金属光泽） */
  private drawFishTag(ctx: CanvasRenderingContext2D, x: number, y: number) {
    const [hi, mid, dark, line] = this.coat.accessory.trim;
    ctx.save();
    ctx.translate(x, y + 1);
    ctx.rotate(this.bell.value * 0.75);
    ctx.strokeStyle = mid;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(0, 1.5, 1.7, 0, TAU);
    ctx.stroke();
    ctx.translate(0, 7.2);
    this.softShadow(ctx, 2.5, 0.22, 1.2);
    const fish = new Path2D();
    fish.moveTo(-7.6, 0);
    fish.quadraticCurveTo(-2, -5.4, 3.6, 0);
    fish.lineTo(7.7, -3.7);
    fish.lineTo(7.0, 0);
    fish.lineTo(7.7, 3.7);
    fish.lineTo(3.6, 0);
    fish.quadraticCurveTo(-2, 5.4, -7.6, 0);
    fish.closePath();
    const grad = ctx.createLinearGradient(-6, -4, 6, 4);
    grad.addColorStop(0, '#fff7ca');
    grad.addColorStop(0.32, hi);
    grad.addColorStop(0.66, mid);
    grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.fill(fish);
    ctx.shadowColor = 'rgba(0,0,0,0)';
    // 鳃线与鱼尾微纹
    ctx.strokeStyle = 'rgba(135,84,14,0.45)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(-2.5, 0, 2.2, -0.7, 0.7);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.58)';
    ctx.beginPath();
    ctx.ellipse(-2.3, -1.6, 2.0, 0.75, -0.22, 0, TAU);
    ctx.fill();
    ctx.fillStyle = line;
    ctx.beginPath();
    ctx.arc(-4.4, -0.7, 0.9, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  /** 不属于虎斑/色块的招牌花色：奶油肚皮、星光、月牙、臀上的心。坐姿坐标系。 */
  private drawSeatedCharms(ctx: CanvasRenderingContext2D) {
    const c = this.coat.markings?.charms;
    if (!c) return;
    const g = this.g, lie = this.lie;
    if (c.belly) {
      const at = this.seatPoint(this.turn.value * 4, -g.bodyH * 0.40);
      ctx.save();
      ctx.translate(at.x, at.y);
      ctx.scale(g.topW * 1.02, g.bodyH * 0.56);
      const cream = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      cream.addColorStop(0, c.belly);
      cream.addColorStop(0.62, c.belly);
      cream.addColorStop(1, 'rgba(255,240,214,0)');
      ctx.fillStyle = cream;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    if (c.stardust) {
      ctx.save();
      ctx.globalAlpha *= 1 - 0.5 * lie;
      for (const [x, y, r, phase] of BODY_STARS) {
        const at = this.seatPoint(x * g.botW, -g.bodyH * y);
        drawSparkle(ctx, at.x, at.y, r, phase, this.t);
      }
      drawMoonMark(ctx, this.seatPoint(this.turn.value * 5, -g.bodyH * 0.55), 6.4 * (1 - 0.3 * lie));
      ctx.restore();
    }
  }

  /** 同一批招牌花色在标准侧身坐标里的位置 */
  private drawSideCharms(ctx: CanvasRenderingContext2D) {
    const c = this.coat.markings?.charms;
    if (!c) return;
    // 背脊收窄时星点向肩背靠拢，避开活动的大腿。
    const k = this.pranceWeight;
    if (c.stardust) for (const [x, y, r, phase] of SIDE_STARS) {
      drawSparkle(ctx, x * (1 - 0.23 * k), lerp(y, -80, 0.55 * k), r, phase, this.t);
    }
  }

  /** 角膜上的窗光偏向同一侧。大光斑稍随视线移动，虹膜下缘的颜色仍透得出来。 */
  private drawCatchlight(ctx: CanvasRenderingContext2D, rx: number, ry: number, px: number, py: number) {
    const glass = this.b.glossyEyes;
    const x = -rx * 0.29 + px * 0.28, y = -ry * 0.34 + py * 0.18;
    const radius = rx * (glass ? 0.214 : 0.193) * (1 + this.attention * 0.13);
    const soft = this.b.eyeSparkle !== 'none' || glass;
    if (soft) {
      const gleam = ctx.createRadialGradient(x, y, 0, x, y, radius * 2.25);
      gleam.addColorStop(0, 'rgba(255,254,248,0.48)');
      gleam.addColorStop(1, 'rgba(255,254,248,0)');
      ctx.fillStyle = gleam;
      ctx.fillRect(x - radius * 2.3, y - radius * 2.3, radius * 4.6, radius * 4.6);
      ctx.fillStyle = 'rgba(255,254,248,0.80)';
      ctx.beginPath();
      ctx.arc(x + radius * 1.65, y - radius * 0.8, radius * 0.33, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,253,245,0.97)';
    ctx.beginPath();
    ctx.ellipse(x, y, radius * 0.94, radius * 1.09, 0.48, 0, TAU);
    ctx.fill();
    const sx = rx * 0.37 + px * 0.15, sy = ry * 0.31 + py * 0.12;
    ctx.fillStyle = 'rgba(255,255,255,0.83)';
    ctx.beginPath();
    if (this.b.eyeSparkle === 'heart') {
      heartPath(ctx, sx, sy, rx * 0.20);
    } else if (this.b.eyeSparkle === 'moon') {
      // 一弯新月
      const r = rx * 0.17;
      ctx.arc(sx, sy, r, -0.9, Math.PI * 0.95);
      ctx.quadraticCurveTo(sx + r * 0.42, sy + r * 0.42, sx + r * Math.cos(-0.9), sy + r * Math.sin(-0.9));
    } else if (this.b.eyeSparkle === 'star' || this.b.eyeStyle === 'doll') {
      const star = rx * 0.18;
      ctx.moveTo(sx, sy - star);
      ctx.quadraticCurveTo(sx, sy, sx + star * 0.75, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy + star);
      ctx.quadraticCurveTo(sx, sy, sx - star * 0.75, sy);
      ctx.quadraticCurveTo(sx, sy, sx, sy - star);
    } else {
      ctx.ellipse(sx, sy, rx * 0.095, ry * 0.071, -0.55, 0, TAU);
    }
    ctx.fill();
  }

  /** 绒毛从耳廓外缘向耳心弯，耳尖上方仍能看见内耳。 */
  private drawEarTuft(ctx: CanvasRenderingContext2D, root: Vec2, tip: Vec2, side: -1 | 1) {
    const dx = tip.x - root.x, dy = tip.y - root.y;
    const len = Math.hypot(dx, dy) || 1;
    ctx.save();
    ctx.transform(-dy / len * side, dx / len * side, dx / len, dy / len, root.x, root.y);
    const tuft = ctx.createLinearGradient(0, len * 0.15, 0, len * 0.58);
    tuft.addColorStop(0, 'rgba(255,239,229,0)');
    tuft.addColorStop(0.75, this.coat.earTuftColor ?? 'rgba(255,246,235,0.84)');
    ctx.fillStyle = tuft;
    ctx.beginPath();
    ctx.moveTo(6, len * 0.12);
    ctx.quadraticCurveTo(7.2, len * 0.34, 1.6, len * 0.59);
    ctx.quadraticCurveTo(2.6, len * 0.43, 1.6, len * 0.39);
    ctx.quadraticCurveTo(-0.4, len * 0.48, -3.8, len * 0.50);
    ctx.quadraticCurveTo(-0.6, len * 0.38, -0.8, len * 0.30);
    ctx.quadraticCurveTo(-3.4, len * 0.35, -5.4, len * 0.32);
    ctx.quadraticCurveTo(-2.8, len * 0.24, -2.2, len * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /** 胸前的一撮奶毛：随颈部拉伸/侧倾同步变形，上沿严密收进项圈下方，下沿渐隐三簇毛尖 */
  private drawBib(ctx: CanvasRenderingContext2D) {
    const g = this.g;
    const bs = this.b.bibScale;
    const drop = bs * Math.min(1, g.bodyH / 64);
    const cx = this.turn.value * 4;
    const top = -g.bodyH + 2;
    const w = g.topW * 0.88 * bs;
    const sp = (dx: number, dy: number) => this.seatPoint(cx + dx, top + dy * drop);

    const pL = this.seatPoint(cx - w, top);
    const pR = this.seatPoint(cx + w, top);
    const pTopMid = this.seatPoint(cx, top + 5);
    const pts = [
      sp(-w * 0.95, 17), sp(-w * 0.62, 25),
      sp(-w * 0.45, 21), sp(-w * 0.3, 30),
      sp(-w * 0.12, 24), sp(0, 34),
      sp(w * 0.12, 24), sp(w * 0.3, 30),
      sp(w * 0.45, 21), sp(w * 0.62, 25),
      sp(w * 0.95, 17),
    ];

    const path = new Path2D();
    path.moveTo(pL.x, pL.y);
    path.quadraticCurveTo(pts[0].x, pts[0].y, pts[1].x, pts[1].y);
    path.quadraticCurveTo(pts[2].x, pts[2].y, pts[3].x, pts[3].y);
    path.quadraticCurveTo(pts[4].x, pts[4].y, pts[5].x, pts[5].y);
    path.quadraticCurveTo(pts[6].x, pts[6].y, pts[7].x, pts[7].y);
    path.quadraticCurveTo(pts[8].x, pts[8].y, pts[9].x, pts[9].y);
    path.quadraticCurveTo(pts[10].x, pts[10].y, pR.x, pR.y);
    path.quadraticCurveTo(pTopMid.x, pTopMid.y, pL.x, pL.y);
    path.closePath();

    const fill = ctx.createLinearGradient(pTopMid.x, pTopMid.y, pts[5].x, pts[5].y);
    const bibCol = this.coat.bib ?? 'rgba(255,255,255,0.85)';
    fill.addColorStop(0, bibCol);
    fill.addColorStop(0.62, bibCol);
    fill.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    this.softShadow(ctx, 3, 0.12, 1.2);
    ctx.fillStyle = fill;
    ctx.fill(path);
    ctx.restore();
  }

  /** 头顶一小撮呆毛，跟着转头在头顶滑动 */
  private drawCowlick(ctx: CanvasRenderingContext2D, psi: number) {
    const x = Math.sin(psi) * HEAD_RX * 0.55;
    const y = -HEAD_RY / Math.sqrt(this.b.headAspect) * 0.96;
    const sway = Math.sin(this.t * 2.1) * 1.2 + this.earL.value * 2;
    ctx.save();
    ctx.fillStyle = this.coat.cowlickColor ?? this.furFill(ctx, 0, -6, HEAD_RX);
    if (this.b.cowlickStyle === 'wild') {
      const sway2 = Math.sin(this.t * 2.9 + 1) * 1.6;
      for (const [dx, tipX, tipY, w] of [
        [-4, -14 + sway2, -13, 3.5],
        [0, 3 + sway, -18, 4.2],
        [4, 15 + sway2 * 0.8, -12, 3.4],
      ] as const) {
        ctx.beginPath();
        ctx.moveTo(x + dx - w, y + 3);
        ctx.quadraticCurveTo(x + dx * 0.8 + sway * 0.6, y + tipY * 0.72, x + tipX, y + tipY);
        ctx.quadraticCurveTo(x + dx * 0.8 + w * 0.6, y + tipY * 0.45, x + dx + w, y + 3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(205,212,245,0.22)';
      ctx.lineWidth = 0.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - 1, y - 2);
      ctx.quadraticCurveTo(x + sway * 0.6, y - 10, x + 2 + sway * 0.8, y - 15);
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x - 4, y + 3);
    ctx.quadraticCurveTo(x - 3 + sway, y - 13, x + 8 + sway, y - 15);
    ctx.quadraticCurveTo(x + 1 + sway, y - 8, x + 4, y + 3);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 1, y + 3);
    ctx.quadraticCurveTo(x - 4 + sway * 0.6, y - 7, x - 9 + sway * 0.6, y - 8);
    ctx.quadraticCurveTo(x - 4 + sway * 0.6, y - 2, x - 4, y + 3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 0.85;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - 1.5, y - 1);
    ctx.quadraticCurveTo(x - 1 + sway * 0.8, y - 9, x + 5.5 + sway * 0.9, y - 13);
    ctx.stroke();
    ctx.restore();
  }

  /** 正面坐姿的后腿：身体两侧两块圆鼓鼓的大腿，向内投一道柔和的折痕 */
  private drawHaunches(ctx: CanvasRenderingContext2D) {
    const g = this.g;
    const k = ctx.getTransform().d;
    for (const d of [-1, 1]) {
      const cx = g.bodyX * 0.5 + d * g.botW * 0.62, cy = -g.bodyH * 0.25;
      const rx = g.botW * 0.5, ry = g.bodyH * 0.3;
      const fill = ctx.createRadialGradient(cx + d * rx * 0.15, cy - ry * 0.45, 1, cx, cy, rx * 1.2);
      const tone = this.coat.body;
      fill.addColorStop(0, mixColor(tone.front[0], tone.side[0], this.profile));
      fill.addColorStop(0.6, mixColor(tone.front[1], tone.side[1], this.profile));
      fill.addColorStop(1, mixColor(tone.front[2], tone.side[2], this.profile));
      ctx.save();
      ctx.shadowColor = this.coat.crease ?? 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 7 * k;
      ctx.shadowOffsetX = -d * 2.5 * k;
      ctx.shadowOffsetY = -1 * k;
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, d * 0.12, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  private get threatLimbActive() {
    return this.st.activity === 'threatClose' && (this.b.seat === 'lines' ? 1 - this.pawRest(true) : this.threatLean) > 0.01;
  }

  /**
   * 举爪威胁关闭键时的右前肢：从侧胸肩头顺着弯曲的肘关节探到腕部，
   * 末端画一只掌心微向下按的小猫爪（带毛背趾缝和透视露出的粉嫩肉垫），避免正面肉垫朝外的怪异扭曲感。
   */
  private drawThreatLimb(ctx: CanvasRenderingContext2D) {
    const g = this.g, p = this.profile;
    const fade = this.b.seat === 'lines' ? 1 - this.pawRest(true) : this.threatLean;
    const opacity = (1 - clamp(p / 0.76, 0, 1)) * fade;
    if (opacity <= 0.01) return;

    const k = this.b.pawScale, bw = this.b.bodyW;
    const dpr = ctx.getTransform().d;
    const body = this.coat.body.front, feet = (this.coat.feet ?? this.coat.body).front;
    const light = ((body[1] >> 16 & 255) + (body[1] >> 8 & 255) + (body[1] & 255)) / 3 > 128;
    const rgba = (n: number, a: number) => `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    const mid = (a: number, b: number) =>
      ((((a >> 16 & 255) + (b >> 16 & 255)) >> 1) << 16) |
      ((((a >> 8 & 255) + (b >> 8 & 255)) >> 1) << 8) |
      (((a & 255) + (b & 255)) >> 1);

    const S = this.seatPoint(g.topW * 0.68, -g.bodyH * 0.60);
    const P = { x: this.pawR.x.value, y: this.pawR.y.value };
    const raiseAmt = clamp((-P.y - 2) / 24, 0, 1);
    const W = { x: P.x - lerp(6.5, 5.0, raiseAmt) * k, y: P.y - lerp(5.2, 1.5, raiseAmt) * k };
    const M = { x: (S.x + W.x) / 2, y: (S.y + W.y) / 2 };
    const E = { x: lerp(M.x + 6.5, M.x - 1.5, raiseAmt), y: lerp(M.y - 5.5, M.y + 8.5, raiseAmt) };

    const bezier = (u: number) => {
      const m = 1 - u;
      return {
        x: m * m * S.x + 2 * m * u * E.x + u * u * W.x,
        y: m * m * S.y + 2 * m * u * E.y + u * u * W.y,
      };
    };
    const tangent = (u: number) => ({
      x: 2 * (1 - u) * (E.x - S.x) + 2 * u * (W.x - E.x),
      y: 2 * (1 - u) * (E.y - S.y) + 2 * u * (W.y - E.y),
    });

    const N = 16;
    const rS = 9.8 * bw, rW = 6.0 * k;
    const upper: Vec2[] = [], lower: Vec2[] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const c = bezier(u);
      const tv = tangent(u);
      const len = Math.hypot(tv.x, tv.y) || 1;
      // 顺时针切向旋转得到外/上法线（右侧手臂向右上方展开）
      const nx = tv.y / len, ny = -tv.x / len;
      const smooth = u * u * (3 - 2 * u);
      const r = lerp(rS, rW, smooth);
      upper.push({ x: c.x + nx * r, y: c.y + ny * r });
      lower.push({ x: c.x - nx * r, y: c.y - ny * r });
    }

    const arm = new Path2D();
    arm.moveTo(upper[0].x, upper[0].y);
    for (let i = 1; i <= N; i++) arm.lineTo(upper[i].x, upper[i].y);
    const tipAng = Math.atan2(lower[N].y - upper[N].y, lower[N].x - upper[N].x);
    arm.arc(W.x, W.y, rW, tipAng + Math.PI, tipAng, false);
    for (let i = N; i >= 0; i--) arm.lineTo(lower[i].x, lower[i].y);
    const rootAng = Math.atan2(upper[0].y - lower[0].y, upper[0].x - lower[0].x);
    arm.arc(S.x, S.y, rS, rootAng + Math.PI, rootAng, false);
    arm.closePath();

    ctx.save();
    ctx.globalAlpha *= opacity;

    const along = ctx.createLinearGradient(S.x, S.y, W.x, W.y);
    const base = light ? body[0] : body[1];
    along.addColorStop(0, rgba(base, 0));
    along.addColorStop(0.22, rgba(base, 1));
    along.addColorStop(0.55, rgba(mid(body[1], feet[1]), 1));
    along.addColorStop(0.85, rgba(feet[1], 1));
    along.addColorStop(1, rgba(feet[1], 1));

    ctx.save();
    this.softShadow(ctx, 4, 0.42, 1.4);
    ctx.fillStyle = along;
    ctx.fill(arm);
    ctx.restore();
    // 轮廓描边同样从肩头淡入：肩根是透明的，整圈描边会在胸口画出一道灰色弧线。
    if (this.coat.edgeShade) {
      const edge = ctx.createLinearGradient(S.x, S.y, W.x, W.y);
      edge.addColorStop(0.3, `rgba(70,48,36,0)`);
      edge.addColorStop(0.55, `rgba(70,48,36,${this.coat.edgeShade})`);
      ctx.save();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.6;
      ctx.lineJoin = 'round';
      ctx.stroke(arm);
      ctx.restore();
    }

    // 仅沿着手臂外/上缘中段画高光柔边，避开肩头的半透明淡入区，避免胸口出现灰块。
    ctx.save();
    ctx.clip(arm);
    const i0 = Math.round(N * 0.25), i1 = Math.round(N * 0.92);
    const sheenGrad = ctx.createLinearGradient(upper[i0].x, upper[i0].y, upper[i1].x, upper[i1].y);
    sheenGrad.addColorStop(0, 'rgba(255,255,255,0)');
    sheenGrad.addColorStop(0.25, `rgba(255,255,255,${light ? 0.28 : 0.08})`);
    sheenGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = sheenGrad;
    ctx.lineWidth = 3.6 * k;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(upper[i0].x, upper[i0].y);
    for (let i = i0 + 1; i <= i1; i++) ctx.lineTo(upper[i].x, upper[i].y);
    ctx.stroke();
    ctx.restore();

    // 悬在 × 上方的小猫爪：圆润的手套轮廓，平时掌心朝下，高举时透视露出一点粉嫩肉垫。
    const pawAngle = lerp(0.10, -0.22, raiseAmt);
    const rx = 10.2 * k, ry = 7.4 * k;
    const pawPath = new Path2D();
    pawPath.ellipse(0, 0, rx, ry, 0, 0, TAU);

    ctx.save();
    ctx.translate(P.x, P.y);
    ctx.rotate(pawAngle);

    ctx.save();
    this.softShadow(ctx, 4, 0.34, 2.5);
    ctx.fillStyle = this.furFill(ctx, 0, -1.5, 11 * k, this.feetTone);
    ctx.fill(pawPath);
    ctx.restore();
    this.edgeShade(ctx, pawPath);

    ctx.fillStyle = `rgba(255,255,255,${light ? 0.36 : 0.09})`;
    ctx.beginPath();
    ctx.ellipse(-1.2 * k, -2.5 * k, 5.4 * k, 2.8 * k, -0.1, 0, TAU);
    ctx.fill();

    // 爪背两道细细的弧形趾缝
    ctx.strokeStyle = this.coat.crease ? 'rgba(110,72,48,0.45)' : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.15;
    ctx.lineCap = 'round';
    for (const [sx, ex] of [[2.2, 4.4], [5.4, 7.6]] as const) {
      ctx.beginPath();
      ctx.moveTo(sx * k, 0.8 * k);
      ctx.quadraticCurveTo((sx + 1.4) * k, 3.0 * k, ex * k, 5.2 * k);
      ctx.stroke();
    }

    // 高抬时从爪心下缘透视露出一小弯粉色肉垫
    const beanPeek = clamp((raiseAmt - 0.12) / 0.55, 0, 1);
    if (beanPeek > 0.02) {
      ctx.save();
      ctx.clip(pawPath);
      ctx.globalAlpha *= beanPeek * 0.78;
      ctx.fillStyle = this.coat.bean;
      ctx.beginPath();
      ctx.ellipse(-0.4 * k, 5.8 * k, 3.4 * k, 1.5 * k, 0, 0, TAU);
      ctx.fill();
      for (const [bx, by] of [[-4.2, 4.6], [0.2, 4.1], [4.4, 4.8]] as const) {
        ctx.beginPath();
        ctx.ellipse(bx * k, by * k, 1.45 * k, 0.95 * k, 0, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();
    ctx.restore();
    void dpr;
  }

  /** 正面坐姿的前腿：从胸口长出来，一直连到前爪；爪子抬起时就成了伸出去的手臂 */
  private drawArms(ctx: CanvasRenderingContext2D, raisedSide: -1 | 0 | 1 = 0) {
    const g = this.g, p = this.profile;
    const opacity = (1 - easeInOut(clamp((p - 0.12) / 0.24, 0, 1))) * (1 - clamp((this.lie - 0.15) / 0.35, 0, 1));
    if (opacity <= 0) return;
    const k = ctx.getTransform().d;
    const body = this.coat.body.front, feet = (this.coat.feet ?? this.coat.body).front;
    // 浅色毛：身体中间色的亮度过半
    const light = ((body[1] >> 16 & 255) + (body[1] >> 8 & 255) + (body[1] & 255)) / 3 > 128;
    const rgba = (n: number, a: number) => `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    const mid = (a: number, b: number) => ((((a >> 16 & 255) + (b >> 16 & 255)) >> 1) << 16) | ((((a >> 8 & 255) + (b >> 8 & 255)) >> 1) << 8) | (((a & 255) + (b & 255)) >> 1);
    const activeLean = this.cupLean;
    ctx.save();
    ctx.globalAlpha *= opacity;
    // 两条前腿之间的肚皮缝：只有两只前爪都踩在原位时才存在。
    // 一只爪抬起（举爪吓唬、推杯）后两爪中点会滑到胸口，留下一团灰色椭圆。
    const l = this.restPad(true, false), r = this.restPad(true, true);
    const gx = lerp((l.x + r.x) / 2, g.bodyX, activeLean), gy = lerp(Math.max(l.y, r.y), -6, activeLean) - 16;
    const both = this.threatLimbActive ? 0 : Math.min(this.pawRest(false), this.pawRest(true));
    if (!raisedSide && both > 0.01) {
      ctx.save();
      ctx.globalAlpha *= both * (this.coat.markings?.body?.kind === 'tuxedo' ? 0.22 : 0.65);
      ctx.translate(gx, gy + 3);
      ctx.scale(9.5, 23);
      const gap = ctx.createRadialGradient(0, 0.22, 0, 0, 0, 1);
      const gapTone = this.coat.crease ?? 'rgba(0,0,0,0.38)';
      gap.addColorStop(0, gapTone);
      gap.addColorStop(1, clearOf(gapTone));
      ctx.fillStyle = gap;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    for (const right of [false, true]) {
      const d = right ? 1 : -1;
      if (raisedSide && d !== raisedSide) continue;
      if (right && this.threatLimbActive) continue;
      const lift = this.b.seat === 'lines' ? 1 - this.pawRest(right) : 1;
      if (lift <= 0.01) continue;
      ctx.save();
      ctx.globalAlpha *= lift * (raisedSide ? activeLean : 1);
      const paw = this.restPad(true, right);
      if (this.trick && !this.trick.ledge && this.chibi > 0) {
        this.drawPlayArm(ctx, d, paw);
        ctx.restore();
        continue;
      }
      if (this.trick) {
        // 折腕时肩和掌在投影上可能重合，肘仍垂在外侧，不能按肩掌间距缩成一截色块。
        const shoulder = this.seatPoint(d * g.topW * 0.8, -g.bodyH * 0.78);
        // 往脸外侧伸的手臂是直的，肘不往下垂。
        const out = easeInOut(clamp((d * paw.x - 40) / 16, 0, 1)) * invLerp(60, 80, -paw.y);
        // 抓着窗沿或举着伞时，整条手臂伸直，从脸后面绕上去。
        const reaching = this.trick.id === 'follow' ? (right ? this.trick.reachR : this.trick.reachL) : 0;
        const fold = this.trick.ledge ? 0 : easeInOut(invLerp(10, 47, -paw.y)) * (1 - out) * (1 - reaching);
        const elbow = {
          x: lerp(shoulder.x, paw.x, 0.32) + d * (2 + 9 * fold),
          y: lerp(shoulder.y, paw.y, 0.61) + 22 * fold,
        };
        // 斜着伸爪时腕、肘、肩可能等高，沿手臂渐变，避免肩头被横切成一块。
        const tone = this.trick.ledge || this.trick.id === 'follow' ? ctx.createLinearGradient(shoulder.x, shoulder.y, paw.x, paw.y)
          : ctx.createLinearGradient(shoulder.x, shoulder.y, shoulder.x, Math.max(paw.y, elbow.y));
        tone.addColorStop(0, rgba(body[1], 0));
        tone.addColorStop(0.39, rgba(body[1], 0.94));
        tone.addColorStop(1, rgba(body[1], 1));
        ctx.lineCap = 'round';
        ctx.lineWidth = 16.5 * this.b.pawScale;
        ctx.strokeStyle = tone;
        this.softShadow(ctx, 3, 0.24, 1);
        ctx.beginPath();
        ctx.moveTo(shoulder.x, shoulder.y);
        ctx.quadraticCurveTo(elbow.x, elbow.y, paw.x, paw.y);
        ctx.stroke();
        if (this.coat.feet) {
          ctx.shadowBlur = 0;
          ctx.shadowColor = 'transparent';
          const sock = ctx.createRadialGradient(paw.x, paw.y, 3, paw.x, paw.y, 16 * this.b.pawScale);
          sock.addColorStop(0, rgba(feet[1], 1));
          sock.addColorStop(0.5, rgba(feet[1], 0.9));
          sock.addColorStop(1, rgba(feet[1], 0));
          ctx.strokeStyle = sock;
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }
      const S = this.seatPoint(d * g.topW * 0.5, -g.bodyH * 0.68);
      const P = { x: paw.x, y: paw.y - 2 };
      const len = Math.hypot(P.x - S.x, P.y - S.y) || 1;
      const dx = (P.x - S.x) / len, dy = (P.y - S.y) / len;
      const nx = -dy, ny = dx;
      const wS = 11 * this.b.bodyW, wP = 8.6 * this.b.pawScale;
      // 腿肚略微外鼓
      const bulge = 1.5;
      // 伸腕时先向外探肘，再折向爪尖，让前臂和胸口之间留出可见的空隙。
      const sideLean = this.cupArmSide === d ? this.cupLean : 0;
      const bend = sideLean * clamp((d * (P.x - S.x) - 6) / 27, 0, 1);
      const highLift = this.st.handoverSwat ? clamp((-P.y - 26) / 22, 0, 1) : 0;
      const elbowX = (S.x + P.x) / 2 + d * lerp(16, 7, highLift) * bend;
      const elbowY = (S.y + P.y) / 2 + lerp(-14, 9, highLift) * bend;
      const a0 = Math.atan2(ny, nx);
      const leg = new Path2D();
      leg.moveTo(S.x + nx * wS, S.y + ny * wS);
      leg.quadraticCurveTo(elbowX + nx * (wS + wP) / 2 * bulge * 0.75, elbowY + ny * (wS + wP) / 2 * bulge * 0.75, P.x + nx * wP, P.y + ny * wP);
      leg.arc(P.x, P.y, wP, a0, a0 + Math.PI, true);
      leg.quadraticCurveTo(elbowX - nx * (wS + wP) / 2 * bulge * 0.75, elbowY - ny * (wS + wP) / 2 * bulge * 0.75, S.x - nx * wS, S.y - ny * wS);
      leg.arc(S.x, S.y, wS, a0 + Math.PI, a0, true);
      leg.closePath();

      // 顶端融进胸口，往下过渡到爪尖色（白袜猫保留黑色前臂到袜边）
      const along = ctx.createLinearGradient(S.x, S.y, P.x, P.y);
      const base = this.coat.markings?.tabby ? body[1] : (light ? body[0] : body[1]);
      const isSocks = this.coat.markings?.legs?.kind === 'socks';
      along.addColorStop(0, rgba(base, 0));
      // 爪子刚离地时整条手臂很短，根部仍要留够渐入的长度，不然是一块方片。
      const root = clamp(22 / len, 0.28, 0.74);
      along.addColorStop(root * 0.5, rgba(base, 0.34));
      along.addColorStop(root, rgba(base, 1));
      if (isSocks) {
        along.addColorStop(Math.max(0.62, root + 0.02), rgba(base, 1));
        along.addColorStop(0.84, rgba(feet[1], 1));
      } else {
        along.addColorStop(Math.max(0.55, root + 0.02), rgba(mid(body[1], feet[1]), 1));
        along.addColorStop(0.85, rgba(feet[1], 1));
      }
      along.addColorStop(1, rgba(feet[1], 1));
      ctx.save();
      ctx.shadowColor = this.coat.crease ?? 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 3.2 * k;
      ctx.shadowOffsetX = d * 1.0 * k;
      ctx.shadowOffsetY = 0.8 * k;
      ctx.fillStyle = along;
      ctx.fill(leg);
      ctx.restore();

      // 圆柱感：迎光一侧提亮，背光一侧压暗（跳过肩头淡入区，不在胸口留灰影）
      const across = ctx.createLinearGradient(S.x - nx * wS * d, S.y - ny * wS * d, S.x + nx * wS * d, S.y + ny * wS * d);
      across.addColorStop(0, `rgba(255,255,255,${light ? 0.32 : 0.07})`);
      across.addColorStop(0.45, 'rgba(255,255,255,0)');
      across.addColorStop(1, 'rgba(90,58,40,0.14)');
      const M1 = mixPoint(S, P, 1.15);
      const spanW = Math.max(wS, wP) * 2.4;
      ctx.save();
      ctx.clip(leg);
      // 从肩头往下一层层叠深。一刀切开的话，胸口会露出一条横着的直边，手臂像贴上去的方片。
      const layers = 8;
      ctx.globalAlpha *= 0.9 / layers;
      ctx.fillStyle = across;
      for (let i = 0; i < layers; i++) {
        const M0 = mixPoint(S, P, lerp(root * 0.6, Math.max(0.72, root + 0.1), i / (layers - 1)));
        ctx.beginPath();
        ctx.moveTo(M0.x - nx * spanW, M0.y - ny * spanW);
        ctx.lineTo(M0.x + nx * spanW, M0.y + ny * spanW);
        ctx.lineTo(M1.x + nx * spanW, M1.y + ny * spanW);
        ctx.lineTo(M1.x - nx * spanW, M1.y - ny * spanW);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();
    }
    ctx.restore();
  }

  /** 逗玩时的软糖手臂：肩粗腕细，根部融进胸口，外缘和躯干用同一支笔描。 */
  private drawPlayArm(ctx: CanvasRenderingContext2D, d: number, paw: Vec2) {
    const g = this.g, k = this.b.pawScale;
    const shoulder = this.seatPoint(d * g.topW * 0.66, -g.bodyH * 0.70);
    const out = easeInOut(clamp((d * (paw.x - g.bodyX) - 34) / 18, 0, 1));
    const up = invLerp(g.bodyH, g.bodyH + 34, -paw.y);
    // 举过肩时手肘往外撑，从脸颊外侧绕上去；收在胸前时手肘自然下垂。
    const elbow = {
      x: lerp(shoulder.x, paw.x, 0.42) + d * lerp(lerp(8, 1, out), 13, up),
      y: lerp(shoulder.y, paw.y, 0.55) + lerp(lerp(12, 7, out), 9, up),
    };
    const left: Vec2[] = [], right: Vec2[] = [];
    let nx = 0, ny = 0;
    for (let i = 0; i <= 14; i++) {
      const u = i / 14, m = 1 - u;
      const x = m * m * shoulder.x + 2 * m * u * elbow.x + u * u * paw.x;
      const y = m * m * shoulder.y + 2 * m * u * elbow.y + u * u * paw.y;
      const tx = m * (elbow.x - shoulder.x) + u * (paw.x - elbow.x), ty = m * (elbow.y - shoulder.y) + u * (paw.y - elbow.y);
      const len = Math.hypot(tx, ty) || 1;
      nx = -ty / len; ny = tx / len;
      const r = lerp(11.5, 8.8 * k, easeInOut(u)) + 0.9 * Math.sin(Math.PI * u);
      left.push({ x: x + nx * r, y: y + ny * r });
      right.unshift({ x: x - nx * r, y: y - ny * r });
    }
    const arm = smoothClosed([...left, { x: paw.x + ny * 8.8 * k, y: paw.y - nx * 8.8 * k }, ...right]);
    const tint = (n: number, a: number) => `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
    const along = (color: (a: number) => string, from: number, to: number) => {
      const fill = ctx.createLinearGradient(shoulder.x, shoulder.y, paw.x, paw.y);
      fill.addColorStop(from, color(0));
      fill.addColorStop(to, color(1));
      return fill;
    };
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = along(a => inkTone(this.coat, a * this.chibi), 0.12, 0.5);
    ctx.stroke(arm);
    // 爪子的描边也画在手臂下面，手腕处就没有一道横线。
    const bean = d > 0 ? g.beanR : g.beanL;
    const { rx, ry, offsetY } = this.pawShape(false), big = 1 + PLAY_PAW * this.chibi * clamp(bean * 1.5, 0, 1);
    drawInk(ctx, ovalPath(paw.x, paw.y + offsetY * big, rx * big, ry * big), this.coat, this.chibi * clamp(-paw.y / 14 - 0.6, 0, 1), 3);
    const body = this.coat.body.front[1], feet = (this.coat.feet ?? this.coat.body).front[1];
    ctx.fillStyle = along(a => tint(body, a), 0, 0.36);
    ctx.fill(arm);
    if (this.coat.feet) {
      ctx.fillStyle = along(a => tint(feet, a), 0.62, 0.76);
      ctx.fill(arm);
    }
  }

  /** 爪子离坐姿原位有多近：1 = 正好在原位（画腿线），0 = 抬起或伸出去了（画手臂） */
  private pawRest(right: boolean) {
    const paw = right ? this.pawR : this.pawL;
    const restX = (right ? 1 : -1) * 14 + this.turn.value * 6;
    const away = Math.hypot(paw.x.value - restX, paw.y.value + 6);
    const bean = right ? this.g.beanR : this.g.beanL;
    // 交叉淡入窗口很窄：要么是腿线，要么是抬起的爪子，避免半透明的「鬼影」
    return (1 - clamp((away - 5) / 3, 0, 1)) * (1 - clamp((bean - 0.1) / 0.15, 0, 1));
  }

  /**
   * 线条腿（参考 KuroCat）：前腿不单独画形状，只在身体里描 4 条线——
   * 每边一条外侧弧线（前腿与大腿的分界）和一条内侧直线（两腿之间的缝），
   * 上端透明、从胸口长出来；腿底再描两道趾缝，爪子颜色不同时加一块渐隐的「手套」。
   */
  private drawLegLines(ctx: CanvasRenderingContext2D) {
    const g = this.g;
    const stand = 1 - clamp(this.lie / 0.45, 0, 1);
    if (!stand) return;
    const line = this.coat.legLine ?? 'rgba(205,200,222,0.42)';
    const transparent = line.replace(/[\d.]+\)$/, '0)');
    const body = this.coat.body.front[1];
    const light = ((body >> 16 & 255) + (body >> 8 & 255) + (body & 255)) / 3 > 128;
    const k = this.b.pawScale;
    for (const right of [false, true]) {
      const w = this.pawRest(right) * stand;
      if (w <= 0.01) continue;
      const d = right ? 1 : -1;
      const x = d * 14 + this.turn.value * 6;
      ctx.save();
      ctx.globalAlpha *= w;

      // 手套：只包住这一只爪子（暹罗的奶茶色爪尖），不在两腿之间晕开
      const socks = this.coat.markings?.legs?.kind === 'socks';
      if (this.coat.feet) {
        const tone = this.coat.feet.front[1];
        const rgb = `${(tone >> 16) & 255},${(tone >> 8) & 255},${tone & 255}`;
        const mitt = ctx.createRadialGradient(x, -1, 0, x, -1, (socks ? 12.5 : 11) * k);
        mitt.addColorStop(0, `rgba(${rgb},${socks ? 0.98 : 0.8})`);
        mitt.addColorStop(socks ? 0.62 : 0.5, `rgba(${rgb},${socks ? 0.92 : 0.5})`);
        mitt.addColorStop(1, `rgba(${rgb},0)`);
        ctx.fillStyle = mitt;
        ctx.beginPath();
        ctx.ellipse(x, -2, (socks ? 11 : 9.5) * k, (socks ? 11.5 : 10) * k, 0, 0, TAU);
        ctx.fill();
      }

      // 肉嘟嘟的爪背：一小片柔光，让爪子鼓起来
      const glow = ctx.createRadialGradient(x - d * 1.5, -6 * k, 0, x, -5 * k, 8 * k);
      glow.addColorStop(0, `rgba(255,255,255,${light ? 0.42 : 0.09})`);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(x, -5 * k, 8 * k, 5 * k, 0, 0, TAU);
      ctx.fill();

      // 两条线就是一条前腿：外侧弧线收进爪子，内侧是两腿之间的细缝；上端渐隐、只从肚子往下
      const top = -g.bodyH * 0.46;
      const fade = ctx.createLinearGradient(0, top, 0, 0);
      fade.addColorStop(0, transparent);
      fade.addColorStop(0.4, line);
      fade.addColorStop(1, socks ? transparent : line);
      ctx.strokeStyle = fade;
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + d * 12.5 * k, top);
      ctx.bezierCurveTo(x + d * 14 * k, -g.bodyH * 0.24, x + d * 12 * k, -6 * k, x + d * 8.5 * k, -0.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - d * 7 * k, -g.bodyH * 0.3);
      ctx.quadraticCurveTo(x - d * 8.6 * k, -g.bodyH * 0.12, x - d * 8 * k, -0.8);
      ctx.stroke();
      // 趾缝：两道很短的细线
      if (socks) ctx.strokeStyle = this.coat.pawLine;
      ctx.lineWidth = 0.9;
      for (const toe of [-2.6, 2.6]) {
        ctx.beginPath();
        ctx.moveTo(x + toe * k, -0.8);
        ctx.lineTo(x + toe * k * 0.95, -3.4 * k);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** 胸前奶毛盖在两条前腿的根部 */
  private drawBibOver(ctx: CanvasRenderingContext2D) {
    const opacity = 1 - easeInOut(clamp((this.profile - 0.08) / 0.28, 0, 1));
    if (opacity <= 0) return;
    ctx.save();
    ctx.globalAlpha *= opacity;
    this.drawBib(ctx);
    ctx.restore();
  }


  /** 爪背上两道细细的趾缝（3D 版 KuroCat 也是这样，靠它读出「这是爪子」） */
  private drawToes(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number) {
    const k = this.b.pawScale * size;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = this.coat.crease ? 'rgba(110,72,48,0.45)' : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    for (const toe of [-3, 3]) {
      ctx.beginPath();
      ctx.moveTo(toe * k, 1.5 * k);
      ctx.lineTo(toe * k * 0.92, -3.2 * k);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * 环抱（参考 KuroCat 3D）：手臂从身体两侧（约 40% 高度的侧腹）长出来，
   * 沿三次贝塞尔向前、向内绕到并在一起的前爪，粗细从肩到腕渐细；
   * 正面看像两只手臂环着肚子，爪子是手臂的末端，而不是地上的点。
   */
  private drawHugArms(ctx: CanvasRenderingContext2D) {
    const g = this.g, p = this.profile;
    const opacity = (1 - easeInOut(clamp((p - 0.12) / 0.24, 0, 1))) * (1 - clamp((this.lie - 0.15) / 0.35, 0, 1));
    if (opacity <= 0) return;
    const k = ctx.getTransform().d;
    const body = this.coat.body.front, feet = (this.coat.feet ?? this.coat.body).front;
    const light = ((body[1] >> 16 & 255) + (body[1] >> 8 & 255) + (body[1] & 255)) / 3 > 128;
    const rgba = (n: number, a: number) => `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    const scale = this.b.bodyW;
    ctx.save();
    ctx.globalAlpha *= opacity;
    for (const right of [false, true]) {
      if (right && this.threatLimbActive) continue;
      const d = right ? 1 : -1;
      const paw = this.restPad(true, right);
      const S = this.seatPoint(d * g.botW * 0.78, -g.bodyH * 0.44);
      const P = { x: paw.x, y: paw.y - 1 };
      // 控制点向外鼓，让手臂沿着肚子的弧面绕过来
      const C1 = { x: lerp(S.x, P.x, 0.36) + d * 6 * scale, y: lerp(S.y, P.y, 0.36) + 1 };
      const C2 = { x: lerp(S.x, P.x, 0.72) + d * 2.5 * scale, y: lerp(S.y, P.y, 0.72) + 1.5 };
      const at = (u: number) => {
        const m = 1 - u;
        return {
          x: m * m * m * S.x + 3 * m * m * u * C1.x + 3 * m * u * u * C2.x + u * u * u * P.x,
          y: m * m * m * S.y + 3 * m * m * u * C1.y + 3 * m * u * u * C2.y + u * u * u * P.y,
        };
      };
      const N = 14, left: Vec2[] = [], rightSide: Vec2[] = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const a = at(Math.max(0, u - 0.02)), b = at(Math.min(1, u + 0.02)), c = at(u);
        const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
        const smooth = u * u * (3 - 2 * u);
        const radius = lerp(6.4, 4.6, smooth) * scale;
        left.push({ x: c.x + nx * radius, y: c.y + ny * radius });
        rightSide.push({ x: c.x - nx * radius, y: c.y - ny * radius });
      }
      const arm = new Path2D();
      arm.moveTo(left[0].x, left[0].y);
      for (const q of left) arm.lineTo(q.x, q.y);
      const endR = 4.6 * scale;
      const tipDir = Math.atan2(rightSide[N].y - left[N].y, rightSide[N].x - left[N].x);
      arm.arc(P.x, P.y, endR, tipDir + Math.PI, tipDir, d > 0);
      for (let i = N; i >= 0; i--) arm.lineTo(rightSide[i].x, rightSide[i].y);
      arm.closePath();

      // 肩头融进侧腹，往下渐变到爪尖颜色
      const along = ctx.createLinearGradient(S.x, S.y, P.x, P.y);
      const base = light ? body[0] : body[1];
      along.addColorStop(0, rgba(base, 0));
      along.addColorStop(0.22, rgba(base, 1));
      along.addColorStop(0.7, rgba(base, 1));
      along.addColorStop(1, rgba(feet[1], 1));
      ctx.save();
      ctx.shadowColor = this.coat.crease ?? 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 4 * k;
      ctx.shadowOffsetY = 1.2 * k;
      ctx.fillStyle = along;
      ctx.fill(arm);
      ctx.restore();
      // 迎光的上沿提亮一点，读出圆柱感
      ctx.save();
      ctx.clip(arm);
      const rim = ctx.createLinearGradient(0, S.y - 6, 0, P.y + 6);
      rim.addColorStop(0, `rgba(255,255,255,${light ? 0.28 : 0.08})`);
      rim.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rim;
      ctx.fill(arm);
      ctx.restore();
    }
    ctx.restore();
  }


  /** 线条腿的大腿：画在躯干后面，让轮廓下部向两侧鼓出，读出「后腿收在身下」 */
  private drawThighs(ctx: CanvasRenderingContext2D) {
    const g = this.g;
    // 转身时不靠透明度淡出（半透明的大腿会变成两团灰影），而是缩小收回到身体后面
    const k = 1 - clamp(this.profile / 0.40, 0, 1);
    if (k <= 0) return;
    const grow = k * k * (3 - 2 * k);
    const pear = 1 + this.b.bodyPear * 0.35;
    const m = this.coat.markings;
    ctx.save();
    for (const d of [-1, 1]) {
      const cx = g.bodyX * 0.5 + d * g.botW * lerp(0.3, lerp(0.74, 0.70 - 0.10 * this.b.bodyPear, this.chibi), grow), cy = -g.bodyH * lerp(0.21, 0.24, this.chibi);
      const rx = g.botW * 0.44 * pear * grow, ry = (g.bodyH * lerp(0.23, 0.27, this.chibi) + 2.5) * grow;
      const thigh = new Path2D();
      thigh.ellipse(cx, cy, rx, ry, -d * 0.18, 0, TAU);
      if (m?.body?.kind === 'calico' && d > 0) {
        const dark = m.body.dark;
        const cg = ctx.createRadialGradient(cx - rx * 0.2, cy - ry * 0.3, 1, cx, cy, rx * 1.15);
        cg.addColorStop(0, '#464154');
        cg.addColorStop(0.6, dark);
        cg.addColorStop(1, '#181620');
        ctx.fillStyle = cg;
      } else {
        ctx.fillStyle = this.furFill(ctx, cx, cy, rx * 1.1);
      }
      ctx.fill(thigh);
      if (m?.tabby && m.tabby.style !== 'capOnly' && grow > 0.35) {
        ctx.save();
        ctx.clip(thigh);
        const col = m.tabby.softColor ?? m.tabby.color;
        this.drawTaperedStroke(ctx, cx + d * rx * 0.9, cy - ry * 0.35, cx + d * rx * 0.3, cy - ry * 0.22, cx - d * rx * 0.15, cy - ry * 0.05, 2.0, 0.3, col, 0.52 * grow);
        this.drawTaperedStroke(ctx, cx + d * rx * 0.85, cy + ry * 0.12, cx + d * rx * 0.25, cy + ry * 0.20, cx - d * rx * 0.2, cy + ry * 0.32, 1.8, 0.3, col, 0.46 * grow);
        ctx.restore();
      }

      // 大腿的线露出整个线宽，躯干只露外面一半，细一半才读成同一支笔。
      this.edgeShade(ctx, thigh, 1.5);
    }
    ctx.restore();
  }

  private drawHead(ctx: CanvasRenderingContext2D) {
    const s = this.st;
    const g = this.g;
    const psi = g.psi;

    ctx.save();
    ctx.translate(g.headX, g.headY);
    ctx.rotate(g.headAngle);
    ctx.scale(this.b.headScale, this.b.headScale);

    const aspect = this.b.headAspect;
    const skull = this.puff < 0.002 && !s.headPet ? this.restingSkull : makeSkull(this.b, this.puff, s.headPet);
    const earOpts = {
      scale: this.b.earScale,
      width: this.b.earWidth,
      round: this.b.earRound,
      spread: this.b.earSpread,
      lynxTuft: this.b.earLynxTuft,
      crooked: this.b.earCrooked,
      headAspect: this.b.headAspect,
    };
    const ears: CatEars = [
      makeEar(-1, this.earL.value, psi, earOpts),
      makeEar(1, this.earR.value, psi, earOpts),
    ];
    const silhouette = new Path2D(skull);
    for (const ear of ears) silhouette.addPath(ear.shell);
    this.edgeShade(ctx, silhouette);
    ctx.save();
    ctx.fillStyle = this.furFill(ctx, 0, -6, HEAD_RX * aspect);
    this.softShadow(ctx, lerp(6.5, 2.8, this.profile), lerp(0.38, 0.19, this.profile), lerp(4.2, 1.8, this.profile));
    ctx.fill(silhouette);
    ctx.restore();

    const wear = s.wardrobe?.item ?? null;
    if (this.b.cowlick && !wearsSoftCap(wear)) this.drawCowlick(ctx, psi);

    // 整个头只投一次影。限于头顶以外的可见耳廓上色，粉色始终被颅骨遮挡。
    const outsideSkull = new Path2D();
    outsideSkull.rect(-2.4 * HEAD_RX, -2.4 * HEAD_RY, 4.8 * HEAD_RX, 4.8 * HEAD_RY);
    outsideSkull.addPath(skull);
    ctx.save();
    ctx.clip(outsideSkull, 'evenodd');
    ears.forEach(({ shell, inner, cavity, root, tip, tuft }, idx) => {
      if (tuft) {
        ctx.save();
        ctx.fillStyle = this.coat.markings?.tabby?.color ?? '#31241b';
        ctx.fill(tuft);
        ctx.restore();
      }
      ctx.save();
      ctx.clip(shell);
      const earColor = this.coat.earColors?.[idx];
      if (earColor) {
        ctx.fillStyle = earColor;
        ctx.fill(shell);
      }
      if (tuft) {
        // 聪明毛自然衔接耳尖的深色渐变过渡
        const tipColor = this.coat.markings?.tabby?.color ?? '#31241b';
        const tipGrad = ctx.createLinearGradient(tip.x, tip.y, root.x, root.y);
        tipGrad.addColorStop(0, tipColor);
        tipGrad.addColorStop(0.36, clearOf(tipColor));
        ctx.fillStyle = tipGrad;
        ctx.fill(shell);
      }
      const rim = ctx.createLinearGradient(tip.x, tip.y, root.x, root.y);
      const pts = this.coat.points;
      if (pts) {
        if (pts.earFade) {
          const tint = ctx.createLinearGradient(tip.x, tip.y, root.x, root.y);
          tint.addColorStop(0, pts.ear);
          tint.addColorStop(pts.earFade, pts.ear.replace(/^#(..)(..)(..)$/, (_, r, g, b) => `rgba(${parseInt(r, 16)},${parseInt(g, 16)},${parseInt(b, 16)},0)`));
          ctx.fillStyle = tint;
        } else ctx.fillStyle = pts.ear;
        ctx.fill(shell);
      }
      rim.addColorStop(0, this.coat.earRim);
      rim.addColorStop(0.85, this.coat.earRim.replace(/[\d.]+\)$/, '0)'));
      ctx.fillStyle = rim;
      ctx.fill(shell);
      const pink = ctx.createLinearGradient(tip.x, tip.y, root.x, root.y);
      pink.addColorStop(0.28, this.coat.innerEar[0]);
      pink.addColorStop(0.76, this.coat.innerEar[1]);
      pink.addColorStop(1, 'rgba(130,65,80,0.22)');
      ctx.fillStyle = pink;
      ctx.fill(inner);
      // 耳窝深处柔和凹陷阴影，增加耳朵层次感
      ctx.save();
      ctx.clip(inner);
      ctx.fillStyle = 'rgba(92,38,54,0.28)';
      ctx.fill(cavity);
      ctx.restore();
      if (this.b.earTufts) this.drawEarTuft(ctx, root, tip, idx === 0 ? -1 : 1);
      ctx.restore();
    });
    ctx.restore();

    // 抬下巴时五官沿脸的弧面略微上移。
    ctx.translate(0, g.faceY);
    this.drawMask(ctx, skull, psi, g.faceY);
    this.drawFaceMarkings(ctx, skull, psi, g.faceY);
    // 丝绒头顶轮廓微光（固定在头骨空间，不随 faceY 漂移）
    if (this.coat.crownSheen) {
      ctx.save();
      this.clipSkull(ctx, skull, g.faceY);
      ctx.translate(0, -g.faceY);
      const sheen = ctx.createRadialGradient(-HEAD_RX * 0.28, -HEAD_RY * 0.85, 2, -HEAD_RX * 0.12, -HEAD_RY * 0.55, HEAD_RX * 0.92);
      sheen.addColorStop(0, this.coat.crownSheen);
      sheen.addColorStop(0.55, this.coat.crownSheen.replace(/[\d.]+\)$/, '0.04)'));
      sheen.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(-HEAD_RX * 1.4, -HEAD_RY * 1.3, HEAD_RX * 2.8, HEAD_RY * 1.8);
      ctx.scale(aspect, 1 / Math.sqrt(aspect));
      // 下颌反光压在花纹上，跟着头骨走。
      const jaw = ctx.createLinearGradient(0, 9, 0, HEAD_RY);
      jaw.addColorStop(0, 'rgba(72,42,48,0)');
      jaw.addColorStop(0.76, this.coat.edgeShade > 0 ? 'rgba(84,43,54,0.11)' : 'rgba(10,7,26,0.19)');
      jaw.addColorStop(1, 'rgba(255,209,187,0.19)');
      ctx.fillStyle = jaw;
      ctx.fillRect(-64, 9, 128, HEAD_RY);
      // 侧光掠过绒毛，靠脸心逐渐消失；外颊的毛尖朝耳后梳。
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.scale(side, 1);
        const nap = ctx.createLinearGradient(22, -6, 52, -6);
        nap.addColorStop(0, clearOf(this.coat.crownSheen));
        nap.addColorStop(0.72, this.coat.crownSheen);
        nap.addColorStop(1, clearOf(this.coat.crownSheen));
        ctx.fillStyle = nap;
        ctx.globalAlpha *= side < 0 ? 0.85 : 0.52;
        ctx.beginPath();
        ctx.moveTo(23, -18);
        ctx.quadraticCurveTo(33, -24, 35.5, -25);
        ctx.quadraticCurveTo(33, -20, 23, -18);
        ctx.moveTo(36, 1);
        ctx.quadraticCurveTo(46, 4, 50.8, 7.4);
        ctx.quadraticCurveTo(42, 6.3, 36, 1);
        ctx.moveTo(38.5, 10.8);
        ctx.quadraticCurveTo(46, 13.2, 49.4, 17);
        ctx.quadraticCurveTo(42.2, 15, 38.5, 10.8);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    const charms = this.coat.markings?.charms;
    if (charms) {
      ctx.save();
      this.clipSkull(ctx, skull, g.faceY);
      if (charms.stardust) drawHeadStars(ctx, psi, this.t);
      if (charms.browGem && !coversHeadTop(wear)) drawBrowGem(ctx, psi, this.coat.accessory.trim, this.bell.value);
      if (charms.bandAid) drawBandAid(ctx, psi, 17);
      ctx.restore();
    }
    // 胡须从颊侧伸出。转到侧脸时，让大眼睛和鼓起的嘴套盖住远侧的须根。
    this.drawWhiskers(ctx, psi);
    const eyeY = -1;
    for (const side of [-1, 1] as const) {
      const spread = this.b.eyeSpread;
      const phi = side * spread + psi;
      const fx = Math.sin(phi) * 46;
      const fore = clamp(Math.cos(phi) / Math.cos(spread), 0.55, 1.05);
      this.drawEye(ctx, fx, eyeY + this.b.eyeY, side, fore);
    }
    const noseX = Math.sin(psi) * 46;

    // 腮红（柔雾径向渐隐 + 萌系绒毛小斜纹；笑眼时苹果肌微抬）
    const blush = Math.max(s.blush, this.b.blushBase, this.smileCurve * this.eyeFold * 0.34, this.joy * 0.6, (this.trick?.rub ?? 0) * 0.72);
    if (blush > 0.02) {
      const blushLift = this.eyeFold * this.smileCurve * 1.4;
      for (const side of [-1, 1]) {
        const phi = side * 0.62 + psi;
        const bx = Math.sin(phi) * 46;
        const by = 14 + this.b.eyeY * 0.6 - blushLift;
        const rx = 9.5 * clamp(Math.cos(phi) / 0.8, 0.4, 1);
        const ry = 5.2;
        ctx.save();
        ctx.translate(bx, by);
        ctx.scale(rx, ry);
        const bg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        bg.addColorStop(0, `rgba(255,108,148,${blush * 0.52})`);
        bg.addColorStop(0.58, `rgba(255,108,148,${blush * 0.26})`);
        bg.addColorStop(1, 'rgba(255,108,148,0)');
        ctx.fillStyle = bg;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
        if (this.b.blushHatch && blush > 0.2) {
          ctx.save();
          ctx.strokeStyle = `rgba(255,95,140,${blush * 0.42})`;
          ctx.lineWidth = 0.85;
          ctx.lineCap = 'round';
          for (const dx of [-2.4, 0.2, 2.8]) {
            ctx.beginPath();
            ctx.moveTo(bx + dx - 1.0, by + 1.6);
            ctx.lineTo(bx + dx + 1.0, by - 1.6);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    ctx.save();
    // 口鼻整体缩放，以鼻尖为中心
    const ms = this.b.muzzleScale;
    ctx.translate(noseX * (1 - ms), 9 * (1 - ms) + this.b.eyeY * 0.25);
    ctx.scale(ms, ms);
    this.drawMouth(ctx, noseX);
    ctx.restore();
    if (charms?.riceGrain) drawRiceGrain(ctx, psi);

    // 回到头骨坐标系画头顶道具和衣橱配饰
    ctx.translate(0, -g.faceY);
    const underFlowers = wear === 'festivalBow' || wear === 'flowerCrown';
    if (underFlowers) this.drawWardrobeAccessory(ctx, wear, psi, g.faceY, ears, skull);
    if (this.coat.headProp === 'sakura') {
      ctx.save();
      clipEarAccessory(ctx, skull, 1, psi);
      this.drawHeadProp(ctx, psi, ears[1].pin, wear === 'festivalBow' ? 0.48 : 1);
      ctx.restore();
    } else if (this.coat.headProp === 'tangerine' && !coversHeadTop(wear)) {
      this.drawHeadProp(ctx, psi, ears[1].pin, 1);
    }
    if (s.earFlower) {
      ctx.save();
      clipEarAccessory(ctx, skull, -1, psi);
      this.drawEarFlower(ctx, s.earFlower, ears[0].pin);
      ctx.restore();
    }
    if (!underFlowers) this.drawWardrobeAccessory(ctx, wear, psi, g.faceY, ears, skull);

    ctx.restore();
  }

  /** 从花圃里摘下来、别在耳边的小花（另一侧耳朵，不和蝴蝶结抢位置） */
  private drawEarFlower(ctx: CanvasRenderingContext2D, species: string, pin: CatEars[0]['pin']) {
    const meta = FLOWER_META[species as FlowerSpecies];
    if (!meta && !isLook(species)) return;
    ctx.save();
    ctx.translate(pin.x, pin.y);
    ctx.rotate(0.16 + pin.tilt * 0.63);
    ctx.scale(pin.fore, 1);
    if (!meta) {
      drawSeasonSprig(ctx, species);
      ctx.restore();
      return;
    }
    // 两片小叶子垫底
    ctx.fillStyle = '#6fbf6a';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * 6, 4, 5, 2.2, side * 0.5, 0, TAU);
      ctx.fill();
    }
    const petal = species === 'dandelion' ? '#ffd54a' : species === 'foxtail' ? '#c9b8e8' : meta.petal;
    const n = species === 'sunflower' ? 12 : 5;
    const r = species === 'sunflower' ? 6.5 : 5.5;
    ctx.fillStyle = petal;
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 0.6;
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.rotate((i / n) * TAU);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.6, r * (n > 5 ? 0.22 : 0.42), r * 0.6, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = meta.center;
    ctx.beginPath();
    ctx.arc(0, 0, r * (n > 5 ? 0.42 : 0.3), 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  private drawWardrobeAccessory(ctx: CanvasRenderingContext2D, item: WardrobeItem | null, psi: number, faceY: number, ears: CatEars, skull: Path2D) {
    if (!item || item === 'starCharm' || item === 'workBadge') return;
    const es = this.b.eyeStyle;
    const eye = (side: -1 | 1): WardrobeEye => {
      const spread = this.b.eyeSpread;
      const phi = side * spread + psi;
      const fore = clamp(Math.cos(phi) / Math.cos(spread), 0.55, 1.05);
      // 镜片按品种的基础眼睛尺寸配，不跟着惊讶时的瞳孔放大一起抖
      const size = this.b.eyeSize;
      return {
        x: Math.sin(phi) * 46,
        y: -1 + this.b.eyeY + faceY,
        rx: 12.5 * size * fore * (es === 'cozy' ? 1.08 : es === 'almond' ? 1.05 : 1),
        ry: 14 * size * (es === 'cozy' || es === 'almond' ? 0.88 : 1),
        fore,
      };
    };
    const crownX = (ears[0].root.x + ears[1].root.x) * 0.48;
    drawWardrobe(ctx, item, {
      psi,
      top: crownHeight(0, this.b.headAspect, this.st.headPet),
      headRx: HEAD_RX * this.b.headAspect,
      crown: { x: crownX, y: crownHeight(crownX, this.b.headAspect, this.st.headPet) },
      ears,
      earFlowers: [!!this.st.earFlower, this.coat.headProp === 'sakura'],
      eyes: [eye(-1), eye(1)],
      time: this.st.time,
      sway: clamp(-this.tilt.velocity * 0.10 - this.turn.velocity * 0.042, -0.48, 0.48),
      skull,
    });
  }

  /** 头顶小橘子（大橘）/ 耳畔樱花（三花）：无描边柔和 3D 质感 */
  private drawHeadProp(ctx: CanvasRenderingContext2D, psi: number, pin: CatEars[1]['pin'], size: number) {
    if (this.coat.headProp === 'tangerine') {
      const tx = Math.sin(psi) * 18;
      const ty = crownHeight(tx, this.b.headAspect, this.st.headPet) - 5.5;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(-this.g.headAngle * 0.25 + Math.sin(this.t * 2.5) * 0.03);
      // 橘子坐落在头顶毛发上的柔和暖棕接触影
      const seatAo = ctx.createRadialGradient(0, 7.5, 1, 0, 7.5, 11);
      seatAo.addColorStop(0, 'rgba(130,52,12,0.34)');
      seatAo.addColorStop(1, 'rgba(130,52,12,0)');
      ctx.fillStyle = seatAo;
      ctx.beginPath();
      ctx.ellipse(0, 7.5, 10, 3.6, 0, 0, TAU);
      ctx.fill();

      this.softShadow(ctx, 3.5, 0.24, 1.4);
      const orange = ctx.createRadialGradient(-3.2, -3.0, 1.2, 0, 0, 11);
      orange.addColorStop(0, '#fff2a6');
      orange.addColorStop(0.28, '#ffbf48');
      orange.addColorStop(0.68, '#ff8a18');
      orange.addColorStop(1, '#c84b06');
      ctx.fillStyle = orange;
      ctx.beginPath();
      ctx.ellipse(0, 0, 10.6, 8.7, 0, 0, TAU);
      ctx.fill();
      ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.beginPath();
      ctx.ellipse(-3.7, -3.5, 2.3, 1.35, -0.45, 0, TAU);
      ctx.fill();
      // 橘皮微小光泽毛孔点缀
      ctx.fillStyle = 'rgba(255,236,166,0.45)';
      for (const [dx, dy] of [[-5.6, -1.2], [-1.5, -5.0], [-4.5, 1.6]]) {
        ctx.beginPath();
        ctx.arc(dx, dy, 0.55, 0, TAU);
        ctx.fill();
      }
      // 绿叶 + 叶脉 + 小五角星果蒂萼片
      const leaf = ctx.createLinearGradient(0, -12, 12, -6);
      leaf.addColorStop(0, '#7ed66e');
      leaf.addColorStop(1, '#318230');
      ctx.fillStyle = leaf;
      ctx.beginPath();
      ctx.moveTo(0.5, -7);
      ctx.quadraticCurveTo(7.5, -14.5, 12.8, -9.2);
      ctx.quadraticCurveTo(6.5, -4.8, 0.5, -7);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.38)';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(2, -7.8);
      ctx.quadraticCurveTo(6.2, -9.9, 10.4, -9.1);
      ctx.stroke();
      // 绿色小果蒂星托 + 棕色果柄点
      ctx.fillStyle = '#3c8f38';
      ctx.beginPath();
      ctx.ellipse(0, -7.1, 2.6, 1.2, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#5a3b1c';
      ctx.beginPath();
      ctx.arc(0, -7.2, 1.3, 0, TAU);
      ctx.fill();
      ctx.restore();
    } else if (this.coat.headProp === 'sakura') {
      ctx.save();
      ctx.translate(pin.x, pin.y);
      if (size === 1) {
        // 簪子上垂下的花瓣串始终朝下，只跟着头的惯性摆
        ctx.save();
        ctx.scale(pin.fore, 1);
        ctx.rotate(-this.g.headAngle * 0.8);
        drawHairpinStrands(ctx, clamp(-this.tilt.velocity * 0.10 - this.turn.velocity * 0.042, -0.48, 0.48), this.t);
        ctx.restore();
      }
      ctx.rotate(0.15 + pin.tilt * 0.63);
      ctx.scale(pin.fore * size * (size === 1 ? 1.14 : 1), size * (size === 1 ? 1.14 : 1));
      // 花朵背后悄悄探出的一片嫩绿小樱叶
      ctx.save();
      ctx.rotate(-0.55);
      const sLeaf = ctx.createLinearGradient(0, 0, 12, -4);
      sLeaf.addColorStop(0, '#78c96c');
      sLeaf.addColorStop(1, '#3d8f42');
      ctx.fillStyle = sLeaf;
      ctx.beginPath();
      ctx.moveTo(2, -1);
      ctx.quadraticCurveTo(9, -6.5, 13.5, -1.5);
      ctx.quadraticCurveTo(8.5, 2.8, 2, -1);
      ctx.fill();
      ctx.restore();

      this.softShadow(ctx, 2.5, 0.25, 1.2);
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.rotate((i / 5) * TAU);
        const petal = ctx.createLinearGradient(0, 0, 0, -10.8);
        petal.addColorStop(0, '#ff6a92');
        petal.addColorStop(0.45, '#ffc6d6');
        petal.addColorStop(1, '#fff8fa');
        ctx.fillStyle = petal;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(-5.2, -3.2, -5.0, -10.2, -1.4, -10.8);
        ctx.lineTo(0, -8.8);
        ctx.lineTo(1.4, -10.8);
        ctx.bezierCurveTo(5.0, -10.2, 5.2, -3.2, 0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.shadowColor = 'rgba(0,0,0,0)';
        ctx.strokeStyle = 'rgba(255,112,150,0.34)';
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(0, -1.5);
        ctx.lineTo(0, -6.2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.shadowColor = 'rgba(0,0,0,0)';
      // 精致花蕊丝 + 金色花心 + 花粉小点
      ctx.strokeStyle = '#ffd154';
      ctx.lineWidth = 0.7;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + 0.3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 3.6, Math.sin(a) * 3.6);
        ctx.stroke();
        ctx.fillStyle = '#fff5b8';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 3.8, Math.sin(a) * 3.8, 0.75, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#ffe27a';
      ctx.beginPath();
      ctx.arc(0, 0, 2.1, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  private eyeOpenness(): number {
    if (this.blink < 0) return 1;
    const phase = this.blink / this.blinkDur;
    return 1 - easeInOut(clamp(phase / 0.35, 0, 1)) + easeInOut(clamp((phase - 0.47) / 0.53, 0, 1));
  }

  private drawEye(ctx: CanvasRenderingContext2D, x: number, y: number, side: -1 | 1, fore: number) {
    const es = this.b.eyeStyle;
    const rx = 12.5 * this.b.eyeSize * this.eyeScale * fore * (es === 'cozy' ? 1.08 : es === 'almond' ? 1.05 : 1);
    const ry = 14 * this.b.eyeSize * this.eyeScale * (es === 'cozy' ? 0.88 : es === 'almond' ? 0.88 : 1);
    const peeking = this.bellyRoll > 0.5 && this.bellyPeekEye === side;
    const fold = peeking ? Math.min(this.eyeFold, 0.22) : this.eyeFold;
    const edge = lerp(-1, 3.2, this.smileCurve), arch = lerp(6, -8.8, this.smileCurve);
    ctx.save();
    ctx.translate(x, y);
    // 用上下眼睑同坐标系无形变合拢，取代整体压扁，避免虹膜扭曲、眼皮毛色错位与叠影。
    if (fold < 0.995) {
      this.drawOpenEye(ctx, rx, ry, side, fore, fold, edge, arch);
    } else {
      this.drawClosedEyeLine(ctx, rx, ry, side, 1, edge, arch, edge);
    }
    ctx.restore();
  }

  /** 绘制统一的上眼线 / 笑眼弯弧与外眼角尾睫毛（合眼过程零重影、单线顺滑渐粗） */
  private drawClosedEyeLine(
    ctx: CanvasRenderingContext2D,
    rx: number, ry: number, side: -1 | 1, fold: number,
    uL: number, uC: number, uR: number, lidShut = false,
  ) {
    const xL = -rx * 0.85, xR = rx * 0.85;
    // lidShut：眼皮自己合上（瞌睡/眨眼），直接用睡眼线的最终颜色，也没有笑眼的脸颊柔光
    const lineBlend = lidShut ? 1 : this.stretch.squint > 0 ? clamp((fold - 0.55) / 0.45, 0, 1) : fold;
    const strokeCol = mixCssColor(this.coat.lidEdge, this.coat.eyeLine, lineBlend);
    const midW = lerp(1.9, 3.1, fold);
    const tipW = lerp(1.15, 1.95, fold);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = strokeCol;

    // 笑眼闭合时下方脸颊微隆起的一缕柔光
    if (!lidShut && fold > 0.25 && this.smileCurve > 0.5) {
      ctx.save();
      ctx.globalAlpha *= (fold - 0.25) / 0.75 * 0.16;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(xL * 0.68, lerp(uL, uC, 0.25) + 2.4);
      ctx.quadraticCurveTo(0, uC + 3.0, xR * 0.68, lerp(uR, uC, 0.25) + 2.4);
      ctx.stroke();
      ctx.restore();
    }

    // 完整基础细弧 + 中段 12%~88% 笔锋加粗，两端自然渐细
    if (this.stretch.squint > 0 && fold > 0 && fold < 0.995) {
      ctx.globalAlpha *= clamp((fold - 0.2) / 0.8, 0.25, 1);
    }
    ctx.lineWidth = tipW;
    ctx.beginPath();
    ctx.moveTo(xL, uL);
    ctx.quadraticCurveTo(0, uC, xR, uR);
    ctx.stroke();

    const sub = subQuad({ x: xL, y: uL }, { x: 0, y: uC }, { x: xR, y: uR }, 0.12, 0.88);
    ctx.lineWidth = midW;
    ctx.beginPath();
    ctx.moveTo(sub[0].x, sub[0].y);
    ctx.quadraticCurveTo(sub[1].x, sub[1].y, sub[2].x, sub[2].y);
    ctx.stroke();

    // 闭眼时保留淡雅的外眼角小睫毛（花卷/泡芙）
    const lashStyle = this.b.lashStyle !== 'none' ? this.b.lashStyle : (this.b.lashes ? 'winged' : 'none');
    if (lashStyle !== 'none' && fold > 0.05) {
      const uOuter = side < 0 ? uL : uR;
      const openBaseY = -ry * 0.24;
      const outerX = side * rx * 0.85;
      ctx.save();
      ctx.globalAlpha *= lerp(0.88, 0.55, fold);
      const specs = lashStyle === 'winged'
        ? [
          [side * rx * 0.74, lerp(-ry * 0.40, lerp(uC, uOuter, 0.74), fold), side * (rx + 3.0), lerp(-ry * 0.58, uOuter - 2.6, fold), 1.15],
          [outerX, lerp(openBaseY, uOuter, fold), side * (rx + 3.9), lerp(-ry * 0.34, uOuter - 1.1, fold), 1.2],
        ]
        : [
          [outerX * 0.94, lerp(-ry * 0.32, uOuter, fold), side * (rx + 2.6), lerp(-ry * 0.45, uOuter - 1.7, fold), 0.9],
        ];
      for (const [lx0, ly0, lx1, ly1, lw] of specs) {
        this.drawTaperedStroke(ctx, lx0, ly0, (lx0 + lx1) * 0.5, (ly0 + ly1) * 0.5 - 0.6, lx1, ly1, lw, 0.15, strokeCol, 0.95);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawOpenEye(
    ctx: CanvasRenderingContext2D,
    rx: number, ry: number, side: -1 | 1, fore: number,
    fold = 0, edge = 0, arch = 0,
  ) {
    const ex = EXPR[this.st.expression];
    const es = this.b.eyeStyle;
    const tilt = es === 'almond' ? side * -0.11 : 0;
    const eyeShape = new Path2D();
    eyeShape.ellipse(0, 0, rx, ry, tilt, 0, TAU);

    // —— 眼睑几何 ——
    // 真实的眼睑绕内外眼角开合：上眼睑主导下落，下眼睑后半程微微上抬，
    // 眼缝始终收拢成两头尖的柳叶形，最后在中线略下方合成与睡眼同一道弧。
    // 眼球只画在两道眼睑之间的开口里，被眼睑挡住的部分直接露出底下本来就画好的脸
    // （毛色、面罩、斑纹、头顶微光完全一致，零接缝，不会出现"眼眶鬼影"）。
    const rest = this.b.lidRest;
    const lid = Math.max(0, (this.lid - rest) / (1 - rest));
    const closed = 1 - (1 - lid) * this.eyeOpenness();
    const rise = closed * closed;
    const shutEdge = 0.5 * (ry / 14), shutArch = 7 * (ry / 14);
    const shutMid = (shutEdge + shutArch) / 2;
    const innerSign = -side; // 内眼角朝向鼻子
    const slantFade = 1 - closed ** 4;
    const slantAt = (xx: number) => (this.slant * ry * 0.55 * ((xx * innerSign) / rx) - Math.abs(this.slant) * ry * 0.1) * slantFade;
    const cozyArch = es === 'cozy' && Math.abs(this.slant) < 0.05 ? -2.6 * (1 - closed) : 0;
    // 眼角比眼睑中央先合拢；中央按"曲线中点"线性下移，半闭时上眼睑几乎是平的（困），合拢时弯成睡眼弧
    const cornerU = lerp(-ry, shutEdge, 1 - (1 - closed) ** 1.6);
    const midU = lerp(-ry - 0.38, shutMid, closed) + slantAt(0);
    const bL = cornerU + slantAt(-rx), bR = cornerU + slantAt(rx);
    const uL = lerp(bL, edge, fold);
    const uC = lerp(2 * midU - (bL + bR) / 2 + cozyArch, arch, fold);
    const uR = lerp(bR, edge, fold);
    const cornerL = lerp(ry + 2.8, shutEdge, 1 - (1 - closed) ** 1.3);
    const midL = lerp(ry + 3.4, shutMid, rise);
    const lL = lerp(cornerL, edge, fold);
    const lC = lerp(2 * midL - cornerL, arch, fold);
    const lR = lL;
    const xL = -rx * 0.85, xR = rx * 0.85;
    const reach = rx + 5;
    // 眼睑线：二次曲线两端沿切线延伸到眼角外，避免水平延长段折出棱角
    const lidCurve = (path: Path2D | CanvasRenderingContext2D, yl: number, yc: number, yr: number) => {
      const k = (reach - rx * 0.85) / (rx * 0.85);
      path.moveTo(-reach, yl + (yl - yc) * k);
      path.lineTo(xL, yl);
      path.quadraticCurveTo(0, yc, xR, yr);
      path.lineTo(reach, yr + (yr - yc) * k);
    };
    // 开口：上下眼睑在两侧眼角外汇成尖角
    const opening = new Path2D();
    opening.moveTo(-reach, (uL + lL) / 2);
    opening.lineTo(xL, uL);
    opening.quadraticCurveTo(0, uC, xR, uR);
    opening.lineTo(reach, (uR + lR) / 2);
    opening.lineTo(xR, lR);
    opening.quadraticCurveTo(0, lC, xL, lL);
    opening.closePath();
    // 眼睑几乎合拢时，淡入与睡眼同款的闭眼弧线
    const shutT = fold > 0.01 ? 0 : invLerp(0.86, 1, closed);
    const shutK = shutT * shutT * (3 - 2 * shutT);

    // 虹膜底部透光，眼睑在上半部投影。把这两层画在瞳孔下，深瞳就能保持清楚。
    ctx.save();
    ctx.clip(eyeShape);
    ctx.clip(opening);
    const work = this.st.workGaze !== null;
    const petCalm = this.st.headPet?.settle ?? 0;
    const goofy = this.b.goofyGaze && !work && this.st.expression !== 'angry' && this.st.expression !== 'hunt'
      ? this.b.goofyGaze * (1 - petCalm)
      : 0;
    const gx = -side * goofy * rx * 0.24;
    const gy = side * goofy * ry * 0.08;
    const px = clamp(this.pupil.x.value * rx * (work ? 0.50 : 0.42) + gx, -rx * 0.58, rx * 0.58);
    const py = clamp(this.pupil.y.value * ry * (work ? 0.39 : 0.30) + gy, -ry * 0.46, ry * 0.46);
    const iris = ctx.createRadialGradient(px * 0.40, ry * 0.58 + py * 0.18, 0, 0, 0, Math.max(rx, ry) * 1.16);
    const colors = side > 0 && this.coat.rightIris ? this.coat.rightIris : this.coat.iris;
    iris.addColorStop(0, colors[0]);
    iris.addColorStop(0.57, colors[1]);
    iris.addColorStop(1, colors[2]);
    ctx.fillStyle = iris;
    ctx.fillRect(-rx - 2, -ry - 2, rx * 2 + 4, ry * 2 + 4);
    const shade = ctx.createLinearGradient(0, -ry, 0, ry * 0.35);
    shade.addColorStop(0, this.coat.gloss?.top ?? 'rgba(35,23,36,0.40)');
    shade.addColorStop(1, 'rgba(35,23,36,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(-rx - 2, -ry - 2, rx * 2 + 4, ry * 1.4 + 2);
    ctx.strokeStyle = this.coat.gloss?.rim ?? 'rgba(58,36,38,0.33)';
    ctx.lineWidth = ry * 0.13;
    ctx.stroke(eyeShape);
    ctx.fillStyle = this.coat.irisAccent ?? this.coat.gloss?.glow ?? 'rgba(255,246,206,0.45)';
    ctx.beginPath();
    ctx.moveTo(-rx * 0.76, ry * 0.42);
    ctx.bezierCurveTo(-rx * 0.46, ry * 0.92, rx * 0.16, ry * 0.99, rx * 0.65, ry * 0.51);
    ctx.bezierCurveTo(rx * 0.23, ry * 0.81, -rx * 0.34, ry * 0.8, -rx * 0.76, ry * 0.42);
    ctx.fill();

    // 虹膜的放射纹：从瞳孔边缘散向外圈，一条路径画完
    ctx.save();
    ctx.globalAlpha *= 0.30 * (1 - closed);
    ctx.strokeStyle = colors[0];
    ctx.lineWidth = rx * 0.045;
    ctx.beginPath();
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU + 0.11, long = i % 2 ? 0.84 : 0.92;
      ctx.moveTo(px * 0.7 + Math.cos(a) * rx * 0.50, py * 0.7 + Math.sin(a) * ry * 0.58);
      ctx.lineTo(Math.cos(a) * rx * long, Math.sin(a) * ry * long);
    }
    ctx.stroke();
    ctx.restore();

    if (ex.eye === 'heart') {
      const k = 1 + Math.sin(this.t * 9) * 0.1;
      ctx.fillStyle = '#ff4f7b';
      ctx.save();
      ctx.translate(px * 0.5, py * 0.5 + 1);
      ctx.scale(k, k);
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.bezierCurveTo(-11, -2, -5, -11, 0, -4);
      ctx.bezierCurveTo(5, -11, 11, -2, 0, 6);
      ctx.fill();
      ctx.restore();
    } else {
      // 收缩时两端稍尖，放大时肩部逐渐变圆。
      const dilation = clamp(this.dilation + this.b.pupilBias, 0, 1);
      const ps = this.b.pupilScale;
      // 中等开度时瞳孔更圆，惊吓的细瞳和捕猎的满瞳不变。
      const round = 4 * dilation * (1 - dilation);
      const pw = (lerp(2.8, 10, dilation) + 1.18 * round) * fore * this.b.eyeSize * ps;
      const ph = lerp(ry * 0.88, ry * 0.76, dilation) * ps;
      const shoulder = pw * (lerp(0.08, 0.6, dilation) + 0.19 * round);
      ctx.fillStyle = this.coat.pupil;
      ctx.beginPath();
      ctx.moveTo(px, py - ph);
      ctx.bezierCurveTo(px + shoulder, py - ph, px + pw, py - ph * 0.52, px + pw, py);
      ctx.bezierCurveTo(px + pw, py + ph * 0.52, px + shoulder, py + ph, px, py + ph);
      ctx.bezierCurveTo(px - shoulder, py + ph, px - pw, py + ph * 0.52, px - pw, py);
      ctx.bezierCurveTo(px - pw, py - ph * 0.52, px - shoulder, py - ph, px, py - ph);
      ctx.fill();
    }

    if (this.b.glossyEyes) {
      const lens = ctx.createLinearGradient(0, ry * 0.29, 0, ry);
      lens.addColorStop(0, 'rgba(225,243,255,0)');
      lens.addColorStop(1, 'rgba(225,243,255,0.28)');
      ctx.fillStyle = lens;
      ctx.fillRect(-rx, 0, rx * 2, ry + 2);
    }
    // 角膜上缘映出一片窗光，下沿保留原有的虹膜色。
    const sky = ctx.createLinearGradient(0, -ry, 0, ry * 0.18);
    sky.addColorStop(0, 'rgba(158,192,248,0.04)');
    sky.addColorStop(0.48, 'rgba(176,207,252,0.20)');
    sky.addColorStop(1, 'rgba(176,207,252,0)');
    ctx.fillStyle = sky;
    ctx.beginPath();
    ctx.ellipse(px * 0.18, -ry * 0.48 + py * 0.16, rx * 0.81, ry * 0.49, -0.12, 0, TAU);
    ctx.fill();
    if (this.trick?.dizzy) {
      drawDizzyPupil(ctx, this.trick, px, py, Math.min(rx, ry) * 0.73);
      ctx.save();
      ctx.globalAlpha *= 1 - this.trick.dizzy * 0.86;
      this.drawCatchlight(ctx, rx, ry, px, py);
      ctx.restore();
    } else this.drawCatchlight(ctx, rx, ry, px, py);

    // 眼缝越窄，眼皮压下的阴影越重：快合上时只剩一道暗缝，再被闭眼弧线接管
    const slitShade = invLerp(0.6, 0.97, closed) * (1 - fold);
    if (slitShade > 0) {
      ctx.fillStyle = `rgba(10,8,14,${0.72 * slitShade * slitShade})`;
      ctx.fillRect(-rx - 2, -ry - 2, rx * 2 + 4, ry * 2 + 4);
    }
    // 眼睑投影在眼球上的柔弧阴影（随合眼位置平稳下移并淡出）
    if (fold < 0.85 && (closed > 0.04 || fold > 0.04)) {
      ctx.save();
      ctx.globalAlpha *= (1 - clamp(fold / 0.85, 0, 1)) * clamp(closed / 0.12 + fold / 0.04, 0, 1);
      ctx.strokeStyle = 'rgba(12,8,16,0.16)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      lidCurve(ctx, uL + 1.4, uC + 1.6, uR + 1.4);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    const rim = new Path2D();
    rim.ellipse(0, 0, rx + 1.3, ry + 1.3, tilt, 0, TAU);
    // 睁着眼时的上眼线：中段最粗、两端收尖，把眼睛从毛色里提出来。眼睑一落下就让位给睑缘线。
    const liner = (1 - clamp(closed / 0.22, 0, 1)) * (1 - clamp(fold / 0.2, 0, 1));
    if (liner > 0.01) {
      // 两段弧在眼角处相交，线自然收尖
      const line = new Path2D(), ex0 = rx + 0.45;
      line.ellipse(0, 0, ex0, ry + 0.3 + 1.5 * this.b.eyeSize, tilt, Math.PI, TAU);
      line.ellipse(0, 0, rx - 0.3, ry - 0.2, tilt, TAU, Math.PI, true);
      line.closePath();
      ctx.save();
      ctx.globalAlpha *= liner * 0.88;
      ctx.fillStyle = this.coat.linerColor ?? this.coat.lidEdge;
      ctx.fill(line);
      ctx.restore();
    }
    // 下眼睑抬起时，沿下缘补一道淡淡的睑缘线
    if (rise > 0.04 && fold < 0.95 && shutK < 0.99) {
      ctx.save();
      ctx.clip(rim);
      ctx.globalAlpha *= clamp((rise - 0.04) * 2.2, 0, 0.55) * (1 - fold) * (1 - shutK);
      ctx.strokeStyle = this.coat.lidEdge;
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      lidCurve(ctx, lL, lC, lR);
      ctx.stroke();
      ctx.restore();
    }

    // 统一的上眼线 / 笑眼弯弧（绘制在 rim 裁剪外，保持圆润笔锋）
    if (fold > 0.01) {
      this.drawClosedEyeLine(ctx, rx, ry, side, fold, uL, uC, uR);
    } else {
      const lidA = clamp((closed - 0.04) / 0.12, 0, 1) * (1 - shutK);
      if (lidA > 0.004) {
        // 上眼睑缘：贴着眼眶走到两侧眼角，眼角外不出头
        ctx.save();
        ctx.globalAlpha *= lidA;
        ctx.save();
        ctx.clip(rim);
        ctx.strokeStyle = this.coat.lidEdge;
        ctx.lineCap = 'round';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        lidCurve(ctx, uL, uC, uR);
        ctx.stroke();
        ctx.restore();
        this.drawClosedEyeLine(ctx, rx, ry, side, 0, uL, uC, uR);
        ctx.restore();
      }
      if (shutK > 0.004) {
        // 合拢那一下直接用睡眼线的最终颜色淡入，不经过深色↔亮色混出来的浑浊中间色
        ctx.save();
        ctx.globalAlpha *= shutK;
        this.drawClosedEyeLine(ctx, rx, ry, side, shutK, uL, uC, uR, true);
        ctx.restore();
      }
    }

    const tabby = this.coat.markings?.tabby;
    const uOuter = side < 0 ? uL : uR;
    if (tabby?.eyeliner && closed < 0.78 && fold < 0.85) {
      ctx.save();
      ctx.globalAlpha *= (1 - closed * 0.95) * (1 - fold) * 0.80;
      const ly = lerp(Math.min(-ry * 0.16, uOuter + 0.2), uOuter, fold);
      this.drawTaperedStroke(ctx,
        side * rx * 0.65, lerp(Math.min(-ry * 0.30, uOuter + 0.5), uOuter, fold),
        side * (rx + 1.2), ly,
        side * (rx + 4.8), ly - 1.4,
        1.45, 0.2, tabby.color, 0.92,
      );
      ctx.restore();
    }
    const lashStyle = this.b.lashStyle !== 'none' ? this.b.lashStyle : (this.b.lashes ? 'winged' : 'none');
    if (lashStyle !== 'none' && fold <= 0.05 && closed < 0.75) {
      ctx.save();
      ctx.globalAlpha *= (1 - closed * 0.95) * (lashStyle === 'winged' ? 0.90 : 0.72);
      const specs = lashStyle === 'winged'
        ? [
          [side * rx * 0.70, -ry * 0.44, side * (rx + 3.2), -ry * 0.64, 1.25],
          [side * rx * 0.84, -ry * 0.22, side * (rx + 4.3), -ry * 0.36, 1.30],
          [side * rx * 0.94, -ry * 0.02, side * (rx + 3.6), -ry * 0.10, 1.05],
        ]
        : [
          [side * rx * 0.78, -ry * 0.36, side * (rx + 2.8), -ry * 0.50, 0.95],
          [side * rx * 0.88, -ry * 0.16, side * (rx + 3.1), -ry * 0.25, 0.90],
        ];
      for (const [lx0, ly0, lx1, ly1, lw] of specs) {
        this.drawTaperedStroke(ctx, lx0, ly0, (lx0 + lx1) * 0.5, ly0 - 1.2, lx1, ly1, lw, 0.15, this.coat.lidEdge, 0.95);
      }
      ctx.restore();
    }
  }

  private drawMouth(ctx: CanvasRenderingContext2D, nx: number) {
    const ex = EXPR[this.st.expression];
    const open = this.mouthOpen;
    if (this.b.muzzlePuff) {
      // 胡须垫随本色受光。渐变和腮部共用椭圆坐标，边缘自然融进毛色。
      ctx.save();
      const furLight = mixColor(this.coat.body.front[0], 0xffeadc, 0.14);
      for (const s of [-1, 1]) {
        const px = nx + s * 6.4, py = 14.6;
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(8.6, 5.8);
        const puff = ctx.createRadialGradient(-0.12, -0.22, 0.05, 0, 0, 1);
        puff.addColorStop(0, furLight);
        puff.addColorStop(1, clearOf(furLight));
        ctx.globalAlpha *= 0.61;
        ctx.fillStyle = puff;
        ctx.fillRect(-1, -1, 2, 2);
        ctx.restore();
        if (this.b.freckles) {
          ctx.save();
          ctx.fillStyle = this.coat.mouthLine;
          ctx.globalAlpha *= 0.38;
          for (const [fx, fy] of [[2.2, -1.0], [4.4, -0.2], [3.1, 1.4]]) {
            ctx.beginPath();
            ctx.arc(px + s * fx, py + fy, 0.6, 0, TAU);
            ctx.fill();
          }
          ctx.restore();
        }
      }
      ctx.restore();
    }
    // 立体感小鼻头（渐变 + 鼻尖高光 + 鼻下微阴影）
    const noseGrad = ctx.createLinearGradient(nx, 6.5, nx, 12.8);
    noseGrad.addColorStop(0, this.coat.nose);
    noseGrad.addColorStop(1, this.coat.noseShade ?? this.coat.nose);
    ctx.fillStyle = noseGrad;
    ctx.beginPath();
    ctx.moveTo(nx, 12.5);
    ctx.bezierCurveTo(nx - 1.6, 12.5, nx - 5.8, 8.5, nx - 3.55, 7.55);
    ctx.quadraticCurveTo(nx, 6.45, nx + 3.55, 7.55);
    ctx.bezierCurveTo(nx + 5.8, 8.5, nx + 1.6, 12.5, nx, 12.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.52)';
    ctx.beginPath();
    ctx.ellipse(nx - 1.3, 8.2, 1.3, 0.65, -0.15, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = this.coat.mouthLine;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';

    const stretchYawn = this.st.activity === 'stretch' || this.stretch.yawn > 0.06;
    if (stretchYawn && open > 0.06 && ex.mouth !== 'hiss') {
      const k = clamp(Math.max(open, this.stretch.yawn) / 0.86, 0, 1);
      const w = 4.4 + 2.6 * k;
      const top = 13.8 - 0.35 * k;
      const bottom = 17.0 + 5.4 * k;
      ctx.beginPath();
      ctx.moveTo(nx - w * 0.70, top);
      ctx.quadraticCurveTo(nx - w * 0.26, top - 0.95 * k, nx, top + 0.12);
      ctx.quadraticCurveTo(nx + w * 0.26, top - 0.95 * k, nx + w * 0.70, top);
      ctx.quadraticCurveTo(nx + w * 0.96, top + 2.1 * k, nx + w * 0.58, bottom - 1.35);
      ctx.quadraticCurveTo(nx, bottom + 0.9, nx - w * 0.58, bottom - 1.35);
      ctx.quadraticCurveTo(nx - w * 0.96, top + 2.1 * k, nx - w * 0.70, top);
      ctx.fillStyle = this.coat.mouthIn;
      ctx.fill();
      ctx.stroke();

      const tongueW = w * (0.34 + 0.08 * k);
      ctx.fillStyle = this.coat.tongue;
      ctx.beginPath();
      ctx.moveTo(nx - tongueW, bottom - 2.0);
      ctx.quadraticCurveTo(nx, bottom - 0.55, nx + tongueW, bottom - 2.0);
      ctx.quadraticCurveTo(nx + tongueW * 0.72, bottom + 1.35, nx, bottom + 1.55);
      ctx.quadraticCurveTo(nx - tongueW * 0.72, bottom + 1.35, nx - tongueW, bottom - 2.0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(180,55,85,0.28)';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(nx, bottom - 1.75);
      ctx.lineTo(nx, bottom + 0.85);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.ellipse(nx - tongueW * 0.30, bottom - 1.65, tongueW * 0.17, 0.42, -0.15, 0, TAU);
      ctx.fill();
      return;
    }

    if (open > 0.06) {
      const hiss = ex.mouth === 'hiss';
      const yawn = this.stretch.yawn;
      const w = (hiss ? 9 : 5) + open * 3 + yawn * 2.5;
      const h = open * ((hiss ? 11 : 9) + yawn * 7);
      const cy = 15 + h * 0.5;
      ctx.fillStyle = this.coat.mouthIn;
      ctx.beginPath();
      if (hiss) {
        ctx.moveTo(nx - w, 14);
        ctx.quadraticCurveTo(nx, 11, nx + w, 14);
        ctx.quadraticCurveTo(nx + w * 0.6, 14 + h * 1.2, nx, 14 + h);
        ctx.quadraticCurveTo(nx - w * 0.6, 14 + h * 1.2, nx - w, 14);
      } else {
        ctx.ellipse(nx, cy, w, h * 0.6 + 1, 0, 0, TAU);
      }
      ctx.fill();
      ctx.stroke();
      // 舌头
      ctx.fillStyle = this.coat.tongue;
      ctx.beginPath();
      ctx.ellipse(nx, cy + h * 0.32, w * 0.55, h * 0.25 + 0.5, 0, 0, Math.PI);
      ctx.fill();
      if (!hiss && yawn > 0.1) {
        ctx.save();
        ctx.globalAlpha *= yawn;
        ctx.fillStyle = '#fff0df';
        for (const side of [-1, 1]) {
          const x = nx + side * w * 0.44, top = cy - (h * 0.6 + 1) * 0.84;
          ctx.beginPath();
          ctx.moveTo(x - 1.4, top);
          ctx.quadraticCurveTo(x, top + 4.6 * yawn, x + 1.4, top);
          ctx.fill();
        }
        ctx.restore();
      }
      if (hiss) {
        ctx.fillStyle = '#fff';
        for (const sx of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(nx + sx * (w - 3), 13.5);
          ctx.lineTo(nx + sx * (w - 5.5), 13.5);
          ctx.lineTo(nx + sx * (w - 4.5), 13.5 + Math.min(4.5, h * 0.64));
          ctx.fill();
        }
      }
      return;
    }

    if (this.joy > 0.12) {
      this.drawHappyMouth(ctx, nx, this.joy);
      return;
    }

    const calmMouth = this.st.expression === 'neutral' || this.st.expression === 'attentive';
    const mouthKind = calmMouth && ex.mouth === 'w' ? this.b.mouthRest : ex.mouth;

    ctx.beginPath();
    ctx.moveTo(nx, 12.5);
    ctx.lineTo(nx, 14.5);
    if (mouthKind === 'smile') {
      ctx.moveTo(nx, 14.5);
      ctx.quadraticCurveTo(nx - 4, 19, nx - 8, 14);
      ctx.moveTo(nx, 14.5);
      ctx.quadraticCurveTo(nx + 4, 19, nx + 8, 14);
    } else if (mouthKind === 'flat') {
      ctx.moveTo(nx, 14.5);
      ctx.quadraticCurveTo(nx - 3.5, 16.5, nx - 6.5, 16);
      ctx.moveTo(nx, 14.5);
      ctx.quadraticCurveTo(nx + 3.5, 16.5, nx + 6.5, 16);
    } else {
      ctx.moveTo(nx, 14.5);
      ctx.quadraticCurveTo(nx - 3, 18.5, nx - 6.5, 15);
      ctx.moveTo(nx, 14.5);
      ctx.quadraticCurveTo(nx + 3, 18.5, nx + 6.5, 15);
    }
    ctx.stroke();

    // 爪子抬到嘴边的一拍才露出舌尖，跟同一拍的舔毛声同步。
    const legLicking = this.st.activity === 'legLick';
    const lick = this.st.activity === 'groom' ? Math.max(0, -Math.sin(this.st.activityTime * GROOM_SPEED)) ** 2 : 0;
    const lickDir = legLicking ? this.legSide : this.st.facing;
    if (lick > 0.02 && legLicking) {
      // 舌头往腿那边伸出去，搭在大腿内侧
      ctx.fillStyle = this.coat.tongue;
      ctx.beginPath();
      ctx.ellipse(nx + lickDir * (3 + 4.5 * lick), 15.5 + 1.5 * lick, 2.6 + 3.2 * lick, 2 + 1.6 * lick, -lickDir * (0.35 + 0.25 * lick), 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(nx + lickDir * (4 + 5 * lick), 14.9 + lick, 1.2 * lick, 0.6 * lick, -lickDir * 0.5, 0, TAU);
    } else if (lick > 0.02) {
      ctx.fillStyle = this.coat.tongue;
      ctx.beginPath();
      ctx.ellipse(nx + lickDir * 3, 16 + 4 * lick, 2.6, 2 + 4 * lick, -lickDir * 0.26, 0, TAU);
      ctx.fill();
    }
    if (mouthKind === 'fang') {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(110,72,56,0.34)';
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.moveTo(nx + 3.0, 15.9);
      ctx.lineTo(nx + 5.2, 15.5);
      ctx.lineTo(nx + 4.3, 18.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 吐舌头 blep（主动吐舌 + 呆傻常驻忘收舌）
    // 舔到一半被撞见：舌头忘了收回去
    const blepK = Math.max(this.legFreeze * 0.95 * this.legUp,
      this.blep >= 0
        ? Math.sin(Math.PI * clamp(this.blep / 1.4, 0, 1))
        : calmMouth && this.st.activity !== 'eat' && this.st.activity !== 'yawn'
          ? this.b.blepRest
          : 0);
    if (blepK > 0.02) {
      const ty = 16.2 + blepK * 1.4;
      const tg = ctx.createLinearGradient(nx, ty, nx, ty + blepK * 2.5);
      tg.addColorStop(0, '#f06282');
      tg.addColorStop(0.55, this.coat.tongue);
      tg.addColorStop(1, '#ffaec0');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.ellipse(nx + 0.8, ty, 2.7, 1 + blepK * 2.5, 0, 0, Math.PI);
      ctx.fill();
      ctx.strokeStyle = 'rgba(180,55,85,0.32)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(nx + 0.8, ty + 0.1);
      ctx.lineTo(nx + 0.8, ty + 0.6 + blepK * 1.5);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(nx + 0.1, ty + 1.0 + blepK * 0.7, 0.8, 0.45, 0, 0, TAU);
      ctx.fill();
    }
  }

  /** 猫嘴的两道弯还在，下巴往下一掉，露出小舌头。 */
  private drawHappyMouth(ctx: CanvasRenderingContext2D, nx: number, k: number) {
    const pant = 0.5 + 0.5 * Math.sin(this.t * 17);
    const w = 6.6, top = 14.6, h = k * (7.4 + 1.3 * pant);
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    const mouth = new Path2D();
    mouth.moveTo(nx - w, top + 0.3);
    mouth.quadraticCurveTo(nx - w * 0.45, top + 2.6, nx, top);
    mouth.quadraticCurveTo(nx + w * 0.45, top + 2.6, nx + w, top + 0.3);
    mouth.bezierCurveTo(nx + w * 0.98, top + h * 0.8, nx + w * 0.5, top + h, nx, top + h);
    mouth.bezierCurveTo(nx - w * 0.5, top + h, nx - w * 0.98, top + h * 0.8, nx - w, top + 0.3);
    ctx.fillStyle = this.coat.mouthIn;
    ctx.fill(mouth);
    ctx.save();
    ctx.clip(mouth);
    ctx.fillStyle = this.coat.tongue;
    ctx.beginPath();
    ctx.ellipse(nx, top + h * 0.98, w * 0.62, h * 0.46, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = this.coat.mouthLine;
    ctx.lineWidth = 1.3;
    ctx.stroke(mouth);
    ctx.beginPath();
    ctx.moveTo(nx, 12.5);
    ctx.lineTo(nx, top);
    ctx.moveTo(nx - w, top + 0.3);
    ctx.quadraticCurveTo(nx - w - 1.2, top, nx - w - 1.7, top - 1.1);
    ctx.moveTo(nx + w, top + 0.3);
    ctx.quadraticCurveTo(nx + w + 1.2, top, nx + w + 1.7, top - 1.1);
    ctx.stroke();
    ctx.restore();
  }

  private drawWhiskers(ctx: CanvasRenderingContext2D, psi: number) {
    const lag = clamp(this.tilt.velocity * 1.7 + this.turn.velocity * 0.75, -2.6, 2.6);
    const breath = Math.sin(this.breath) * 0.45;
    const tipColor = this.coat.edgeShade > 0 ? 'rgba(106,88,91,0.46)' : 'rgba(211,209,223,0.60)';
    for (const side of [-1, 1]) {
      const phi = side * 0.37 + psi;
      const bx = Math.sin(phi) * 46;
      const fore = clamp(Math.cos(phi) / Math.cos(0.37), 0.45, 1.05);
      const pressed = side === this.st.facing ? this.st.nuzzle?.press ?? 0 : 0;
      for (let i = 0; i < 3; i++) {
        const length = (i === 1 ? 43 : i === 0 ? 35 : 32) * fore * (1 - pressed * 0.26);
        const x0 = bx + side * (1.5 + i * 1.15);
        const y0 = 14.2 + this.b.eyeY * 0.74 + i * 2.1;
        const x1 = x0 + side * length;
        const twitch = this.gestures.whiskers * (side === this.gestures.side ? 4.6 : 1.4);
        const spring = (twitch - side * lag) * (1.16 - i * 0.18) - (1.9 - i * 0.46) * this.attention;
        const y1 = y0 - 6.5 + i * 5.6 + this.whiskerDroop * 24 - pressed * 6 + breath + spring;
        const cx = x0 + side * length * 0.49, cy = y0 - 4.1 + i * 1.45 + this.whiskerDroop * 7;
        const wg = ctx.createLinearGradient(x0, y0, x1, y1);
        wg.addColorStop(0, clearOf(this.coat.whisker));
        wg.addColorStop(0.22, this.coat.whisker);
        wg.addColorStop(0.70, this.coat.whisker);
        wg.addColorStop(1, tipColor);
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.moveTo(x0, y0 - 0.38);
        ctx.quadraticCurveTo(cx, cy - 0.66, x1, y1);
        ctx.quadraticCurveTo(cx, cy + 0.66, x0, y0 + 0.38);
        ctx.fill();
      }
    }
  }
}

/** 截取二次贝塞尔曲线的 [t0, t1] 子段（De Casteljau 算法），用于中间笔锋加粗 */
function subQuad(p0: Vec2, p1: Vec2, p2: Vec2, t0: number, t1: number): [Vec2, Vec2, Vec2] {
  const evalAt = (t: number): Vec2 => {
    const m = 1 - t;
    return {
      x: m * m * p0.x + 2 * m * t * p1.x + t * t * p2.x,
      y: m * m * p0.y + 2 * m * t * p1.y + t * t * p2.y,
    };
  };
  const tang = (t: number): Vec2 => ({
    x: 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
    y: 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
  });
  const a = evalAt(t0), b = evalAt(t1), ta = tang(t0);
  const dt = t1 - t0;
  return [a, { x: a.x + ta.x * dt * 0.5, y: a.y + ta.y * dt * 0.5 }, b];
}

/** 混合两个 CSS 颜色（支持 #RRGGBB 与 rgba(...)） */
function mixCssColor(a: string, b: string, t: number): string {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const parse = (s: string): [number, number, number, number] => {
    const hex = /^#?([0-9a-f]{6})$/i.exec(s.trim());
    if (hex) {
      const n = parseInt(hex[1], 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
    }
    const rgb = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i.exec(s);
    if (rgb) return [+rgb[1], +rgb[2], +rgb[3], rgb[4] !== undefined ? +rgb[4] : 1];
    return [0, 0, 0, 1];
  };
  const ca = parse(a), cb = parse(b);
  const r = Math.round(lerp(ca[0], cb[0], t));
  const g = Math.round(lerp(ca[1], cb[1], t));
  const bl = Math.round(lerp(ca[2], cb[2], t));
  const al = lerp(ca[3], cb[3], t);
  return `rgba(${r},${g},${bl},${al.toFixed(3)})`;
}

/** 用中点二次贝塞尔把折线点平滑成闭合曲线 */
function smoothClosed(pts: Vec2[]): Path2D {
  const n = pts.length;
  const path = new Path2D();
  const mid = (a: Vec2, b: Vec2) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const m0 = mid(pts[n - 1], pts[0]);
  path.moveTo(m0.x, m0.y);
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const m = mid(p, pts[(i + 1) % n]);
    path.quadraticCurveTo(p.x, p.y, m.x, m.y);
  }
  path.closePath();
  return path;
}

function drawTreasureShape(ctx: CanvasRenderingContext2D, id: TreasureId, x: number, y: number, rot: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(50,36,48,0.66)';
  ctx.lineWidth = 1;
  if (id === 'wetSlipper') {
    ctx.fillStyle = '#6d93bd';
    ctx.beginPath();
    ctx.moveTo(-11, 6);
    ctx.quadraticCurveTo(-3, -5, 6, -5);
    ctx.quadraticCurveTo(12, -4, 11, 2);
    ctx.quadraticCurveTo(7, 9, -7, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(220,246,255,0.8)';
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.quadraticCurveTo(0, 3, 6, 0);
    ctx.stroke();
  } else if (id === 'driftBottle') {
    ctx.fillStyle = '#bde8da';
    ctx.beginPath();
    ctx.ellipse(0, 3, 7, 8, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#9d6c47';
    ctx.fillRect(-3, -8, 6, 4);
    ctx.fillStyle = '#fff2bf';
    ctx.fillRect(-3, 0, 6, 4);
  } else if (id === 'glowStar') {
    const pulse = 1 + Math.sin(t * 5) * 0.08;
    ctx.scale(pulse, pulse);
    ctx.shadowColor = 'rgba(255,224,92,0.95)';
    ctx.shadowBlur = 9;
    ctx.fillStyle = '#ffe36b';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 3.2 : 8;
      const angle = -Math.PI / 2 + i * Math.PI / 5;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else if (id === 'octopus') {
    ctx.fillStyle = '#e88cc2';
    ctx.beginPath();
    ctx.arc(0, -2, 6, Math.PI, TAU);
    ctx.quadraticCurveTo(8, 4, 5, 7);
    ctx.quadraticCurveTo(2, 4, 0, 8);
    ctx.quadraticCurveTo(-2, 4, -5, 7);
    ctx.quadraticCurveTo(-8, 4, -6, -2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#49334d';
    ctx.beginPath();
    ctx.arc(-2.2, -2, 0.9, 0, TAU);
    ctx.arc(2.2, -2, 0.9, 0, TAU);
    ctx.fill();
  } else {
    ctx.strokeStyle = '#b77c58';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-10, 5);
    ctx.bezierCurveTo(-2, -7, 5, 8, 12, -4);
    ctx.stroke();
    ctx.strokeStyle = '#f1b08a';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

/** 红白浮漂。浮在水面上时，水面以下那截看不见。 */
function drawFloat(ctx: CanvasRenderingContext2D, at: Vec2, waterline: number | null) {
  ctx.save();
  if (waterline !== null) {
    ctx.beginPath();
    ctx.rect(at.x - 12, at.y - 20, 24, waterline - (at.y - 20) + 1.2);
    ctx.clip();
  }
  const cx = at.x, cy = at.y - 1.5;
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = '#4a2b22';
  ctx.fillStyle = '#f7f3ea';
  ctx.beginPath();
  ctx.arc(cx, cy, 4.2, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#e4473c';
  ctx.beginPath();
  ctx.arc(cx, cy, 4.2, Math.PI, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 4.2, 0, TAU);
  ctx.stroke();
  // 顶上的小天线和一点高光
  ctx.beginPath();
  ctx.moveTo(cx, cy - 4.2);
  ctx.lineTo(cx, cy - 7.4);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath();
  ctx.arc(cx - 1.5, cy - 2.2, 1.1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** 一只圆滚滚的小 bug：绿壳、六条腿、两根触角。挂在线上或被拍飞时腿乱蹬。 */
function drawBug(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number, t: number, flailing: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2f4a22';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    for (const d of [-1, 1]) {
      const swing = Math.sin(t * (flailing ? 30 : 12) + i * 2.1 + d) * (flailing ? 0.6 : 0.25);
      const bx = -3 + i * 3;
      ctx.beginPath();
      ctx.moveTo(bx, d * 2.5);
      ctx.lineTo(bx + Math.sin(swing) * 3, d * (6 + Math.cos(swing) * 1.5));
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.moveTo(6, -1);
  ctx.quadraticCurveTo(10, -4, 11, -6 + Math.sin(t * 8) * 0.8);
  ctx.moveTo(6, 1);
  ctx.quadraticCurveTo(10, 4, 11, 6 + Math.sin(t * 8 + 1) * 0.8);
  ctx.stroke();
  ctx.fillStyle = '#3a5f2a';
  ctx.beginPath();
  ctx.arc(6, 0, 2.6, 0, TAU);
  ctx.fill();
  const shell = ctx.createLinearGradient(0, -5, 0, 5);
  shell.addColorStop(0, '#8fd45a');
  shell.addColorStop(1, '#4e9a34');
  ctx.fillStyle = shell;
  ctx.beginPath();
  ctx.ellipse(-1, 0, 6, 4.6, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-1, -4.4);
  ctx.lineTo(-1, 4.4);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.ellipse(-3, -2, 1.6, 0.9, -0.4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

