/**
 * How a walk is drawn on any map (DIRECTION.md §6): the chosen way as a cased line, the other ways quieter under it,
 * a ring where it starts, a solid mark with its name where it ends. The plan and guidance maps add these through
 * `useMapLayers`; the Hatid viewer's small map (inset.ts) builds its style from the same parts.
 */
import type { GeoJSONSource, LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import { normaliseColor } from '../map/palette';
import { FONT_SEMIBOLD } from '../map/style';
import type { LngLat, Route } from './types';

type Data = Parameters<GeoJSONSource['setData']>[0];
type Line = Route['geometry'];

export interface Drawing {
  /** The ways on offer; only their lines are read. */
  lines: Line[];
  selected: number;
  /** The destination's name beside its mark, on the side given so it stays on the map. */
  name?: string;
  nameSide?: 'left' | 'right';
  /** A spot the walker is looking at (a part of the slope strip, a tapped street). */
  focus?: LngLat | null;
  /** The part of the chosen way already walked: it turns grey. */
  walked?: Line;
  /** The two places, for a map that has no way to draw yet. */
  ends?: { from?: LngLat; to?: LngLat };
}

const collection = (features: unknown[]): Data => ({ type: 'FeatureCollection', features }) as Data;
const line = (coordinates: Line, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
const point = (coordinates: [number, number], properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } });

/** Source id to data. Every source always exists, so later changes are only `setData`. */
export function routeSources({ lines, selected, name = '', focus, walked, ends }: Drawing): Record<string, Data> {
  const chosen = lines[selected];
  const drawn = chosen && chosen.length > 1 ? chosen : null;
  const from = drawn?.[0] ?? (ends?.from && [ends.from.lon, ends.from.lat]);
  const to = drawn?.at(-1) ?? (ends?.to && [ends.to.lon, ends.to.lat]);
  return {
    'walk-alt': collection(lines.flatMap((l, index) => (index !== selected && l.length > 1 ? [line(l, { index })] : []))),
    'walk-way': collection(drawn ? [line(drawn)] : []),
    'walk-done': collection(walked && walked.length > 1 ? [line(walked)] : []),
    'walk-ends': collection([
      ...(from ? [point(from as [number, number], { end: 'from' })] : []),
      ...(to ? [point(to as [number, number], { end: 'to', name })] : []),
    ]),
    'walk-focus': collection(focus ? [point([focus.lon, focus.lat])] : []),
  };
}

type Anchor = 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

/** The name goes above or below the mark, wherever less of the way passes on that side. */
function nameAnchors({ lines, selected, nameSide = 'right' }: Pick<Drawing, 'lines' | 'selected' | 'nameSide'>): Anchor[] {
  const side = nameSide === 'right' ? 'left' : 'right';
  const way = lines[selected];
  if (!way || way.length < 2) return [side, `top-${side}`, `bottom-${side}`];
  const end = way.at(-1)!;
  const reach = Math.max(...way.map(([x, y]) => Math.hypot(x - end[0], y - end[1]))) / 2;
  let [above, below] = [0, 0];
  for (const [i, [x, y]] of way.entries()) {
    const [a, b] = way[i - 1] ?? [x, y];
    for (let j = 0; j < 10; j++) {
      const [dx, dy] = [a + ((x - a) * j) / 10 - end[0], b + ((y - b) * j) / 10 - end[1]];
      if (Math.hypot(dx, dy) > reach || (nameSide === 'right' ? dx < 0 : dx > 0)) continue;
      const step = Math.hypot(x - a, y - b);
      if (dy > 0) above += step;
      else below += step;
    }
  }
  return above > below ? [`top-${side}`, side, `bottom-${side}`] : [`bottom-${side}`, side, `top-${side}`];
}

