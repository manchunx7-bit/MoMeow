import { STAGE_H, STAGE_W } from '../core/stage';
import type { PetRenderer } from '../pets/types';

/** Inspect the rendered silhouette, including parts that move outside the torso hitbox. */
export function poseContinuity(renderer: PetRenderer) {
  const canvas = document.createElement('canvas');
  const w = canvas.width = STAGE_W / 2, h = canvas.height = STAGE_H / 2;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const area = w * h, queue = new Int32Array(area);
  const previous = new Uint8Array(area), unvisited = new Uint8Array(area);
  const result = { frames: 0, peakChange: 0, peakDetached: 0 };

  function sample() {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.scale(0.5, 0.5);
    renderer.draw(ctx);
    ctx.restore();
    const { data } = ctx.getImageData(0, 0, w, h);
    let solid = 0, changed = 0;
    for (let i = 0; i < area; i++) {
      const opaque = Number(data[i * 4 + 3] > 160); // Exclude the ground shadow and fine whiskers.
      solid += opaque;
      changed += Number(opaque !== previous[i]);
      previous[i] = unvisited[i] = opaque;
    }
    if (result.frames > 0) result.peakChange = Math.max(result.peakChange, changed / Math.max(1, solid));
    result.frames++;

    const head = renderer.anchors.head;
    const root = Math.floor(head.y / 2) * w + Math.floor(head.x / 2);
    let count = 0;
    const add = (i: number) => {
      if (unvisited[i]) { unvisited[i] = 0; queue[count++] = i; }
    };
    add(root);
    for (let j = 0; j < count; j++) {
      const at = queue[j], x = at % w;
      for (let dy = -1; dy <= 1; dy++) {
        const row = at + dy * w;
        if (row < 0 || row >= area) continue;
        add(row);
        if (x > 0) add(row - 1);
        if (x < w - 1) add(row + 1);
      }
    }
    result.peakDetached = Math.max(result.peakDetached, solid - count);
  }
  return { sample, result };
}
