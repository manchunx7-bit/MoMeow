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
  // 右侧从太阳穴到下巴，左侧反向走同一组曲线。
  const arc: number[][] = [];
  if (b.fluffyContour) {
    arc.push([49, -1, cheek + 2, 4, cheek + tuft, 6 - lift],
      [cheek + 4, 9, cheek + 3, 10, cheek, 10],
      [cheek + 1, 13, cheek + tuft, 16, cheek + tuft * 1.4, 16 - lift],
      [cheek + 4, 19, cheek, 20, cheek - 2, 19],
      [cheek - 1, 22, cheek, 24, cheek + 2, 25],
      [46, 27, 43, 27, 39, 27], [37, 30, 37, 31, 38, 32],
      [28, 32, 23, 41, 0, 41]);
  } else if (b.cheekFluff < 0.9) {
    const width = cheek + tuft * 0.86;
    arc.push([49, -2, width + 2, 6, width, 14 - lift],
      [width - 3, 30, 24, 40, 0, 40]);
  } else {
    arc.push([49, -1, cheek - 1.2, 5, cheek + tuft * 1.45, 9 - lift],
      [cheek + tuft * 0.8, 11.6, cheek - 0.8, 12.7],
      [cheek - 0.4, 16, cheek + tuft * 0.85, 20.5 - lift * 0.65],
      [cheek - 0.5, 22.6, cheek - 3.2, 22], [37, 34, 17, 40, 0, 40]);
  }
  for (const [x, y, u, v, a, z] of arc) {
    if (a === undefined) p.quadraticCurveTo(x, y, u, v);
    else p.bezierCurveTo(x, y, u, v, a, z);
  }
  for (let i = arc.length - 1; i >= 0; i--) {
    const [x, y, u, v, a] = arc[i];
    const prev = arc[i - 1];
    const px = prev ? -prev[prev.length - 2] : -48, py = prev ? prev[prev.length - 1] : -8;
    if (a === undefined) p.quadraticCurveTo(-x, y, px, py);
    else p.bezierCurveTo(-u, v, -x, y, px, py);
  }
  p.closePath();
  const skull = new Path2D();
  skull.addPath(p, new DOMMatrix([aspect, 0, 0, height, 0, 0]));
  return skull;
}
