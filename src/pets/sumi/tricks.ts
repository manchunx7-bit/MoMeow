import { clamp, invLerp, lerp, TAU } from '../../core/math';
import { POP_AT, PRESS_AT, SQUISH_AT, TOSS_AT, TRICKS } from '../../core/tricks';
import type { PetState, Vec2 } from '../types';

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

function hand(x: number, y: number, weight: number, bean = 0): Hand {
  return { x, y, weight, bean };
}

/** 全部位置都在脚底坐标系内。只有起落过渡混合坐姿，两爪和道具共用接触轨迹。 */
type Motion = NonNullable<PetState['trick']> |
  { id: 'desk'; time: number; gesture: NonNullable<PetState['deskGesture']> };

export function trickPose(trick: Motion, side: number, pawScale: number) {
  const { id, time: t } = trick;
  const end = id === 'desk' ? Infinity : TRICKS[id].seconds;
  const weight = hold(t, 0, 0.34, end - 0.48, end);
  const p = {
    id, t, side, weight, headX: 0, headY: 0, tilt: 0, chin: 0, turn: 0,
    gazeX: 0, gazeY: 0, ears: 0, fold: 0, mouth: 0,
    shift: 0, dip: 0, tail: 0, bell: 0, bounce: 0,
    left: hand(0, 0, 0), right: hand(0, 0, 0),
    gum: 0, dough: 0, pressL: 0, pressR: 0, bulge: 0,
    star: 0, starX: 0, starY: 0, flight: 0, low: 0,
  };

  if (trick.id === 'desk') {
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
