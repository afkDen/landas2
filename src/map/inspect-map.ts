/**
 * "Look at this street", the map's half: reads the street features around a tap or a spot from the loaded tiles and
 * draws the picked one. What they mean is in inspect.ts. Takes the live map as an argument, so importing this file
 * does not load the map library.
 */
import type { GeoJSONSource, Map as MapLibreMap, SymbolLayerSpecification } from 'maplibre-gl';
import type { ResolvedTheme } from '../app/display';
import { distanceM } from '../places/data';

import { crossingShape } from './crossings';
import { zoomInterp } from './expr';
import { type Props, type SourceLayer, type StreetFeature, type StreetGeometry, type StreetPick, closestPoint, describe, pickAt, streetKind, withTwins } from './inspect';
import { readPalette } from './palette';
import { stepAside, stepBack } from './step-aside';
import { CROSSING_LAYERS, CROSSING_W, HIT_LAYER, POINT_LAYER } from './street';

/** Streets are read closely enough to inspect from here; farther out a tap is only a tap. */
export const INSPECT_ZOOM = 15.5;
const REACH_PX = 16;
const LAYERS: SourceLayer[] = ['ways', 'points', 'street'];
const ROAD_LINES = ['road-path', 'road-edge', 'road'];

type Feature = { properties?: unknown; geometry: unknown; sourceLayer?: string };
const plain = (f: Feature, layer: SourceLayer): StreetFeature => ({
  layer,
  props: { ...(f.properties as Props) },
  geometry: f.geometry as StreetGeometry,
});
const metresPerPixel = (map: MapLibreMap, lat: number) =>
  (Math.cos((lat * Math.PI) / 180) * 40_075_017) / (512 * 2 ** map.getZoom());

/** The street name drawn closest to a point on screen (labels first, then the street lines), if any. */
export function streetNear(map: MapLibreMap, point: { x: number; y: number }, reach = 64): string | undefined {
  const box: [[number, number], [number, number]] = [[point.x - reach, point.y - reach], [point.x + reach, point.y + reach]];
  const layers = ['label-road', 'label-path', ...ROAD_LINES].filter((id) => map.getLayer(id));
  const at = map.unproject([point.x, point.y]);
  let best: { name: string; d: number } | undefined;
  for (const f of map.queryRenderedFeatures(box, { layers })) {
    const name = (f.properties as { name?: unknown } | null)?.name;
    if (typeof name !== 'string' || !name) continue;
    const g = f.geometry as StreetGeometry;
    if (!['Point', 'LineString', 'MultiLineString'].includes(g.type)) continue;
    const spot = { lon: at.lng, lat: at.lat };
    const d = distanceM(closestPoint(g, spot), spot);
    if (!best || d < best.d) best = { name, d };
  }
  return best?.name;
}

/** Adds the street's name to a pick that has none of its own. */
function named(map: MapLibreMap, pick: StreetPick): StreetPick {
  if (pick.props.name || streetKind(pick.layer, pick.props) === 'road') return pick;
  const own = pick.props.street_name;
  const street = typeof own === 'string' && own ? own : streetNear(map, map.project([pick.at.lon, pick.at.lat]), 48);
  return street ? { ...pick, street } : pick;
}

/** What a tap on the map lands on, or null when there is nothing to say about that spot. */
export function inspectAt(map: MapLibreMap, point: { x: number; y: number }): StreetPick | null {
  if (map.getZoom() < INSPECT_ZOOM) return null;
  const layers = [HIT_LAYER, POINT_LAYER, ...CROSSING_LAYERS].filter((id) => map.getLayer(id));
  const box: [[number, number], [number, number]] = [[point.x - REACH_PX, point.y - REACH_PX], [point.x + REACH_PX, point.y + REACH_PX]];
  const found = map.queryRenderedFeatures(box, { layers })
    .map((f) => plain(f, (f.sourceLayer as SourceLayer | undefined) ?? 'ways'));
  const at = map.unproject([point.x, point.y]);
  const pick = pickAt(found, { lon: at.lng, lat: at.lat }, REACH_PX * metresPerPixel(map, at.lat));
  return pick && named(map, withTwins(streetFeatures(map), pick));
}

/** Every street feature in the loaded tiles, for the list around a spot. */
export function streetFeatures(map: MapLibreMap): StreetFeature[] {
  if (!map.getSource('pedestrian')) return [];
  return LAYERS.flatMap((layer) => map.querySourceFeatures('pedestrian', { sourceLayer: layer }).map((f) => plain(f, layer)));
}

export const withStreet = named;

const PICK = 'find-pick';

/**
 * Draws the picked thing itself: a crossing, walk or street as an indigo core in a white halo under the labels; a curb,
 * an elevator or a door, which has no length, as its own sign on an indigo plate. What stands on it steps aside.
 */
export function drawPick(map: MapLibreMap, pick: StreetPick, o: { theme: ResolvedTheme; highContrast: boolean }): void {
  clearPick(map);
  // Over the street's lamps and arrows, under the first name.
  const before = map.getStyle().layers.find((l) => l.id.startsWith('label-'))?.id;
  const p = readPalette(o.theme);
  const kind = streetKind(pick.layer, pick.props);
  const shape = kind === 'crossing' ? crossingShape(streetFeatures(map), pick.geometry) : pick.geometry;
  const data = { type: 'Feature', properties: {}, geometry: shape } as unknown as Parameters<GeoJSONSource['setData']>[0];
  map.addSource(PICK, { type: 'geojson', data });
  if (shape.type === 'Point') {
    const own = describe(pick).icon;
    map.addLayer({
      id: `${PICK}-plate`, type: 'symbol', source: PICK,
      layout: {
        'icon-image': `pin-picked-${map.hasImage(own) ? own : 'crossing'}-${o.theme}${o.highContrast ? '-hc' : ''}`,
        'icon-size': 1.4, 'icon-allow-overlap': true,
      },
    } as SymbolLayerSpecification);
  } else {
    // A crossing is filled to its own width; along a street the line stays slim.
    const width = (add: number) => (kind === 'crossing' ? zoomInterp(CROSSING_W, 1, add) : 7 + add);
    const line = { 'line-cap': 'round' as const, 'line-join': 'round' as const };
    map.addLayer({ id: `${PICK}-halo`, type: 'line', source: PICK, layout: line, paint: { 'line-color': p.surface, 'line-width': width(7) } }, before);
    map.addLayer({ id: `${PICK}-line`, type: 'line', source: PICK, layout: line, paint: { 'line-color': p.fits, 'line-width': width(0) } }, before);
  }
  // A whole street or walk passes many signs that are not about it.
  if (kind !== 'road' && kind !== 'walk') stepAside(map, shape);
}

export function clearPick(map: MapLibreMap): void {
  stepBack(map);
  for (const id of ['plate', 'line', 'halo']) if (map.getLayer(`${PICK}-${id}`)) map.removeLayer(`${PICK}-${id}`);
  if (map.getSource(PICK)) map.removeSource(PICK);
}
