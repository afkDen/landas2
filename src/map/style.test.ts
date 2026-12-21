import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { readFileSync } from 'node:fs';
import type { LineLayerSpecification } from 'maplibre-gl';
import { describe, expect, test } from 'vitest';
import { flatArchives } from './archives';
import type { MapPalette, MapTheme } from './palette';
import { normaliseColor } from './palette';
import { FIT_LAYERS, buildStyle } from './style';

/** The palette each theme gets from src/styles/tokens.css, read straight from the token file. */
function paletteFromTokens(theme: MapTheme): MapPalette {
  const css = readFileSync('src/styles/tokens.css', 'utf8');
  const block = theme === 'light' ? /:root,\[data-theme="light"\]\{([^}]*)\}/ : new RegExp(`\\n\\[data-theme="${theme === 'night' ? 'night' : 'dark'}"\\]\\{([^}]*)\\}`);
  const body = (block.exec(css)?.[1] ?? '') as string;
  const v = (name: string) => normaliseColor(new RegExp(`--${name}:([^;]+);`).exec(body)?.[1] ?? '');
  return {
    theme, land: v('map-land'), water: v('map-water'), park: v('map-park'), bldg: v('map-bldg'), road: v('map-road'),
    casing: v('map-casing'), label: v('map-label'), ink: v('ink'), ink2: v('ink-2'), ink3: v('ink-3'), fits: v('fits'),
    blocked: v('blocked'), unknown: v('unknown'), luyang: v('luyang'), lit: v('lit'), sunk: v('sunk'), surface: v('surface'),
    roadEdge: v('map-road-edge'), asphalt: v('map-asphalt'), asphaltEdge: v('map-asphalt-edge'), bldgEdge: v('map-bldg-edge'),
    walk: v('map-walk'), walkEdge: v('map-walk-edge'), fitWalk: v('map-fit-walk'), zebra: v('map-zebra'), zebraGround: v('map-zebra-ground'),
    oneway: v('map-oneway'), cover: v('map-cover'), tactile: v('map-tactile'), steps: v('map-steps'),
  };
}

const style = (theme: MapTheme, highContrast = false) =>
  buildStyle({
    palette: paletteFromTokens(theme), highContrast, archives: flatArchives('https://example.test/data'), assetBase: 'https://app.test',
    layers: { fit: true, flood: false }, credits: { osm: '© OpenStreetMap', flood: 'Flood map' },
  });

