import { clamp, invLerp, lerp, TAU } from '../../core/math';
import { isFollowTrick, PLAY_TIMING, type FollowGesture } from '../../core/follow-play';
import {
  BITE_AT, CLIP_AT, COUGH_AT, CRACK_AT, CRASH_AT, DEMERIT_AT, DRY_SHAKE_AT, DRY_SPAN, FLIP_AT, HICCUP_AT, KNOCK_AT, PAT_AT, POP_AT, PRESS_AT, PULL_AT, ROPE_SPAN, SHOW_AT, SLURP_AT,
  LEDGE_TRICKS, SNACK_KNOCK, SNATCH_AT, SPIT_AT, SQUISH_AT, STUCK_SPAN, TOSS_AT, TRICKS,
} from '../../core/tricks';
import type { PetState, TrickId, Vec2 } from '../types';
import { SUMI_SCALE } from './gait';

export function rise(t: number, a: number, b: number) {
  const u = invLerp(a, b, t);
  return u * u * (3 - 2 * u);
}

function hold(t: number, a: number, b: number, c: number, d: number) {
  return rise(t, a, b) * (1 - rise(t, c, d));
}

function beat(t: number, a: number, b: number, c: number) {
  return hold(t, a, b, b, c);
}

interface Hand extends Vec2 {
  weight: number;
  bean: number;
}

/** 先绕过脸颊，再收向头顶。星光和拖尾都沿着同一条弧线。 */
export function starArc(u: number, side: number, low: number) {
  const drift = rise(u, 0.41, 1) * (1 - 0.86 * low);
  return {
    x: side * 90 * Math.sin(Math.PI / 2 * (1 - (1 - u) ** 4)) * (1 - drift),
    y: -53 - (168 - 43 * low) * rise(u, 0.035, 0.95),
  };
}

/** 抓在窗沿上的爪子。位置以窗沿为准，身体怎么晃都不会离开。 */
interface Grip extends Vec2 {
  weight: number;
}

/** 引体向上和晾猫时两爪离中心多远。爪心压在窗沿上，趾头朝外搭着。 */
export const GRIP = { pull: 51, dry: 57, y: 1 };
/** 夹子相对窗沿的高度 */
export const PIN_Y = -8;
/** 走钢丝时一只脚踩实的那段路，和身体前进的距离刚好抵消。 */
const FOOTHOLD = { share: 0.6, reach: 6.5 };

function hand(x: number, y: number, weight: number, bean = 0): Hand {
  return { x, y, weight, bean };
}

/** 木鱼鱼身的椭圆和木槌的尺寸。落点由两者算出，槌头刚好贴住鱼面。 */
export const FISH = { y: -21, rx: 29, ry: 18 };
export const MALLET = { length: 27, head: 5.2 };
const STRIKE = (() => {
  const x = 8, rise = Math.sqrt(1 - (x / FISH.rx) ** 2);
  const nx = x / FISH.rx ** 2, ny = rise / FISH.ry, n = Math.hypot(nx, ny);
  return { x: x + MALLET.head * nx / n, y: FISH.y - FISH.ry * rise - MALLET.head * ny / n };
})();

/** 握槌的爪子和槌柄角度。lift 为 0 时槌头落在鱼面上，1 时举到脸颊旁。 */
function grip(side: number, lift: number) {
  const angle = lerp(-0.25, 1.2, lift);
  const low = { x: STRIKE.x + MALLET.length * Math.cos(-0.25), y: STRIKE.y + MALLET.length * Math.sin(-0.25) };
  return { angle, x: side * lerp(low.x, 42, lift), y: lerp(low.y, -59, lift) };
}

export function malletTip(paw: Vec2, side: number, angle: number): Vec2 {
  return { x: paw.x - side * MALLET.length * Math.cos(angle), y: paw.y - MALLET.length * Math.sin(angle) };
}

/** 灵魂从嘴边绕到耳朵外侧，再从头顶飘到另一边。low 为 1 时头上空间不够，飘得低一些。 */
function soulPath(t: number, side: number, low: number): Vec2 {
  const over = rise(t, 2.1, 3.2);
  return {
    x: side * lerp(64, -18, over),
    y: lerp(-176, -158, low) - lerp(32, 10, low) * Math.sin(Math.PI * over) + 2 * Math.sin(t * 5),
  };
}

/** 小木桌。x、y 是桌子中心，落地时中心离地 TABLE.half。 */
export const TABLE = { half: 13.5, width: 32, land: 80 };

/** 桌子先往外甩、再往下落，飞过去时不挡脸。 */
export function tableArc(u: number, side: number, land: number): Vec2 {
  const lift = Math.sin(Math.PI * u);
  return { x: side * (TABLE.land * Math.sqrt(u) + 20 * lift - (TABLE.land - land) * u ** 3), y: -TABLE.half - 98 * lift };
}

/** 毛球签条最后停住的位置和大小。 */
export const SLIP = { x: 84, y: -116, w: 23, h: 60 };

/** 全部位置都在脚底坐标系内。只有起落过渡混合坐姿，两爪和道具共用接触轨迹。 */
type Motion = NonNullable<PetState['trick']> |
  { id: 'follow'; time: number; play: FollowGesture } |
  { id: 'desk'; time: number; gesture: NonNullable<PetState['deskGesture']> };

/** 跟随模式借用原来的表演和道具，仍由鼠标接管开始、打断和结束。 */
export function followMotion(play: FollowGesture): Motion {
  return isFollowTrick(play.kind)
    ? { id: play.kind, time: play.time, poppedAt: play.poppedAt }
    : { id: 'follow', time: play.time, play };
}

