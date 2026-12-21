/**
 * Map colours come from the design tokens (src/styles/tokens.css), read from the live
 * CSS custom properties of the active theme, so the map and the interface can never drift apart.
 */
export type MapTheme = 'light' | 'dark' | 'night';

export interface MapPalette {
  theme: MapTheme;
  land: string;
  water: string;
  park: string;
  bldg: string;
  road: string;
  casing: string;
  label: string;
  ink: string;
  ink2: string;
  ink3: string;
  fits: string;
  blocked: string;
  unknown: string;
  luyang: string;
  lit: string;
  sunk: string;
  surface: string;
  /** Street-level colours (round 2). Optional so a hand-made palette (tests) still builds; the style falls back. */
  roadEdge?: string;
  asphalt?: string;
  asphaltEdge?: string;
  bldgEdge?: string;
  walk?: string;
  walkEdge?: string;
  fitWalk?: string;
  zebra?: string;
  zebraGround?: string;
  oneway?: string;
  /** The band under covered walkways. */
  cover?: string;
  tactile?: string;
  steps?: string;
  /** Street trees and other living things on the street. */
  jade?: string;
}

const TOKENS: Record<Exclude<keyof MapPalette, 'theme'>, string> = {
  roadEdge: '--map-road-edge', asphalt: '--map-asphalt', asphaltEdge: '--map-asphalt-edge', bldgEdge: '--map-bldg-edge', jade: '--jade',
  walk: '--map-walk', walkEdge: '--map-walk-edge', fitWalk: '--map-fit-walk', zebra: '--map-zebra', zebraGround: '--map-zebra-ground',
  oneway: '--map-oneway', cover: '--map-cover', tactile: '--map-tactile', steps: '--map-steps',
  land: '--map-land', water: '--map-water', park: '--map-park', bldg: '--map-bldg', road: '--map-road',
  casing: '--map-casing', label: '--map-label', ink: '--ink', ink2: '--ink-2', ink3: '--ink-3', fits: '--fits',
  blocked: '--blocked', unknown: '--unknown', luyang: '--luyang', lit: '--lit', sunk: '--sunk', surface: '--surface',
};

/** `rgb(217 164 65/.20)` → `rgba(217,164,65,0.2)`: the comma form every MapLibre version parses. */
export function normaliseColor(value: string): string {
  const v = value.trim();
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[/,]\s*([\d.]+%?))?\s*\)$/i.exec(v);
  if (!m) return v || 'transparent';
  const alpha = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  return `rgba(${m[1]},${m[2]},${m[3]},${alpha})`;
}

export function readPalette(theme: MapTheme, el: Element = document.documentElement): MapPalette {
  const css = getComputedStyle(el);
  const out = { theme } as MapPalette;
  for (const [key, prop] of Object.entries(TOKENS) as Array<[keyof typeof TOKENS, string]>) {
    out[key] = normaliseColor(css.getPropertyValue(prop));
  }
  return out;
}
