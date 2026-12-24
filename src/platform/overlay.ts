import type { OverlayState } from './types';

/** Move both the origin and the artwork through zoom, physical pixels and overlay-local DPI. */
export function projectOverlay(state: OverlayState, scale: number, origin = { x: 0, y: 0 }): OverlayState {
  const fish = state.fish
    ? { ...state.fish, x: (state.fish.x - origin.x) * scale, y: (state.fish.y - origin.y) * scale, size: (state.fish.size ?? 1) * scale }
    : null;
  // The cup size is already the selected pet size. Its position crosses the
  // virtual-desktop and physical-pixel boundaries, while its visual scale does not.
  const cup = state.cup
    ? { ...state.cup, x: (state.cup.x - origin.x) * scale, y: (state.cup.y - origin.y) * scale, size: (state.cup.size ?? 1) * scale }
    : null;
  const yarn = state.yarn
    ? {
        ...state.yarn,
        x: (state.yarn.x - origin.x) * scale,
        y: (state.yarn.y - origin.y) * scale,
        trail: state.yarn.trail.map((v, i) => (v - (i % 2 ? origin.y : origin.x)) * scale),
        anchor: state.yarn.anchor && { x: (state.yarn.anchor.x - origin.x) * scale, y: (state.yarn.anchor.y - origin.y) * scale },
        size: (state.yarn.size ?? 1) * scale,
      }
    : null;
  const heist = state.heist
    ? { ...state.heist, x: (state.heist.x - origin.x) * scale, y: (state.heist.y - origin.y) * scale, size: (state.heist.size ?? 1) * scale }
    : null;
  const g = state.garden;
  const P = (p: { x: number; y: number }) => ({ x: (p.x - origin.x) * scale, y: (p.y - origin.y) * scale });
  const garden = g
    ? {
        ...g,
        size: (g.size ?? 1) * scale,
        plants: g.plants.map((p) => ({ ...p, ...P(p) })),
        particles: g.particles.map((q) => ({ ...q, ...P(q) })),
        butterfly: g.butterfly && { ...g.butterfly, ...P(g.butterfly) },
        cloud: g.cloud && { ...g.cloud, ...P(g.cloud) },
        seed: g.seed && P(g.seed),
        vine: g.vine && { ...g.vine, ...P(g.vine) },
        vines: g.vines?.map((v) => ({ ...v, ...P(v) })),
        fireflies: g.fireflies?.map((f) => ({ ...f, ...P(f) })),
        gap: g.gap && { ...P(g.gap), half: g.gap.half * scale },
        ledge: g.ledge && { ...P(g.ledge), w: g.ledge.w * scale, h: g.ledge.h * scale },
      }
    : null;
  const handover = state.handover
    ? {
        ...state.handover,
        x: (state.handover.x - origin.x) * scale,
        y: (state.handover.y - origin.y) * scale,
        size: (state.handover.size ?? 1) * scale,
      }
    : null;
  const visit = state.visit
    ? {
        ...state.visit,
        x: (state.visit.x - origin.x) * scale,
        y: (state.visit.y - origin.y) * scale,
        size: (state.visit.size ?? 1) * scale,
      }
    : null;
  return { laser: state.laser, fish, cup, yarn, heist, garden, handover, visit };
}
