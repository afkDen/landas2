/**
 * Round 2 "Street level" cartography (DIRECTION.md "Map"), as a transform of the app's current style so it runs on the
 * real archives: the Protomaps basemap (roads with kind_detail and oneway, buildings with height) and the LANDAS
 * pedestrian layer (ways with sidewalk sides, crossing type, steps, tactile, surface, covered, lit; points with kerbs,
 * crossing signals and elevators).
 *
 * Rules it follows:
 * - Calm at city zoom, detailed at street zoom: widths follow metres from z15 (exponential base 2), detail appears by
 *   zoom (sidewalks 16, crossings and arrows 17, corners and icons 18).
 * - The fit colour never paints the whole network. Exceptions are drawn (blocked always); "fits" only tints walk lines
 *   when the active profile has limits (global state r2Tint), so Standard shows a clean street map.
 * - Nothing is invented: a road's sidewalk is drawn only when it is mapped as "yes" and not inferred; lanes and lane
 *   lines are not drawn because the tiles do not carry them yet (SCREENS.md "Data needed").
 * Proposed home: src/map/style.ts (wave 1 base, wave 2 street detail).
 */
import type { ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import { fitIs } from '../../../../src/map/fit';
import { mapLight, type Sun } from './sun';

const v = (name: string, fallback: string) =>
  (typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(name).trim()) || fallback;

/** Width in pixels for a real width in metres (Manila latitude), never thinner than `min` px. */
function metres(m: ExpressionSpecification | number, min: number, add: (z: number) => number = () => 0, floor = true): ExpressionSpecification {
  const scaled = (z: number) => ['*', m, 2 ** (z - 16) / 2.31];
  const at = (z: number) => ['+', add(z), floor ? ['max', min, scaled(z)] : scaled(z)] as unknown as ExpressionSpecification;
  return ['interpolate', ['exponential', 2], ['zoom'], 12, floor ? min + add(12) : 0, 15, at(15), 22, at(22)] as unknown as ExpressionSpecification;
}
/** Casing extra (px) by zoom: thin at district zoom, a clear edge at street zoom. */
const edgeAdd = (z: number) => (z <= 14 ? 0.5 : z >= 17 ? 1.6 : 0.5 + ((z - 14) / 3) * 1.1);

/** Carriageway width by road class (metres). Replaced by lanes × 3.2 m + 1 m where `lanes` is mapped (data needed). */
const ROAD_M: ExpressionSpecification = ['match', ['coalesce', ['get', 'kind_detail'], ''],
  ['motorway', 'trunk'], 22, 'primary', 16, 'secondary', 13, 'tertiary', 10.5,
  ['residential', 'unclassified', 'living_street'], 7, 'service', 4.5, 7] as unknown as ExpressionSpecification;
/** The same widths for pedestrian ways that are roads (graph kind names). */
const PED_ROAD_M: ExpressionSpecification = ['match', ['get', 'kind'],
  ['motorway', 'trunk'], 22, 'primary', 16, 'secondary', 13, 'tertiary', 10.5,
  ['residential', 'unclassified', 'living_street'], 7, 'service', 4.5, 7] as unknown as ExpressionSpecification;

const ROAD_KINDS = ['living_street', 'residential', 'service', 'unclassified', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway', 'track'];
const WALK_KINDS = ['footway', 'sidewalk', 'path', 'pedestrian', 'corridor', 'platform', 'area_outline'];
const has = (k: string, val: string): ExpressionSpecification => ['==', ['get', k], val];
const notInferred = (attr: string): ExpressionSpecification =>
  ['!', ['in', attr, ['to-string', ['coalesce', ['get', 'inferred'], '']]]];
const all = (...f: ExpressionSpecification[]) => ['all', ...f] as FilterSpecification;
const kindIn = (kinds: string[]): ExpressionSpecification => ['in', ['get', 'kind'], ['literal', kinds]];

export interface StreetOptions {
  sun?: Sun;
  /** Tilted view with 3D buildings (orientation help only; default view stays flat). */
  depth?: boolean;
}

export function streetStyle(base: StyleSpecification, o: StreetOptions = {}): StyleSpecification {
  const C = {
    land: v('--map-land', '#EEEDE7'), bldg: v('--map-bldg', '#E3DFD5'), bldgEdge: v('--map-bldg-edge', '#D2CCBF'),
    bldgTop: v('--map-bldg-top', '#ECE8DF'), road: v('--map-road', '#FFF'), roadEdge: v('--map-road-edge', '#CFC9BC'),
    asphalt: v('--map-asphalt', '#DCD9D1'), asphaltEdge: v('--map-asphalt-edge', '#C6C1B5'), walk: v('--map-walk', '#FFF'),
    walkEdge: v('--map-walk-edge', '#BDB6A7'), zebra: v('--map-zebra', '#FFF'), zebraGround: v('--map-zebra-ground', '#C9C5BB'),
    oneway: v('--map-oneway', '#9A958A'), cover: v('--map-cover', 'rgba(31,107,96,.16)'), tactile: v('--map-tactile', '#B88400'),
    steps: v('--map-steps', '#4C4F58'), fitWalk: v('--map-fit-walk', '#3949B0'), blocked: v('--blocked', '#B4411B'),
    ink: v('--ink', '#1A1C23'), ink2: v('--ink-2', '#4C4F58'), surface: v('--surface', '#FAFAF7'), focus: v('--tayum', '#2F3E9E'),
  };
  // Roads: white at district zoom, asphalt at street zoom, so white sidewalks and zebras read against them.
  const roadFill: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 15.5, C.road, 17, C.asphalt] as unknown as ExpressionSpecification;
  const roadEdge: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 15.5, C.roadEdge, 17, C.asphaltEdge] as unknown as ExpressionSpecification;

  const keep = (base.layers as LayerSpecification[]).filter((l) =>
    !/^(road-|ped-|building)/.test(l.id) && !/flood/.test(l.id) && l.id !== 'earth');
  // the app's own lamp marks (src/map/style.ts, ped-lamp) stay: at night they are the lit-street view
  const lamp = (base.layers as LayerSpecification[]).filter((l) => l.id === 'ped-lamp')
    .map((l) => ({ ...l, layout: { ...(l as { layout?: object }).layout, visibility: o.sun?.phase === 'night' ? 'visible' : 'none' } }) as LayerSpecification);
  const firstLabel = keep.findIndex((l) => l.type === 'symbol');
  const under = keep.slice(0, firstLabel);
  const over = keep.slice(firstLabel);

  const roads = (id: string, filter: FilterSpecification, paint: Record<string, unknown>, extra: Partial<LayerSpecification> = {}) =>
    ({ id, type: 'line', source: 'basemap', 'source-layer': 'roads', filter, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint, ...extra }) as LayerSpecification;
  const ped = (id: string, filter: FilterSpecification, paint: Record<string, unknown>, extra: Partial<LayerSpecification> = {}) =>
    ({ id, type: 'line', source: 'pedestrian', 'source-layer': 'ways', minzoom: 15, filter, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint, ...extra }) as LayerSpecification;
  const pts = (id: string, filter: FilterSpecification, icon: string, minzoom: number, size = 0.7) =>
    ({ id, type: 'symbol', source: 'pedestrian', 'source-layer': 'points', minzoom, filter,
      layout: { 'icon-image': icon, 'icon-size': ['interpolate', ['linear'], ['zoom'], minzoom, size * 0.8, 20, size * 1.2], 'icon-allow-overlap': false, 'icon-padding': 1 },
      paint: { 'icon-color': C.ink2, 'icon-halo-color': C.surface, 'icon-halo-width': 2 } }) as LayerSpecification;

  const isRoad: ExpressionSpecification = ['in', ['get', 'kind'], ['literal', ['highway', 'major_road', 'minor_road']]];
  const walkW = metres(2.4, 1.1);
  const sideW = metres(2.2, 1.2);
  // Sidewalk sits outside the carriageway edge: half the road plus half the sidewalk plus a 0.6 m verge.
  const sideOffset = (sign: 1 | -1) => metres(['*', sign, ['+', ['/', PED_ROAD_M, 2], 1.7]] as unknown as ExpressionSpecification, 0, () => 0, false);

  const layers: LayerSpecification[] = [
    { id: 'earth', type: 'fill', source: 'basemap', 'source-layer': 'earth', paint: { 'fill-color': C.land } } as LayerSpecification,
    ...under.filter((l) => l.id !== 'background'),
    // buildings: flat, quiet ground up to 16; from 16 a soft roof with an edge, extruded when the view tilts
    { id: 'r2-bldg', type: 'fill', source: 'basemap', 'source-layer': 'buildings', minzoom: 14,
      paint: { 'fill-color': C.bldg, 'fill-outline-color': C.bldgEdge } } as LayerSpecification,
    ...(o.depth ? [{ id: 'r2-bldg-3d', type: 'fill-extrusion', source: 'basemap', 'source-layer': 'buildings', minzoom: 16,
      paint: { 'fill-extrusion-color': C.bldgTop, 'fill-extrusion-height': ['coalesce', ['get', 'height'], 7],
        'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0], 'fill-extrusion-opacity': 0.9, 'fill-extrusion-vertical-gradient': true } } as LayerSpecification] : []),
    // covered walkways: a soft band under the walk line (shade from rain and sun)
    ped('r2-covered', all(has('covered', 'yes')), { 'line-color': C.cover, 'line-width': metres(6, 4) }, { minzoom: 16 }),
    // roads: casing then fill, by class width in metres; minor roads lose their edge below 15 (one street, one line)
    roads('r2-road-edge', all(isRoad, ['!=', ['get', 'kind_detail'], 'service']) as FilterSpecification,
      { 'line-color': roadEdge, 'line-width': metres(ROAD_M, 1, edgeAdd) }, { minzoom: 12 }),
    roads('r2-road', isRoad as FilterSpecification, { 'line-color': roadFill, 'line-width': metres(ROAD_M, 1) }, { minzoom: 7 }),
    roads('r2-path-base', ['==', ['get', 'kind'], 'path'] as FilterSpecification, { 'line-color': C.walkEdge, 'line-width': 0.8 }, { minzoom: 14, maxzoom: 15 }),
    // sidewalks mapped as a tag on the road: a white strip beside each mapped side, offset by the road's real width
    ped('r2-side-l-edge', all(kindIn(ROAD_KINDS), has('sidewalk_left', 'yes'), notInferred('sidewalk')),
      { 'line-color': C.walkEdge, 'line-width': metres(2.2, 1.2, () => 1.2), 'line-offset': sideOffset(-1) }, { minzoom: 16 }),
    ped('r2-side-r-edge', all(kindIn(ROAD_KINDS), has('sidewalk_right', 'yes'), notInferred('sidewalk')),
      { 'line-color': C.walkEdge, 'line-width': metres(2.2, 1.2, () => 1.2), 'line-offset': sideOffset(1) }, { minzoom: 16 }),
    ped('r2-side-l', all(kindIn(ROAD_KINDS), has('sidewalk_left', 'yes'), notInferred('sidewalk')),
      { 'line-color': C.walk, 'line-width': sideW, 'line-offset': sideOffset(-1) }, { minzoom: 16 }),
    ped('r2-side-r', all(kindIn(ROAD_KINDS), has('sidewalk_right', 'yes'), notInferred('sidewalk')),
      { 'line-color': C.walk, 'line-width': sideW, 'line-offset': sideOffset(1) }, { minzoom: 16 }),
    // footways and mapped sidewalks (their own geometry): white walk with a fine edge
    ped('r2-walk-edge', all(kindIn(WALK_KINDS)), { 'line-color': C.walkEdge, 'line-width': metres(2.4, 1.1, () => 1.4) }),
    ped('r2-walk', all(kindIn(WALK_KINDS)), { 'line-color': C.walk, 'line-width': walkW }),
    // rough surface: a broken edge texture (shape, not colour)
    ped('r2-rough', all(kindIn(WALK_KINDS), ['==', ['get', 'surface_state'], 'bad']),
      { 'line-color': C.walkEdge, 'line-width': walkW, 'line-dasharray': ['literal', [0.4, 0.6]] }, { minzoom: 17 }),
    // fits you (only when the profile has limits): a slim indigo core on checked walk lines
    ped('r2-fit', all(['any', kindIn(WALK_KINDS), kindIn(['crossing'])], fitIs('fits'), ['==', ['global-state', 'r2Tint'], true]),
      { 'line-color': C.fitWalk, 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 1.2, 18, 2.4, 20, 3.5] }),
    ped('r2-fit-side-l', all(kindIn(ROAD_KINDS), has('sidewalk_left', 'yes'), notInferred('sidewalk'), fitIs('fits'), ['==', ['global-state', 'r2Tint'], true]),
      { 'line-color': C.fitWalk, 'line-width': ['interpolate', ['linear'], ['zoom'], 16, 1.2, 18, 2.4], 'line-offset': sideOffset(-1) }, { minzoom: 16 }),
    ped('r2-fit-side-r', all(kindIn(ROAD_KINDS), has('sidewalk_right', 'yes'), notInferred('sidewalk'), fitIs('fits'), ['==', ['global-state', 'r2Tint'], true]),
      { 'line-color': C.fitWalk, 'line-width': ['interpolate', ['linear'], ['zoom'], 16, 1.2, 18, 2.4], 'line-offset': sideOffset(1) }, { minzoom: 16 }),
    // crossings: marked and signalled are zebras (stripes parallel to traffic), unmarked a fine dotted pair
    ped('r2-zebra-ground', all(has('kind', 'crossing'), ['in', ['get', 'crossing'], ['literal', ['marked', 'traffic_signals']]]),
      { 'line-color': C.zebraGround, 'line-width': metres(3.2, 2) }, { minzoom: 17, layout: { 'line-cap': 'butt' } }),
    ped('r2-zebra', all(has('kind', 'crossing'), ['in', ['get', 'crossing'], ['literal', ['marked', 'traffic_signals']]]),
      { 'line-color': C.zebra, 'line-width': metres(3, 2), 'line-dasharray': ['literal', [0.14, 0.14]] }, { minzoom: 17, layout: { 'line-cap': 'butt' } }),
    ped('r2-crossing-plain', all(has('kind', 'crossing'), ['!', ['in', ['get', 'crossing'], ['literal', ['marked', 'traffic_signals']]]]),
      { 'line-color': C.walkEdge, 'line-width': ['interpolate', ['linear'], ['zoom'], 17, 1.5, 20, 3], 'line-dasharray': ['literal', [1, 1.5]] }, { minzoom: 17 }),
    ped('r2-crossing-low', all(has('kind', 'crossing')), { 'line-color': C.walkEdge, 'line-width': 1.2 }, { maxzoom: 17 }),
    // steps: a ladder of treads
    ped('r2-steps', all(has('steps', 'yes')), { 'line-color': C.steps, 'line-width': metres(2.4, 3), 'line-dasharray': ['literal', [0.18, 0.18]] }, { minzoom: 16, layout: { 'line-cap': 'butt' } }),
    // tactile paving along a walk: a fine amber dotted line (with the word in the inspect card)
    ped('r2-tactile', all(has('tactile', 'yes'), ['!=', ['get', 'kind'], 'crossing']), { 'line-color': C.tactile, 'line-width': 1.6, 'line-dasharray': ['literal', [0.5, 1.5]] }, { minzoom: 18 }),
    // blocked for you: unchanged grammar (thin core crossed by bars)
    ped('r2-blocked-core', all(fitIs('blocked')), { 'line-color': C.blocked, 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 1.5, 20, 2.5] }),
    ped('r2-blocked-bars', all(fitIs('blocked')), { 'line-color': C.blocked, 'line-width': ['interpolate', ['linear'], ['zoom'], 15, 4.5, 20, 7.5], 'line-dasharray': ['literal', [0.25, 0.75]] }, { layout: { 'line-cap': 'butt' } }),
    // the inspected feature (filter set when a feature is selected)
    ped('r2-pick-halo', ['==', ['id'], -1] as unknown as FilterSpecification, { 'line-color': C.surface, 'line-width': metres(6, 9) }, { minzoom: 14 }),
    ped('r2-pick', ['==', ['id'], -1] as unknown as FilterSpecification, { 'line-color': C.focus, 'line-width': metres(3, 5) }, { minzoom: 14 }),
    ...lamp,
    ...over.filter((l) => !/^label-road/.test(l.id)),
    // one-way arrows (basemap oneway), quiet, along the carriageway
    { id: 'r2-oneway', type: 'symbol', source: 'basemap', 'source-layer': 'roads', minzoom: 17,
      filter: ['all', isRoad, ['==', ['get', 'oneway'], 'yes']],
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 140, 'icon-image': 'chevron', 'icon-size': 0.7, 'icon-rotation-alignment': 'map', 'icon-allow-overlap': false },
      paint: { 'icon-color': C.oneway } } as LayerSpecification,
    // road names follow the carriageway, Atkinson, land halo
    ...over.filter((l) => /^label-road/.test(l.id)),
    // corners and points: kerbs (ramp or high), crossing signals, elevators, tactile at crossings
    pts('r2-kerb-ramp', all(has('kind', 'kerb'), ['in', ['get', 'kerb'], ['literal', ['flush', 'lowered']]]), 'curb-ramp', 18),
    pts('r2-kerb-high', all(has('kind', 'kerb'), ['in', ['get', 'kerb'], ['literal', ['raised', 'rolled']]]), 'curb-high', 18),
    pts('r2-signal', all(has('kind', 'crossing'), has('crossing', 'traffic_signals')), 'crossing-signal', 17.5),
    pts('r2-elevator', all(has('elevator', 'yes')), 'elevator', 16, 0.8),
    pts('r2-tactile-pt', all(has('tactile', 'yes'), ['!=', ['get', 'kind'], 'crossing']), 'tactile-paving', 18.5, 0.6),
  ];

  return {
    ...base,
    name: 'LANDAS street level (round 2 lab)',
    light: o.sun ? mapLight(o.sun) : base.light,
    state: { ...(base.state ?? {}), r2Tint: { default: false } },
    layers: [{ id: 'background', type: 'background', paint: { 'background-color': v('--map-water', '#CDD8D8') } } as LayerSpecification, ...layers],
  };
}