export function trickPose(trick: Motion, side: number, pawScale: number) {
  const { id, time: t } = trick;
  const end = trick.id === 'follow' ? PLAY_TIMING[trick.play.kind].end
    : trick.id === 'desk' ? Infinity : TRICKS[trick.id].seconds;
  const weight = hold(t, 0, 0.34, end - 0.48, end);
  const p = {
    id, t, side, weight, headX: 0, headY: 0, tilt: 0, chin: 0, turn: 0,
    gazeX: 0, gazeY: 0, ears: 0, fold: 0, mouth: 0,
    shift: 0, dip: 0, tail: 0, bell: 0, bounce: 0, rub: 0, dizzy: 0,
    left: hand(0, 0, 0), right: hand(0, 0, 0),
    gum: 0, dough: 0, pressL: 0, pressR: 0, bulge: 0,
    star: 0, starX: 0, starY: 0, flight: 0, low: 0,
    wood: 0, mallet: 0, knock: 0, merit: 0, snack: 0, snackX: 0, snackY: 0, gulp: 0, hush: 0, palm: -side, wall: Infinity,
    // 两只前爪始终画在最前面，抬高时不会在铃铛前后跳动；reach 是抬到脸前的那只爪子露出前臂的程度。
    front: id === 'woodenFish' || id === 'soulOut' || id === 'tableFlip' || id === 'hairballFortune' ||
      LEDGE_TRICKS.has(id as TrickId), reachL: 0, reachR: 0,
    soul: 0, soulX: 0, soulY: 0, soulOut: 0, leash: 0, strain: 0, startle: 0,
    table: 0, tableX: 0, tableY: 0, tableA: 0, tableLand: 0, thud: 0, fury: 0,
    ball: 0, ballX: 0, ballY: 0, ballOut: 0, crack: 0, slip: 0, slipX: 0, slipY: 0, slipA: 0, slipFlip: 1, fortune: 0,
    // 垂到窗沿下面多少、绕窗沿上的 pivot 摆多少。窗沿本身的坐标系不跟着动。
    ledge: LEDGE_TRICKS.has(id as TrickId), drop: 0, swing: 0, pivot: 0, gripL: { x: 0, y: 0, weight: 0 } as Grip, gripR: { x: 0, y: 0, weight: 0 } as Grip,
    stepL: { x: 0, y: 0 } as Vec2, stepR: { x: 0, y: 0 } as Vec2, feet: 0,
    helped: false, strain2: 0, drip: 0, shake: 0, pins: 0, loose: 0, parasol: 0, parasolX: 0, parasolY: 0, parasolA: 0, fell: false,
  };

  if (trick.id === 'follow') {
    const { kind, x, y, headroom } = trick.play;
    const aimX = x / SUMI_SCALE, aimY = y / SUMI_SCALE + 4;
    p.weight = hold(t, 0, 0.18, end - 0.24, end);
    p.front = kind !== 'rub' && kind !== 'dizzy';
    if (kind === 'dizzy') {
      // 眼睛先跟丢，肩膀和尾巴晚半拍。闭一下眼，甩头时把动作交还给原来的抖毛。
      const { hit } = PLAY_TIMING[kind];
      const phase = TAU * (1.08 * t - 0.13 * t * t);
      const sway = hold(t, 0.02, 0.3, 1.25, hit);
      const lead = side * Math.sin(phase) * sway;
      const shoulder = side * Math.sin(phase - 0.57) * sway;
      const slump = beat(t, 1.2, 1.7, hit + 0.26);
      p.weight = hold(t, 0, 0.17, 1.58, hit + 0.04);
      p.dizzy = hold(t, 0.08, 0.32, 1.57, hit + 0.07);
      p.low = 1 - rise(headroom, 184, 220);
      p.headX = 13 * lead;
      p.headY = 4.4 * Math.cos(phase) * sway + 9 * slump;
      p.tilt = 0.35 * lead + side * 0.16 * slump;
      p.shift = 7 * shoulder;
      p.turn = -0.27 * shoulder;
      p.bell = 0.36 * lead;
      p.tail = -0.35 * shoulder;
      p.dip = 4 * sway + 7 * slump;
      p.ears = 0.22 * sway + 0.4 * slump;
      p.chin = 0.18 * slump;
      p.bounce = -0.08 * slump;
      p.gazeX = side * Math.sin(phase * 1.65) * 0.57;
      p.gazeY = -Math.cos(phase * 1.65) * 0.64;
      p.fold = hold(t, 1.62, 1.7, hit + 0.24, hit + 0.34);
    } else if (kind === 'highFive') {
      const { hit } = PLAY_TIMING[kind];
      // 先屈腕亮出肉垫，再把爪尖送到光标旁边，拍一下才松开。
      const up = hold(t, 0.02, 0.23, 0.57, 0.88);
      const reach = hold(t, 0.15, hit, 0.41, 0.69);
      const tap = beat(t, 0.29, hit, 0.44);
      const paw = hand(side * lerp(29, clamp(Math.abs(aimX) - 5, 30, 85), reach),
        lerp(-49, aimY, reach) - 9 * Math.sin(Math.PI * reach) + 2 * tap, up, 0.99);
      if (side > 0) { p.right = paw; p.reachR = up; }
      else { p.left = paw; p.reachL = up; }
      p.shift = side * (8 * reach - 3 * up);
      p.headX = side * (6 * reach - 5 * up);
      p.headY = 4 * tap - 3 * up;
      p.turn = side * 0.36;
      p.tilt = -side * (0.2 * up - 0.18 * reach);
      p.chin = 0.09 * up;
      p.gazeX = side * 0.64;
      p.gazeY = 0.48;
      p.bell = side * 0.27 * reach;
      p.tail = -0.36 * up; // 抬爪时向背后收起尾尖，给肉垫留出轮廓。
      p.mouth = 0.94 * hold(t, 0.16, 0.31, 0.51, 0.71);
    } else if (kind === 'rub') {
      // 脸颊贴合真实光标，压低肩膀再往上蹭。
      p.rub = hold(t, 0.01, 0.37, 1.05, end);
      p.shift = side * 7 * p.rub;
      p.turn = -side * 0.34;
      p.gazeX = side * 0.55;
      p.bell = -side * 0.21 * p.rub;
      p.tail = -0.32 * p.rub;
      p.ears = 0.18 * p.rub;
    } else if (kind === 'pounce') {
      const { hit } = PLAY_TIMING[kind];
      // 后臀左右摆两下，前脚先离地，再一起扑向脚边。尾巴和铃铛晚半拍。
      const coil = hold(t, 0, 0.2, 0.42, 0.55);
      const wiggle = (delay: number) => Math.sin((t - delay) * TAU * 4.6) * hold(t, 0, 0.1, 0.4, 0.54);
      const fly = clamp((t - 0.48) / (hit - 0.48), 0, 1);
      const air = 4 * fly * (1 - fly);
      const land = hold(t, hit - 0.1, hit + 0.05, 0.94, end);
      const spring = beat(t, 0.4, 0.58, 0.73);
      const aim = clamp(aimX, -51, 51);
      const up = hold(t, 0.4, 0.58, 0.93, 1.31);
      const swipe = rise(t, 0.57, hit);
      const catchPaw = (d: number) => hand(aim + d * (26 - 15 * swipe),
        lerp(-33, clamp(aimY, -37, -7), swipe), up, 0.86 * air);
      p.left = catchPaw(-1);
      p.right = catchPaw(1);
      p.shift = 6 * wiggle(0) + 0.36 * aim * up;
      p.headX = 0.38 * aim * up - 2 * wiggle(0.04);
      p.headY = 10 * coil + 5 * land;
      p.dip = 9 * coil + 13 * land;
      p.turn = 0.009 * aim;
      p.tilt = 0.06 * wiggle(0.05) - 0.002 * aim * land;
      p.chin = 0.23 * (coil + land);
      p.gazeX = aim / 60;
      p.gazeY = 0.84;
      p.drop = -Math.min(18, Math.max(0, headroom - 180)) * air;
      p.feet = air;
      p.stepL.y = p.stepR.y = 4 * air;
      p.bounce = -0.13 * coil + 0.09 * spring - 0.14 * beat(t, 0.69, 0.78, 1);
      p.tail = 0.65 * wiggle(0.09) - 0.4 * air;
      p.ears = 0.33 * coil + 0.4 * land;
      p.bell = 0.34 * wiggle(0.06);
      p.fold = trick.play.caught === false ? 0 : hold(t, 0.73, 0.79, 1.06, 1.15);
      if (trick.play.caught) p.mouth = 0.86 * land;
      else if (trick.play.caught === false) {
        const puzzled = beat(t, 0.83, 1.09, end);
        p.tilt += side * 0.31 * puzzled;
        p.headY -= 10 * puzzled;
      }
    } else if (kind === 'jump') {
      const { hit } = PLAY_TIMING[kind];
      // 上提时先蹲再跳，后脚离地后才收起，伸爪的最高点略迟于起跳。
      const coil = beat(t, 0, 0.14, 0.25);
      const fly = clamp((t - 0.2) / (2 * (hit - 0.2)), 0, 1);
      const air = 4 * fly * (1 - fly);
      const land = beat(t, 0.65, 0.75, 0.98);
      const reach = hold(t, 0.19, hit, 0.49, 0.72);
      const lift = hold(t, 0.12, 0.33, 0.59, 0.89);
      const aim = clamp(aimX, -60, 60);
      const bat = (d: number) => hand(d * (32 + 31 * reach) + aim * 0.10 * reach,
        -42 - (58 + d * aim * 0.16) * reach, lift, 1);
      p.left = bat(-1);
      p.right = bat(1);
      p.reachL = p.reachR = lift;
      p.drop = -Math.min(clamp(-aimY - 112, 40, 72), Math.max(0, headroom - 184)) * air;
      p.feet = air;
      p.stepL.y = p.stepR.y = 6 * air;
      p.stepL.x = 11 * air;
      p.stepR.x = -11 * air;
      p.dip = 2 * air + 5 * land;
      p.bounce = -0.15 * coil + 0.10 * beat(t, 0.2, 0.32, 0.6) - 0.15 * land + 0.035 * beat(t, 0.8, 0.9, 1.03);
      p.shift = aim * 0.11 * air;
      p.headX = aim * 0.1 * air;
      p.headY = 6 * coil + 5 * land;
      p.turn = 0.006 * aim;
      p.chin = -0.26 * reach;
      p.gazeX = aim / 95;
      p.gazeY = -0.86;
      p.tilt = -0.002 * aim * air;
      p.tail = 0.53 * air - 0.3 * land;
      p.ears = 0.45 * (coil + land) - 0.1 * air;
      p.mouth = 0.78 * reach;
      p.fold = hold(t, 0.64, 0.7, 0.86, 0.95);
    }
  } else if (trick.id === 'desk') {
    const m = trick.gesture;
    p.weight = m.weight;
    p.gazeX = m.look;
    p.gazeY = .78;
    p.headX = m.look * 9;
    p.headY = m.dip;
    p.dip = m.dip;
    p.turn = m.look * .54;
    p.tilt = m.tilt;
    p.chin = .16;
    p.bounce = -.005 * m.dip;
    p.tail = .32 * m.lift;
    const reach = Math.abs(m.look) > .5 ? 64 : 8;
    const hit = hand(m.hand * reach, -45 + m.tapping * 27, m.lift, .9 * (1 - m.tapping));
    if (m.hand > 0) p.right = hit;
    else p.left = hit;
  } else if (id === 'groove') {
    // 抢半拍探头，肩膀跟拍；第二段加速，定格后再偷晃一下。
    const swing = (delay: number) => {
      const u = t - delay;
      const first = hold(u, 0.12, 0.43, 1.48, 1.83);
      const second = hold(u, 1.87, 2.12, 2.99, 3.22);
      return side * (Math.sin((u - 0.28) * TAU / 1.04) * first +
        Math.sin((u - 1.97) * TAU / 0.7) * second + 0.46 * beat(u, 3.54, 3.73, 4.05));
    };
    const lead = swing(0), chest = swing(0.08), hips = swing(0.15);
    const accent = beat(t, 3.03, 3.21, 3.52);
    p.headX = lead * 16;
    p.headY = 3.4 * lead ** 2 - 4.2 * accent;
    p.shift = hips * 4;
    p.tilt = -0.34 * lead + 0.15 * side * accent;
    p.turn = 0.36 * chest;
    p.chin = 0.17 * chest ** 2 - 0.11 * accent;
    p.dip = 4 * chest ** 2;
    p.ears = 0.28 * hips ** 2;
    p.tail = 0.39 * swing(0.18);
    p.bell = 0.42 * chest;
    p.gazeX = 0.7 * lead;
    const up = hold(t, 0.18, 0.52, 3.33, 3.74);
    const dance = (d: number) => hand(d * (27 + 9 * d * chest), -37 - d * chest * 15 - 9 * accent, up, 0.92);
    p.left = dance(-1);
    p.right = dance(1);
  } else if (id === 'bubblegum') {
    const inhale = beat(t, 0, 0.36, 0.68);
    const push = beat(t, 0.42, 0.97, 1.4) + beat(t, 1.32, 1.87, 2.2);
    const recoil = beat(t, POP_AT, POP_AT + 0.11, POP_AT + 0.42);
    const grow = rise(t, 0.42, 1.09) * 0.55 - 0.08 * rise(t, 1.09, 1.36) +
      0.46 * rise(t, 1.36, 2.04) + 0.07 * rise(t, 2.04, POP_AT);
    p.gum = t < POP_AT ? grow : 0;
    p.turn = side * (0.45 * hold(t, 0, 0.45, 2.42, 2.96) - 0.2 * recoil);
    p.gazeX = side * 0.45 * grow * (1 - rise(t, POP_AT, 2.68));
    p.gazeY = 0.65 * hold(t, 0.35, 0.8, 2.37, 2.57);
    p.headX = side * (5 * push - 7 * recoil);
    p.headY = -4 * inhale + 3 * push - 5 * recoil;
    p.dip = 4.5 * push - 3 * inhale;
    p.chin = 0.12 * push - 0.19 * inhale - 0.17 * recoil;
    p.tilt = side * (0.11 * inhale - 0.10 * push + 0.29 * beat(t, 2.68, 3.12, 3.83));
    p.fold = Math.max(0.84 * inhale, beat(t, 2.28, POP_AT, 2.63));
    p.bounce = -0.045 * push + 0.055 * recoil;
    p.mouth = 0.36 * hold(t, 0.08, 0.35, 2.4, 2.5);
    p.ears = 0.7 * recoil + 0.21 * push;
    p.tail = 0.32 * push - 0.52 * recoil;
    const up = hold(t, 1.62, 2.3, 2.76, 3.18) * rise(trick.poppedAt ?? POP_AT, 1.62, 2.3);
    const brace = (d: number) => hand(d * (19 + 15 * recoil), -33 - 11 * recoil, up, 0.98 * recoil);
    p.left = brace(-1);
    p.right = brace(1);
  } else if (id === 'knead') {
    const up = hold(t, 0.03, 0.5, 4.38, 4.83);
    const double = beat(t, 3.32, SQUISH_AT, 3.91);
    const reach = beat(t, 2.97, 3.29, 3.55);
    const press = (offset: number) => {
      let v = double;
      for (let i = offset; i < PRESS_AT.length; i += 2) {
        const hit = PRESS_AT[i];
        v += beat(t, hit - 0.21, hit, hit + 0.27) * (0.72 + i * 0.036);
      }
      return v;
    };
    p.pressL = press(side < 0 ? 0 : 1);
    p.pressR = press(side > 0 ? 0 : 1);
    p.dough = hold(t, 0.34, 0.8, 4.34, 4.66);
    p.bulge = beat(t, 3.69, 3.96, 4.26);
    const sway = p.pressR - p.pressL;
    const load = Math.max(p.pressL, p.pressR);
    // 抬爪、触面、压实。掌宽不同，靠爪底触面的位置相同。
    const knead = (d: number, amount: number) =>
      hand(d * (15 + 3 * amount), -31 - 7 * pawScale + 20 * amount - 11 * reach - 9 * p.bulge, up);
    p.left = knead(-1, p.pressL);
    p.right = knead(1, p.pressR);
    const dent = (h: Hand) => Math.max(0, h.y + 7 * pawScale + 23);
    p.pressL = dent(p.left);
    p.pressR = dent(p.right);
    p.headX = 6 * sway;
    p.headY = 4.2 * load - 4 * p.bulge;
    p.dip = 4.4 * load + 4.5 * double - 2 * reach;
    p.shift = 2 * sway;
    p.tilt = 0.14 * sway + side * 0.19 * p.bulge;
    p.chin = 0.19 * up + 0.08 * load - 0.15 * p.bulge;
    p.turn = 0.18 * sway;
    p.gazeY = up * 0.95;
    p.ears = 0.24 * load;
    p.tail = 0.26 * sway;
    p.bounce = -0.044 * load;
    p.bell = 0.26 * sway;
  } else if (id === 'woodenFish') {
    const up = hold(t, 0.05, 0.42, end - 0.46, end - 0.06);
    // 离哪一下最近就跟哪一下：落槌越来越快，触面后立刻弹起。间隔短时来不及举高，自然越敲越低。
    let lift = 1, hit = 0;
    for (const at of KNOCK_AT) {
      lift = Math.min(lift, 1 - (1 - clamp(Math.abs(t - at) / 0.22, 0, 1)) ** 2);
      hit += t < at ? 0 : Math.exp(-(t - at) * 13) * rise(t, at, at + 0.03);
    }
    for (const at of KNOCK_AT.slice(0, 3)) lift += 0.16 * beat(t, at - 0.46, at - 0.27, at - 0.1);
    // 看见「+1」就忘了手里的槌子，任它慢慢垂下来。
    lift *= 1 - 0.5 * hold(t, 3.4, 3.74, 4.8, 5.04);
    p.knock = Math.min(1, hit);
    p.wood = hold(t, 0.08, 0.32, end - 0.36, end - 0.1);

    const calm = hold(t, 0.3, 0.72, 2.1, 2.5) + hold(t, 5.02, 5.2, end - 0.46, end - 0.1);
    const manic = hold(t, 2.1, 2.62, 3.13, 3.3);
    const spot = hold(t, 3.2, 3.5, 3.95, 4.14);
    const coil = beat(t, 3.62, 3.83, 3.93);
    const lunge = beat(t, 3.84, BITE_AT, 4.24);
    const guilt = hold(t, DEMERIT_AT, DEMERIT_AT + 0.1, 4.82, 5.06);
    const innocent = hold(t, 4.8, 4.93, 5.06, 5.2);
    const chew = Math.sin((t - BITE_AT) * TAU / 0.15) * hold(t, BITE_AT, BITE_AT + 0.04, 4.28, DEMERIT_AT);

    // 「+1」先像前几个一样往上冒，再像羽毛一样从耳朵外侧晃到脸旁边，不挡眼睛。
    const drift = rise(t, KNOCK_AT[SNACK_KNOCK] + 0.1, 3.72);
    p.snack = rise(t, KNOCK_AT[SNACK_KNOCK], KNOCK_AT[SNACK_KNOCK] + 0.12) * (t < BITE_AT ? 1 : 0);
    p.snackX = side * (24 + 52 * Math.sin(Math.min(1, drift * 1.7) * Math.PI / 2) + 5 * Math.sin(drift * TAU));
    p.snackY = lerp(-184, -112, drift) + 2.4 * Math.sin((t - 3.5) * 7) * drift;
    p.gulp = rise(t, 3.87, BITE_AT);

    const held = grip(side, lift);
    p.mallet = held.angle;
    const club = hand(held.x, held.y, up);
    // 另一只爪子立在胸前。咽下去才看见「功德-1」，赶紧拿它捂嘴。嘴的位置因猫而异，由渲染器对准。
    const palm = hand(-side * 9, -49 - 1.6 * hit, up);
    p.hush = guilt;
    if (side > 0) { p.right = club; p.left = palm; p.reachL = guilt; }
    else { p.left = club; p.right = palm; p.reachR = guilt; }

    p.headX = side * (6 * spot - 9 * coil + 13 * lunge - 3 * innocent) + 2.2 * manic * Math.sin(t * 21);
    p.headY = 3.4 * hit - 2 * calm - 3 * coil + 5 * lunge - 5 * guilt + 1.6 * chew;
    p.tilt = side * (0.06 * manic * Math.sin(t * 10.5) - 0.1 * spot + 0.16 * lunge + 0.12 * innocent);
    p.chin = 0.13 * calm + 0.11 * hit - 0.16 * coil - 0.12 * guilt + 0.06 * chew;
    p.turn = side * (0.5 * spot + 0.24 * lunge - 0.34 * innocent);
    p.gazeX = side * (lerp(0.45, 0.95, drift) * spot - 0.85 * innocent);
    p.gazeY = lerp(-0.95, -0.05, drift) * spot - 0.95 * guilt * (1 - innocent);
    p.mouth = 0.95 * hold(t, 3.8, 3.9, 3.95, BITE_AT) + 0.2 * Math.max(0, chew);
    p.ears = 0.16 * hit - 0.1 * spot + 0.3 * guilt;
    p.shift = manic * 1.3 * Math.sin(t * 21);
    p.dip = 2.2 * hit + 3 * coil;
    p.bounce = -0.022 * hit - 0.03 * coil + 0.03 * lunge;
    p.tail = 0.22 * manic * Math.sin(t * 10.5) + 0.24 * coil - 0.3 * guilt;
    p.bell = 0.3 * lunge + 0.12 * hit;

    for (const at of KNOCK_AT.slice(0, SNACK_KNOCK + 1)) p.merit += rise(t, at, at + 0.14) / (SNACK_KNOCK + 1);
    p.low = 1 - rise(trick.headroom ?? 250, 190, 228);
    // 换成猫身坐标。贴边时猫朝屏幕里，靠墙的是背后那一侧。
    p.wall = (trick.wall ?? Infinity) / SUMI_SCALE;
  } else if (id === 'soulOut') {
    const inhale = hold(t, 0.35, 0.88, 0.98, 1.24);
    const slump = hold(t, 1, 1.5, SNATCH_AT - 0.05, 3.5);
    const pull1 = hold(t, 3.4, 3.57, 3.6, 3.71), pull2 = hold(t, 3.72, 3.91, 3.96, 4.08);
    const yank = pull1 + pull2;
    const gulp = beat(t, SLURP_AT - 0.04, 4.16, 4.44);
    const jolt = hold(t, 4.16, 4.22, 4.3, 4.56) * Math.sin((t - 4.16) * TAU * 14);
    const hic = beat(t, HICCUP_AT - 0.05, HICCUP_AT + 0.05, HICCUP_AT + 0.3);
    const shy = hold(t, HICCUP_AT - 0.02, HICCUP_AT + 0.12, 5, 5.24);
    const spot = hold(t, SNATCH_AT - 0.03, SNATCH_AT + 0.12, 3.9, 4.12);

    p.low = 1 - rise(trick.headroom ?? 250, 190, 228);
    // 点到灵魂时，它从当时所在的位置被揪回来。
    const free = soulPath(Math.min(t, trick.poppedAt ?? SNATCH_AT, SNATCH_AT), side, p.low);
    const caught = 0.5 * rise(t, 3.4, 3.58) - 0.12 * hold(t, 3.58, 3.68, 3.7, 3.8) + 0.5 * rise(t, 3.72, 3.92);
    const hop = beat(t, SNATCH_AT, SNATCH_AT + 0.09, 3.44);
    p.soulX = lerp(free.x, side * 60, caught);
    p.soulY = lerp(free.y, -134, caught) - lerp(9, 4, p.low) * hop;
    const slurp = rise(t, SLURP_AT, 4.16);
    p.soulOut = (trick.poppedAt === undefined ? rise(t, 1.3, 2.1) : Math.max(rise(trick.poppedAt, 1.3, 2.1), rise(t, SNATCH_AT, 3.4))) * (1 - slurp);
    p.soul = t < 4.17 ? lerp(0.2, 1, p.soulOut) * rise(t, 1.28, 1.42) : 0;
    p.strain = yank * (1 - slurp);
    p.startle = spot;
    p.leash = t >= SNATCH_AT && t < SLURP_AT ? 1 : 0;

    const regrip = rise(t, 3.6, 3.71);
    const up = t < 4.4 ? hold(t, SNATCH_AT - 0.14, SNATCH_AT, 4, 4.26) : shy;
    const paw = hand(side * (62 - 12 * pull1 - 14 * pull2), -98 + 30 * pull1 + 3 * regrip + 30 * pull2, up);
    // 打嗝又漏出一小缕，赶紧用同一只爪子捂住。
    p.palm = side;
    p.hush = t < 4.4 ? 0 : 1;
    if (side > 0) { p.right = paw; p.reachR = up; }
    else { p.left = paw; p.reachL = up; }

    p.headX = 2 * slump * Math.sin(1.2 * t) - side * 2.5 * yank;
    p.headY = -4 * inhale + 10 * slump + 5 * yank - 6 * gulp - 3 * hic;
    p.tilt = slump * (side * 0.08 + 0.05 * Math.sin(2.4 * t)) + side * (0.07 * yank + 0.12 * shy);
    p.chin = -0.14 * inhale + 0.2 * slump + 0.06 * yank - 0.15 * gulp - 0.1 * hic;
    p.turn = side * 0.16 * spot;
    p.gazeX = side * 0.1 * spot;
    p.gazeY = -0.35 * inhale + 0.25 * slump - 0.75 * spot;
    p.mouth = 0.4 * hold(t, 1.02, 1.28, 1.6, 1.9) + 0.26 * hold(t, 1.5, 1.8, SLURP_AT - 0.06, SLURP_AT + 0.04) +
      0.55 * hold(t, SLURP_AT - 0.04, SLURP_AT + 0.04, 4.12, 4.2) + 0.28 * beat(t, HICCUP_AT - 0.04, HICCUP_AT + 0.03, HICCUP_AT + 0.16);
    p.fold = 0.5 * inhale + 0.25 * slump;
    p.ears = 0.5 * slump + 0.25 * beat(t, SNATCH_AT - 0.06, SNATCH_AT + 0.06, SNATCH_AT + 0.34) - 0.12 * gulp;
    p.shift = -side * 2 * yank + 2.2 * jolt;
    p.dip = -2 * inhale + 6 * slump + 3 * yank + 2 * gulp;
    p.bounce = 0.03 * inhale - 0.03 * slump - 0.02 * yank + 0.05 * gulp + 0.03 * hic;
    p.tail = -0.45 * slump + 0.3 * spot + 0.12 * jolt;
    p.bell = 0.35 * jolt + 0.2 * side * (pull1 - pull2);
  } else if (id === 'tableFlip') {
    const seat = hold(t, 0.62, 1, FLIP_AT - 0.06, FLIP_AT + 0.04);
    const rage = rise(t, 1.2, 1.95) * (1 - rise(t, FLIP_AT, FLIP_AT + 0.06));
    const shake = rage * Math.sin(t * TAU * 16);
    const grab = hold(t, 1.84, 1.97, FLIP_AT, FLIP_AT + 0.08);
    const burst = hold(t, FLIP_AT, FLIP_AT + 0.12, 2.86, 3.12);
    const calm = hold(t, 2.95, 3.3, 3.5, 3.9);
    const fetch = hold(t, 3.38, 3.64, 4.02, 4.42);
    const polite = hold(t, 4.36, 4.52, 4.98, 5.28);
    p.fury = hold(t, 1.4, 1.56, FLIP_AT + 0.3, FLIP_AT + 0.5);

    // 地方不够时少飞一点，不让桌子落到窗沿外面。
    const land = clamp((trick.room ?? Infinity) / SUMI_SCALE - TABLE.width, 50, TABLE.land);
    const u = clamp((t - FLIP_AT) / (CRASH_AT - FLIP_AT), 0, 1);
    const right = rise(t, 3.66, 3.9), back = rise(t, 3.96, 4.4);
    const rebound = t > CRASH_AT ? Math.sin(Math.PI * invLerp(CRASH_AT, CRASH_AT + 0.16, t)) : 0;
    p.table = hold(t, 0.28, 0.62, 5, 5.26);
    const arc = tableArc(u, side, land);
    p.tableLand = land;
    p.tableX = arc.x * (1 - back) + 0.9 * shake;
    // 半空中转一圈半，四脚朝天落地；扶正时再转半圈。
    p.tableA = side * Math.PI * (3 * rise(u, 0.02, 0.9) - right);
    // 歪着的时候由最低的桌角着地。
    const prop = Math.abs(Math.cos(p.tableA)) * TABLE.half + Math.abs(Math.sin(p.tableA)) * TABLE.width;
    p.tableY = Math.min(arc.y, -prop) - 8 * rebound;
    p.thud = beat(t, CRASH_AT - 0.01, CRASH_AT + 0.02, CRASH_AT + 0.12) + 0.5 * beat(t, 3.86, 3.9, 4);

    const pat = PAT_AT.reduce((v, at) => v + beat(t, at - 0.09, at - 0.045, at), 0);
    const near = hold(t, 0.5, 0.86, 2.9, 3.14) + rise(t, 3.4, 3.64) * (1 - rise(t, 5.04, 5.4));
    const far = hold(t, 0.5, 0.86, 2.9, 3.14) + hold(t, 4.3, 4.5, 5.04, 5.4);
    const edge = (d: number): Vec2 => ({
      x: d * lerp(lerp(18, 26, grab), 36, burst),
      y: lerp(lerp(-30, -17, grab), -70, burst) + 0.8 * shake,
    });
    const lead = edge(side), rest = edge(-side);
    if (t > 3.2) {
      // 够到桌腿，扶正，再按着桌面拖回身前。
      lead.x = p.tableX - side * lerp(20, -18, back);
      lead.y = lerp(-22, -31, right) - 12 * Math.sin(Math.PI * right) - 7 * pat;
      rest.y = -31;
    }
    const nearHand = hand(lead.x, lead.y, near, 0.9 * burst), farHand = hand(rest.x, rest.y, far, 0.9 * burst);
    if (side > 0) { p.right = nearHand; p.left = farHand; p.reachR = p.reachL = burst; }
    else { p.left = nearHand; p.right = farHand; p.reachR = p.reachL = burst; }

    p.headX = side * 7 * fetch;
    p.headY = 6 * seat + 3 * grab - 6 * burst + 2 * polite;
    p.tilt = side * (0.07 * fetch + 0.1 * polite - 0.04 * calm);
    p.chin = 0.16 * seat + 0.05 * grab - 0.2 * burst;
    p.turn = side * (0.28 * burst * rise(t, 2.3, 2.5) + 0.4 * calm + 0.4 * fetch);
    p.gazeX = side * (0.7 * hold(t, FLIP_AT, 2.3, 4, 4.4));
    p.gazeY = 0.8 * seat * (1 - 0.7 * rage) - 0.5 * beat(t, FLIP_AT, FLIP_AT + 0.24, CRASH_AT) + 0.5 * hold(t, 2.5, 2.65, 4.1, 4.4);
    p.mouth = 0.7 * hold(t, FLIP_AT - 0.02, FLIP_AT + 0.06, 2.75, 2.95);
    p.fold = 0.9 * hold(t, 3, 3.16, 3.24, 3.42) + 0.12 * rage;
    p.ears = 0.65 * rage - 0.1 * burst;
    p.shift = 1.2 * shake + side * 4 * fetch;
    p.dip = 3 * seat + 4 * grab - 1.5 * burst;
    p.bounce = -0.02 * grab + 0.05 * beat(t, FLIP_AT, FLIP_AT + 0.12, 2.5);
    p.tail = 0.35 * rage + 0.45 * burst;
    p.bell = 0.2 * shake + 0.3 * burst * Math.exp(-(t - FLIP_AT) * 4);
  } else if (id === 'chinUp') {
    const low = 98, high = 48;
    const slide = rise(t, 0.62, 1.05), climb = rise(t, 6.5, 7.02);
    const settle = t > 1.05 ? 5 * Math.exp(-6 * (t - 1.05)) * Math.sin(19 * (t - 1.05)) : 0;
    p.helped = trick.poppedAt !== undefined;
    const first = hold(t, 1.42, PULL_AT[0], 2.08, 2.5), second = hold(t, 2.62, PULL_AT[1], 3.34, 3.82);
    const strain = hold(t, 3.95, 4.3, STUCK_SPAN[1] - 0.12, STUCK_SPAN[1]);
    const quiver = strain * Math.sin(t * TAU * 11);
    const boost = p.helped ? rise(t, STUCK_SPAN[1], STUCK_SPAN[1] + 0.24) : 0;
    const give = p.helped ? 0 : rise(t, 5.95, 6.4);
    const third = 0.44 * rise(t, 3.95, 4.4) + 0.62 * boost - 0.3 * give;
    const pull = first + second + third;
    p.drop = slide * lerp(lerp(low, high, pull) + 0.7 * quiver, 0, climb) + settle - 5 * beat(t, 6.8, 7.02, 7.2);
    p.swing = 0.035 * slide * (1 - climb) * Math.sin(t * 2.3) + 0.012 * quiver;
    const holdOn = hold(t, 0.3, 0.56, 6.94, 7.14);
    p.gripL = { x: -GRIP.pull, y: GRIP.y, weight: holdOn };
    p.gripR = { x: GRIP.pull, y: GRIP.y, weight: holdOn };
    // 心虚地左右看一眼，没人看见就算三个。
    const peek = p.helped ? 0 : hold(t, 4.95, 5.1, 5.35, 5.5);
    const flex = hold(t, 7.2, 7.44, 7.98, 8.3);
    const pump = Math.sin((t - 7.44) * TAU / 0.36) * flex;
    if (t > 7.17) {
      p.left = hand(-49, -82 + 4 * pump, flex);
      p.right = hand(49, -82 - 4 * pump, flex);
    }
    p.feet = clamp(p.drop / 30, 0, 1);
    const kick = 3 + 9 * strain + 5 * (first * (1 - rise(t, 1.95, 2.1)) + second * (1 - rise(t, 3.2, 3.4)));
    const beatKick = Math.sin(t * (strain > 0.2 ? 27 : 9)) * kick;
    p.stepL = { x: 11 * p.feet, y: p.feet * (6 + 0.5 * beatKick) };
    p.stepR = { x: -11 * p.feet, y: p.feet * (6 - 0.5 * beatKick) };
    p.dip = 3 * hold(t, 0.4, 0.6, 0.7, 0.95) - 7 * slide * (1 - climb) * (1 - clamp(pull, 0, 1));
    p.strain2 = strain;
    p.headX = 1.1 * quiver;
    p.headY = -3 * clamp(pull, 0, 1) + 4 * strain;
    p.tilt = 0.05 * Math.sin(t * 2.3) * slide + side * 0.13 * flex;
    p.turn = 0.75 * Math.sin((t - 4.95) * TAU / 0.62) * peek;
    p.gazeX = Math.sin((t - 4.95) * TAU / 0.62) * peek;
    p.gazeY = 0.7 * hold(t, 0.3, 0.5, 0.95, 1.2) - 0.5 * hold(t, 1.2, 1.4, 1.7, 1.95);
    p.chin = -0.16 * clamp(pull, 0, 1) - 0.12 * flex;
    p.fold = 0.55 * strain * (1 - rise(t, 4.85, 5)) + 0.4 * (beat(t, 1.6, 1.86, 2.02) + beat(t, 2.85, 3.1, 3.3));
    p.ears = 0.55 * strain + 0.2 * (first + second);
    p.mouth = 0.22 * hold(t, STUCK_SPAN[1], STUCK_SPAN[1] + 0.1, 6, 6.2);
    p.bounce = 0.05 * boost * (1 - rise(t, 5.9, 6.2)) - 0.05 * beat(t, 6.98, 7.06, 7.24);
    p.tail = 0.3 * flex;
    p.bell = 0.3 * settle / 5 + 0.25 * quiver;
  } else if (id === 'airDry') {
    const off = DRY_SPAN[1], loose = trick.pin ?? (-side as 1 | -1), held = -loose;
    // 夹子一崩开，之前的晃动和拉长都停在那一刻，再从那里接着荡。
    const calm = Math.min(t, trick.poppedAt ?? off), u = Math.max(0, t - off);
    const slide = rise(t, 0.5, 0.95), climb = rise(t, 6.8, 7.3);
    // 只剩一只夹子时身子斜着荡出去，拉长的部分先弹回来一截。
    const stretch = rise(calm, 1.6, 4) * (1 - (t < off ? 0 : 0.85 * rise(t, off, off + 0.22)));
    const settle = t > 0.95 ? 4 * Math.exp(-6 * (t - 0.95)) * Math.sin(19 * (t - 0.95)) : 0;
    p.drop = slide * (74 + 29 * stretch) * (1 - climb) + settle - 5 * beat(t, 7.08, 7.3, 7.46);
    p.dip = -34 * stretch * (1 - climb);
    const breeze = rise(calm, 1.8, 3) * (0.055 + 0.05 * rise(calm, 3, 4.4)) * Math.sin(calm * 2.7);
    const alone = t < off ? 0 : (1 - Math.exp(-2.6 * u) * Math.cos(7.2 * u)) * (1 - rise(t, 6.2, 6.62));
    p.pivot = held * GRIP.dry * (t < off ? 0 : rise(t, off, off + 0.16) * (1 - rise(t, 6.4, 6.7)));
    p.swing = (breeze * Math.exp(-3 * u) + (trick.sway ?? 0) * slide * (1 - rise(t, 6.2, 6.7))) - held * 0.36 * alone;
    const arrive = rise(t, 0.28, 0.5), release = 1 - rise(t, 7.2, 7.4);
    const steady = arrive * release;
    const lost = t < off ? 0 : hold(t, off, off + 0.12, 6.26, 6.5);
    const flail = hand(loose * (50 + 4 * Math.sin(t * 9)), -66 + 9 * Math.sin(t * 14), lost, 0.9 * lost);
    const slack = { x: loose * GRIP.dry, y: GRIP.y, weight: steady * (1 - lost) };
    const firm = { x: held * GRIP.dry, y: GRIP.y, weight: steady };
    if (loose > 0) { p.right = flail; p.gripR = slack; p.gripL = firm; }
    else { p.left = flail; p.gripL = slack; p.gripR = firm; }
    p.pins = t < 6.8 ? 1 : 1 - rise(t, 6.8, 7);
    p.loose = loose;
    p.feet = clamp(p.drop / 30, 0, 1);
    const kick = 11 * lost * Math.sin(t * 19), sway = 2 * Math.sin(t * 2.7 - 0.8);
    p.stepL = { x: 12 * p.feet, y: p.feet * (6 + 0.5 * kick + sway) };
    p.stepR = { x: -12 * p.feet, y: p.feet * (6 - 0.5 * kick - sway) };
    const limp = hold(calm, 1.7, 2.5, 90, 91) * (1 - rise(t, off, off + 0.14));
    const shake = hold(t, DRY_SHAKE_AT, DRY_SHAKE_AT + 0.1, 8, 8.18);
    const twist = shake * Math.sin((t - DRY_SHAKE_AT) * TAU * 6.5);
    p.drip = t < off ? rise(t, 1.2, 1.6) : 0;
    p.shake = shake;
    p.headX = 4 * twist - 14 * breeze * limp;
    p.headY = 9 * limp - 4 * lost;
    p.tilt = 0.2 * twist + side * 0.1 * limp - 0.8 * breeze * limp - held * 0.14 * lost;
    p.chin = 0.13 * limp;
    p.turn = 0.35 * twist + loose * 0.3 * lost;
    p.gazeX = loose * 0.8 * hold(t, off, off + 0.15, 5.9, 6.15) + side * (0.7 * beat(t, 0.95, CLIP_AT[0], 1.3) - 0.7 * beat(t, 1.28, CLIP_AT[1], 1.6));
    p.gazeY = -0.7 * lost - 0.6 * hold(t, 0.9, 1.05, 1.5, 1.7);
    p.fold = Math.max(0.9 * limp, 0.95 * shake);
    p.ears = 0.45 * limp + 0.5 * shake;
    p.mouth = 0.5 * hold(t, off + 0.02, off + 0.1, 5.7, 5.95);
    p.shift = 5 * twist;
    p.bounce = 0.035 * hold(t, 8.1, 8.3, 8.7, 9) - 0.05 * beat(t, 7.26, 7.34, 7.5);
    p.tail = 0.4 * twist;
    p.bell = 0.4 * twist + 0.3 * lost * Math.sin(t * 12);
  } else if (id === 'tightrope') {
    const done = ROPE_SPAN[1], lean = trick.sway ?? 0, u = Math.max(0, t - done);
    p.fell = trick.fellAt !== undefined;
    const walk = hold(t, 0.55, ROPE_SPAN[0], done, done + 0.25);
    const heading = trick.heading ?? 1;
    const foot = (phase: number): Vec2 => {
      const f = phase - Math.floor(phase), { share, reach } = FOOTHOLD;
      if (f < share) return { x: heading * lerp(reach, -reach, f / share), y: 0 };
      const swing = (f - share) / (1 - share);
      return { x: heading * lerp(-reach, reach, rise(swing, 0, 1)), y: -9 * Math.sin(Math.PI * swing) };
    };
    const step = trick.step ?? 0, l = foot(step), r = foot(step + 0.5);
    const bob = Math.sin(step * TAU);
    if (!p.fell) {
      const cheer = hold(t, done + 0.05, done + 0.35, 9.3, 9.6), bow = hold(t, 9.35, 9.65, 9.95, 10.25);
      const arms = hold(t, 0.12, 0.55, 10.35, 10.75);
      p.swing = lean;
      // 以歪过去的那只脚为支点，另一只脚跟着翘起来。
      p.pivot = clamp(lean * 110, -24, 24);
      p.feet = arms;
      p.stepL = { x: 10 * arms + l.x * walk, y: l.y * walk };
      p.stepR = { x: -10 * arms + r.x * walk, y: r.y * walk };
      // 哪边低，哪边的手就往上抬，和真的走钢丝一样。
      const high = hand(side * (63 - 5 * cheer), -72 - 9 * cheer - side * 30 * lean + 1.5 * bob * walk, arms);
      const wide = hand(-side * (60 - 8 * cheer), lerp(-62, -84, cheer) + 34 * bow + side * 34 * lean - 1.5 * bob * walk, arms, 0.8);
      if (side > 0) { p.right = high; p.left = wide; }
      else { p.left = high; p.right = wide; }
      p.parasol = rise(t, 0.36, 0.72) * (1 - rise(t, 10.15, 10.45));
      p.parasolX = high.x;
      p.parasolY = high.y;
      p.parasolA = side * (0.26 + 0.06 * cheer) - 0.7 * lean + 0.03 * Math.sin(t * 5);
      const alarm = rise(Math.abs(lean), 0.2, 0.42);
      p.shift = 9 * lean + 1.6 * bob * walk;
      p.dip = -5 * walk + 5 * alarm + 9 * bow - 3 * cheer;
      p.headX = -13 * lean + 1.6 * bob * walk;
      p.headY = 12 * bow - 2 * cheer;
      p.tilt = -0.45 * lean + side * 0.1 * cheer;
      p.turn = heading * 0.22 * walk * (1 - alarm);
      p.gazeX = heading * 0.55 * walk * (1 - alarm) + clamp(lean * 2.4, -1, 1) * alarm;
      p.gazeY = 0.65 * walk * (1 - 0.4 * alarm) - 0.3 * cheer;
      p.chin = 0.08 * walk - 0.16 * cheer + 0.24 * bow;
      p.fold = 0.9 * hold(t, 9.45, 9.62, 9.9, 10.1);
      p.ears = 0.6 * alarm;
      p.mouth = 0.3 * hold(t, done, done + 0.12, 9.1, 9.3) + 0.2 * alarm * walk;
      p.bounce = 0.04 * beat(t, done, done + 0.18, done + 0.45);
      p.tail = -0.6 * lean;
      p.bell = 0.5 * lean;
    } else {
      const slip = rise(t, done, done + 0.2), climb = rise(t, 9.75, 10.27);
      const kicking = hold(t, done + 0.1, done + 0.3, 9.6, 9.8), shy = hold(t, 10.2, 10.4, 10.7, 10.95);
      const settle = u > 0.2 ? 5 * Math.exp(-6 * (u - 0.2)) * Math.sin(19 * (u - 0.2)) : 0;
      const holdOn = rise(t, done, done + 0.1) * (1 - rise(t, 10.16, 10.36));
      p.drop = slip * 88 * (1 - climb) + settle - 5 * beat(t, 10.05, 10.27, 10.42);
      p.swing = lean * Math.exp(-3.2 * u) * Math.cos(6 * u);
      p.pivot = clamp(lean * 110, -24, 24) * (1 - slip);
      p.gripL = { x: -GRIP.pull, y: GRIP.y, weight: holdOn };
      p.gripR = { x: GRIP.pull, y: GRIP.y, weight: holdOn };
      p.left = hand(-60, -62, 1 - rise(t, done, done + 0.14));
      p.right = hand(60, -62, 1 - rise(t, done, done + 0.14));
      p.feet = Math.max(1 - slip, clamp(p.drop / 30, 0, 1));
      const kick = 12 * kicking * Math.sin(t * 21);
      const out = p.feet * (1 - climb);
      p.stepL = { x: 11 * out, y: slip * out * (6 + 0.5 * kick) };
      p.stepR = { x: -11 * out, y: slip * out * (6 - 0.5 * kick) };
      // 小伞留在半空，自己慢慢飘走。
      p.parasol = 1 - rise(t, 9.5, 10);
      p.parasolX = side * (63 + 14 * u) + lean * 80 + 9 * Math.sin(u * 3.2);
      p.parasolY = -72 - 26 * u * (1 - 0.18 * u);
      p.parasolA = side * 0.26 * Math.exp(-2 * u) + 0.28 * Math.sin(u * 3.2);
      p.headY = -3 * kicking;
      p.gazeX = side * 0.7 * hold(t, 8.7, 8.95, 9.4, 9.65) - side * 0.8 * shy;
      p.gazeY = -0.8 * hold(t, 8.7, 8.95, 9.4, 9.65) + 0.6 * beat(t, done, done + 0.2, 8.75);
      p.tilt = 0.05 * Math.sin(t * 17) * kicking - side * 0.12 * shy;
      p.turn = -side * 0.4 * shy;
      p.mouth = 0.6 * hold(t, done, done + 0.08, 8.75, 9);
      p.ears = 0.5 * kicking;
      p.bounce = -0.05 * beat(t, 10.23, 10.31, 10.47);
      p.bell = settle / 9;
    }
  } else if (id === 'hairballFortune') {
    let prep = 0, push = 0, swing = 0;
    COUGH_AT.forEach((at, i) => {
      prep += beat(t, at - 0.32, at - 0.08, at + 0.02);
      const hit = beat(t, at - 0.05, at + 0.07, at + 0.32) * (0.72 + 0.2 * i);
      push += hit;
      swing += hit * (i % 2 ? -1 : 1);
      p.mouth += (0.4 + 0.1 * i) * beat(t, at - 0.04, at + 0.05, at + 0.17);
    });
    const coil = beat(t, 2.14, SPIT_AT - 0.02, 2.66);
    const spit = beat(t, SPIT_AT, SPIT_AT + 0.08, 2.86);
    const look = hold(t, 2.58, 2.8, 3.3, 3.55);
    const read = hold(t, 3.5, 3.7, SHOW_AT - 0.06, SHOW_AT + 0.16);
    const show = hold(t, SHOW_AT, SHOW_AT + 0.2, 4.76, 5);
    const nod = beat(t, 4, 4.13, 4.27) + beat(t, 4.27, 4.4, 4.56);
    const tap = hold(t, 4.78, 4.96, 5.06, 5.36);

    p.ballOut = invLerp(SPIT_AT + 0.02, 2.72, t);
    p.ball = t < SPIT_AT + 0.02 ? 0 : (0.55 + 0.45 * rise(p.ballOut, 0, 0.4)) * (1 - rise(t, 5.18, 5.24));
    const hop = Math.sin(Math.PI * invLerp(2.72, 2.86, t)) * 9 + Math.sin(Math.PI * invLerp(2.86, 2.95, t)) * 3;
    p.ballX = side * (28 + 12 * invLerp(2.72, 2.95, t));
    p.ballY = -8 - hop;
    p.crack = hold(t, CRACK_AT, CRACK_AT + 0.16, 5.04, 5.16);

    p.slip = hold(t, 3.28, 3.62, 4.98, 5.18);
    p.slipX = side * lerp(40, SLIP.x, p.slip);
    p.slipY = lerp(-12, SLIP.y, p.slip) - 8 * Math.sin(Math.PI * p.slip);
    const hang = Math.max(0, t - 3.5);
    p.slipA = side * (0.2 * Math.exp(-3.2 * hang) * Math.sin(9 * hang) + 0.025 * Math.sin(2.6 * t));
    p.fortune = trick.fortune ?? 0;
    // 重抽时签条绕着竖轴翻一面，翻过来就是新的字。
    if (trick.redrawnAt !== undefined) {
      const turn = t - trick.redrawnAt;
      p.slipFlip = 1 - Math.exp(-turn * 11) * Math.cos(turn * 16);
      p.slipA += side * 0.1 * Math.exp(-turn * 5) * Math.sin(turn * 14);
    }

    const flare = hold(t, SPIT_AT, SPIT_AT + 0.08, 2.72, 2.98);
    const brace = (d: number) => hand(d * 24, -46, flare, 0.6);
    p.left = brace(-1);
    p.right = brace(1);
    if (t > 3) {
      const paw = hand(side * (SLIP.x - SLIP.w / 2 - 9), -88 + 3 * beat(t, 4.9, 4.98, 5.1), tap, 0.5 * tap);
      if (side > 0) { p.right = paw; p.reachR = tap; }
      else { p.left = paw; p.reachL = tap; }
    }

    p.headX = side * (3.5 * push + 3 * look);
    p.headY = 5 * prep + 10 * push + 10 * coil - 6 * spit + 3 * nod + 2 * look;
    p.tilt = side * (0.07 * swing + 0.1 * read - 0.06 * show);
    p.chin = 0.14 * prep + 0.1 * push + 0.12 * coil - 0.18 * spit + 0.15 * look + 0.17 * nod;
    p.turn = side * (0.15 * prep + 0.25 * look + 0.4 * read);
    p.gazeX = side * (0.6 * look + 0.9 * read);
    p.gazeY = 0.9 * look - 0.2 * read + 0.2 * prep;
    p.mouth += 0.7 * hold(t, SPIT_AT - 0.02, SPIT_AT + 0.04, 2.48, 2.6);
    p.fold = Math.min(0.95, 0.8 * push + 0.25 * prep + 0.7 * beat(t, 2.24, SPIT_AT, 2.54));
    p.ears = 0.25 * prep + 0.5 * push + 0.35 * coil;
    p.shift = side * 1.5 * push;
    p.dip = 3 * prep + 6 * push + 6 * coil - 1.5 * spit;
    p.bounce = -0.045 * push - 0.03 * coil + 0.045 * spit;
    p.tail = 0.4 * swing - 0.3 * coil + 0.2 * show;
    p.bell = 0.3 * swing + 0.25 * spit;
  } else {
    const up = hold(t, 0.12, 0.64, 2.66, 3.33);
    const close = hold(t, 0.99, 1.38, 1.96, 2.35);
    const rock = Math.sin((t - 1.32) * TAU / 0.56) * hold(t, 1.21, 1.42, 1.79, 2.02);
    const launch = beat(t, 1.98, 2.32, 2.78);
    const wind = beat(t, 1.66, 1.99, 2.27);
    const span = 23 - (23 - 9 * pawScale) * close + 13 * launch;
    const y = -34 + 12 * wind - 17 * launch;
    const offer = (d: number) => hand(d * span + rock * 6, y + d * rock * 2, up, 0.87 * launch);
    p.left = offer(-1);
    p.right = offer(1);
    const u = clamp((t - TOSS_AT) / 1.39, 0, 1);
    p.flight = u;
    p.star = hold(t, 0.48, 0.9, 1.06, 1.38) + hold(t, 2.06, 2.28, 3.36, 3.7);
    p.low = 1 - rise(trick.headroom ?? 250, 190, 228);
    const arc = starArc(u, side, p.low);
    p.starX = arc.x;
    p.starY = lerp(y - 4, arc.y, rise(u, 0, 0.08));
    const track = 1 - rise(t, 3.48, 4.12);
    p.headX = 5.5 * rock + 9 * p.starX / 90 * track;
    p.headY = 3 * close - 5 * launch;
    p.tilt = 0.12 * rock - side * 0.26 * beat(t, 2.34, 2.94, 3.97);
    p.turn = 0.63 * p.starX / 90 * track;
    p.chin = 0.2 * up - 0.34 * hold(t, 2.24, 2.92, 3.58, 4.06);
    p.gazeX = p.starX / 90 * track;
    p.gazeY = (0.92 * up - 1.05 * rise(u, 0.12, 0.65)) * track;
    p.shift = rock * 2;
    p.dip = 5 * close + 5 * wind - 2 * launch;
    p.ears = 0.3 * wind;
    p.tail = 0.26 * rock - 0.3 * launch;
    p.bell = -0.28 * rock;
  }
  return p;
}

export type TrickPose = ReturnType<typeof trickPose>;
