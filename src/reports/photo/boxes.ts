/**
 * Geometry for the on-device face search (docs/DECISIONS.md "Report photos: face detector and cover"). The short-range
 * detector is tuned for faces close to the camera; street photos have small, distant faces, so the photo is also
 * searched in overlapping tiles, each enlarged to the detector's working size, and the hits are merged. Pure, so the
 * tiling and merging are tested without a browser.
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The whole photo first, then a 2 × 2 grid of tiles that overlap by a fifth, then a 3 × 3 grid for large photos. */
export function tiles(width: number, height: number): Box[] {
  const out: Box[] = [{ x: 0, y: 0, w: width, h: height }];
  const grids = Math.max(width, height) >= 1000 ? [2, 3] : [2];
  for (const n of grids) {
    const tw = Math.ceil((width / n) * 1.2);
    const th = Math.ceil((height / n) * 1.2);
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < n; col++) {
        const x = Math.min(width - tw, Math.max(0, Math.round((col * width) / n - (tw - width / n) / 2)));
        const y = Math.min(height - th, Math.max(0, Math.round((row * height) / n - (th - height / n) / 2)));
        out.push({ x, y, w: Math.min(tw, width), h: Math.min(th, height) });
      }
    }
  }
  return out;
}

/** A box found in a tile drawn at `scale`, moved back into photo coordinates. */
export function fromTile(found: Box, tile: Box, scale: number): Box {
  return { x: tile.x + found.x / scale, y: tile.y + found.y / scale, w: found.w / scale, h: found.h / scale };
}

function iou(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

const contains = (a: Box, b: Box) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;

/**
 * Joins hits that are the same face seen in several tiles. Overlapping boxes become their union, so the cover is
 * never smaller than any single hit (a privacy cover errs large).
 */
export function merge(boxes: readonly Box[], threshold = 0.3): Box[] {
  const out: Box[] = [];
  for (const box of boxes) {
    if (!(box.w > 0 && box.h > 0)) continue;
    const same = out.findIndex((o) => iou(o, box) >= threshold || contains(o, box) || contains(box, o));
    if (same < 0) {
      out.push({ ...box });
      continue;
    }
    const o = out[same]!;
    const x = Math.min(o.x, box.x), y = Math.min(o.y, box.y);
    out[same] = { x, y, w: Math.max(o.x + o.w, box.x + box.w) - x, h: Math.max(o.y + o.h, box.y + box.h) - y };
  }
  return out;
}

/** Grows a face box to take in hair, ears and chin, clamped to the photo. */
export function pad(box: Box, width: number, height: number, factor = 0.35): Box {
  const dx = box.w * factor, dy = box.h * factor;
  const x = Math.max(0, box.x - dx), y = Math.max(0, box.y - dy * 1.3);
  return { x, y, w: Math.min(width, box.x + box.w + dx) - x, h: Math.min(height, box.y + box.h + dy) - y };
}

/** Fits a photo inside `max` on its long edge without enlarging it. */
export function fit(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
