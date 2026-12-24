import { formatCompanionTime, TREASURE_META, type CompanionPanelState } from '../core/companion';
import { FLOWER_META, type FlowerSpecies } from '../core/garden';
import { isLook, LOOK_META } from '../core/season';
import { TAU } from '../core/math';
import { GROUND_Y, PET_X } from '../core/stage';
import { getPet } from '../pets/registry';
import type { PetState, TreasureId } from '../pets/types';
import { themeOf } from './themes';

export interface WeeklyTicket {
  cleanUrl: string;
  dataUrl: string;
  text: string;
  badgeTitle: string;
  /** 印章中心在小票高度上的位置（0–1）。有"AI 打工"栏时小票变长，出纸盖章动画按它对齐。 */
  stampTop: number;
}

/** 小票上的时长：不到一分钟按秒，不到一小时按分钟 */
function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} 秒`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} 分钟`;
  return `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
}

/** 本周 AI 打工明细。没让 AI 干过活就不出这一栏。 */
function aiRows(companion: CompanionPanelState): [string, string][] {
  const w = companion.week;
  if (!w.aiTasks && !w.aiToolCalls) return [];
  return [
    ['AI 干完的活', `${w.aiTasks} 个`],
    ['AI 打工时长', formatDuration(w.aiWorkSeconds)],
    ['让它等你批准', formatDuration(w.aiWaitSeconds)],
    ['最长的一单', formatDuration(w.aiLongestSeconds)],
    ['修好的报错', `${w.aiFixes} 次`],
    ['盖章的提交', `${w.aiCommits} 次`],
  ];
}

const FOCUS = { x: PET_X, y: GROUND_Y - 88, half: 68 };

function restingPose(): PetState {
  return {
    time: 0,
    activityTime: 1,
    activity: 'idle',
    expression: 'happy',
    facing: -1,
    lookAt: null,
    workGaze: null,
    moveSpeed: 0,
    airborne: 0,
    dragVelocity: { x: 0, y: 0 },
    purring: false,
    blush: 0.35,
    headPet: null,
    nuzzle: null,
    ledge: false,
    windowSlip: null,
    ledgePrank: null,
    fishing: null,
    peek: 0,
    skid: 0,
    spin: false,
    doze: 0,
  };
}

function weekRange(weekKey: string): string {
  const parts = weekKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return weekKey;
  const start = new Date(parts[0], parts[1] - 1, parts[2]);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  const fmt = (d: Date) => `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  return `${start.getFullYear()}.${fmt(start)} — ${fmt(end)}`;
}

