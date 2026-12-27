import { lerp } from '../../core/math';
import type { Coat } from './coat';
import { mixColor } from './turn';

/** 身体的胖瘦：0 是标准身材，1 更圆更短腿。 */
export const FOLLOW_SHAPE = { chub: 1 };

/** 坐姿相对平常造型的比例：矮一截、肩和屁股都更圆。 */
export const FOLLOW_SEAT = { height: 0.84, base: 1.13, top: 1.24 };

const hex = (c: string) => Number.parseInt(c.slice(1), 16);

/** 跟随时躯干和四肢收成一个干净的底色，大腿和肚子不再分出色块。头、眼睛和花纹仍是原画。 */
export function followCoat(base: Coat, amount: number): Coat {
  if (!amount) return base;
  const flatten = (tones: Coat['torso'], weight: number, toward = tones[1]): Coat['torso'] => {
    const middle = hex(toward);
    const tint = (c: string) => mixColor(hex(c), middle, weight * amount);
    return [tint(tones[0]), tint(tones[1]), tint(tones[2])];
  };
  // 重点色的深脚掌是花色的一部分，不能一并抹掉。
  const leg = base.points ? 0.32 : 0.85;
  // 近侧腿和躯干同色，大腿才不会单独鼓出一块。
  const skin = base.points ? undefined : base.torso[1];
  return {
    ...base,
    torso: flatten(base.torso, 0.6),
    legs: {
      foreNear: flatten(base.legs.foreNear, leg, skin),
      hindNear: flatten(base.legs.hindNear, leg, skin),
      far: flatten(base.legs.far, leg),
    },
  };
}

/** 浅毛用暖褐细线收边，夜色毛用冷色亮边。 */
export const inkTone = (coat: Coat, alpha = 1) => coat.rimLight ? `rgba(160,165,216,${0.67 * alpha})` : `rgba(87,54,46,${0.62 * alpha})`;

export function drawInk(ctx: CanvasRenderingContext2D, path: Path2D, coat: Coat, amount: number, width: number) {
  if (amount <= 0) return;
  ctx.save();
  ctx.globalAlpha *= amount;
  ctx.strokeStyle = inkTone(coat);
  ctx.lineWidth = lerp(0.6, width, amount);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.stroke(path);
  ctx.restore();
}
