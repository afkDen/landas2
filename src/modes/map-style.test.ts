import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import type { FillLayerSpecification, GeoJSONSourceSpecification } from 'maplibre-gl';
import { describe, expect, test } from 'vitest';
import { flatArchives } from '../map/archives';
import type { MapPalette } from '../map/palette';
import { FLOOD_LAYER, REPORTED_FLOOD_LAYERS, REPORT_LAYERS, REPORTS_SOURCE, buildStyle, type MapModes } from '../map/style';

const palette: MapPalette = {
  theme: 'light', land: '#eeeeee', water: '#aaccee', park: '#cceecc', bldg: '#dddddd', road: '#ffffff', casing: '#cccccc',
  label: '#333333', ink: '#111111', ink2: '#444444', ink3: '#777777', fits: '#075E80', blocked: '#B23A2E', unknown: '#999999',
  luyang: '#E0B000', lit: 'rgba(217,164,65,0.2)', sunk: '#e2e6dc', surface: '#fafbf7',
};
const style = (modes?: MapModes, flood = false) =>
  buildStyle({
    palette, highContrast: false, archives: flatArchives('https://example.test/data'), assetBase: 'https://app.test',
    layers: { fit: true, flood }, credits: { osm: 'OSM', flood: 'Flood map' }, modes,
  });

describe('mode layers on the map', () => {
  test('the style stays valid with and without modes, inside the layer budget', () => {
    for (const s of [style(), style({ rain: true, floods: [[120.98, 14.58]] })]) {
      expect(validateStyleMin(s)).toEqual([]);
      expect(s.layers.length).toBeLessThanOrEqual(45);
    }
  });

  test('rain mode shows the modelled flood areas, stronger', () => {
    const dry = style().layers.find((l) => l.id === FLOOD_LAYER) as FillLayerSpecification;
    const wet = style({ rain: true, floods: [] }).layers.find((l) => l.id === FLOOD_LAYER) as FillLayerSpecification;
    expect(dry.layout?.visibility).toBe('none');
    expect(wet.layout?.visibility).toBe('visible');
    expect(wet.paint?.['fill-opacity']).toBeGreaterThan(dry.paint?.['fill-opacity'] as number);
  });

  test('reported floods are drawn as closed areas with the flooding sign', () => {
    const s = style({ rain: false, floods: [[120.9832, 14.5791]] });
    const src = s.sources['reported-floods'] as GeoJSONSourceSpecification;
    expect((src.data as { features: unknown[] }).features).toHaveLength(1);
    for (const id of REPORTED_FLOOD_LAYERS) expect(s.layers.some((l) => l.id === id)).toBe(true);
    // The area sits above the street lines; the signs are map icons, so they sit above every label (style.ts iconsOnTop).
    const ids = s.layers.map((l) => l.id);
    expect(ids.indexOf('flood-report-area')).toBeGreaterThan(ids.indexOf('ped-fits'));
    expect(ids.indexOf('flood-report-area')).toBeLessThan(ids.indexOf('label-road'));
    for (const id of REPORT_LAYERS) expect(ids.indexOf(id)).toBeGreaterThan(ids.indexOf('label-road'));
  });

  test('every reported problem kind is drawn, outlined until confirmed and filled after', () => {
    const reports = [
      { id: 'a', hazard: 'blocked_sidewalk', confirmed: true, lon: 120.98, lat: 14.58 },
      { id: 'b', hazard: 'light_out', confirmed: false, lon: 120.981, lat: 14.581 },
    ];
    const s = style({ rain: false, floods: [], reports });
    expect(validateStyleMin(s)).toEqual([]);
    const src = s.sources[REPORTS_SOURCE] as GeoJSONSourceSpecification;
    const features = (src.data as { features: Array<{ properties: Record<string, unknown> }> }).features;
    expect(features.map((f) => f.properties)).toEqual([
      { id: 'a', hazard: 'blocked_sidewalk', confirmed: true },
      { id: 'b', hazard: 'light_out', confirmed: false },
    ]);
    const plate = s.layers.find((l) => l.id === 'report-plate') as { layout: Record<string, unknown> };
    expect(JSON.stringify(plate.layout['icon-image'])).toBe(JSON.stringify(['case', ['get', 'confirmed'], 'report-tri', 'report-ring']));
  });
});
