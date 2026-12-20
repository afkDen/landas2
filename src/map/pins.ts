/**
 * Map pins for stops and stations (DIRECTION §0.1: kinds told apart by plate colour and shape, not glyph alone), drawn
 * at run time from the live tokens and the map sprite's glyph, so plate and glyph are one image that is placed (or
 * dropped in a crowd) as a whole:
 *
 * - transit stop: a circle in indigo (--tayum) with the glyph in --on-tayum;
 * - rest stop: a rounded square in jade (--jade) with the glyph in --on-jade;
 * - station: a rounded square in the surface colour with an ink ring and ink glyph, drawn larger by its layer.
 *
 * Every pin wears a thin ring in the map's surface colour so it lifts off any street; high contrast thickens the ring
 * in ink. Ids: `pin-<transit|rest|station>-<glyph>-<theme>[-hc]` (places/map-style.ts builds them).
 */
import type { Map as MapLibreMap } from 'maplibre-gl';

/** CSS size of every pin image; the layers scale it (24 px at icon-size 1). */
const BOX = 24;
const RATIO = 2;
const PIN = /^pin-(transit|rest|station)-([a-z-]+)-(light|dark|night)(-hc)?$/;

type SpriteImage = { data: { width: number; height: number; data: Uint8Array | Uint8ClampedArray }; pixelRatio: number; sdf?: boolean };

/** Alpha from a signed-distance value: the sprite's edge sits at 0.75 (192 of 255). */
const edge = (v: number) => Math.max(0, Math.min(1, (v - 192) / 24 + 0.5));

function rgb(color: string): [number, number, number] {
  const c = document.createElement('canvas').getContext('2d');
  if (!c) return [0, 0, 0];
  c.fillStyle = color;
  c.fillRect(0, 0, 1, 1);
  const d = c.getImageData(0, 0, 1, 1).data;
  return [d[0]!, d[1]!, d[2]!];
}

/** The pin image for an id, or null for any other id (or before the sprite has loaded). */
export function drawPin(id: string, map: Pick<MapLibreMap, 'getImage'>, el: Element = document.documentElement): { data: ImageData; pixelRatio: number } | null {
  const match = PIN.exec(id);
  if (!match) return null;
  const [, kind, glyphId, , hcFlag] = match;
  const hc = !!hcFlag;
  const glyph = map.getImage(glyphId!) as SpriteImage | null | undefined;
  if (!glyph?.data) return null;

  const css = getComputedStyle(el);
  const token = (name: string) => css.getPropertyValue(name).trim();
  const fill = kind === 'transit' ? token('--tayum') : kind === 'rest' ? token('--jade') : token('--surface');
  const ink = kind === 'transit' ? token('--on-tayum') : kind === 'rest' ? token('--on-jade') : token('--ink');
  const ring = hc || kind === 'station' ? token('--ink') : token('--surface');

  const size = BOX * RATIO;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(RATIO, RATIO);

  // The plate: ring, then fill inset by the ring's width.
  const ringW = hc ? 2.5 : kind === 'station' ? 2 : 1.5;
  const shape = (inset: number) => {
    ctx.beginPath();
    if (kind === 'transit') ctx.arc(BOX / 2, BOX / 2, BOX / 2 - inset, 0, Math.PI * 2);
    else ctx.roundRect(inset, inset, BOX - inset * 2, BOX - inset * 2, Math.max(2, (kind === 'station' ? 7 : 6) - inset));
  };
  ctx.fillStyle = ring;
  shape(0.5);
  ctx.fill();
  ctx.fillStyle = fill;
  shape(0.5 + ringW);
  ctx.fill();

  // The glyph: the sprite's signed-distance image, coloured, scaled into the plate.
  const { width: gw, height: gh, data: sdf } = glyph.data;
  const g = document.createElement('canvas');
  g.width = gw;
  g.height = gh;
  const gctx = g.getContext('2d');
  if (!gctx) return null;
  const out = gctx.createImageData(gw, gh);
  const [r, gr, b] = rgb(ink);
  for (let i = 0; i < gw * gh; i++) {
    // An SDF sprite keeps the distance in alpha; a plain image keeps its own alpha.
    const a = glyph.sdf === false ? sdf[i * 4 + 3]! / 255 : edge(sdf[i * 4 + 3]!);
    out.data[i * 4] = r;
    out.data[i * 4 + 1] = gr;
    out.data[i * 4 + 2] = b;
    out.data[i * 4 + 3] = Math.round(a * 255);
  }
  gctx.putImageData(out, 0, 0);
  // Sprite cells are 30 CSS px with the 24 px glyph inside; the glyph fills about two thirds of the plate.
  const cell = gw / glyph.pixelRatio;
  const scale = (BOX * 0.68) / 24;
  const drawn = cell * scale;
  ctx.drawImage(g, (BOX - drawn) / 2, (BOX - drawn) / 2, drawn, drawn);

  return { data: ctx.getImageData(0, 0, size, size), pixelRatio: RATIO };
}