/** `lines` go under the street labels, `marks` above everything. */
export function routeLayers(highContrast: boolean, anchors: Anchor[] = ['left', 'top-left', 'bottom-left']): { lines: LayerSpecification[]; marks: LayerSpecification[] } {
  const css = getComputedStyle(document.documentElement);
  const c = (token: string) => normaliseColor(css.getPropertyValue(token));
  const extra = highContrast ? 2 : 0;
  const stroke = (id: string, source: string, color: string, width: number, paint = {}): LayerSpecification => ({
    id, type: 'line', source, layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': width, ...paint },
  });
  const glow = c('--route-glow');
  return {
    lines: [
      stroke('walk-alt-casing', 'walk-alt', c('--route-casing'), 7 + extra, { 'line-opacity': 0.7 }),
      stroke('walk-alt', 'walk-alt', c('--route-alt'), 4 + extra, { 'line-opacity': highContrast ? 0.85 : 0.6 }),
      // A wide, invisible line so a finger can choose another way on the map.
      stroke('walk-alt-touch', 'walk-alt', c('--route-alt'), 28, { 'line-opacity': 0 }),
      ...(glow && !/,0\)$|transparent/.test(glow) ? [stroke('walk-glow', 'walk-way', glow, 18, { 'line-blur': 8, 'line-opacity': 0.35 })] : []),
      stroke('walk-casing', 'walk-way', c('--route-casing'), 12 + extra),
      stroke('walk-edge', 'walk-way', c('--route-edge'), 9 + extra),
      stroke('walk-way', 'walk-way', c('--route'), 6 + extra),
      stroke('walk-done', 'walk-done', c('--route-done'), 6 + extra),
    ],
    marks: [
      {
        id: 'walk-from', type: 'circle', source: 'walk-ends', filter: ['==', ['get', 'end'], 'from'],
        paint: { 'circle-color': c('--route-casing'), 'circle-radius': 6.5, 'circle-stroke-color': c('--route-edge'), 'circle-stroke-width': 4 },
      },
      {
        id: 'walk-to', type: 'circle', source: 'walk-ends', filter: ['==', ['get', 'end'], 'to'],
        paint: { 'circle-color': c('--ink'), 'circle-radius': 8.5, 'circle-stroke-color': c('--route-casing'), 'circle-stroke-width': 4 },
      },
      {
        id: 'walk-to-name', type: 'symbol', source: 'walk-ends', filter: ['==', ['get', 'end'], 'to'],
        layout: {
          'text-field': ['get', 'name'], 'text-font': [FONT_SEMIBOLD], 'text-size': 16, 'text-max-width': 9,
          'text-variable-anchor': anchors, 'text-radial-offset': 1, 'text-justify': 'auto',
          'text-allow-overlap': true,
        },
        paint: { 'text-color': c('--ink'), 'text-halo-color': c('--surface'), 'text-halo-width': 2.5 },
      },
      { id: 'walk-focus-halo', type: 'circle', source: 'walk-focus', paint: { 'circle-color': c('--focus-halo'), 'circle-radius': 14 } },
      {
        id: 'walk-focus', type: 'circle', source: 'walk-focus',
        paint: { 'circle-color': c('--tayum'), 'circle-radius': 7.5, 'circle-stroke-color': c('--focus'), 'circle-stroke-width': 3 },
      },
    ],
  };
}

/** Adds the walk to a map, or updates it. Safe to call again after a restyle. */
export function drawWalk(map: MapLibreMap, before: string | undefined, drawing: Drawing, highContrast: boolean) {
  for (const [id, data] of Object.entries(routeSources(drawing))) {
    const source = map.getSource(id) as GeoJSONSource | undefined;
    if (source) source.setData(data);
    else map.addSource(id, { type: 'geojson', data: data as never });
  }
  const { lines, marks } = routeLayers(highContrast, nameAnchors(drawing));
  for (const layer of lines) if (!map.getLayer(layer.id)) map.addLayer(layer, before && map.getLayer(before) ? before : undefined);
  for (const layer of marks) if (!map.getLayer(layer.id)) map.addLayer(layer);
  placeName(map, drawing);
  // Street names stand beside the way instead of on it, where the dark line would run through the letters.
  if (map.getLayer(STREET_NAMES)) map.setLayoutProperty(STREET_NAMES, 'text-offset', [0, -1.05]);
}

const STREET_NAMES = 'label-road';

function placeName(map: MapLibreMap, drawing: Drawing) {
  if (!map.getLayer('walk-to-name')) return;
  const anchors = nameAnchors(drawing);
  if (String(map.getLayoutProperty('walk-to-name', 'text-variable-anchor')) !== String(anchors)) map.setLayoutProperty('walk-to-name', 'text-variable-anchor', anchors);
}

/** New positions only: a layer changes just when the way itself did, so it can run on every location fix. */
export function moveWalk(map: MapLibreMap, drawing: Drawing) {
  placeName(map, drawing);
  for (const [id, data] of Object.entries(routeSources(drawing))) (map.getSource(id) as GeoJSONSource | undefined)?.setData(data);
}

export function clearWalk(map: MapLibreMap) {
  const { lines, marks } = routeLayers(false);
  for (const { id } of [...marks, ...lines]) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getLayer('walk-glow')) map.removeLayer('walk-glow');
  if (map.getLayer(STREET_NAMES)) map.setLayoutProperty(STREET_NAMES, 'text-offset', undefined);
  for (const id of Object.keys(routeSources({ lines: [], selected: 0 }))) if (map.getSource(id)) map.removeSource(id);
}

/** West, south, east, north of all the lines; null when there is nothing to frame. */
export function boundsOf(lines: Line[]): [[number, number], [number, number]] | null {
  const all = lines.flat();
  if (all.length < 2) return null;
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of all) {
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  return [[w, s], [e, n]];
}
