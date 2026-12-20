import { DeskPlay, invitations, rowY, slotY, smooth } from '../../core/desk-play';
import { TAU, lerp } from '../../core/math';
import { drawFishShape } from '../../core/fx';
import type { Vec2 } from '../types';

type C = CanvasRenderingContext2D;
const ink = '#463634', paper = '#fff9e9';
function edge(c: C, color = ink, width = 1.8) {
  c.lineJoin = c.lineCap = 'round';
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function oval(c: C, x: number, y: number, w: number, h: number, color: string) {
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, TAU);
  c.fillStyle = color;
  c.fill();
}

function cup(c: C, x: number, y: number, scale: number, roll = 0) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.rotate(roll);
  c.beginPath();
  c.moveTo(-22, -4);
  c.lineTo(-15, -37);
  c.quadraticCurveTo(0, -44, 15, -37);
  c.lineTo(22, -4);
  c.closePath();
  c.fillStyle = '#65c2af';
  c.fill();
  edge(c);
  oval(c, 0, -37, 15, 3, '#d1f7d5');
  edge(c);
  c.beginPath();
  c.roundRect(-24, -6, 48, 6, 3);
  c.fillStyle = paper;
  c.fill();
  edge(c);
  oval(c, 0, -17, 5, 3.7, paper);
  for (const i of [-1, 0, 1]) oval(c, i * 5, i ? -23 : -25, 1.8, 2.3, paper);
  c.restore();
}

function glyph(c: C, x: number, y: number, index: number, k = 1) {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  if (index === 0) {
    oval(c, 0, 4, 7, 5, ink);
    for (let i = 0; i < 4; i++) oval(c, (i - 1.5) * 6, i === 0 || i === 3 ? -2 : -6, 2.45, 3, ink);
  } else if (index === 1) {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = TAU * i / 10;
      c.lineTo(Math.sin(a) * (i % 2 ? 5 : 11), -Math.cos(a) * (i % 2 ? 5 : 11));
    }
    c.closePath();
    c.fillStyle = ink;
    c.fill();
  } else {
    oval(c, -4, 6, 5.7, 4.2, ink);
    c.beginPath();
    c.moveTo(0, 5); c.lineTo(0, -9); c.lineTo(8, -6); c.lineTo(8, -3); c.lineTo(0, -6);
    edge(c, ink, 3);
  }
  c.restore();
}

function disc(c: C, x: number, y: number, r: number, color: string, hot: boolean) {
  c.save();
  c.shadowBlur = 5;
  c.shadowColor = '#211c2038';
  c.shadowOffsetY = 2;
  oval(c, x, y, r, r, color);
  c.restore();
  edge(c, hot ? '#b55d22' : ink, hot ? 2.8 : 1.9);
  c.beginPath(); c.arc(x, y, r - 4, Math.PI * 1.18, Math.PI * 1.56);
  edge(c, '#ffffffa6', 2.1);
}

function steal(c: C, a: DeskPlay, p: Vec2 | null) {
  const end = a.phase === 'result', caught = end && !a.win;
  const rewind = caught ? smooth((a.time - .12) / .4) : 0;
  const x = lerp(a.fishX, a.center + a.side * 60, rewind);
  const dest = a.center - a.side * a.gap;
  const watch = a.phase === 'watch', warning = a.phase === 'warn';
  c.setLineDash([4, 5]);
  c.beginPath(); c.moveTo(dest, rowY); c.lineTo(x, rowY); edge(c, '#916443', 2);
  c.setLineDash([]);
  oval(c, dest, rowY - 1, 23, 9, '#8d573f');
  edge(c);
  const arc = end && a.win ? smooth(a.time / .39) : 0;
  if (arc < 1) drawFishShape(c, x, rowY - 6 - Math.sin(Math.PI * arc) * 30 + 21 * arc,
    a.side === 1 ? -.17 : Math.PI + .17, 1.13 - arc * .5);
  c.fillStyle = '#f6bc6b';
  c.beginPath();
  c.roundRect(dest - 23, rowY, 46, 21, [3, 3, 8, 8]); c.fill(); edge(c);
  glyph(c, dest, rowY + 10, 0, .72);
  if (!end) {
    const hx = a.iconX, hy = slotY(2);
    disc(c, hx, hy, a.pulling ? 16 : 19, watch ? '#ff9385' : warning ? '#ffcf64' : '#7de2bc',
      !!p && a.hit(p) !== null);
    glyph(c, hx, hy, 0, .93);
  }
  if (warning || watch || caught) {
    const bx = a.iconX, by = slotY(1) - 8;
    disc(c, bx, by, 15, warning ? '#ffdf6c' : '#ff8978', false);
    c.fillStyle = ink;
    c.font = 'bold 22px Segoe UI';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(warning ? '?' : '!', bx, by);
  }
}

