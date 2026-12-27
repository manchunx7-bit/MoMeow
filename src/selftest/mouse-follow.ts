import { type Brain, HIBERNATE_IDLE } from '../core/brain';
import type { World } from '../core/world';
import type { WinInfo } from '../platform';
import { FOLLOW_CENTER, MouseFollow } from '../core/mouse-follow';
import { CursorOrbit, PLAY_TIMING } from '../core/follow-play';
import { POP_AT } from '../core/tricks';
import { TAU } from '../core/math';
import { SUMI_SCALE } from '../pets/sumi/gait';
import { followLeg, followPose, followStride } from '../pets/sumi/follow-gait';

export async function checkMouseFollow(
  brain: Brain, world: World, renderer: unknown, tick: (dt: number) => void,
  pointer: (x: number, y: number) => Promise<void>,
  fake: { win: WinInfo; move(x: number, y: number): void; setHidden(value: boolean): void },
  check: (label: string, ok: boolean, details?: string) => void,
) {
  const r = renderer as { followAmt: number; slope: number; walkPhase: number };
  const s = brain.state;
  const advance = (seconds: number, sample?: () => void) => {
    for (let i = 0; i < seconds * 60; i++) {
      tick(1 / 60);
      sample?.();
    }
  };
  const { w, h } = world.area;
  const x = () => world.petScreenX, y = () => world.petScreenY;
  const idle = () => s.activity === 'idle' && s.moveSpeed === 0;
  const near = (cx: number, cy: number) => Math.hypot(x() - cx, y() - 84 - cy);
  brain.settings.quiet = true;
  brain.settings.roam = false;
  check('旧存档默认关闭，照常站坐', !brain.settings.followMouse && !s.follow && !r.followAmt);

  fake.setHidden(false);
  fake.move(160, 310);
  world.leapTo(300, fake.win);
  advance(1.5);
  check('从真的窗沿出发', world.onLedge);
  await pointer(w - 120, h * 0.6);
  brain.setFollowMouse(true);
  tick(1 / 60);
  check('解除窗沿监听，步态逐帧过渡', !world.onLedge && world.surface.kind === 'desktop' && r.followAmt > 0 && r.followAmt < 1);
  const first = r.followAmt;
  fake.move(230, 450);
  fake.setHidden(true);
  advance(0.2); // 起跑前先蹲 0.1 秒
  check('旧窗沿移动、关闭不打断跟随', !world.inFlight && s.moveSpeed > 0 && r.followAmt > first);
  advance(2.5);
  check('桌面中间停稳，给点击留下空隙', idle() && near(w - 120, h * 0.6) > 115 &&
    near(w - 120, h * 0.6) < 155 && y() < h - 50 && r.followAmt === 1 && brain.overlayMode === 'off');
  check('保留安静和自由活动偏好', brain.settings.quiet && !brain.settings.roam && !brain.canStartVisit());
  const px = x(), py = y();
  await pointer(w - 116, h * 0.6 - 4);
  advance(1);
  check('鼠标轻微抖动不追着挪步', x() === px && y() === py && idle());

  const play = () => s.follow?.play;
  const offer = async (dx: number, dy: number, seconds: number) => {
    await pointer(px + dx, py + dy);
    advance(seconds);
  };
  await offer(67, -48, 0.4);
  check('爪边停稳，伸出同侧前爪', play()?.kind === 'highFive' && play()?.side === 1);
  let repeats = 0;
  advance(2.5, () => { if (play()?.time === 0) repeats++; });
  check('鼠标不动不会反复击掌', !play() && repeats === 0);
  await offer(-67, -48, 0.4);
  check('另一侧也可以击掌', play()?.kind === 'highFive' && play()?.side === -1);
  await offer(-108, -68, 0.36);
  check('把手收回立即停止击掌', !play());
  await offer(-62, -92, 0.6);
  check('脸边停留触发蹭脸', play()?.kind === 'rub' && play()?.side === -1);
  advance(0.5);
  check('贴到脸颊后眯眼', s.expression === 'blissful');
  advance(1.25);
  await offer(-82, -98, 0.15);
  await offer(12, -201, 0.15);
  check('从脸颊旁斜向上提仍然能跳，折线不是绕圈', play()?.kind === 'jump');
  advance(1.4);
  await offer(0, -64, 0.08);
  // 逐段上提，经过额头的时间足够触发摸头，只有方向能区分。
  for (let i = 1; i <= 12; i++) await offer(0, -64 - i * 12, 2 / 60);
  advance(0.34);
  check('经过额头往上提就伸爪跳，起跳不改变桌面落点', play()?.kind === 'jump' && !s.headPet &&
    x() === px && y() === py && world.onGround);
  advance(1.1);
  await offer(0, -123, 0.32);
  check('真的停在额头仍然可以摸头', s.activity === 'petted' && !!s.headPet && !play());
  await offer(113, -84, 1.6);
  const tease = async () => {
    for (const dx of [-60, 60, -60, 60]) await offer(dx, -22, 0.1);
    await offer(18, -22, 0.42);
  };
  await tease();
  check('脚边折返两次，先瞄准再扑', play()?.kind === 'pounce' && play()?.caught === undefined);
  advance(0.36);
  check('双爪合拢时抓住光标', play()?.caught === true && s.expression === 'happy');
  advance(1.15);
  await tease();
  await offer(-70, -22, 0.36);
  check('起跳后挪开会扑空', play()?.caught === false && s.expression === 'curious');
  advance(1.4);
  check('扑空后原地坐好，不连带触发击掌', idle() && !play() && x() === px && y() === py);
  await offer(66, -46, 0.4);
  const button = { clientX: px + 66, clientY: py - 46, button: 0 };
  const reaching = play()?.kind === 'highFive';
  window.dispatchEvent(new PointerEvent('pointerdown', button));
  await new Promise(requestAnimationFrame);
  advance(0.1);
  check('按下鼠标立刻打断伸爪，给桌面操作让路', reaching && !play());
  window.dispatchEvent(new PointerEvent('pointerup', button));
  await new Promise(requestAnimationFrame);
  advance(0.8);
  check('松开后静止的光标不算新的邀请', !play());

  // 鼠标绕的是坐姿中心，落点仍是脚底。两圈里会经过额头和耳尖，不能插播摸头或跳跃。
  const circle = async (side: number) => {
    let interrupted = false;
    for (let i = 0; i <= 40; i++) {
      const a = side * TAU * i / 20;
      await offer(100 * Math.cos(a), -FOLLOW_CENTER + 100 * Math.sin(a), 2 / 60);
      interrupted ||= !idle() || (!!play() && play()?.kind !== 'dizzy');
    }
    return !interrupted && play()?.kind === 'dizzy' && play()?.side === side && x() === px && y() === py;
  };
  await offer(108, -FOLLOW_CENTER, 0.32);
  check('顺时针绕两圈会晕，原地摇晃不乱跳', await circle(1));
  advance(PLAY_TIMING.dizzy.end + 0.5);
  check('甩头后恢复，不再绕圈就不重复', idle() && !play() && x() === px && y() === py);
  check('反向绕圈也跟着反向晃', await circle(-1));
  window.dispatchEvent(new PointerEvent('pointerdown', button));
  await new Promise(requestAnimationFrame);
  advance(0.1);
  check('按下鼠标可以立即停止转晕', !play());
  window.dispatchEvent(new PointerEvent('pointerup', button));
  await new Promise(requestAnimationFrame);
  advance(0.5);
  for (const dx of [88, -88, 88, -88]) await offer(dx, -99, 0.1);
  check('脸前左右挥手会摇摆，不会扑或转晕', play()?.kind === 'groove' && !s.trick);
  advance(4.2);
  await offer(-7, -84, 0.85);
  check('嘴边停留会吹泡泡', play()?.kind === 'bubblegum');
  advance(1.2);
  check('光标停着不动不会自己戳破泡泡', play()?.kind === 'bubblegum' && play()?.poppedAt === undefined);
  await offer(-16, -55, 0.1);
  check('光标碰到泡泡，提前炸开', (play()?.poppedAt ?? POP_AT) < POP_AT && (play()?.time ?? 0) >= POP_AT);
  advance(2);
  await offer(0, -19, 0.86);
  check('两只前爪之间停留会揉面团', play()?.kind === 'knead');
  advance(5);
  check('收爪后保持跟随，不再自动揉面团', !!s.follow && idle() && !play() && x() === px && y() === py);

  // 低帧率、慢转、长时间停顿和一直在转都用屏幕坐标独立检查。
  const turns = (fps: number, period: number, count: number, pause = false) => {
    const orbit = new CursorOrbit();
    let hits = 0;
    for (let i = 0; i <= count * fps * period; i++) {
      const a = i * TAU / (fps * period);
      const pos = { x: -401 + Math.cos(a) * 130, y: -55 + Math.sin(a) * 94 };
      orbit.observe(1 / fps, pos, -401, -55);
      if (orbit.takeTurn()) hits++;
      if (pause && i === fps * period) {
        for (let j = 0; j < fps / 2; j++) orbit.observe(1 / fps, pos, -401, -55);
      }
    }
    return hits;
  };
  check('快转一圈或悠闲绕几圈都不晕', turns(60, 0.5, 1) === 0 && turns(30, 1.65, 3) === 0);
  check('中间停下的两次单圈不会相加', turns(60, 0.6, 2, true) === 0);
  check('连续转很多圈只晕一次，帧率不影响识别', [15, 30, 60, 120].every(hz => turns(hz, 0.6, 8) === 1));

  await pointer(x(), 0);
  let frames = 0, phaseError = 0, raised = false;
  let previousPhase = r.walkPhase, previousY = y();
  advance(1.6, () => {
    const delta = Math.abs(y() - previousY);
    if (delta > 0.5 && Math.abs(x() - px) < 1) {
      const expected = delta / (SUMI_SCALE * followStride(delta * 60));
      phaseError = Math.max(phaseError, Math.abs((1 + r.walkPhase - previousPhase) % 1 - expected));
      frames++;
    }
    raised ||= r.slope < -0.7;
    previousPhase = r.walkPhase;
    previousY = y();
  });
  check('纯竖直移动也按实际位移迈步、抬头', frames > 10 && phaseError < 1e-6 && raised && y() < py - 100,
    `${frames} 帧，步相误差 ${phaseError.toFixed(6)}`);

  await pointer(0, h - 1);
  advance(0.4);
  await pointer(w - 1, 1);
  let brake = false, peak = 0;
  let lastX = x(), lastY = y();
  advance(2.5, () => {
    brake ||= s.skid > 0;
    peak = Math.max(peak, Math.hypot(x() - lastX, y() - lastY));
    lastX = x(); lastY = y();
  });
  check('急转有刹车，屏角留出头、爪和尾巴', brake && peak <= 1500 / 60 + 0.01 && idle() && x() <= w - 90 && y() >= 178,
    `最大单步 ${peak.toFixed(1)}px`);
  await pointer(w / 2, h / 2);
  advance(0.18);
  window.dispatchEvent(new PointerEvent('pointerout', { relatedTarget: null }));
  await new Promise(requestAnimationFrame);
  advance(0.1);
  const lost = [x(), y()];
  advance(0.4);
  check('丢失光标停在原地，不跑向无效坐标', idle() && x() === lost[0] && y() === lost[1]);

  const monitors = world.monitors;
  world.monitors = [...monitors, { x: -1200, y: -240, w: 1200, h: 920 }];
  await pointer(-500, 180);
  advance(3.6);
  check('跨到负坐标、错位副屏', world.mon === 1 && idle() && near(-500, 180) < 155);
  await pointer(w * 0.45, h * 0.4);
  advance(3);
  check('跨回主屏', world.mon === 0 && idle() && near(w * 0.45, h * 0.4) < 155);
  world.monitors = monitors;
  const atRest = [x(), y()];
  const pressed = { clientX: w - 120, clientY: 62, button: 0 };
  window.dispatchEvent(new PointerEvent('pointerdown', pressed));
  await new Promise(requestAnimationFrame);
  advance(0.4);
  check('按住鼠标操作桌面时原地等候', x() === atRest[0] && y() === atRest[1] && idle());
  window.dispatchEvent(new PointerEvent('pointerup', pressed));
  await new Promise(requestAnimationFrame);
  advance(0.32);
  check('松开鼠标再小跑，保留圆眼和好奇表情', !!s.follow && s.activity === 'chase' && s.expression === 'curious');
  advance(1.8);
  world.beginDrag(x(), y() - 85);
  brain.startDrag();
  advance(0.45);
  check('被拎起暂停跟随、恢复平常步态', world.dragging && !s.follow && r.followAmt === 0);
  world.endDrag();
  brain.endDrag();
  await pointer(w * 0.65, h * 0.42);
  advance(4.5);
  check('松手落地后再次跟随', !!s.follow && r.followAmt === 1 && idle() && near(w * 0.65, h * 0.42) < 155);
  brain.setFollowMouse(false);
  tick(1 / 60);
  check('关闭时从当前位置落下，步态平滑恢复', world.inFlight && !s.follow && r.followAmt > 0 && r.followAmt < 1);
  advance(2);
  check('恢复任务栏物理和平常步态', !world.inFlight && world.surface.kind === 'ground' && Math.abs(y() - h) < 0.01 && r.followAmt === 0);
  brain.forceSleep();
  check('熟睡时允许主动叫醒跟随', s.activity === 'sleep' && brain.canStartFollowing);
  brain.setFollowMouse(true);
  await pointer(w * 0.55, h * 0.27);
  advance(2.6);
  check('从睡眠起身，能够重新跟随', !!s.follow && idle() && r.followAmt === 1);
  const sleeping = { cursor: { x: 0, y: 0 }, cursorKnown: false, caret: null, cursorSpeed: 0,
    cursorIdle: HIBERNATE_IDLE, userIdle: HIBERNATE_IDLE + 1, keys: 0, enter: 0, back: 0, space: 0,
    text: '', pointerDown: false, hover: null };
  for (let i = 0; i < 100; i++) {
    world.update(1 / 60);
    brain.update(1 / 60, sleeping);
  }
  check('一小时无输入，解除桌面支撑并保留开关', !s.follow && brain.hibernating && !!brain.settings.followMouse &&
    world.surface.kind === 'ground' && s.activity === 'sleep');
  await pointer(w * 0.55, h * 0.22);
  advance(2.6);
  check('恢复输入后自动跟随', !brain.hibernating && !!s.follow && r.followAmt === 1 && y() < h - 80);

  fake.move(x() - 160, y() + 125);
  fake.setHidden(false);
  const landing = brain.stopFollowingForAction();
  advance(1.5);
  check('关闭时接住下方窗沿，落地后再交给下一项玩法', await landing && world.onLedge &&
    y() === fake.win.y && !s.follow && !brain.settings.followMouse);

  // 错位的三屏中途改向，旧实现曾把猫一步吸到另一块屏幕的边上。
  world.monitors = [
    { x: 0, y: 0, w: 1920, h: 1030 }, { x: -2550, y: 480, w: 2400, h: 1300 },
    { x: 1900, y: -960, w: 1280, h: 900 },
  ];
  world.enterDesktop();
  world.moveOnDesktop(1526, -380);
  const chase = new MouseFollow();
  let maxStep = 0;
  for (let i = 0; i < 360; i++) {
    const prevX = x(), prevY = y();
    chase.step(world, { x: -2153, y: 1013 }, 1 / 60, -1);
    maxStep = Math.max(maxStep, Math.hypot(x() - prevX, y() - prevY));
  }
  check('错位三屏的路径连续且能到达', maxStep <= 1500 / 60 + 0.01 && world.mon === 1 && near(-2153, 1013) < 155,
    `最大单步 ${maxStep.toFixed(1)}px`);
  world.moveOnDesktop(-67, 552);
  world.leaveDesktop();
  for (let i = 0; i < 100 && world.inFlight; i++) world.update(1 / 60);
  check('屏幕间隙中停用也能落回可见区域', world.onGround && x() >= 60 && y() === 1030);

  // 沿同一直线穿过猫再返回。不能刚接近就把猫反向推开，也不能让它连续掉头。
  world.monitors = [{ x: 0, y: 0, w: 4000, h: 1200 }];
  world.enterDesktop();
  for (const speed of [330, 1280]) {
    const follow = new MouseFollow();
    world.moveOnDesktop(720, 960);
    let facing: 1 | -1 = 1, turns = 0, retreat = false;
    for (let i = 0; i < 360; i++) {
      const t = i / 60;
      const cursor = { x: 857 + Math.max(0, Math.min(t, 4.25 - t)) * speed, y: 876 };
      const step = follow.step(world, cursor, 1 / 60, facing);
      if (step.facing !== facing) turns++;
      facing = step.facing;
      if (facing === -1 && cursor.x > x() && step.speed > 0) retreat = true;
    }
    check(`鼠标以 ${speed}px/s 折返只转一次身`, turns === 1 && !retreat && near(857, 876) < 155);
  }
  const slow = new MouseFollow();
  world.moveOnDesktop(720, 960);
  let pauses = 0;
  for (let i = 0; i < 180; i++) {
    const step = slow.step(world, { x: 857 + i * 0.5, y: 876 }, 1 / 60, 1);
    if (i > 50 && step.speed === 0) pauses++;
  }
  check('慢速移动时连续迈步，不反复坐下', pauses === 0 && x() > 800);
  world.leaveDesktop();
  advance(1);
  world.monitors = monitors;
  world.setPetX(w / 2);
  world.update(0);

  // 单独检查稳定横跑。把躯干的腾空量和桌面位移还原后，承重期的脚掌应停在原地。
  const samples = 200, stride = followStride(600);
  let minGap = Infinity, maxSlip = 0;
  const contacts: number[] = [];
  for (const fore of [true, false]) {
    const planted = [0, 0];
    const last: (number | undefined)[] = [];
    for (let i = 0; i < samples; i++) {
      const phase = i / samples;
      const pose = followPose(phase, 1, 1, 0, 0, stride);
      const pair = [true, false].map((near, lane) => {
        const { foot } = followLeg(fore, near, pose);
        const down = Math.abs(foot.y - pose.lift - (near ? 4 : 0)) < 1e-6;
        const x = foot.x + phase * stride;
        const prev = last[lane];
        if (down && prev !== undefined) {
          maxSlip = Math.max(maxSlip, Math.abs(x - prev));
          planted[lane]++;
        }
        last[lane] = down ? x : undefined;
        return foot;
      });
      minGap = Math.min(minGap, Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y));
    }
    contacts.push(...planted);
  }
  check('横跑时四爪各自承重，接地不滑动', contacts.every(n => n > samples / 10) && maxSlip < 1e-6);
  check('横跑时前后两对爪子各自错开，轮廓不重合', minGap > 6, `最小间距 ${minGap.toFixed(1)}`);
}
