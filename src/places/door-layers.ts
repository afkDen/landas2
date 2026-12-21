/**
 * The place on screen, drawn on the one map: a marker standing on it and, for a station, its doors and elevators with
 * the step-free ones told apart by colour, shape and words. Added over the base style through src/map/layers.ts.
 */
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibreMap, SymbolLayerSpecification } from 'maplibre-gl';
import type { ResolvedTheme } from '../app/display';
import { m } from '../i18n';
import { readPalette } from '../map/palette';
import type { Station } from './stations-types';

const SOURCE = 'find-chosen';
const FONT = 'Atkinson Hyperlegible Next SemiBold';

export interface Marks {
  at: { lon: number; lat: number };
  /** A glyph of the map sprite. */
  glyph: string;
  station?: Pick<Station, 'entrances' | 'facilities'>;
}

const point = (lon: number, lat: number) => ({ type: 'Point' as const, coordinates: [lon, lat] });

function features({ at, glyph, station }: Marks) {
  const doors = (station?.entrances ?? []).map((e) => ({
    plate: e.stepFree === 'yes' ? 'free' : e.stepFree === 'no' ? 'steps' : 'open',
    glyph: e.stepFree === 'yes' ? 'entrance-step-free' : e.stepFree === 'no' ? 'entrance-steps' : 'entrance',
    text: e.stepFree === 'yes' ? m.find_door_map_free() : e.stepFree === 'no' ? m.find_door_map_steps() : '',
    lon: e.lon, lat: e.lat,
  }));
  const lifts = (station?.facilities ?? []).flatMap((f) =>
    f.kind === 'elevator' && f.lon !== null && f.lat !== null
      ? [{ plate: 'free', glyph: 'elevator', text: m.station_facility_elevator(), lon: f.lon, lat: f.lat }]
      : []);
  return {
    type: 'FeatureCollection' as const,
    features: [
      ...[...doors, ...lifts].map(({ lon, lat, ...properties }) => ({ type: 'Feature' as const, properties: { role: 'door', ...properties }, geometry: point(lon, lat) })),
      { type: 'Feature' as const, properties: { role: 'chosen', glyph }, geometry: point(at.lon, at.lat) },
    ],
  };
}

/** Safe to run again: new data goes into the source that is already there. */
export function drawMarks(map: MapLibreMap, marks: Marks, o: { theme: ResolvedTheme; highContrast: boolean }): void {
  const data = features(marks) as Parameters<GeoJSONSource['setData']>[0];
  const src = map.getSource(SOURCE) as GeoJSONSource | undefined;
  if (src) return void src.setData(data);
  const p = readPalette(o.theme);
  const theme = `${o.theme}${o.highContrast ? '-hc' : ''}`;
  const pin = (plate: unknown) => ['concat', 'pin-', plate, '-', ['get', 'glyph'], '-', theme] as unknown as ExpressionSpecification;
  map.addSource(SOURCE, { type: 'geojson', data });
  map.addLayer({
    id: `${SOURCE}-doors`, type: 'symbol', source: SOURCE, minzoom: 15.5, filter: ['==', ['get', 'role'], 'door'],
    layout: {
      'icon-image': pin(['get', 'plate']), 'icon-size': 1.08, 'icon-allow-overlap': true,
      'text-field': ['step', ['zoom'], '', 16, ['get', 'text']], 'text-font': [FONT], 'text-size': 13, 'text-optional': true,
      'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 1.25, 'text-justify': 'auto', 'text-max-width': 7,
      'symbol-sort-key': ['match', ['get', 'plate'], 'free', 0, 'steps', 1, 2],
    },
    paint: { 'text-color': p.ink, 'text-halo-color': p.surface, 'text-halo-width': 2 },
  } as SymbolLayerSpecification);
  map.addLayer({
    id: `${SOURCE}-pin`, type: 'symbol', source: SOURCE, filter: ['==', ['get', 'role'], 'chosen'],
    // A station already has its sign on the map: the chosen one is that sign, larger and in indigo, right over it. Any
    // other place gets the marker that stands on its spot.
    layout: marks.station
      ? { 'icon-image': pin('picked'), 'icon-size': 1.6, 'icon-allow-overlap': true }
      : { 'icon-image': pin('chosen'), 'icon-anchor': 'bottom', 'icon-allow-overlap': true },
  } as SymbolLayerSpecification);
}

export function clearMarks(map: MapLibreMap): void {
  for (const id of ['pin', 'doors']) if (map.getLayer(`${SOURCE}-${id}`)) map.removeLayer(`${SOURCE}-${id}`);
  if (map.getSource(SOURCE)) map.removeSource(SOURCE);
}
