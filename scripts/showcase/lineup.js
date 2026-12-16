import { PETS } from "/src/pets/registry.ts";
import { GROUND_Y, PET_X } from "/src/core/stage.ts";

// The nine cats side by side for the README, drawn with the shipping renderers.
// Each cat takes a turn at a small gesture so the GIF loops through all of them.
const BREEDS = {
  sumi: "黑猫",
  siamese: "暹罗",
  orange: "橘猫",
  lihua: "狸花猫",
  shorthair: "美短",
  calico: "三花",
  tuxedo: "奶牛猫",
  ragdoll: "布偶",
  orangeWhite: "加白橘猫",
};
const GESTURES = ["meow", "headTilt", "slowBlink", "earTwitch", "blep", "tailFlick", "meow", "headTilt", "slowBlink"];
const CELL = 152,
  PAD = 10,
  H = 232,
  FLOOR = 168,
  SCALE = 0.86;
const SANS = '"Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

function pose(t) {
  return {
    time: t, activity: "idle", activityTime: 1 + t, expression: "neutral", facing: -1, lookAt: null,
    workGaze: null, moveSpeed: 0, airborne: 0, dragVelocity: { x: 0, y: 0 }, purring: false, blush: 0,
    headPet: null, nuzzle: null, ledge: false, windowSlip: null, ledgePrank: null, fishing: null,
    peek: 0, skid: 0, spin: false, doze: 0,
  };
}

export function makeLineup(canvas, dpr = 1, still = false) {
  const ids = Object.keys(PETS);
  const W = PAD * 2 + CELL * ids.length;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const g = canvas.getContext("2d");
  const cats = ids.map((id, i) => {
    const pet = PETS[id];
    const r = pet.createRenderer();
    const state = pose(0);
    for (let k = 0; k < 120; k++) { state.time = k / 60; r.update(1 / 60, state); }
    return { pet, r, state, x: PAD + CELL * i + CELL / 2, fired: -1 };
  });
  /** One slot per cat; at = seconds into the loop. */
  const SLOT = 0.9;
  return function frame(t, dt) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#f6efe4";
    g.fillRect(0, 0, W, H);
    cats.forEach((c, i) => {
      const slot = Math.floor(t / SLOT) % cats.length;
      const cycle = Math.floor(t / (SLOT * cats.length));
      if (!still && slot === i && c.fired !== cycle) {
        c.fired = cycle;
        c.r.trigger(GESTURES[i]);
      }
      // Glance at the neighbour who is performing.
      const star = cats[slot];
      c.state.time = 2 + t;
      c.state.activityTime = 1 + t;
      c.state.lookAt = still || slot === i ? null : { x: PET_X + (star.x - c.x) * 0.5, y: GROUND_Y - 140 };
      c.state.expression = slot === i && GESTURES[i] === "slowBlink" ? "blissful" : "neutral";
      c.r.update(dt, c.state);
      g.save();
      g.translate(c.x, FLOOR);
      g.scale(1, 0.13);
      g.beginPath();
      g.ellipse(0, 0, 44, 40, 0, 0, Math.PI * 2);
      g.fillStyle = "rgba(80,60,40,0.10)";
      g.fill();
      g.restore();
      g.save();
      g.translate(c.x - PET_X * SCALE, FLOOR - GROUND_Y * SCALE);
      g.scale(SCALE, SCALE);
      c.r.draw(g);
      g.restore();
      g.textAlign = "center";
      g.fillStyle = "#3d2f28";
      g.font = `700 17px ${SANS}`;
      g.fillText(c.pet.name, c.x, FLOOR + 30);
      g.fillStyle = "#8a7566";
      g.font = `500 12px ${SANS}`;
      g.fillText(`${c.pet.nameEn} · ${BREEDS[c.pet.id] ?? ""}`, c.x, FLOOR + 50);
    });
  };
}