describe('the street-level map style', () => {
  test.each(['light', 'dark', 'night'] as const)('the %s style is valid', (theme) => {
    expect(validateStyleMin(style(theme))).toEqual([]);
    expect(validateStyleMin(style(theme, true))).toEqual([]);
  });

  test('tokens are read for every theme (no empty colours)', () => {
    for (const theme of ['light', 'dark', 'night'] as const) {
      const p = paletteFromTokens(theme);
      for (const [k, c] of Object.entries(p)) expect(c, `${theme}.${k}`).not.toBe('');
      expect(p.fits).toMatch(/^#/);
    }
    expect(paletteFromTokens('light').fits).toBe('#2F3E9E');
    expect(paletteFromTokens('night').lit).toBe('rgba(232,174,85,0.24)');
  });

  test('stays inside the layer budget: calm at city zoom, street detail only up close', () => {
    const visible = (z: number) => style('light').layers.filter((l) =>
      (l.minzoom ?? 0) <= z && z < (l.maxzoom ?? 24) && (l as { layout?: { visibility?: string } }).layout?.visibility !== 'none').length;
    expect(style('light').layers.length).toBeLessThanOrEqual(64);
    expect(visible(13)).toBeLessThanOrEqual(18);
    expect(visible(15.5)).toBeLessThanOrEqual(32);
    expect(visible(18)).toBeLessThanOrEqual(56);
  });

  test('a sidewalk is drawn only on a side the map data confirms, and the centre line only where lanes are counted', () => {
    const layers = style('light').layers;
    const filter = (id: string) => JSON.stringify((layers.find((l) => l.id === id) as { filter: unknown }).filter);
    for (const s of ['left', 'right']) {
      expect(filter(`ped-side-${s}`)).toContain(`["==",["get","sidewalk_${s}"],"yes"]`);
      expect(filter(`ped-side-${s}`)).toContain('"inferred"');
    }
    expect(filter('ped-lane-mid')).toContain('["has","lanes"]');
    expect(filter('ped-zebra')).toContain('"crossing_markings"');
  });

  test('pedestrian data is z14–16 and no layer asks for it below z14 (z16-only layers start at 16)', () => {
    const s = style('light');
    const src = s.sources.pedestrian as { minzoom?: number; maxzoom?: number };
    expect([src.minzoom, src.maxzoom]).toEqual([14, 16]);
    for (const l of s.layers.filter((x) => 'source' in x && x.source === 'pedestrian')) {
      expect(l.minzoom ?? 0, l.id).toBeGreaterThanOrEqual(14);
      const sl = (l as { 'source-layer'?: string })['source-layer'];
      if (sl === 'street' || sl === 'road_areas') expect(l.minzoom ?? 0, l.id).toBeGreaterThanOrEqual(16);
    }
  });

  test('the street states differ by width and dash as well as colour', () => {
    const layers = style('light').layers as LineLayerSpecification[];
    const byId = (id: string) => layers.find((l) => l.id === id) as LineLayerSpecification;
    expect(FIT_LAYERS.every((id) => byId(id))).toBe(true);
    expect(byId('ped-fits').paint?.['line-dasharray']).toBeUndefined();
    expect(byId('ped-blocked-line').paint?.['line-dasharray']).toEqual(['literal', [1, 1]]);
    expect(byId('ped-blocked-bars').paint?.['line-dasharray']).toEqual(['literal', [0.25, 0.75]]);
    // Blocked core is thinner than its bars.
    expect(JSON.stringify(byId('ped-blocked-core').paint?.['line-width'])).not.toBe(JSON.stringify(byId('ped-blocked-bars').paint?.['line-width']));
  });

  test('colour shows exceptions only: no fit tint for a profile without limits, no colour for unchecked streets', () => {
    const layers = style('light').layers;
    const fits = layers.find((l) => l.id === 'ped-fits') as LineLayerSpecification;
    expect(JSON.stringify(fits.filter)).toContain('["global-state","fitTint"]');
    expect(layers.some((l) => /unknown|likely/.test(l.id))).toBe(false);
    // The paper-white walks and every road read against the land, never the old navy network.
    const walk = layers.find((l) => l.id === 'ped-walk') as LineLayerSpecification;
    expect(walk.paint?.['line-color']).toBe(paletteFromTokens('light').walk);
  });

  test('labels sit above every line and data layer', () => {
    const ids = style('light').layers.map((l) => l.id);
    const firstLabel = style('light').layers.findIndex((l) => l.type === 'symbol' && l.id.startsWith('label-'));
    for (const id of ['road', 'road-edge', 'ped-walk', 'ped-fits', 'ped-blocked-bars']) expect(ids.indexOf(id)).toBeLessThan(firstLabel);
  });

  test('map icons sit above every text label, block labels, and the walker\'s own mark stays on top', () => {
    for (const theme of ['light', 'night'] as const) {
      const s = style(theme);
      const lay = (l: (typeof s.layers)[number]) => (l as { layout?: Record<string, unknown> }).layout ?? {};
      const icons = s.layers.map((l, i) => ({ l, i })).filter(({ l }) => l.type === 'symbol' && lay(l)['icon-image'] && !lay(l)['text-field'] && !['ped-lamp', 'street-lamp', 'road-oneway'].includes(l.id));
      const texts = s.layers.map((l, i) => ({ l, i })).filter(({ l }) => l.type === 'symbol' && lay(l)['text-field'] && !lay(l)['icon-image']);
      expect(icons.length).toBeGreaterThan(4);
      expect(Math.min(...icons.map((x) => x.i))).toBeGreaterThan(Math.max(...texts.map((x) => x.i)));
      for (const { l } of icons) expect(lay(l)['icon-ignore-placement'], l.id).toBe(false);
      // Scenery (lamp dots, one-way arrows) sits under every label and gives way to names.
      for (const id of ['ped-lamp', 'street-lamp', 'road-oneway']) {
        const i = s.layers.findIndex((l) => l.id === id);
        expect(i, id).toBeGreaterThan(-1);
        expect(i, id).toBeLessThan(Math.min(...texts.map((x) => x.i)));
      }
      expect(lay(s.layers.find((l) => l.id === 'ped-lamp')!)['icon-allow-overlap']).toBe(false);
      for (const { l } of texts) expect(lay(l)['text-allow-overlap'], l.id).toBe(false);
      expect(s.layers.at(-1)!.id).toBe('me');
      // Reported problems win a collision with stations and stops, which win over street detail.
      const at = (id: string) => s.layers.findIndex((l) => l.id === id);
      expect(at('report-glyph')).toBeGreaterThan(at('stations-icon'));
      expect(at('stations-icon')).toBeGreaterThan(at('stops-icon'));
      expect(at('stops-icon')).toBeGreaterThan(at('street-detail'));
    }
  });

  test('numbered barangays are not labelled at district zoom', () => {
    const place = style('light').layers.find((l) => l.id === 'label-place') as { filter: unknown };
    expect(JSON.stringify(place.filter)).toContain('"Barangay "');
  });

  test('the light follows the sun when the map knows it', () => {
    const lit = buildStyle({
      palette: paletteFromTokens('light'), highContrast: false, archives: flatArchives('https://example.test/data'), assetBase: 'https://app.test',
      layers: { fit: true, flood: false }, credits: { osm: '© OpenStreetMap', flood: 'Flood map' },
      sun: { altitude: 3, azimuth: 250, phase: 'dusk' },
    });
    expect(validateStyleMin(lit)).toEqual([]);
    expect(lit.light?.position).toEqual([1.3, 250, 80]);
    expect(lit.light?.color).toBe('#FFD2A1');
  });

  test('every request stays on our own origins: data root, glyphs and sprite', () => {
    const s = style('dark');
    expect(s.glyphs).toBe('https://app.test/glyphs/{fontstack}/{range}.pbf');
    expect(s.sprite).toBe('https://app.test/sprites/landas');
    for (const src of Object.values(s.sources)) {
      if (src.type === 'vector') expect(src.tiles?.[0]).toMatch(/^pmtiles:\/\/https:\/\/example\.test\/data\//);
    }
  });

  test('every text font has self-hosted glyphs', () => {
    const fonts = new Set(style('light').layers.flatMap((l) => (l.type === 'symbol' ? ((l.layout?.['text-font'] as string[]) ?? []) : [])));
    for (const f of fonts) expect(readFileSync(`public/glyphs/${f}/0-255.pbf`).length).toBeGreaterThan(1000);
  });

  test('high contrast widens the state lines and adds an ink casing', () => {
    const normal = style('light').layers.find((l) => l.id === 'ped-hc-casing') as LineLayerSpecification;
    const hc = style('light', true).layers.find((l) => l.id === 'ped-hc-casing') as LineLayerSpecification;
    expect(normal.layout?.visibility).toBe('none');
    expect(hc.layout?.visibility).toBe('visible');
    expect(hc.paint?.['line-color']).toBe(paletteFromTokens('light').ink);
  });

  test('lit streets glow only in the night theme', () => {
    const vis = (t: MapTheme) => (style(t).layers.find((l) => l.id === 'ped-lit-glow') as LineLayerSpecification).layout?.visibility;
    expect(vis('light')).toBe('none');
    expect(vis('night')).toBe('visible');
  });
});
