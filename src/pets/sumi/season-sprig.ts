import { TAU } from '../../core/math';

/** 秋冬从窗沿上摘下来、别在耳边的小东西：菊花、枫叶、蜡梅、冬青红果。原点在别住的地方。 */
export function drawSeasonSprig(ctx: CanvasRenderingContext2D, kind: string) {
  const oval = (x: number, y: number, rx: number, ry: number, rot = 0) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
    ctx.fill();
  };
  const ring = (n: number, r: number, w: number, color: string, turn = 0, x = 0, y = 0) => {
    ctx.fillStyle = color;
    for (let i = 0; i < n; i++) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((i / n) * TAU + turn);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.58, w, r * 0.5, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  };
  ctx.strokeStyle = 'rgba(80,40,10,0.22)';
  ctx.lineWidth = 0.6;
  if (kind === 'mum') {
    ctx.fillStyle = '#7f9a4c';
    for (const side of [-1, 1]) oval(side * 6, 4, 5, 2.3, side * 0.5);
    ring(14, 8.4, 1.35, '#dc921f');
    ring(12, 6.8, 1.3, '#f7c53b', 0.2);
    ring(8, 4, 1.1, '#ffd968');
    ctx.fillStyle = '#c9851c';
    oval(0, 0, 1.5, 1.5);
    return;
  }
  if (kind === 'maple') {
    ctx.rotate(-0.35);
    ctx.fillStyle = '#d95232';
    ctx.strokeStyle = 'rgba(110,30,14,0.55)';
    const half = [[0, -1.15], [0.2, -0.62], [0.5, -0.78], [0.44, -0.4], [1.02, -0.36], [0.72, -0.06], [0.84, 0.2], [0.3, 0.16], [0.07, 0.34]];
    ctx.beginPath();
    for (const [x, y] of half) ctx.lineTo(x * 9, y * 9);
    for (const [x, y] of [...half].reverse()) ctx.lineTo(-x * 9, y * 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,214,150,0.75)';
    ctx.beginPath();
    for (const [x, y] of [[0, -8.4], [5.6, -3.4], [-5.6, -3.4], [3.4, -5.4], [-3.4, -5.4]]) {
      ctx.moveTo(0, 1.6);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = '#9a4a30';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.quadraticCurveTo(0.6, 5, 2, 7);
    ctx.stroke();
    return;
  }
  if (kind === 'wintersweet') {
    ctx.strokeStyle = '#7c5b48';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-9, 5.5);
    ctx.quadraticCurveTo(0, 3, 10, -4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(158,108,14,0.42)';
    ctx.lineWidth = 0.55;
    for (const [x, y, r] of [[-5.6, 2.4, 4.6], [6.2, -4, 4.2], [0.3, -1.2, 6]]) {
      ring(6, r, r * 0.34, '#fbe07a', x, x, y);
      ring(5, r * 0.66, r * 0.26, '#f3bd35', x + 0.5, x, y);
      ctx.fillStyle = '#96412f';
      oval(x, y, r * 0.2, r * 0.2);
    }
    return;
  }
  // 冬青：两片带刺的叶子托着三颗红果
  ctx.strokeStyle = 'rgba(18,60,36,0.45)';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * 1.22);
    ctx.fillStyle = side > 0 ? '#3f8a55' : '#2c6b45';
    ctx.beginPath();
    ctx.moveTo(0, 1);
    for (const [x, y] of [[1.4, -2], [3.8, -3], [2.4, -5.2], [4.2, -7], [2, -8.8], [0, -12], [-2, -8.8], [-4.2, -7], [-2.4, -5.2], [-3.8, -3], [-1.4, -2]]) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  for (const [x, y] of [[-2.8, 0.6], [2.8, 0.8], [0, -3]]) {
    ctx.fillStyle = '#b81f2e';
    oval(x, y, 3.1, 3.1);
    ctx.fillStyle = '#e23b45';
    oval(x - 0.3, y - 0.4, 2.3, 2.3);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    oval(x - 1, y - 1.2, 0.7, 0.55);
  }
}
