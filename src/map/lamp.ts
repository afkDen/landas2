/**
 * The street-lamp mark of lit streets (DESIGN.md §3, §11): a small round lamp placed along the street by a symbol
 * layer, drawn at runtime from the live design tokens so it always matches the active theme.
 *
 * - Light: a warm bulb (pale gold centre, amber rim) cut out of the street by a thin paper ring.
 * - Dark and night: a bright lamp with a soft warm glow, so it reads as light on a dark street.
 * - High contrast: an amber dot inside a solid ink ring, a shape no other mark uses (not colour alone).
 *
 * The image id carries the theme and contrast, so a theme change asks for a new image and the old one stays cached.
 */
import type { MapTheme } from './palette';

const PREFIX = 'lamp-';
/** Drawn at twice the CSS size, so the lamp stays crisp on phone screens. */
const RATIO = 2;

export function lampImageId(theme: MapTheme, highContrast: boolean): string {
  return `${PREFIX}${theme}${highContrast ? '-hc' : ''}`;
}

type Lamp = { data: ImageData; pixelRatio: number };

/** The lamp image for an id from lampImageId, or null for any other id. */
export function drawLamp(id: string, el: Element = document.documentElement): Lamp | null {
  const match = /^lamp-(light|dark|night)(-hc)?$/.exec(id);
  if (!match) return null;
  const glow = match[1] !== 'light';
  const hc = !!match[2];
  const css = getComputedStyle(el);
  const token = (name: string) => css.getPropertyValue(name).trim();
  const lamp = token('--lamp');
  const soft = token('--lamp-soft');
  const ink = token('--ink');
  const surface = token('--surface');

  // CSS sizes: the box holds the glow (dark), the paper ring (light) or the ink ring (contrast).
  const box = hc ? 14 : glow ? 22 : 12;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = box * RATIO;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.scale(RATIO, RATIO);
  const c = box / 2;
  const disc = (r: number, fill: string, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  };

  if (hc) {
    disc(6.25, ink);
    disc(4, lamp);
  } else if (glow) {
    // The glow: the lamp colour, faded out by an alpha-only mask (no dark fringe from a "transparent" stop).
    disc(c, lamp, 0.5);
    const fade = ctx.createRadialGradient(c, c, 2.5, c, c, c);
    fade.addColorStop(0, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, box, box);
    ctx.globalCompositeOperation = 'source-over';
    disc(4, lamp);
    // A hot centre: the lamp colour lifted toward the warm ink of the theme.
    disc(2, ink, 0.55);
  } else {
    disc(5.8, surface);
    disc(4.5, lamp);
    // The bulb: the amber rim stays, the centre lifts toward the pale lamp tint.
    disc(3, soft, 0.6);
    disc(1.4, soft, 0.5);
  }
  return { data: ctx.getImageData(0, 0, canvas.width, canvas.height), pixelRatio: RATIO };
}