export function drawDeskPlay(c: C, a: DeskPlay, pointer: Vec2 | null) {
  if (!a.visible) return;
  c.save();
  const hot = pointer ? a.hit(pointer) : null;
  if (!a.game) {
    c.globalAlpha *= smooth(a.offer);
    invitations.forEach((game, i) => {
      const x = a.iconX, y = slotY(i);
      c.save(); c.translate(x, y);
      const z = (.69 + .31 * a.offer) * (hot === game ? 1.09 : 1);
      c.scale(z, z);
      disc(c, 0, 0, 19, [ '#ffc4c0', '#cdf2e7', '#fff3bf' ][i], hot === game);
      if (i === 0) glyph(c, 0, 0, 2, 1.1);
      else if (i === 1) cup(c, 0, 11, .53, -.06);
      else drawFishShape(c, 0, 0, -.27, .8);
      c.restore();
    });
  } else {
    const result = a.phase === 'result';
    c.globalAlpha *= smooth(a.age / .16) * (result ? 1 - smooth((a.time - 1) / .36) : 1);
    if (a.game === 'fish') steal(c, a, pointer);
    if (a.game === 'cups') {
      for (const [i, r] of [0, 1, 2].map(i => [i, a.cups(i)] as const).sort((u,v) => u[1].y - v[1].y)) {
        const k = a.size;
        if (r.lift > 0) {
          c.save(); c.beginPath(); c.rect(r.x - 26, r.y - r.lift, 52, r.lift + 1); c.clip();
          if (r.correct) drawFishShape(c, r.x, r.y - 12 * k, -.15, k);
          else glyph(c, r.x, r.y - 11 * k, 0, k);
          c.restore();
        }
        c.save();
        c.translate(r.x, r.y - r.lift - (hot === i ? 3 : 0));
        c.scale(1, 1 - .22 * smooth(r.lift / 22));
        cup(c, 0, 0, k, r.roll);
        c.restore();
      }
    }
    if (a.game === 'music') {
      for (let i = 0; i < 3; i++) {
        const x = a.spot(i);
        const lit = a.note === i ? 1 - smooth(a.flash / .44) : 0;
        const y = rowY - lit * 4;
        disc(c, x, y, (20 + 2 * lit) * a.size, ['#ff9e98', '#ffda6d', '#79d9bf'][i], hot === i);
        if (lit > 0) {
          oval(c, x, y, 18 * a.size, 18 * a.size, 'rgba(255,255,241,' + lit * .86 + ')');
          c.save(); c.globalAlpha *= lit;
          disc(c, x, y - 38 - 40 * a.flash, 12, paper, false);
          glyph(c, x, y - 38 - 40 * a.flash, 2, .72); c.restore();
        }
        glyph(c, x, y, i, a.size);
      }
      for (let i = 0; i < a.target.length; i++) {
        const filled = a.phase === 'play' ? i <= a.currentNote : i < a.notes;
        oval(c, a.iconX, 146 + 14 * i, 4.7, 4.7, filled ? '#ffbf36' : paper);
        edge(c, ink, 1.4);
      }
    }
  }
  c.restore();
}
