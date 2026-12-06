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
  return { laser: state.laser, fish, cup, handover, visit };
}
