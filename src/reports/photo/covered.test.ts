import { expect, test } from 'vitest';
import { COVERED_BELOW, inner, smoothness } from './covered';

const W = 90, H = 110;
/** A tiny random image stretched up bilinearly: what the phone's cover looks like. */
function cover(seed = 7): Float32Array {
  const sw = 4, sh = 5;
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) * 255;
  const small = Array.from({ length: sw * sh }, rnd);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const fx = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / W - 0.5)), fy = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / H - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
      const tx = fx - x0, ty = fy - y0;
      out[y * W + x] = (small[y0 * sw + x0]! * (1 - tx) + small[y0 * sw + x1]! * tx) * (1 - ty) + (small[y1 * sw + x0]! * (1 - tx) + small[y1 * sw + x1]! * tx) * ty;
    }
  }
  return out;
}
/** Sharp features on a soft base: eyes, a mouth and skin grain, roughly. */
function face(contrast = 1): Float32Array {
  const out = cover(3);
  let s = 11;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      s = (s * 16807) % 2147483647;
      const eye = (Math.hypot(x - 30, y - 40) < 6 || Math.hypot(x - 60, y - 40) < 6) ? -90 : 0;
      const mouth = y > 75 && y < 80 && x > 32 && x < 58 ? -70 : 0;
      out[y * W + x] = (out[y * W + x]! + eye + mouth + ((s % 21) - 10)) * contrast;
    }
  }
  return out;
}

test('a cover reads as covered, a face reads as visible', () => {
  expect(smoothness(cover(), W, H)).toBeLessThan(COVERED_BELOW);
  expect(smoothness(cover(99), W, H)).toBeLessThan(COVERED_BELOW);
  expect(smoothness(face(), W, H)).toBeGreaterThan(COVERED_BELOW * 1.3);
});

test('a dark face is still visible: the measure follows contrast, not brightness', () => {
  const bright = smoothness(face(1), W, H), dark = smoothness(face(0.2), W, H);
  expect(dark).toBeGreaterThan(COVERED_BELOW * 1.3);
  expect(Math.abs(dark - bright) / bright).toBeLessThan(0.35);
});

test('areas too small to judge count as visible, and the middle of a box is used', () => {
  expect(smoothness(new Float32Array(100), 10, 10)).toBe(1);
  const b = inner({ x: 0, y: 0, w: 100, h: 50 });
  for (const [k, v] of Object.entries({ x: 25, y: 12.5, w: 50, h: 25 })) expect(b[k as keyof typeof b]).toBeCloseTo(v);
});
