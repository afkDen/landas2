/**
 * Pedestrian layers of the map (DIRECTION.md §6.2–6.3): the street as a walker meets it, and the fit exceptions for
 * the active profile, drawn from the LANDAS pedestrian archive. style.ts puts `carriagewayLayers` with the roads and
 * `streetLayers` after them, below the first label, so labels read above every line.
 *
 * What appears when: walks from z15; the carriageway at its mapped width, sidewalks beside it, covered walkways and
 * steps from 16; zebra and plain crossings from 16.5; one-way arrows and signals from 17; kerbs, the centre line,
 * tactile paving and rough ground from 18. Rules every layer here keeps:
 * - Calm at city zoom: nothing below z14.
 * - Colour shows exceptions only: blocked always; a slim "fits you" core only when the profile has limits
 *   (global state `fitTint`, src/map/fit.ts). "Not checked yet" gets no colour; the street card says it in words.
 * - Meaning never by colour alone: zebras are stripes, steps a ladder, blocked is a core crossed by bars.
 * - Nothing is invented: a sidewalk is drawn only on a side tagged `yes` and not inferred, lane lines only where the
 *   number of lanes is tagged (docs/design/data-honesty.md).
 * - Crossings come first: a crossing mapped only as a spot on the road is laid over it (crossings.ts), so every one
 *   reads as a crossing and can be tapped.
 */
import type { ExpressionSpecification, FilterSpecification, LayerSpecification } from 'maplibre-gl';
import { fitIs } from './fit';
import { lampImageId } from './lamp';
import type { MapPalette } from './palette';
import { metres, zoomInterp } from './expr';

export interface StreetContext {
  palette: MapPalette;
  highContrast: boolean;
  /** The street-details layer is switched on in the layers menu. */
  fitVisible: boolean;
}

/** The lit-street lamps (night, and Ligtas by day). */
export const LAMP_LAYER = 'ped-lamp';
export const STREET_LAMP_LAYER = 'street-lamp';
export const ONEWAY_LAYER = 'road-oneway';
/** Corner and crossing icons, and the layer a tap reads them from. */
export const POINT_LAYER = 'ped-point';
/** Every pedestrian way, transparent and wide: what a tap on the street reads (inspect.ts). */
export const HIT_LAYER = 'ped-hit';
/** Crossings mapped only as a spot, laid over their road (crossings.ts; MapView fills it), and their tappable layers. */
export const CROSSINGS_SOURCE = 'crossings';
export const CROSSING_LAYERS = ['spot-crossing-plain', 'spot-zebra-ground'];
/** Layers the "street details here?" check queries: every pedestrian way, plus the exception lines. */
export const FIT_LAYERS = [HIT_LAYER, 'ped-fits', 'ped-blocked-line', 'ped-blocked-core', 'ped-blocked-bars'];

