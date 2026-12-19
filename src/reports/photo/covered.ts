import type { Box } from './boxes';

/**
 * Tells a covered face from a face that still shows, for the moderator's second search.
 *
 * The face detector still finds a face-shaped blur where the phone covered a face, because it looks at a small, soft
 * version of the photo anyway. A cover is the photo shrunk to 24 px and stretched back, so inside it almost nothing
 * differs from a lightly smoothed copy of itself. A real face, even a dark or slightly soft one, keeps eyes, mouth and
 * skin texture that a smoothed copy loses. The measure is that lost detail divided by the area's contrast, so a dark
 * face is not mistaken for a cover. Only the middle half of a found box is measured. Measured on the test portrait
 * (docs/DECISIONS.md): the covered face as the moderator receives it (WebP) 0.055; the same face uncovered 0.23 to
 * 0.30, at a quarter brightness 0.21 to 0.28, softened threefold 0.15 to 0.21, and as a 20 px face 0.42 to 0.55.
 */
export const COVERED_BELOW = 0.1;

/** Luminance of RGBA pixels (Rec. 709). */
export function luminance(rgba: ArrayLike<number>): Float32Array {
  const out = new Float32Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = 0.2126 * rgba[i * 4]! + 0.7152 * rgba[i * 4 + 1]! + 0.0722 * rgba[i * 4 + 2]!;
  return out;
}

/** Detail lost to smoothing (block averages, bilinear back), relative to the area's contrast. Pure. */
export function smoothness(lum: ArrayLike<number>, w: number, h: number, block = 6): number {
  const n = w * h;
  if (n === 0 || w < block * 2 || h < block * 2) return 1; // too small to judge: treat as visible
  const bw = Math.ceil(w / block), bh = Math.ceil(h / block);
  const means = new Float32Array(bw * bh);
  const counts = new Float32Array(bw * bh);
  let sum = 0, sq = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = lum[y * w + x]!;
      const b = Math.floor(y / block) * bw + Math.floor(x / block);
      means[b]! += v;
      counts[b]! += 1;
      sum += v;
      sq += v * v;
    }
  }
  for (let b = 0; b < means.length; b++) means[b] = means[b]! / counts[b]!;
  // Bilinear sample of the block means at a pixel, with block centres as sample points.
  const at = (x: number, y: number) => {
    const fx = Math.min(bw - 1, Math.max(0, (x + 0.5) / block - 0.5));
    const fy = Math.min(bh - 1, Math.max(0, (y + 0.5) / block - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1);
    const tx = fx - x0, ty = fy - y0;
    const top = means[y0 * bw + x0]! * (1 - tx) + means[y0 * bw + x1]! * tx;
    const bottom = means[y1 * bw + x0]! * (1 - tx) + means[y1 * bw + x1]! * tx;
    return top * (1 - ty) + bottom * ty;
  };
  let lost = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) lost += Math.abs(lum[y * w + x]! - at(x, y));
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sq / n - mean * mean));
  return lost / n / (std + 1);
}

/** The middle of a found face: the detector's box edges often reach past the cover into the sharp photo. */
export function inner(box: Box, keep = 0.5): Box {
  const dx = (box.w * (1 - keep)) / 2, dy = (box.h * (1 - keep)) / 2;
  return { x: box.x + dx, y: box.y + dy, w: box.w * keep, h: box.h * keep };
}

/** Found faces that still show: drops the ones that sit inside a cover. */
export function stillVisible(canvas: HTMLCanvasElement, faces: readonly Box[]): Box[] {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [...faces];
  return faces.filter((face) => {
    const b = inner(face);
    const x = Math.max(0, Math.round(b.x)), y = Math.max(0, Math.round(b.y));
    const w = Math.min(canvas.width - x, Math.round(b.w)), h = Math.min(canvas.height - y, Math.round(b.h));
    if (w <= 0 || h <= 0) return true;
    return smoothness(luminance(ctx.getImageData(x, y, w, h).data), w, h) >= COVERED_BELOW;
  });
}
