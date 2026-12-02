import { getPet } from "/src/pets/registry.ts";
import { GROUND_Y, PET_X } from "/src/core/stage.ts";
import { drawFishShape } from "/src/core/fx.ts";

// Storyboards for the README. Poses, gait, ears, eyes, springs and fish use the shipping artwork.
// The camera, explanatory labels and timed pointer gestures belong to these demonstrations.
const W = 768,
  H = 380,
  FLOOR = 303;
const clamp = (x) => Math.max(0, Math.min(1, x));
const progress = (t, a, b) => clamp((t - a) / (b - a));
const smooth = (x) => x * x * (3 - 2 * x);
const mix = (a, b, p) => a + (b - a) * p;
const SANS = '"Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
const themes = {
  laser: {
    pet: "sumi",
    title: "它刹不住了。",
    key: "Ctrl + Alt + L",
    bg: "#f8e9dc",
    ink: "#4b3028",
    accent: "#b44835",
    muted: "#815e50",
    floor: "#ecd3bf",
    scale: 1.07,
  },
  fish: {
    pet: "siamese",
    title: "这一口，空中接。",
    key: "Ctrl + Alt + F",
    bg: "#d9eeeb",
    ink: "#183f41",
    accent: "#1b706d",
    muted: "#527679",
    floor: "#c1dcd6",
    scale: 1.12,
  },
  typing: {
    pet: "sumi",
    title: "你又在删稿了？",
    key: "Backspace × 6",
    bg: "#e9e5f6",
    ink: "#392d51",
    accent: "#6a508c",
    muted: "#71647d",
    floor: "#d7d0e6",
    scale: 1.28,
  },
};
function pose(t, activity, expression, facing = 1) {
  return {
    time: t,
    activity,
    activityTime: t,
    expression,
    facing,
    lookAt: null,
    workGaze: null,
    moveSpeed: 0,
    airborne: 0,
    dragVelocity: { x: 0, y: 0 },
    purring: false,
    blush: 0,
    headPet: null,
    nuzzle: null,
    ledge: false,
    windowSlip: null, ledgePrank: null,
    peek: 0,
    skid: 0,
    spin: false,
    doze: 0,
  };
}
function text(g, string, x, y, size, color, weight = 600) {
  g.fillStyle = color;
  g.font = `${weight} ${size}px ${SANS}`;
  g.fillText(string, x, y);
}
function rect(g, x, y, w, h, r, fill) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = fill;
  g.fill();
}
function circle(g, x, y, r, color) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
}
function stage(g, theme, who, caption) {
  g.fillStyle = theme.bg;
  g.fillRect(0, 0, W, H);
  text(g, theme.title, 33, 57, 38, theme.ink, 750);
  g.font = `600 16px ${SANS}`;
  const width = g.measureText(theme.key).width + 34;
  rect(g, W - 32 - width, 28, width, 36, 10, "#ffffffb0");
  circle(g, W - 32 - width + 13, 46, 3.1, theme.accent);
  text(g, theme.key, W - 32 - width + 22, 52, 15, theme.ink);
  g.fillStyle = theme.floor;
  g.fillRect(0, FLOOR + 1, W, H - FLOOR);
  g.fillStyle = theme.muted + "36";
  g.fillRect(0, FLOOR, W, 1);
  text(g, who, 33, 349, 17, theme.accent, 700);
  text(g, caption, 164, 349, 21, theme.ink, 650);
}
function shadow(g, x, air) {
  g.save();
  g.translate(x, FLOOR);
  g.scale(1, 0.14);
  g.beginPath();
  g.ellipse(0, 0, Math.max(27, 58 - air * 0.23), 40, 0, 0, Math.PI * 2);
  g.fillStyle = `rgba(59,48,50,${0.13 - air * 0.00065})`;
  g.fill();
  g.restore();
}
function beam(g, x, y) {
  const glow = g.createRadialGradient(x, y, 1, x, y, 17);
  glow.addColorStop(0, "#ff4534af");
  glow.addColorStop(1, "#ff453400");
  circle(g, x, y, 17, glow);
  circle(g, x, y, 5.3, "#e33a29");
  circle(g, x - 0.7, y - 0.7, 1.9, "#fff4d9");
}
function sparks(g, x, y, p, color) {
  if (p <= 0 || p >= 1) return;
  g.save();
  g.strokeStyle = color;
  g.globalAlpha = 1 - p;
  g.lineWidth = 3;
  g.lineCap = "round";
  for (const angle of [-2.7, -2.0, -1.3, -0.6]) {
    const r = 10 + p * 22;
    g.beginPath();
    g.moveTo(x + Math.cos(angle) * r, y + Math.sin(angle) * r);
    g.lineTo(x + Math.cos(angle) * (r + 8), y + Math.sin(angle) * (r + 8));
    g.stroke();
  }
  g.restore();
}
function laser(t) {
  let x = 158,
    dotX = 240,
    dotY = FLOOR - 10,
    caption = "红点一晃，屁股先扭起来。";
  let state = pose(t, "hunt", "hunt");
  if (t < 0.7) {
    dotX = 240 + Math.sin(t * 12) * 17;
  } else if (t < 1.95) {
    const p = progress(t, 0.7, 1.95);
    x = mix(158, 494, smooth(p));
    dotX = mix(240, 635, smooth(p));
    state = pose(t, "chase", "hunt");
    state.moveSpeed = 450;
    caption = "光标一跑，四只爪子一起追。";
  } else if (t < 2.65) {
    const p = progress(t, 1.95, 2.65);
    x = mix(494, 563, 1 - (1 - p) ** 3);
    dotX = mix(635, 220, smooth(p));
    state = pose(t, "chase", "hunt");
    state.skid = Math.sin(Math.PI * Math.min(1, p * 1.15));
    state.moveSpeed = 190 * (1 - p);
    caption = "红点突然掉头，猫还在往前滑。";
  } else if (t < 3.55) {
    const p = progress(t, 2.65, 3.55);
    x = mix(563, 276, smooth(p));
    dotX = 220 - 38 * p;
    state = pose(t, "chase", "hunt", -1);
    state.moveSpeed = -430;
    caption = "掉头，再追！";
  } else if (t < 4.15) {
    const p = progress(t, 3.55, 4.15);
    x = mix(276, 158, smooth(p));
    dotX = 177;
    state = pose(t, "pounce", "hunt", -1);
    state.airborne = Math.sin(Math.PI * p) * 52;
    caption = "一爪按住。";
  } else {
    state = pose(t, "idle", "curious", -1);
    dotX = t > 4.73 ? 240 : -99;
    caption = "抬爪一看，咦？";
  }
  return {
    x,
    state,
    caption,
    look: { x: dotX > 0 ? dotX : 167, y: dotY },
    overlay(g) {
      if (dotX > 0) beam(g, dotX, dotY);
      if (t >= 1.97 && t < 2.65) {
        const p = progress(t, 1.97, 2.65);
        for (let i = 0; i < 4; i++)
          circle(
            g,
            x - 36 - i * 16 * p,
            FLOOR - 4 - 13 * Math.sin(p * Math.PI + i * 0.3),
            Math.max(0.4, (5 - i * 0.6) * (1 - p)),
            "#aa816872",
          );
      }
    },
    event: t >= 4.15 ? "land" : null,
  };
}
function fish(t) {
  let x = 170,
    fx = 273,
    fy = 185,
    rot = -0.2,
    caption = "拿稳小鱼干，它的眼睛会跟着走。",
    state = pose(t, "idle", "curious");
  if (t < 0.75) {
    fy += Math.sin(t * 9) * 9;
  } else if (t < 2.45) {
    const p = progress(t, 0.75, 2.45);
    x = mix(170, 486, smooth(p));
    fx = mix(273, 533, p);
    fy = mix(185, 155, p) - 103 * Math.sin(Math.PI * p);
    rot = -0.75 + p * 1.2;
    state = pose(t, "chase", "hunt");
    state.moveSpeed = 365;
    state.airborne =
      t > 1.6 ? 62 * Math.sin(Math.PI * progress(t, 1.6, 2.98)) : 0;
    caption = t < 1.6 ? "手腕一甩，小鱼干飞出去了。" : "仰头，起跳，张嘴。";
  } else if (t < 3.05) {
    x = 486;
    state = pose(t, "chase", "happy");
    state.moveSpeed = 50;
    state.airborne =
      t < 2.98 ? 62 * Math.sin(Math.PI * progress(t, 1.6, 2.98)) : 0;
    caption = "接到了！";
  } else if (t < 3.86) {
    x = 486;
    state = pose(t, "eat", "happy");
    caption = "落地再嚼两口。";
  } else {
    const p = progress(t, 3.86, 5.15);
    x = mix(486, 170, smooth(p));
    state = pose(t, p < 0.96 ? "walk" : "idle", "curious", -1);
    state.moveSpeed = p < 0.96 ? -220 : 0;
    caption = "还有一条吗？";
    fx = 273;
    fy = 185;
  }
  return {
    x,
    state,
    caption,
    look: { x: fx, y: fy },
    event: t >= 2.98 ? "land" : null,
    overlay(g, mouth) {
      if (t < 2.45) {
        const a = smooth(progress(t, 2.08, 2.45));
        drawFishShape(g, mix(fx, mouth.x, a), mix(fy, mouth.y, a), rot, 1.18);
      } else if (t < 3.25) {
        drawFishShape(
          g,
          mouth.x + 5,
          mouth.y + 4,
          0.14,
          1.05 * (1 - 0.65 * progress(t, 3.03, 3.25)),
        );
        sparks(g, mouth.x, mouth.y, progress(t, 2.45, 2.97), "#bd7a29");
      } else if (t > 4.73) {
        drawFishShape(g, 273, 185, -0.2, 1.18 * progress(t, 4.73, 4.95));
      }
    },
  };
}
function typing(t) {
  const x = 497;
  const beats = [1.45, 1.65, 1.85, 2.05, 2.25, 2.45];
  const removed = beats.filter((at) => t >= at).length;
  const cover = t >= 2.45 && t < 4.07;
  const state = pose(
    t,
    cover ? "facepaw" : "typing",
    cover ? "sad" : "curious",
    -1,
  );
  const caption = cover
    ? "退格连按六次，它把眼睛捂上了。"
    : t < 1.45
      ? "你敲一个字，它跟着拍一下爪。"
      : t < 2.45
        ? "等等，这行又要删？"
        : "爪子放下，偷偷看你一眼。";
  return {
    x,
    state,
    caption,
    look: { x: 275, y: 216 },
    event: null,
    tap: !cover && Math.floor(t * 4.6),
    overlay(g) {
      rect(g, 48, 117, 261, 131, 13, "#fbf8ff");
      rect(g, 48, 117, 261, 29, 10, "#d9cee9");
      circle(g, 65, 131, 3.2, "#8a759c");
      circle(g, 76, 131, 3.2, "#ad99be");
      text(g, "草稿", 91, 136, 12, "#4e415e");
      const line = "今天准时下班";
      const typed = t < 1.3 ? Math.min(6, 1 + Math.floor(t * 5)) : 6;
      const copy = t > 4.1 ? "" : line.slice(0, Math.max(0, typed - removed));
      text(g, copy, 64, 191, 25, "#463953");
      g.font = `600 25px ${SANS}`;
      const width = g.measureText(copy).width;
      if (Math.floor(t * 3) % 2 === 0 || (t > 1.45 && t < 2.55))
        g.fillRect(65 + width, 168, 2, 26);
      if (t >= 1.45 && t < 3.38) {
        const down = beats.some((at) => t >= at && t < at + 0.11);
        rect(g, 65, 206, 114, 26, 6, down ? "#705586" : "#eee7f5");
        text(g, "⌫  Backspace", 75, 224, 13, down ? "#ffffff" : "#6a527e");
      }
    },
  };
}
export function makeShowcase(canvas, key) {
  const theme = themes[key];
  const solve = { laser, fish, typing }[key];
  if (!theme) throw Error("Unknown storyboard");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  const pet = getPet(theme.pet).createRenderer();
  const scale = theme.scale;
  const initial = solve(0);
  for (let i = 0; i < 72; i++) pet.update(1 / 60, initial.state);
  let previousEvent = null,
    lastTap = null,
    previousActivity = null,
    activityStart = 0;
  return function frame(t, dt) {
    const shot = solve(t);
    const { x, state } = shot;
    state.lookAt = {
      x: PET_X + (shot.look.x - x) / scale,
      y: GROUND_Y + (shot.look.y - FLOOR) / scale,
    };
    if (state.activity !== previousActivity) {
      previousActivity = state.activity;
      activityStart = t;
    }
    state.activityTime = t - activityStart;
    if (shot.event && shot.event !== previousEvent) pet.trigger(shot.event);
    previousEvent = shot.event;
    if (typeof shot.tap === "number" && lastTap !== shot.tap) {
      pet.trigger("tap");
      lastTap = shot.tap;
    }
    pet.update(dt, state);
    stage(
      g,
      theme,
      theme.pet === "sumi" ? "墨丸 Sumi" : "奶团子 Mochi",
      shot.caption,
    );
    shadow(g, x, state.airborne);
    g.save();
    g.translate(x - PET_X * scale, FLOOR - GROUND_Y * scale);
    g.scale(scale, scale);
    pet.draw(g);
    g.restore();
    shot.overlay(g, {
      x: x + (pet.anchors.mouth.x - PET_X) * scale,
      y: FLOOR + (pet.anchors.mouth.y - GROUND_Y) * scale,
    });
  };
}