function serialCode(weekKey: string, petId: string, variant: number): string {
  let h = 2166136261;
  for (const ch of `${weekKey}:${petId}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  const suffix = String((variant % 99) + 1).padStart(2, '0');
  return `MM-${String(((h >>> 0) % 900000) + 100000)}-${suffix}`;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function buildSerratedPaperPath(ctx: CanvasRenderingContext2D, left: number, right: number, top: number, bottom: number, toothW: number, toothH: number) {
  const count = Math.floor((right - left) / toothW);
  const step = (right - left) / count;
  ctx.beginPath();
  ctx.moveTo(left, top + toothH);
  for (let i = 0; i < count; i++) {
    const xMid = left + (i + 0.5) * step;
    const xEnd = left + (i + 1) * step;
    ctx.lineTo(xMid, top);
    ctx.lineTo(xEnd, top + toothH);
  }
  ctx.lineTo(right, bottom - toothH);
  for (let i = count - 1; i >= 0; i--) {
    const xMid = left + (i + 0.5) * step;
    const xStart = left + i * step;
    ctx.lineTo(xMid, bottom);
    ctx.lineTo(xStart, bottom - toothH);
  }
  ctx.closePath();
}

function drawDashedRule(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, color = '#d6c5ad') {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.stroke();
  ctx.restore();
}

function drawPortrait(ctx: CanvasRenderingContext2D, petId: string, cx: number, cy: number, radius: number) {
  const theme = themeOf(petId);
  const renderer = getPet(petId).createRenderer();
  const pose = restingPose();
  for (let i = 0; i < 36; i++) renderer.update(1 / 60, pose);

  const off = document.createElement('canvas');
  const px = radius * 2;
  off.width = px;
  off.height = px;
  const octx = off.getContext('2d')!;
  const k = px / (FOCUS.half * 2);
  octx.setTransform(k, 0, 0, k, 0, 0);
  octx.translate(FOCUS.half - FOCUS.x, FOCUS.half - FOCUS.y);
  renderer.draw(octx);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, TAU);
  ctx.closePath();
  const grad = ctx.createRadialGradient(cx, cy - radius * 0.3, 4, cx, cy, radius);
  grad.addColorStop(0, '#fffdf7');
  grad.addColorStop(1, theme.glow + '36');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.clip();
  ctx.drawImage(off, cx - radius, cy - radius, px, px);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = theme.deep;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

export function pickWeeklyBadge(companion: CompanionPanelState): string {
  const { week } = companion;
  if (week.facepawCount >= 10) return '退格艺术家';
  if (week.aiTasks >= 20) return 'AI 包工头';
  if (week.aiWaitSeconds >= 1800) return '甩手掌柜';
  if (week.latestCompanionAt) {
    const hour = new Date(week.latestCompanionAt).getHours();
    if (hour >= 1 && hour < 6) return '深夜守望者';
  }
  if (week.focusRounds >= 3) return '自律陪学党';
  if (week.cupsPushed >= 3) return '桌面拆迁办';
  if (week.fishTrips >= 5 || week.bugsCaught >= 2) return '窗沿钓鱼佬';
  if (week.keysPeak >= 6) return '键盘侠客';
  if (week.aiTasks >= 5) return '资深监工';
  return '松弛摸鱼大师';
}

function pickWeeklyNote(petId: string, petName: string, companion: CompanionPanelState, variant: number): string {
  const { week } = companion;
  const pool: string[] = [];

  if (week.aiTasks >= 3) {
    pool.push(week.aiWaitSeconds >= 300
      ? `${petName}点评：这周陪 AI 干了 ${week.aiTasks} 个活，它光等你批准就等了 ${formatDuration(week.aiWaitSeconds)}，下次早点回来～`
      : `${petName}点评：这周盯着 AI 干了 ${week.aiTasks} 个活，${week.aiFixes ? `修好 ${week.aiFixes} 次报错，` : ''}监工也是很累的。`);
  }
  if (week.aiCommits >= 3) {
    pool.push(`${petName}点评：这周给 ${week.aiCommits} 次提交盖了章，每一章都是本喵亲手按的。`);
  }

  if (week.facepawCount >= 10) {
    pool.push(`${petName}点评：这周退格键按到我都捂脸 ${week.facepawCount} 次了，别急，重写一遍会更好～`);
  }
  if (week.latestCompanionAt) {
    const hour = new Date(week.latestCompanionAt).getHours();
    if (hour >= 1 && hour < 6) {
      pool.push(`${petName}点评：陪你熬到 ${formatCompanionTime(week.latestCompanionAt)}，记得喝口温水早点睡。`);
    }
  }
  if (week.focusRounds >= 3) {
    pool.push(`${petName}点评：本周认真陪学 ${week.focusRounds} 轮，本喵批准你多吃两条小鱼干！`);
  }
  if (week.cupsPushed >= 3) {
    pool.push(`${petName}点评：本周一共推倒 ${week.cupsPushed} 个水杯，桌面安全感全靠我维护。`);
  }
  if (week.flowersBloomed >= 3) {
    pool.push(isLook(week.bloomSpecies[0])
      ? `${petName}点评：这周窗沿上添了 ${week.flowersBloomed} 处小景，工作窗口都变好看了吧？`
      : `${petName}点评：这周窗沿上开了 ${week.flowersBloomed} 朵花，工作窗口都变好看了吧？`);
  }
  if (week.yarnBalls >= 3) {
    pool.push(`${petName}点评：本周拆了 ${week.yarnBalls} 个毛线球，线头满桌都是，收拾的事就交给你啦。`);
  }
  if (week.bugsCaught >= 2) {
    pool.push(`${petName}点评：从窗沿钓上来 ${week.bugsCaught} 只 bug，已经全部替你拨回水里了。`);
  }
  if (week.keysPeak >= 6) {
    pool.push(`${petName}点评：手速飙到 ${week.keysPeak.toFixed(1)} 键/秒，我跟着拍爪都差点跟不上！`);
  }

  const moodQuotes: Record<string, string[]> = {
    sumi: [
      `${petName}点评：虽然嘴上嫌你吵，但每天坐在你窗口旁边其实还挺舒服的。`,
      `${petName}点评：下周记得多留一条小鱼干在手边，本喵勉强再陪你加班。`,
      `${petName}点评：写累了就来摸我两耳中间，限免收费一次呼噜声。`,
    ],
    siamese: [
      `${petName}点评：只要你一敲键盘我就超开心！下周也要一直黏在一起呀～`,
      `${petName}点评：每天盯着你的鼠标晃来晃去，其实就是在偷偷守护你哦！`,
      `${petName}点评：如果卡壳了就抱抱奶团子，小蓝眼睛给你充充电！`,
    ],
    orange: [
      `${petName}点评：节奏松弛有度的一周！干饭和摸鱼都要按时才行～`,
      `${petName}点评：本周能量守恒定律：你写一段字，我干一条小鱼干！`,
    ],
  };

  pool.push(
    ...(moodQuotes[petId] ?? [
      `${petName}点评：节奏松弛有度的一周，谢谢你让我安安静静待在桌面上。`,
      `${petName}点评：忙的时候别忘了抬头看看我，摸摸头再继续也没关系。`,
    ]),
    `${petName}点评：不管这周代码写没写完，今天有好好陪自己一下就很棒啦。`,
  );

  return pool[Math.abs(variant) % pool.length];
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawPawStamp(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.22);
  ctx.globalAlpha = 0.84;
  ctx.strokeStyle = '#c84b3e';
  ctx.fillStyle = '#c84b3e';

  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, TAU);
  ctx.stroke();

  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 38, 0, TAU);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 3, 10.5, 8, 0, 0, TAU);
  ctx.fill();
  const toes: [number, number, number, number][] = [
    [-11.5, -7, 3.5, 4.6],
    [-4.3, -12.5, 3.5, 4.6],
    [4.3, -12.5, 3.5, 4.6],
    [11.5, -7, 3.5, 4.6],
  ];
  for (const [tx, ty, rx, ry] of toes) {
    ctx.beginPath();
    ctx.ellipse(tx, ty, rx, ry, tx * 0.03, 0, TAU);
    ctx.fill();
  }

  ctx.font = '700 10.5px "Microsoft YaHei UI", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('摸喵认证', 0, 25);
  ctx.restore();
}

/** 本周开过花：在小票上盖一枚绿色的干花印章，中间是本周开得最早的那种花 */
function drawFlowerStamp(ctx: CanvasRenderingContext2D, cx: number, cy: number, count: number, species: string) {
  const seasonal = isLook(species);
  const meta = seasonal ? LOOK_META[species] : FLOWER_META[species as FlowerSpecies];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.18);
  ctx.globalAlpha = 0.82;
  const ink = '#3f7a5e';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = 2.4;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  // 压扁的干花：花瓣用浅一点的墨色，花心实心
  if (species === 'snowcat') drawSnowCatInk(ctx, ink);
  else drawPressedFlower(ctx, ink, meta);
  ctx.fillStyle = ink;
  ctx.font = '700 10.5px "Microsoft YaHei UI", "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(seasonal ? `窗景 ${count} 处` : `花开 ${count} 朵`, 0, 25);
  ctx.restore();
}

function drawSnowCatInk(ctx: CanvasRenderingContext2D, ink: string) {
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 9, -15);
    ctx.lineTo(side * 8, -26);
    ctx.lineTo(side * 2, -20);
    ctx.fill();
    ctx.stroke();
  }
  for (const [y, rx, ry] of [[5, 11, 9], [-11, 10, 9]] as const) {
    ctx.beginPath();
    ctx.ellipse(0, y, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = ink;
  for (const [x, y, r] of [[-3.8, -11.5, 1.4], [3.8, -11.5, 1.4], [0, -8.5, 1]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawPressedFlower(ctx: CanvasRenderingContext2D, ink: string, meta?: { petal: string; center: string }) {
  ctx.save();
  ctx.translate(0, -6);
  ctx.fillStyle = meta ? meta.petal : '#f3c4d4';
  ctx.globalAlpha = 0.9;
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i / 5) * TAU);
    ctx.beginPath();
    ctx.ellipse(0, -7, 4.2, 6.6, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = meta ? meta.center : '#e08aa0';
  ctx.beginPath();
  ctx.arc(0, 0, 3.4, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.quadraticCurveTo(2, 13, -1, 18);
  ctx.stroke();
  ctx.restore();
}

function drawBarcode(ctx: CanvasRenderingContext2D, seed: string, x: number, y: number, w: number, h: number) {
  let hash = 0x811c9dc5;
  for (const ch of seed) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  ctx.save();
  ctx.fillStyle = '#3b2e33';
  let cur = x;
  let i = 0;
  while (cur < x + w - 4) {
    hash = Math.imul(hash ^ (i++ + 17), 1664525) + 1013904223;
    const barW = ((hash >>> 24) % 3) + 1.5;
    const gap = ((hash >>> 16) % 3) + 1.8;
    const tall = ((hash >>> 8) & 1) === 0 ? h : h - 4;
    ctx.fillRect(cur, y, barW, tall);
    cur += barW + gap;
  }
  ctx.restore();
}

export function makeWeeklyTicket(petId: string, companion: CompanionPanelState, variant = 0): WeeklyTicket {
  const pet = getPet(petId);
  const theme = themeOf(petId);
  const badgeTitle = pickWeeklyBadge(companion);
  const note = pickWeeklyNote(petId, pet.name, companion, variant);
  const ai = aiRows(companion);
  // "AI 打工"栏：标题 52 + 每行 44；之下的渔获、小纸条、条形码整体下移。
  const aiH = ai.length ? 52 + ai.length * 44 : 0;
  const W = 676;
  const H = 1004 + aiH;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // 1. 透明底 + 上下锯齿热敏纸（无外部背景，发群/白底聊天里轮廓也清晰）
  const left = 6;
  const right = W - 6;
  const top = 6;
  const bottom = H - 6;
  ctx.save();
  buildSerratedPaperPath(ctx, left, right, top, bottom, 18, 10);
  ctx.fillStyle = '#fdfaf2';
  ctx.fill();
  ctx.clip();
  const sheen = ctx.createLinearGradient(0, top, 0, bottom);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.5)');
  sheen.addColorStop(0.5, 'rgba(253, 250, 242, 0)');
  sheen.addColorStop(1, 'rgba(222, 206, 180, 0.2)');
  ctx.fillStyle = sheen;
  ctx.fillRect(left, top, right - left, bottom - top);
  ctx.restore();

  ctx.save();
  buildSerratedPaperPath(ctx, left, right, top, bottom, 18, 10);
  ctx.strokeStyle = '#dfd2be';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // 2. 头部：猫猫头像 + 标题 + 本周称号徽章
  const x0 = 44;
  const x1 = W - 44;
  drawPortrait(ctx, petId, 92, 90, 42);
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.deep;
  ctx.font = '700 13px "Cascadia Mono", "IBM Plex Mono", monospace';
  ctx.fillText('MOMEOW · 摸喵便利店', 154, 66);

  ctx.fillStyle = '#2d2329';
  ctx.font = '700 32px "Microsoft YaHei UI", "PingFang SC", sans-serif';
  ctx.fillText('摸鱼周报小票', 152, 104);

  ctx.fillStyle = '#7e6c67';
  ctx.font = '500 16px "Microsoft YaHei UI", "PingFang SC", sans-serif';
  ctx.fillText(`值班搭子：${pet.name}（${pet.species}）`, 154, 132);

  // 右上角称号徽章
  ctx.font = '700 14px "Microsoft YaHei UI", "PingFang SC", sans-serif';
  const badgeW = ctx.measureText(badgeTitle).width + 26;
  const badgeX = x1 - badgeW;
  const badgeY = 54;
  roundRectPath(ctx, badgeX, badgeY, badgeW, 30, 15);
  ctx.fillStyle = theme.glow + '33';
  ctx.fill();
  ctx.strokeStyle = theme.deep + '77';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = theme.deep;
  ctx.textAlign = 'center';
  ctx.fillText(badgeTitle, badgeX + badgeW / 2, badgeY + 20);

  // 3. 周期与流水号
  drawDashedRule(ctx, x0, x1, 162);
  const serial = serialCode(companion.weekKey, petId, variant);
  const rangeText = weekRange(companion.weekKey);
  ctx.fillStyle = '#7e6c67';
  ctx.font = '15px "Cascadia Mono", "IBM Plex Mono", "Microsoft YaHei UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`周期  ${rangeText}`, x0, 190);
  ctx.textAlign = 'right';
  ctx.fillText(`NO. ${serial}`, x1, 190);
  drawDashedRule(ctx, x0, x1, 208);

  // 4. 明细表格
  const items: [string, string][] = [
    ['敲键峰值', `${companion.week.keysPeak.toFixed(1)} 键/秒`],
    ['猫猫捂脸', `${companion.week.facepawCount} 次`],
    ['窗沿推杯', `${companion.week.cupsPushed} 个`],
    ['窗沿垂钓', `${companion.week.fishTrips} 次`],
    ['钓获 Bug', `${companion.week.bugsCaught} 只`],
    ['陪学专注', `${companion.week.focusRounds} 轮`],
    ['搭子串门', `${companion.week.visits} 次`],
    ['最晚陪伴', formatCompanionTime(companion.week.latestCompanionAt)],
  ];
  let rowY = 254;
  const drawRow = (label: string, value: string) => {
    ctx.font = '500 20px "Microsoft YaHei UI", "PingFang SC", sans-serif';
    ctx.fillStyle = '#47393f';
    ctx.textAlign = 'left';
    ctx.fillText(label, x0, rowY);
    const labelW = ctx.measureText(label).width;

    ctx.font = '700 20px "Cascadia Mono", "Microsoft YaHei UI", sans-serif';
    ctx.fillStyle = '#241b20';
    ctx.textAlign = 'right';
    ctx.fillText(value, x1, rowY);
    const valW = ctx.measureText(value).width;

    const dotStart = x0 + labelW + 14;
    const dotEnd = x1 - valW - 14;
    if (dotEnd > dotStart + 12) {
      ctx.fillStyle = '#c8b69d';
      for (let dx = dotStart; dx <= dotEnd; dx += 10) {
        ctx.beginPath();
        ctx.arc(dx, rowY - 5, 1.3, 0, TAU);
        ctx.fill();
      }
    }
    rowY += 44;
  };
  for (const [label, value] of items) drawRow(label, value);

  drawDashedRule(ctx, x0, x1, rowY - 12);

  // 5. 本周 AI 打工
  if (ai.length) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#7e6c67';
    ctx.font = '700 15px "Microsoft YaHei UI", "PingFang SC", sans-serif';
    ctx.fillText('本周 AI 打工', x0, rowY + 20);
    rowY += 52;
    for (const [label, value] of ai) drawRow(label, value);
    drawDashedRule(ctx, x0, x1, rowY - 12);
  }

  // 6. 奇遇渔获标签区
  const treasureY = rowY + 20;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7e6c67';
  ctx.font = '700 15px "Microsoft YaHei UI", "PingFang SC", sans-serif';
  ctx.fillText('奇遇渔获', x0, treasureY);

  const found = (Object.entries(TREASURE_META) as [TreasureId, (typeof TREASURE_META)[TreasureId]][])
    .filter(([id]) => (companion.treasureCounts[id] ?? 0) > 0);

  if (found.length === 0) {
    ctx.fillStyle = '#a39287';
    ctx.font = '16px "Microsoft YaHei UI", "PingFang SC", sans-serif';
    ctx.fillText('本周还没捞到奇遇小物件，下次去窗沿试试手气～', x0, treasureY + 38);
  } else {
    let bx = x0;
    let by = treasureY + 26;
    ctx.font = '600 16px "Microsoft YaHei UI", "PingFang SC", sans-serif';
    for (const [id, meta] of found) {
      const label = `${meta.label} ×${companion.treasureCounts[id]}`;
      const pillW = ctx.measureText(label).width + 26;
      if (bx + pillW > x1) {
        bx = x0;
        by += 38;
      }
      roundRectPath(ctx, bx, by - 4, pillW, 30, 15);
      ctx.fillStyle = theme.glow + '2e';
      ctx.fill();
      ctx.strokeStyle = theme.deep + '55';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#3b2e33';
      ctx.fillText(label, bx + 13, by + 16);
      bx += pillW + 10;
    }
  }

  // 本周窗沿上开过花：盖一枚干花印章
  if (companion.week.flowersBloomed > 0) {
    drawFlowerStamp(ctx, x1 - 52, treasureY + 18, companion.week.flowersBloomed, companion.week.bloomSpecies[0] ?? 'sakura');
  }

  // 6. 固定 memoTop = 708，保证出纸盖章动效落点与最终画布印章像素完全重合
  const memoTop = 708 + aiH;
  const memoH = 112;
  roundRectPath(ctx, x0, memoTop, x1 - x0, memoH, 14);
  ctx.fillStyle = '#f6ede0';
  ctx.fill();
  ctx.strokeStyle = '#e0cfba';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = theme.deep;
  ctx.font = '700 14px "Microsoft YaHei UI", "PingFang SC", sans-serif';
  ctx.fillText(`${pet.name}的本周小纸条`, x0 + 18, memoTop + 28);

  ctx.fillStyle = '#47393f';
  ctx.font = '17px "Microsoft YaHei UI", "PingFang SC", sans-serif';
  const noteLines = wrapText(ctx, note, x1 - x0 - 118);
  noteLines.slice(0, 2).forEach((line, idx) => {
    ctx.fillText(line, x0 + 18, memoTop + 58 + idx * 26);
  });

  // 7. 条形码与页脚（在印章未盖下前先输出 cleanUrl）
  const barY = 854 + aiH;
  drawDashedRule(ctx, x0, x1, barY - 18);
  drawBarcode(ctx, `${companion.weekKey}:${petId}:${companion.week.fishTrips}:${variant}`, x0 + 60, barY, x1 - x0 - 120, 44);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#97857c';
  ctx.font = '13px "Cascadia Mono", "IBM Plex Mono", monospace';
  ctx.fillText('MOMEOW · LOCAL ONLY · ZERO UPLOAD', W / 2, barY + 66);

  ctx.fillStyle = theme.deep;
  ctx.font = '700 17px "Microsoft YaHei UI", "PingFang SC", sans-serif';
  ctx.fillText('★ 谢谢你这周的摸鱼与陪伴 ★', W / 2, barY + 98);

  const cleanUrl = canvas.toDataURL('image/png');

  // 盖下猫爪认证章后再输出最终分享图 dataUrl
  drawPawStamp(ctx, x1 - 44, memoTop + 58);
  const dataUrl = canvas.toDataURL('image/png');

  const text = [
    `摸喵便利店 · 摸鱼周报小票（${pet.name} · ${badgeTitle}）`,
    `周期：${rangeText}  NO.${serial}`,
    '------------------------------',
    ...items.map(([l, v]) => `${l}：${v}`),
    ...(ai.length ? ['· 本周 AI 打工 ·', ...ai.map(([l, v]) => `${l}：${v}`)] : []),
    found.length ? `奇遇渔获：${found.map(([id, m]) => `${m.label}×${companion.treasureCounts[id]}`).join(' / ')}` : '奇遇渔获：暂未发现',
    note,
  ].join('\n');

  return { cleanUrl, dataUrl, text, badgeTitle, stampTop: (memoTop + 58) / H };
}

export async function copyWeeklyTicket(ticket: WeeklyTicket): Promise<'image' | 'text' | 'failed'> {
  if (navigator.clipboard && 'ClipboardItem' in window) {
    try {
      const blob = await (await fetch(ticket.dataUrl)).blob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return 'image';
    } catch {
      // 图片剪贴板常被权限策略拦截，继续尝试文字版。
    }
  }
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(ticket.text);
      return 'text';
    } catch {
      // 浏览器没有授予异步剪贴板权限时，交给传统复制接口。
    }
  }
  const area = document.createElement('textarea');
  area.value = ticket.text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.left = '-9999px';
  document.body.append(area);
  area.select();
  try {
    return document.execCommand('copy') ? 'text' : 'failed';
  } finally {
    area.remove();
  }
}

export function saveWeeklyTicket(ticket: WeeklyTicket, filename = 'momeow-weekly.png') {
  const link = document.createElement('a');
  link.href = ticket.dataUrl;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
}
