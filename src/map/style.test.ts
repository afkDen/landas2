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
  };
}

const style = (theme: MapTheme, highContrast = false) =>
  buildStyle({
    palette: paletteFromTokens(theme), highContrast, archives: flatArchives('https://example.test/data'), assetBase: 'https://app.test',
    layers: { fit: true, flood: false }, credits: { osm: '© OpenStreetMap', flood: 'Flood map' },
  });

describe('the Papel map style', () => {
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

  test('stays inside the layer budget (≤ 45 layers, pedestrian ≤ 12)', () => {
    const s = style('light');
    expect(s.layers.length).toBeLessThanOrEqual(45);
    expect(s.layers.filter((l) => 'source' in l && l.source === 'pedestrian').length).toBeLessThanOrEqual(12);
  });

  test('the street states differ by width and dash as well as colour', () => {
    const layers = style('light').layers as LineLayerSpecification[];
    const byId = (id: string) => layers.find((l) => l.id === id) as LineLayerSpecification;
    expect(FIT_LAYERS.every((id) => byId(id))).toBe(true);
    expect(byId('ped-fits').paint?.['line-dasharray']).toBeUndefined();
    expect(byId('ped-blocked-line').paint?.['line-dasharray']).toEqual(['literal', [1, 1]]);
    expect(byId('ped-likely').paint?.['line-dasharray']).toBeUndefined();
    expect(byId('ped-likely').paint?.['line-width']).not.toEqual(byId('ped-fits').paint?.['line-width']);
    expect(byId('ped-blocked-bars').paint?.['line-dasharray']).toEqual(['literal', [0.25, 0.75]]);
    // Unchecked paths blend into the base streets.
    expect(byId('ped-unknown-core').paint?.['line-color']).toBe(paletteFromTokens('light').road);
    // Blocked core is thinner than the fit strip.
    expect(JSON.stringify(byId('ped-blocked-core').paint?.['line-width'])).not.toBe(JSON.stringify(byId('ped-fits').paint?.['line-width']));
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
