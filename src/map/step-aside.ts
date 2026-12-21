/**
 * While something on the street is picked, the symbols standing on it make room (DIRECTION.md §6.5): lights, curbs,
 * stops and shop names on that very spot are hidden, since the card says what matters, and a station sign moves beside it. Works by changing a
 * few layers of the live style, and puts back exactly what was there.
 */
import type { ExpressionSpecification, FilterSpecification, Map as MapLibreMap } from 'maplibre-gl';
import type { StreetGeometry } from './inspect';
import { POINT_LAYER } from './street';

const NEAR_M = 12;
const HIDDEN = [POINT_LAYER, 'street-detail', 'stops-icon', 'label-poi'];
/** A station's sign and its badge are images of different sizes: the drawn move is the offset times the size. */
const MOVED: Array<[layer: string, scale: number, base: [number, number]]> = [['stations-icon', 30 / 24, [0, 0]], ['stations-badge', 12 / 24, [17, 17]]];
/** Far enough that the sign clears the picked crossing and its halo. */
const MOVE_PX = 34;

const undo = new WeakMap<MapLibreMap, Array<() => void>>();

const near = (shape: StreetGeometry): ExpressionSpecification => ['<', ['distance', shape], NEAR_M] as unknown as ExpressionSpecification;

/** Which way to move, in screen pixels: square to the picked line, to the side the sign already leans to. */
function direction(map: MapLibreMap, shape: StreetGeometry): [number, number] {
  if (shape.type === 'Point') return [0, -1];
  const line = (shape.type === 'LineString' ? shape.coordinates : (shape.coordinates as unknown[]).flat()) as Array<[number, number]>;
  const [a, b] = [map.project(line[0]!), map.project(line.at(-1)!)];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (!len) return [0, -1];
  const [nx, ny] = [-(b.y - a.y) / len, (b.x - a.x) / len];
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  let side = ny < 0 ? 1 : -1;
  let closest = Infinity;
  for (const f of map.querySourceFeatures('places-stations')) {
    if (f.geometry.type !== 'Point') continue;
    const p = map.project(f.geometry.coordinates as [number, number]);
    const d = Math.hypot(p.x - middle.x, p.y - middle.y);
    const lean = (p.x - middle.x) * nx + (p.y - middle.y) * ny;
    if (d < closest && Math.abs(lean) > 2) [closest, side] = [d, Math.sign(lean)];
  }
  return [nx * side, ny * side];
}

export function stepAside(map: MapLibreMap, shape: StreetGeometry): void {
  stepBack(map);
  const back: Array<() => void> = [];
  for (const id of HIDDEN) {
    if (!map.getLayer(id)) continue;
    const was = map.getFilter(id) as FilterSpecification | undefined;
    map.setFilter(id, ['all', ...(was ? [was] : []), ['!', near(shape)]] as FilterSpecification);
    back.push(() => map.getLayer(id) && map.setFilter(id, was));
  }
  const [x, y] = direction(map, shape);
  for (const [id, scale, base] of MOVED) {
    if (!map.getLayer(id)) continue;
    const was = map.getLayoutProperty(id, 'icon-offset') as [number, number];
    const to = [base[0] + (x * MOVE_PX) / scale, base[1] + (y * MOVE_PX) / scale];
    map.setLayoutProperty(id, 'icon-offset', ['case', near(shape), ['literal', to], ['literal', base]]);
    back.push(() => map.getLayer(id) && map.setLayoutProperty(id, 'icon-offset', was));
  }
  undo.set(map, back);
}

export function stepBack(map: MapLibreMap): void {
  for (const fn of undo.get(map) ?? []) fn();
  undo.delete(map);
}

/** The style was replaced, and with it every change made here: there is nothing left to put back. */
export function forgetSteps(map: MapLibreMap): void {
  undo.delete(map);
}
