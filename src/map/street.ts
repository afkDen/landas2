/**
 * Pedestrian layers of the map (DIRECTION.md §6.2–6.3): the street detail a walker needs and the fit exceptions for
 * the active profile, drawn from the LANDAS pedestrian archive (`pedestrian` source, layer `ways`). style.ts inserts
 * these after the roads and before the first label, so labels read above every line.
 *
 * This first cut is deliberately small; the street-detail wave fills it in place (sidewalks beside roads, zebra and
 * plain crossings, kerb ramps, steps, tactile paving, one-way arrows, the inspect pick). Rules every layer here keeps:
 * - Calm at city zoom: nothing below z14; walks from z15.
 * - Colour shows exceptions only: blocked always; a slim "fits you" core only when the profile has limits
 *   (global state `fitTint`, src/map/fit.ts). "Not checked yet" gets no colour; the inspect card says it in words.
 * - Meaning never by colour alone: blocked is a core crossed by bars; the night view adds lamps on lit streets.
 * - Nothing is invented: only what the tiles say is drawn (docs/design/data-honesty.md).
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
/**
 * Layers the "street details here?" check queries: `ped-hit` covers every pedestrian way (drawn transparent, so it is
 * also the tap target the inspect card will use), plus the exception lines.
 */
export const FIT_LAYERS = ['ped-hit', 'ped-fits', 'ped-blocked-line', 'ped-blocked-core', 'ped-blocked-bars'];

const WALK_KINDS = ['footway', 'sidewalk', 'path', 'pedestrian', 'corridor', 'platform', 'area_outline'];
const ROAD_KINDS = ['living_street', 'residential', 'service', 'unclassified', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway', 'track'];
const kindIn = (kinds: string[]): ExpressionSpecification => ['in', ['get', 'kind'], ['literal', kinds]];
const all = (...f: ExpressionSpecification[]): FilterSpecification => ['all', ...f] as FilterSpecification;
const isLine: ExpressionSpecification = ['==', ['geometry-type'], 'LineString'];
const hasSidewalk: ExpressionSpecification = ['any',
  ['in', ['get', 'sidewalk_left'], ['literal', ['yes']]], ['in', ['get', 'sidewalk_right'], ['literal', ['yes']]]];

export function streetLayers({ palette: p, highContrast: hc, fitVisible }: StreetContext): LayerSpecification[] {
  const night = p.theme === 'night';
  const vis = fitVisible ? 'visible' : 'none';
  const k = hc ? 1.5 : 1;
  const walkEdge = hc ? p.ink2 : p.walkEdge ?? p.casing;
  const walk = hc ? p.surface : p.walk ?? p.road;
  const fitWalk = p.fitWalk ?? p.fits;
  const W = (mult = 1, add = 0) => zoomInterp([[14, 2], [15, 2.5], [16, 3], [18, 6], [20, 10]], k * mult, add);
  const tinted: ExpressionSpecification = ['==', ['global-state', 'fitTint'], true];

  const ped = (id: string, filter: FilterSpecification, extra: Partial<LayerSpecification>): LayerSpecification =>
    ({
      id, type: 'line', source: 'pedestrian', 'source-layer': 'ways', minzoom: 15, filter,
      layout: { visibility: vis, 'line-join': 'round', 'line-cap': 'round' }, ...extra,
    }) as LayerSpecification;

  return [
    // Every pedestrian way, invisible: what the street-detail check and (next) the inspect tap read.
    ped('ped-hit', all(isLine), { minzoom: 14, layout: { visibility: 'visible' }, paint: { 'line-color': walkEdge, 'line-opacity': 0, 'line-width': 12 } }),
    // Footways and mapped sidewalks (their own geometry): a white walk with a fine edge, metre-true (2.4 m).
    ped('ped-walk-edge', all(kindIn(WALK_KINDS)), { paint: { 'line-color': walkEdge, 'line-width': metres(2.4, 1.1, () => 1.4) } }),
    ped('ped-walk', all(kindIn(WALK_KINDS)), { paint: { 'line-color': walk, 'line-width': metres(2.4, 1.1) } }),
    // Night: lit streets glow softly under their lamps.
    ped('ped-lit-glow', all(['==', ['get', 'lit'], 'yes']), {
      layout: { visibility: night ? vis : 'none', 'line-cap': 'round' },
      paint: { 'line-color': p.lit, 'line-width': W(4), 'line-blur': W(2) },
    }),
    // High contrast: an ink casing under every coloured line.
    ped('ped-hc-casing', all(['any', fitIs('blocked'), ['all', fitIs('fits'), tinted]]), {
      layout: { visibility: hc ? vis : 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': p.ink, 'line-width': zoomInterp([[15, 3.5], [18, 6], [20, 8]]) },
    }),
    // Fits you: a slim indigo core on checked walks, crossings and streets with a sidewalk, only for a profile with
    // limits. Standard shows a clean street map.
    ped('ped-fits', all(fitIs('fits'), tinted, ['any', kindIn(WALK_KINDS), kindIn(['crossing']), ['all', kindIn(ROAD_KINDS), hasSidewalk]]), {
      paint: { 'line-color': fitWalk, 'line-width': zoomInterp([[15, 1.2], [18, 2.4], [20, 3.5]], k) },
    }),
    // Blocked for you, at every zoom from 14: short dashes at 14–15, then a thin core crossed by bars.
    ped('ped-blocked-line', all(fitIs('blocked')), {
      minzoom: 14, maxzoom: 16,
      layout: { visibility: vis, 'line-cap': 'butt' },
      paint: { 'line-color': p.blocked, 'line-width': zoomInterp([[14, 2], [16, 3]], k), 'line-dasharray': ['literal', [1, 1]] },
    }),
    ped('ped-blocked-core', all(fitIs('blocked')), {
      minzoom: 16,
      paint: { 'line-color': p.blocked, 'line-width': zoomInterp([[16, 1.5], [20, 2.5]], k) },
    }),
    ped('ped-blocked-bars', all(fitIs('blocked')), {
      minzoom: 16,
      layout: { visibility: vis, 'line-cap': 'butt' },
      paint: { 'line-color': p.blocked, 'line-width': zoomInterp([[16, 4.5], [20, 7.5]], k), 'line-dasharray': ['literal', [0.25, 0.75]] },
    }),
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
  ];
}
