import type { HeadPet } from '../types';
import type { Build } from './coat';
import { HEAD_RY } from './ear';

function fingerDent(x: number, pet: HeadPet | null) {
  if (!pet) return 0;
  const distance = (x - pet.side * 38) / 14;
  return Math.exp(-distance * distance) * pet.settle * (2 + 2 * pet.rub + Math.max(0, pet.push));
}

/** 帽口的落点位于头顶中央两段三次曲线上。 */
export function crownHeight(x: number, aspect: number, pet: HeadPet | null) {
  const side = x < 0 ? -1 : 1;
  const offset = Math.min(24, Math.abs(x) / aspect);
  // 这一段的 x 控制点为 0、9、16、24。一次牛顿迭代即可定位帽口落点。
  let t = offset / 24;
  t -= (t * (27 - 6 * t + 3 * t * t) - offset) / (27 - 12 * t + 9 * t * t);
  const u = 1 - t;
  const y = (at: number, rest: number) => rest + fingerDent(side * at * aspect, pet);
  return (u ** 3 * y(0, -HEAD_RY) + 3 * u * u * t * y(9, -HEAD_RY) +
    3 * u * t * t * y(16, -41) + t ** 3 * y(24, -37.5)) / Math.sqrt(aspect);
}

/** 额头贴着耳根，脸颊上的两绺毛沿下颌收向下巴。路径同时用于着色和遮挡。 */
export function makeSkull(b: Build, puff = 0, pet: HeadPet | null = null): Path2D {
  const aspect = b.headAspect;
  const height = 1 / Math.sqrt(aspect);
  const cheek = 49 + b.jowlFluff * 18;
  const tuft = 2.25 * b.cheekFluff + (b.fluffyContour ? 1.4 : 0) + puff * 7;
  const lift = puff * 4;
  const crown = (x: number, y: number) => y + fingerDent(x * aspect, pet);

  const p = new Path2D();
  p.moveTo(-48, -8);
  p.bezierCurveTo(-46, -22, -38, crown(-38, -33), -24, crown(-24, -37.5));
  p.bezierCurveTo(-16, crown(-16, -41), -9, crown(-9, -HEAD_RY), 0, crown(0, -HEAD_RY));
  p.bezierCurveTo(9, crown(9, -HEAD_RY), 16, crown(16, -41), 24, crown(24, -37.5));
  p.bezierCurveTo(38, crown(38, -33), 46, -22, 48, -8);
  p.bezierCurveTo(49, -1, cheek - 1.2, 5, cheek + tuft * 1.45, 9 - lift);
  p.quadraticCurveTo(cheek + tuft * 0.8, 11.6, cheek - 0.8, 12.7);
  p.quadraticCurveTo(cheek - 0.4, 16, cheek + tuft * 0.85, 20.5 - lift * 0.65);
  p.quadraticCurveTo(cheek - 0.5, 22.6, cheek - 3.2, 22);
  p.bezierCurveTo(37, 34, 17, 40, 0, 40);
  p.bezierCurveTo(-17, 40, -37, 34, -cheek + 3.2, 22);
  p.quadraticCurveTo(-cheek + 0.5, 22.6, -cheek - tuft * 0.85, 20.5 - lift * 0.65);
  p.quadraticCurveTo(-cheek + 0.4, 16, -cheek + 0.8, 12.7);
  p.quadraticCurveTo(-cheek - tuft * 0.8, 11.6, -cheek - tuft * 1.45, 9 - lift);
  p.bezierCurveTo(-cheek + 1.2, 5, -49, -1, -48, -8);
  p.closePath();
  const skull = new Path2D();
  skull.addPath(p, new DOMMatrix([aspect, 0, 0, height, 0, 0]));
  return skull;
}
