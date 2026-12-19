import { expect, test } from 'vitest';
import { fit, fromTile, merge, pad, tiles } from './boxes';

test('tiles cover the whole photo, overlap, and stay inside it', () => {
  for (const [w, h] of [[1600, 1200], [800, 600], [900, 1600]] as const) {
    const list = tiles(w, h);
    expect(list[0]).toEqual({ x: 0, y: 0, w, h });
    for (const t of list) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.x + t.w).toBeLessThanOrEqual(w);
      expect(t.y + t.h).toBeLessThanOrEqual(h);
    }
    // Every point of the photo lies inside at least one small tile, so a face on a tile seam is still seen whole.
    const small = list.slice(1);
    for (let x = 0; x < w; x += 37) for (let y = 0; y < h; y += 41) {
      expect(small.some((t) => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h)).toBe(true);
    }
  }
  expect(tiles(1600, 1200)).toHaveLength(1 + 4 + 9);
  expect(tiles(800, 600)).toHaveLength(1 + 4);
});

test('a hit in an enlarged tile maps back to photo coordinates', () => {
  expect(fromTile({ x: 100, y: 50, w: 40, h: 40 }, { x: 600, y: 400, w: 500, h: 400 }, 2)).toEqual({ x: 650, y: 425, w: 20, h: 20 });
});

test('the same face found in several tiles becomes one cover at least as large as every hit', () => {
  const merged = merge([
    { x: 100, y: 100, w: 50, h: 50 },
    { x: 105, y: 98, w: 52, h: 55 },
    { x: 110, y: 110, w: 20, h: 20 },
    { x: 400, y: 100, w: 30, h: 30 },
    { x: 0, y: 0, w: 0, h: 10 },
  ]);
  expect(merged).toHaveLength(2);
  expect(merged[0]).toEqual({ x: 100, y: 98, w: 57, h: 55 });
});

test('padding grows the cover past hair and chin but never outside the photo', () => {
  expect(pad({ x: 100, y: 100, w: 100, h: 100 }, 1000, 1000)).toEqual({ x: 65, y: 54.5, w: 170, h: 180.5 });
  expect(pad({ x: 0, y: 0, w: 100, h: 100 }, 120, 120)).toEqual({ x: 0, y: 0, w: 120, h: 120 });
});

test('photos shrink to the long-edge limit and are never enlarged', () => {
  expect(fit(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
  expect(fit(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
  expect(fit(640, 480, 1600)).toEqual({ width: 640, height: 480 });
});
