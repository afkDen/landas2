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
 * A station's doors (places/door-layers.ts) use the same square plate in the state colour: `free`, `steps`, `open`.
 *
 * Any other door or crossing button on the street is a small quiet plate, `street`: grey on the surface colour.
 *
 * A picked curb, elevator or door (inspect-map.ts) wears the plate in indigo: `picked`.
 *
 * The chosen place wears a larger drop-shaped marker, `pin-chosen-<glyph>-…`, whose tip stands on the place.
 */
import type { Map as MapLibreMap } from 'maplibre-gl';

/** CSS size of every pin image; the layers scale it (24 px at icon-size 1). */
const BOX = 24;
const RATIO = 2;
const PIN = /^pin-(transit|rest|station|free|steps|open|street|picked|chosen)-([a-z-]+)-(light|dark|night)(-hc)?$/;

type SpriteImage = { data: { width: number; height: number; data: Uint8Array | Uint8ClampedArray }; pixelRatio: number; sdf?: boolean };

/** Alpha from a signed-distance value: the sprite's edge sits at 0.75 (192 of 255). */
const edge = (v: number) => Math.max(0, Math.min(1, (v - 192) / 24 + 0.5));

function rgb(color: string): [number, number, number] {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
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
  const PLATE: Record<string, [string, string]> = {
    transit: ['--tayum', '--on-tayum'], chosen: ['--tayum', '--on-tayum'], free: ['--tayum', '--on-tayum'], picked: ['--tayum', '--on-tayum'],
    rest: ['--jade', '--on-jade'], steps: ['--blocked', '--surface'], street: ['--surface', '--ink-2'],
  };
  const [fill, ink] = (PLATE[kind!] ?? ['--surface', '--ink']).map(token) as [string, string];
  const ring = token(hc || kind === 'station' || kind === 'open' ? '--ink' : kind === 'street' ? '--map-walk-edge' : '--surface');
  if (kind === 'chosen') return drawChosen(glyph, { fill, ink, ring });

  const size = BOX * RATIO;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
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

  drawGlyph(ctx, glyph, ink, BOX / 2, BOX / 2, BOX * 0.68);
  return { data: ctx.getImageData(0, 0, size, size), pixelRatio: RATIO };
}

/** Marker of the place on screen: a disc with a tip, tip at the bottom centre of the image. */
function drawChosen(glyph: SpriteImage, c: { fill: string; ink: string; ring: string }) {
  const W = 48;
  const H = 58;
  const canvas = document.createElement('canvas');
  canvas.width = W * RATIO;
  canvas.height = H * RATIO;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.scale(RATIO, RATIO);
  const drop = (inset: number) => {
    const r = 21 - inset;
    ctx.beginPath();
    ctx.arc(W / 2, 23, r, Math.PI * 0.75, Math.PI * 0.25);
    ctx.lineTo(W / 2, H - 4 - inset * 1.4);
    ctx.closePath();
  };
  ctx.fillStyle = c.ring;
  drop(0);
  ctx.fill();
  ctx.fillStyle = c.fill;
  drop(3);
  ctx.fill();
  drawGlyph(ctx, glyph, c.ink, W / 2, 23, 23);
  return { data: ctx.getImageData(0, 0, canvas.width, canvas.height), pixelRatio: RATIO };
}

/** The glyph: the sprite's signed-distance image, coloured and centred on a point at `px` wide. */
function drawGlyph(ctx: CanvasRenderingContext2D, glyph: SpriteImage, ink: string, cx: number, cy: number, px: number) {
  const { width: gw, height: gh, data: sdf } = glyph.data;
  const g = document.createElement('canvas');
  g.width = gw;
  g.height = gh;
  const gctx = g.getContext('2d', { willReadFrequently: true });
  if (!gctx) return;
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
  const drawn = (cell * px) / 24;
  ctx.drawImage(g, cx - drawn / 2, cy - drawn / 2, drawn, drawn);
}