export const WALK_KINDS = ['footway', 'sidewalk', 'path', 'pedestrian', 'corridor', 'platform', 'area_outline'];
export const ROAD_KINDS = ['living_street', 'residential', 'service', 'unclassified', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway', 'track'];

type E = ExpressionSpecification;
const kindIn = (kinds: string[]): E => ['in', ['get', 'kind'], ['literal', kinds]];
const is = (key: string, value: string): E => ['==', ['get', key], value];
const all = (...f: E[]): FilterSpecification => ['all', ...f] as FilterSpecification;
const tagged = (attr: string): E => ['!', ['in', attr, ['to-string', ['coalesce', ['get', 'inferred'], '']]]];
const isLine: E = ['==', ['geometry-type'], 'LineString'];

/** Carriageway metres: as tagged, else 3.2 m a lane, else by class (a lane pair for small streets). */
const CLASS_M: E = ['match', ['get', 'kind'], ['motorway', 'trunk'], 14, 'primary', 12, 'secondary', 10.5, 'tertiary', 9,
  ['residential', 'unclassified', 'living_street'], 6, 'service', 4, 'track', 3, 6];
export const ROAD_WIDTH_M: E = ['case',
  ['all', ['has', 'road_width'], tagged('road_width')], ['max', 2, ['min', 40, ['/', ['to-number', ['get', 'road_width'], 600], 100]]],
  ['has', 'lanes'], ['+', ['*', ['to-number', ['get', 'lanes'], 2], 3.2], 0.8],
  CLASS_M];
const sideWidthM = (side: 'left' | 'right'): E =>
  ['max', 1.2, ['min', 5, ['/', ['to-number', ['get', `sidewalk_${side}_width`], 220], 100]]];
/** Middle of a sidewalk: half the carriageway, a 0.3 m kerb, half the sidewalk. Left is negative. */
const sideOffset = (side: 'left' | 'right', add = 0) =>
  metres(['*', side === 'left' ? -1 : 1, ['+', ['/', ROAD_WIDTH_M, 2], 0.3 + add, ['/', sideWidthM(side), 2]]] as E, 0, () => 0, false);

const lineLayer = (id: string, filter: FilterSpecification, vis: 'visible' | 'none', extra: Partial<LayerSpecification>): LayerSpecification =>
  ({
    id, type: 'line', source: 'pedestrian', 'source-layer': 'ways', minzoom: 15, filter, ...extra,
    layout: { visibility: vis, 'line-join': 'round', 'line-cap': 'round', ...(extra as { layout?: object }).layout },
  }) as LayerSpecification;

/** Streets at their mapped width (z16+), over the thinner class-width roads of the base map. */
export function carriagewayLayers({ palette: p, highContrast: hc, fitVisible }: StreetContext): LayerSpecification[] {
  const vis = fitVisible ? 'visible' : 'none';
  const road = all(kindIn(ROAD_KINDS), isLine, ['!=', ['get', 'structure'], 'indoor']);
  const appear = zoomInterp([[16, 0], [16.4, 1]]);
  return [
    lineLayer('ped-road-edge', road, vis, { minzoom: 16, paint: {
      'line-color': hc ? p.ink2 : p.asphaltEdge ?? p.casing, 'line-width': metres(ROAD_WIDTH_M, 1, () => (hc ? 2.5 : 1.6)), 'line-opacity': appear } }),
    lineLayer('ped-road', road, vis, { minzoom: 16, paint: {
      'line-color': hc ? p.sunk : p.asphalt ?? p.road, 'line-width': metres(ROAD_WIDTH_M, 1), 'line-opacity': appear } }),
  ];
}

/** The dashed line down the middle, only where an even number of lanes is counted in the data. */
function centreLine(color: string, vis: 'visible' | 'none'): LayerSpecification {
  const lanes: E = ['to-number', ['get', 'lanes'], 0];
  return lineLayer('ped-lane-mid', all(kindIn(ROAD_KINDS), ['has', 'lanes'], ['>=', lanes, 2], ['==', ['%', lanes, 2], 0]), vis, {
    minzoom: 17.5,
    layout: { 'line-cap': 'butt' },
    paint: { 'line-color': color, 'line-width': metres(0.18, 1), 'line-dasharray': ['literal', [7, 9]], 'line-opacity': zoomInterp([[17.5, 0], [18, 0.9]]) },
  });
}

/** Wide enough from z17 to read as stripes, true to size (4.5 m) by z19. */
export const CROSSING_W: Array<[number, number]> = [[16.5, 6], [17, 8], [18, 11], [19, 17], [20, 32]];

export function streetLayers({ palette: p, highContrast: hc, fitVisible }: StreetContext): LayerSpecification[] {
  const night = p.theme === 'night';
  const vis = fitVisible ? 'visible' : 'none';
  const k = hc ? 1.5 : 1;
  const walkEdge = hc ? p.ink2 : p.walkEdge ?? p.casing;
  const walk = hc ? p.surface : p.walk ?? p.road;
  const fitWalk = p.fitWalk ?? p.fits;
  const zebra = p.zebra ?? p.road;
  const zebraGround = hc ? p.ink : p.zebraGround ?? p.casing;
  const W = (mult = 1, add = 0) => zoomInterp([[14, 2], [15, 2.5], [16, 3], [18, 6], [20, 10]], k * mult, add);
  const tinted: E = ['==', ['global-state', 'fitTint'], true];
  const ped = (id: string, filter: FilterSpecification, extra: Partial<LayerSpecification>) => lineLayer(id, filter, vis, extra);
  const butt = { 'line-cap': 'butt' } as const;

  /** Marked: the stripes as mapped. "Lines" are two edge lines, `no` means no paint whatever the type says. */
  const markings: E = ['to-string', ['coalesce', ['get', 'crossing_markings'], '']];
  const isCrossing = is('kind', 'crossing');
  const linesOnly: E = ['in', markings, ['literal', ['lines', 'dashes', 'dots', 'lines:paired']]];
  const marked: E = ['all', isCrossing, tagged('crossing'), ['!=', markings, 'no'],
    ['any', ['!=', markings, ''], is('crossing', 'marked')]];
  const striped: E = ['all', marked, ['!', linesOnly]];

  const side = (which: 'left' | 'right'): E => ['all', kindIn(ROAD_KINDS), is(`sidewalk_${which}`, 'yes'), tagged('sidewalk')];
  const sidewalks = (['left', 'right'] as const);

  /** A dark band under light stripes where paint is mapped; two edge lines where it is not, or not known. */
  const crossings = (prefix: string, of: (id: string, filter: FilterSpecification, extra: Partial<LayerSpecification>) => LayerSpecification) => [
    of(`${prefix}-crossing-plain`, all(isCrossing, ['any', ['!', marked], linesOnly]), {
      minzoom: 16.5, layout: butt,
      paint: {
        'line-color': hc ? p.ink : p.ink3, 'line-width': zoomInterp([[16.5, 1], [18, 1.5], [20, 2.5]], k), 'line-gap-width': zoomInterp(CROSSING_W.map(([z, w]) => [z, w * 0.75])),
        'line-dasharray': ['literal', [3, 1.5]],
      } }),
    of(`${prefix}-zebra-ground`, all(striped), { minzoom: 16.5, layout: butt, paint: { 'line-color': zebraGround, 'line-width': zoomInterp(CROSSING_W) } }),
    of(`${prefix}-zebra`, all(striped), { minzoom: 16.5, layout: butt, paint: { 'line-color': zebra, 'line-width': zoomInterp(CROSSING_W), 'line-dasharray': ['literal', [0.3, 0.22]] } }),
  ];
  const spot = (id: string, filter: FilterSpecification, extra: Partial<LayerSpecification>) => {
    const layer = lineLayer(id, filter, vis, extra) as LayerSpecification & { source: string; 'source-layer'?: string };
    layer.source = CROSSINGS_SOURCE;
    delete layer['source-layer'];
    return layer;
  };
  /** White walks: a hairline at district zoom, a clear path beside the road from 17, true to size (2.4 m) by z19. */
  const WALK_W: Array<[number, number]> = [[15, 1.1], [16, 1.8], [17, 3.4], [18, 5], [19, 8.4], [20, 16.8]];

  return [
    // Every pedestrian way, invisible: what the street-detail check and the street card's tap read.
    ped(HIT_LAYER, all(isLine), { minzoom: 14, layout: { visibility: 'visible' }, paint: { 'line-color': walkEdge, 'line-opacity': 0, 'line-width': 14 } }),
    // Covered walkways: a soft band under the walk (shade from sun, shelter from rain).
    ped('ped-covered', all(is('covered', 'yes'), tagged('covered'), ['!', kindIn(ROAD_KINDS)]), {
      minzoom: 16, paint: { 'line-color': p.cover ?? walkEdge, 'line-width': metres(6, 5) } }),
    // Sidewalks tagged on the road, beside the carriageway on each side that has one.
    ...sidewalks.map((s) => ped(`ped-side-${s}-edge`, all(side(s)), {
      minzoom: 16, paint: { 'line-color': walkEdge, 'line-width': metres(sideWidthM(s), 2.6, () => 1.6), 'line-offset': sideOffset(s) } })),
    ...sidewalks.map((s) => ped(`ped-side-${s}`, all(side(s)), {
      minzoom: 16, paint: { 'line-color': walk, 'line-width': metres(sideWidthM(s), 2.6), 'line-offset': sideOffset(s) } })),
    // Footways and mapped sidewalks (their own geometry): a white walk with a fine edge.
    ped('ped-walk-edge', all(kindIn(WALK_KINDS)), {
      paint: { 'line-color': walkEdge, 'line-width': zoomInterp(WALK_W, 1, 1.6), 'line-opacity': hc ? 1 : ['interpolate', ['linear'], ['zoom'], 15, 0.55, 17, 1] } }),
    ped('ped-walk', all(kindIn(WALK_KINDS)), { paint: { 'line-color': walk, 'line-width': zoomInterp(WALK_W) } }),
    // Rough ground: a broken edge texture, a shape and not a colour.
    ped('ped-rough', all(kindIn(WALK_KINDS), is('surface_state', 'bad'), tagged('surface')), {
      minzoom: 17, layout: butt, paint: { 'line-color': walkEdge, 'line-width': metres(2, 1), 'line-dasharray': ['literal', [0.25, 0.75]] } }),
    centreLine(hc ? p.ink3 : zebra, vis),
    // Crossings. Far out a fine line; then as wide as they are on the street.
    ped('ped-crossing-far', all(isCrossing), { minzoom: 15, maxzoom: 16.5, paint: { 'line-color': walkEdge, 'line-width': 1.2 } }),
    ...crossings('spot', spot),
    ...crossings('ped', ped),
    // Steps: a ladder of treads.
    ped('ped-steps-ground', all(isLine, is('steps', 'yes')), { minzoom: 16, layout: butt, paint: { 'line-color': walk, 'line-width': metres(2.8, 5) } }),
    ped('ped-steps', all(isLine, is('steps', 'yes')), { minzoom: 16, layout: butt, paint: {
      'line-color': p.steps ?? p.ink2, 'line-width': metres(2.8, 5), 'line-dasharray': ['literal', [0.18, 0.22]] } }),
    // Tactile paving along a walk: a fine dotted guide line (the card says it in words).
    ped('ped-tactile', all(is('tactile', 'yes'), ['!=', ['get', 'kind'], 'crossing']), {
      minzoom: 17.5, paint: { 'line-color': p.tactile ?? p.luyang, 'line-width': 2, 'line-dasharray': ['literal', [0.4, 1.8]] } }),
    // Night: lit streets glow softly under their lamps.
    ped('ped-lit-glow', all(is('lit', 'yes')), {
      layout: { visibility: night ? vis : 'none' },
      paint: { 'line-color': p.lit, 'line-width': W(4), 'line-blur': W(2) },
    }),
    // High contrast: an ink casing under every coloured line.
    ped('ped-hc-casing', all(['any', fitIs('blocked'), ['all', fitIs('fits'), tinted]]), {
      layout: { visibility: hc ? vis : 'none' },
      paint: { 'line-color': p.ink, 'line-width': zoomInterp([[15, 3.5], [18, 6], [20, 8]]) },
    }),
    // Fits you: a slim indigo core on checked walks and crossings, only for a profile with limits. Standard shows a
    // clean street map. Along a road the core runs on its sidewalks.
    ped('ped-fits', all(fitIs('fits'), tinted, ['any', kindIn(WALK_KINDS), isCrossing]), {
      paint: { 'line-color': fitWalk, 'line-width': zoomInterp([[15, 1.2], [18, 2.4], [20, 3.5]], k) },
    }),
    ...sidewalks.map((s) => ped(`ped-fits-${s}`, all(fitIs('fits'), tinted, side(s)), {
      minzoom: 16, paint: { 'line-color': fitWalk, 'line-width': zoomInterp([[16, 1.2], [18, 2.4], [20, 3.5]], k), 'line-offset': sideOffset(s) } })),
    // Blocked for you, at every zoom from 14: short dashes at 14–15, then a thin core crossed by bars.
    ped('ped-blocked-line', all(fitIs('blocked')), {
      minzoom: 14, maxzoom: 16, layout: butt,
      paint: { 'line-color': p.blocked, 'line-width': zoomInterp([[14, 2], [16, 3]], k), 'line-dasharray': ['literal', [1, 1]] },
    }),
    ped('ped-blocked-core', all(fitIs('blocked')), {
      minzoom: 16,
      paint: { 'line-color': p.blocked, 'line-width': zoomInterp([[16, 1.5], [20, 2.5]], k) },
    }),
    ped('ped-blocked-bars', all(fitIs('blocked')), {
      minzoom: 16, layout: butt,
      paint: { 'line-color': p.blocked, 'line-width': zoomInterp([[16, 4.5], [20, 7.5]], k), 'line-dasharray': ['literal', [0.25, 0.75]] },
    }),
    // One-way streets: quiet arrows along the carriageway. Scenery: a street name always wins the space (style.ts).
    {
      id: ONEWAY_LAYER, type: 'symbol', source: 'pedestrian', 'source-layer': 'ways', minzoom: 17,
      filter: all(kindIn(ROAD_KINDS), ['in', ['get', 'oneway'], ['literal', ['yes', '-1']]]),
      layout: {
        visibility: vis, 'symbol-placement': 'line', 'symbol-spacing': 150, 'icon-image': 'chevron', 'icon-size': zoomInterp([[17, 0.5], [20, 0.95]]),
        'icon-rotate': ['case', is('oneway', '-1'), 180, 0],
        'icon-rotation-alignment': 'map', 'icon-allow-overlap': false, 'icon-padding': 0,
      },
      paint: { 'icon-color': hc ? p.ink : p.oneway ?? p.ink3 },
    } as LayerSpecification,
    // Lit streets: small round lamps along the street (lamp.ts draws them from the tokens), at night and for a
    // profile that prefers lit streets. The gap grows with zoom, so a lit district reads as a few quiet points. They
    // are background detail: drawn under every label (style.ts).
    {
      id: LAMP_LAYER, type: 'symbol', source: 'pedestrian', 'source-layer': 'ways', minzoom: 15,
      filter: all(['==', ['get', 'lit'], 'yes'], night ? isLine : ['global-state', 'fitLitMatters']),
      layout: {
        visibility: vis,
        'symbol-placement': 'line',
        'symbol-spacing': zoomInterp([[15, 64], [17, 80], [19, 100], [20, 124]]),
        'icon-image': lampImageId(p.theme, hc),
        // Smaller and fainter at district zoom, so a lit night map is not a carpet of dots; full strength by street zoom.
        'icon-size': zoomInterp([[15, 0.5], [16, 0.62], [17, 0.9], [19, 1.1], [20, 1.25]]),
        'icon-rotation-alignment': 'viewport',
        // Labels are placed first (style.ts iconsOnTop): a lamp that would touch a street name is left out, and lamps
        // never push anything else off the map.
        'icon-allow-overlap': false,
        'icon-ignore-placement': true,
        'icon-padding': 0,
      },
      paint: { 'icon-opacity': zoomInterp([[15, 0.5], [16, 0.7], [17, 1]]) },
    },
    // Lamps mapped one by one stand where they really are.
    {
      id: STREET_LAMP_LAYER, type: 'symbol', source: 'pedestrian', 'source-layer': 'street', minzoom: 17,
      filter: all(is('kind', 'street_lamp'), night ? ['literal', true] : ['global-state', 'fitLitMatters']),
      layout: {
        visibility: vis, 'icon-image': lampImageId(p.theme, hc), 'icon-size': zoomInterp([[17, 0.6], [20, 1.1]]),
        'icon-allow-overlap': false, 'icon-ignore-placement': true, 'icon-padding': 0,
      },
    } as LayerSpecification,
    // Corners and crossings: curb ramps and high curbs, traffic lights to cross by, elevators, tactile paving. Map
    // icons: style.ts keeps them above every label.
    {
      id: POINT_LAYER, type: 'symbol', source: 'pedestrian', 'source-layer': 'points', minzoom: 16,
      filter: ['any',
        is('elevator', 'yes'), is('kind', 'elevator'),
        ['all', ['>=', ['zoom'], 17], isCrossing, is('crossing', 'traffic_signals')],
        ['all', ['>=', ['zoom'], 18], ['any', ['all', ['has', 'kerb'], tagged('kerb')], is('tactile', 'yes')]],
      ] as FilterSpecification,
      layout: {
        visibility: vis,
        'icon-image': ['case',
          ['any', is('elevator', 'yes'), is('kind', 'elevator')], 'elevator',
          ['all', isCrossing, is('crossing', 'traffic_signals')], 'crossing-signal',
          ['in', ['get', 'kerb'], ['literal', ['flush', 'lowered']]], 'curb-ramp',
          ['in', ['get', 'kerb'], ['literal', ['raised', 'rolled']]], 'curb-high',
          'tactile-paving'],
        'icon-size': zoomInterp([[16, 0.56], [17, 0.56], [18, 0.7], [20, 0.95]]),
        'icon-allow-overlap': false, 'icon-padding': 1,
        'symbol-sort-key': ['case', is('kind', 'elevator'), 0, isCrossing, 1, 2],
      },
      paint: { 'icon-color': hc ? p.ink : p.ink2, 'icon-halo-color': p.surface, 'icon-halo-width': 2 },
    } as LayerSpecification,
  ];
}
