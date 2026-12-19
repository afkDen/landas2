/**
 * The Papel map style (DESIGN.md §10): the Protomaps basemap restyled as calm context, and the LANDAS pedestrian
 * layer as the subject, drawn by fit for the active profile through colour, width and dash (never colour alone).
 * Built from the live design tokens (palette.ts); theme and contrast changes go through `map.setStyle(style)`, which
 * MapLibre diffs into paint-property changes, so no tiles or style are downloaded again.
 *
 * Data: the basemap archive (z0–14), the pedestrian archive (z12–15, layers ways/areas/points) and the flood archive
 * (z13–14), all through the pmtiles:// protocol, at the URLs archives.ts resolves. Glyphs and sprite are self-hosted under /glyphs and
 * /sprites, so the map makes no third-party requests.
 */
import type {
  ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification,
} from 'maplibre-gl';
import type { MapArchives } from './archives';
import { DEFAULT_FIT_STATE, fitIs } from './fit';
import type { MapPalette } from './palette';
import { placeLayers } from '../places/map-style';
import { lampImageId } from './lamp';

export interface StyleOptions {
  palette: MapPalette;
  highContrast: boolean;
  /** Absolute URLs of the three map archives (archives.ts). */
  archives: Pick<MapArchives, 'basemap' | 'pedestrian' | 'flood'>;
  /** Absolute origin for /glyphs and /sprites. */
  assetBase: string;
  /** rest / transit: the rest-stop and stops-and-stations layers (src/places/map-layers.ts fills their sources). */
  layers: { fit: boolean; flood: boolean; rest?: boolean; transit?: boolean };
  credits: { osm: string; flood: string };
  /**
   * Night, rain and flood modes (src/modes). Rain shows the flood-susceptibility hatch (modelled) more strongly and
   * turns it on; reported floods are drawn as closed areas with the flooding sign.
   */
  modes?: MapModes;
}

export interface MapModes {
  rain: boolean;
  /** Active reported floods, [lon, lat]. */
  floods: Array<[number, number]>;
  /** Live problems people reported (src/modes/reports.ts), every kind. */
  reports?: MapReport[];
}

export interface MapReport {
  id: string;
  hazard: string;
  confirmed: boolean;
  lon: number;
  lat: number;
}

/** Layer ids of the reported-flood marks (tests and evidence wait on them). */
export const REPORTED_FLOOD_LAYERS = ['flood-report-area'];
/** The source and the tappable layers of the reported-problem marks (DESIGN §3 "Problem reported"). */
export const REPORTS_SOURCE = 'reports';
export const REPORT_LAYERS = ['report-plate', 'report-glyph'];

/** GeoJSON for the reports source: one point per report, with what the style and the tap handler need. */
export function reportFeatures(reports: readonly MapReport[] = []) {
  return {
    type: 'FeatureCollection' as const,
    features: reports.map((r) => ({
      type: 'Feature' as const,
      id: r.id,
      properties: { id: r.id, hazard: r.hazard, confirmed: r.confirmed },
      geometry: { type: 'Point' as const, coordinates: [r.lon, r.lat] },
    })),
  };
}

export const FONT_REGULAR = 'Atkinson Hyperlegible Next Regular';
export const FONT_SEMIBOLD = 'Atkinson Hyperlegible Next SemiBold';
export const FONT_ITALIC = 'Atkinson Hyperlegible Next Italic';

/** Layer ids of the pedestrian fit layer (the legend, the tests and the "no street details" check use them). */
export const FIT_LAYERS = [
  'ped-unknown-casing', 'ped-unknown-core', 'ped-likely', 'ped-blocked-line', 'ped-blocked-core',
  'ped-blocked-bars', 'ped-fits',
];
export const ROAD_LAYERS = ['road-path', 'road-minor', 'road-major', 'road-highway'];
export const FLOOD_LAYER = 'flood-hatch';
/** The lit-street lamps (night, and Ligtas by day). */
export const LAMP_LAYER = 'ped-lamp';

/** Pedestrian lines appear from this zoom (DESIGN §10: 14–15 single lines, ≥ 16 full patterns). */
export const STREET_ZOOM = 14;

type Interp = ExpressionSpecification;
/** A zoom curve (zoom expressions must stay top-level, so scale and offset are applied to the stops). */
const zoomInterp = (stops: Array<[number, number]>, k = 1, add = 0): Interp =>
  ['interpolate', ['linear'], ['zoom'], ...stops.flatMap(([z, v]) => [z, v * k + add])] as Interp;

/**
 * Seas and places far from the Philippines carry names in other scripts (the South China Sea is labelled in Chinese);
 * the English name comes first there. Streets and shops keep their local name, as the walker sees it on the sign.
 */
const NAME_EN: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name']];

function pmtiles(archiveUrl: string): string {
  return `pmtiles://${archiveUrl}/{z}/{x}/{y}`;
}

const isLine: ExpressionSpecification = ['==', ['geometry-type'], 'LineString'];
const and = (...f: ExpressionSpecification[]): FilterSpecification => ['all', ...f] as FilterSpecification;

export function buildStyle(o: StyleOptions): StyleSpecification {
  const p = o.palette;
  const hc = o.highContrast;
  const tokens = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement);
  const likely = tokens?.getPropertyValue('--likely').trim() || p.fits;
  const night = p.theme === 'night';
  // High contrast: the basemap drops to two greys, state lines gain an ink casing and 1.5× width (DESIGN §10).
  const land = hc ? p.surface : p.land;
  const water = hc ? p.sunk : p.water;
  const park = hc ? p.surface : p.park;
  const bldg = hc ? p.sunk : p.bldg;
  const road = hc ? p.sunk : p.road;
  const casing = hc ? p.ink2 : p.ink3;
  const label = hc ? p.ink : p.ink2;
  const k = hc ? 1.5 : 1;
  const W = (mult = 1, add = 0) => zoomInterp([[14, 2], [15, 2.5], [16, 3], [18, 6], [20, 10]], k * mult, add);
  const fitVis = o.layers.fit ? 'visible' : 'none';
  const halo = { 'text-halo-color': land, 'text-halo-width': 1.5 } as const;

  const ped = (id: string, filter: FilterSpecification, extra: Partial<LayerSpecification>): LayerSpecification =>
    ({
      id,
      type: 'line',
      source: 'pedestrian',
      'source-layer': 'ways',
      minzoom: STREET_ZOOM,
      filter,
      layout: { visibility: fitVis, 'line-join': 'round' },
      ...extra,
    }) as LayerSpecification;

  const layers: LayerSpecification[] = [
    { id: 'background', type: 'background', paint: { 'background-color': water } },
    { id: 'earth', type: 'fill', source: 'basemap', 'source-layer': 'earth', paint: { 'fill-color': land } },
    {
      id: 'park', type: 'fill', source: 'basemap', 'source-layer': 'landuse',
      filter: ['in', ['get', 'kind'], ['literal', ['park', 'forest', 'wood', 'nature_reserve', 'grass', 'garden', 'golf_course', 'cemetery', 'playground', 'national_park']]],
      paint: { 'fill-color': park },
    },
    { id: 'water', type: 'fill', source: 'basemap', 'source-layer': 'water', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': water } },
    {
      id: FLOOD_LAYER, type: 'fill', source: 'flood', 'source-layer': 'flood_25yr', minzoom: 13,
      layout: { visibility: o.layers.flood || o.modes?.rain ? 'visible' : 'none' },
      // DESIGN §10: the hatch rises from 25 % to 40 % in rain mode (the pattern itself carries the 40 %).
      paint: { 'fill-pattern': `pattern-flood-${p.theme}`, 'fill-opacity': o.modes?.rain || o.layers.flood ? (night ? 0.15 : 0.2) : 0 },
    },
    {
      id: 'buildings', type: 'fill', source: 'basemap', 'source-layer': 'buildings', minzoom: 15,
      paint: { 'fill-color': bldg },
    },
    {
      id: 'building-shade', type: 'fill', source: 'basemap', 'source-layer': 'buildings', minzoom: 15,
      paint: { 'fill-color': p.ink3, 'fill-opacity': hc ? 0.16 : 0.13 },
    },
    {
      id: 'building-outline', type: 'line', source: 'basemap', 'source-layer': 'buildings', minzoom: 15,
      paint: {
        'line-color': hc ? p.ink2 : p.ink3,
        'line-width': zoomInterp([[15, 0.45], [17, 1], [19, 1.5]]),
        'line-opacity': hc ? 0.95 : 0.75,
      },
    },
    // Named pedestrian streets and footways are roads in the tiles. Keep their actual
    // geometry, even with Fit off. Only the pedestrian overlay can indicate suitability.
    {
      id: 'road-path', type: 'line', source: 'basemap', 'source-layer': 'roads', minzoom: 14,
      filter: ['==', ['get', 'kind'], 'path'],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': casing, 'line-width': zoomInterp([[14, 1], [16, 2], [18, 3.5], [20, 5]]),
        'line-dasharray': ['literal', [2, 1]],
      },
    },
    // Roads: one colour, hierarchy by width only (no orange or yellow; yellow belongs to reports).
    {
      id: 'road-minor-casing', type: 'line', source: 'basemap', 'source-layer': 'roads', minzoom: 13,
      filter: ['==', ['get', 'kind'], 'minor_road'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': casing, 'line-width': zoomInterp([[13, 1.5], [14, 4], [16, 9], [18, 18]]) },
    },
    {
      id: 'road-major-casing', type: 'line', source: 'basemap', 'source-layer': 'roads', minzoom: 10,
      filter: ['in', ['get', 'kind'], ['literal', ['major_road', 'highway']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': casing, 'line-width': zoomInterp([[10, 1.5], [14, 7], [16, 13], [18, 26]]) },
    },
    {
      id: 'road-minor', type: 'line', source: 'basemap', 'source-layer': 'roads', minzoom: 13,
      filter: ['==', ['get', 'kind'], 'minor_road'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': road, 'line-width': zoomInterp([[13, 0.8], [14, 2.5], [16, 7], [18, 15]]) },
    },
    {
      id: 'road-major', type: 'line', source: 'basemap', 'source-layer': 'roads', minzoom: 7,
      filter: ['==', ['get', 'kind'], 'major_road'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': hc ? p.ink3 : road, 'line-width': zoomInterp([[7, 0.5], [10, 0.9], [14, 5], [16, 10], [18, 22]]) },
    },
    {
      id: 'road-highway', type: 'line', source: 'basemap', 'source-layer': 'roads', minzoom: 5,
      filter: ['==', ['get', 'kind'], 'highway'],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': hc ? p.ink3 : road, 'line-width': zoomInterp([[5, 0.6], [10, 1.4], [14, 6], [16, 11], [18, 24]]) },
    },
    {
      id: 'rail', type: 'line', source: 'basemap', 'source-layer': 'roads', minzoom: 11,
      filter: ['==', ['get', 'kind'], 'rail'],
      paint: { 'line-color': p.ink3, 'line-width': zoomInterp([[11, 0.8], [16, 2]]), 'line-dasharray': ['literal', [3, 2]] },
    },
    // ---- pedestrian layer (≤ 12 layers) ----
    // Unchecked paths use the same quiet ink as the base roads.
    ped('ped-unknown-casing', and(fitIs('unknown')), {
      paint: { 'line-color': casing, 'line-width': W(1, 2.5) },
    }),
    ped('ped-unknown-core', and(fitIs('unknown')), {
      paint: { 'line-color': road, 'line-width': W() },
    }),
    ped('ped-lit-glow', and(['==', ['get', 'lit'], 'yes']), {
      layout: { visibility: night ? fitVis : 'none', 'line-cap': 'round' },
      paint: { 'line-color': p.lit, 'line-width': W(4), 'line-blur': W(2) },
    }),
    ped('ped-fits-casing', and(fitIs('fits')), {
      layout: { visibility: hc ? 'none' : fitVis, 'line-cap': 'round' },
      paint: night
        ? { 'line-color': p.fits, 'line-width': W(3), 'line-blur': W(2), 'line-opacity': 0.38 }
        : { 'line-color': land, 'line-width': W(1, 4) },
    }),
    ped('ped-hc-casing', and(['!', fitIs('unknown')]), {
      layout: { visibility: hc ? fitVis : 'none', 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': p.ink, 'line-width': W(1, 2) },
    }),
    ped('ped-likely', and(fitIs('likely')), {
      paint: { 'line-color': likely, 'line-width': zoomInterp([[14, 1], [16, 1.8], [18, 3.2], [20, 5]], k) },
    }),
    // Blocked: short dashes at 14–15; from 16 a thin core crossed by bars (the kerb-paint stripe).
    ped('ped-blocked-line', and(fitIs('blocked')), {
      maxzoom: 16,
      layout: { visibility: fitVis, 'line-cap': 'butt' },
      paint: { 'line-color': p.blocked, 'line-width': W(), 'line-dasharray': ['literal', [1, 1]] },
    }),
    ped('ped-blocked-core', and(fitIs('blocked')), {
      minzoom: 16,
      paint: { 'line-color': p.blocked, 'line-width': zoomInterp([[16, 1.5], [20, 2.5]], k) },
    }),
    ped('ped-blocked-bars', and(fitIs('blocked')), {
      minzoom: 16,
      layout: { visibility: fitVis, 'line-cap': 'butt' },
      paint: { 'line-color': p.blocked, 'line-width': zoomInterp([[16, 4.5], [20, 7.5]], k), 'line-dasharray': ['literal', [0.25, 0.75]] },
    }),
    // Fits: the widest, solid strip.
    ped('ped-fits', and(fitIs('fits')), {
      layout: { visibility: fitVis, 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': p.fits, 'line-width': zoomInterp([[14, 2], [16, 3.4], [18, 6.5], [20, 10.5]], k) },
    }),
    // Lit streets: small round lamps placed along the street (lamp.ts draws them from the tokens). A symbol layer,
    // not a dashed line, so a lamp stays round on curves. The gap between lamps grows with zoom, so a fully lit
    // district reads as a few quiet points of light, not a dotted grid.
    {
      id: LAMP_LAYER, type: 'symbol', source: 'pedestrian', 'source-layer': 'ways', minzoom: 15,
      filter: and(['==', ['get', 'lit'], 'yes'], night ? isLine : ['global-state', 'fitLitMatters']),
      layout: {
        visibility: fitVis,
        'symbol-placement': 'line',
        'symbol-spacing': zoomInterp([[15, 64], [17, 80], [19, 100], [20, 124]]),
        'icon-image': lampImageId(p.theme, hc),
        'icon-size': zoomInterp([[15, 0.75], [17, 0.9], [19, 1.1], [20, 1.25]]),
        'icon-rotation-alignment': 'viewport',
        // Always drawn (street names stay on top and are never pushed away); the spacing alone keeps them calm.
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
    },
    // Reported floods (closed for every profile): an achuete-ringed area about the closure's 40 m, plus the sign.
    {
      id: 'flood-report-area', type: 'circle', source: 'reported-floods', minzoom: 12,
      paint: {
        'circle-color': p.blocked, 'circle-opacity': 0.16, 'circle-stroke-color': p.blocked, 'circle-stroke-width': 2,
        'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 12, 1.1, 20, 277], // 40 m at 14.6° N
      },
    },
    // Problems people reported (every kind): a luyang triangle, outlined until someone else confirms it and filled
    // after, with the kind's glyph inside (DESIGN §3). Shape, fill and glyph carry it, never colour alone. Confirmed
    // marks are larger and drawn on top. Street names give way to them, never the other way round.
    {
      id: 'report-plate', type: 'symbol', source: REPORTS_SOURCE, minzoom: 12,
      layout: {
        'icon-image': ['case', ['get', 'confirmed'], 'report-tri', 'report-ring'],
        // Sprite cells draw 24 px at size 1: 18 / 22 px at z16 (DESIGN §3), smaller further out.
        'icon-size': ['interpolate', ['linear'], ['zoom'],
          12, ['case', ['get', 'confirmed'], 14 / 24, 12 / 24],
          16, ['case', ['get', 'confirmed'], 22 / 24, 18 / 24],
          19, ['case', ['get', 'confirmed'], 26 / 24, 22 / 24]],
        'icon-allow-overlap': true,
        'symbol-sort-key': ['case', ['get', 'confirmed'], 1, 0],
      },
      paint: { 'icon-color': p.luyang, 'icon-halo-color': hc ? p.ink : land, 'icon-halo-width': hc ? 1.5 : 1 },
    },
    {
      id: 'report-glyph', type: 'symbol', source: REPORTS_SOURCE, minzoom: 14,
      layout: {
        'icon-image': ['concat', 'hazard-', ['match', ['get', 'hazard'],
          'blocked_sidewalk', 'blocked-sidewalk', 'broken_surface', 'broken-surface', 'no_curb_ramp', 'no-curb-ramp',
          'flooding', 'flooding', 'construction', 'construction', 'light_out', 'light-out', 'blocked-sidewalk']],
        'icon-size': ['interpolate', ['linear'], ['zoom'],
          14, ['case', ['get', 'confirmed'], 8 / 24, 7 / 24],
          16, ['case', ['get', 'confirmed'], 10 / 24, 8 / 24],
          19, ['case', ['get', 'confirmed'], 12 / 24, 10 / 24]],
        // The triangle's centre of mass sits below the cell's centre.
        'icon-offset': ['literal', [0, 5]],
        'icon-allow-overlap': true,
        'symbol-sort-key': ['case', ['get', 'confirmed'], 1, 0],
      },
      paint: {
        // On the filled plate: the darkest ink the theme has; inside the outline: the luyang of the outline.
        'icon-color': ['case', ['get', 'confirmed'], p.theme === 'light' ? p.ink : land, p.luyang],
      },
    },
    ...placeLayers(o, p),
    // ---- labels ----
    {
      id: 'label-water', type: 'symbol', source: 'basemap', 'source-layer': 'water', minzoom: 5,
      filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'name']],
      layout: { 'text-field': NAME_EN, 'text-font': [FONT_ITALIC], 'text-size': zoomInterp([[5, 12], [12, 14]]), 'text-max-width': 8 },
      paint: { 'text-color': label, ...halo },
    },
    {
      id: 'label-road', type: 'symbol', source: 'basemap', 'source-layer': 'roads', minzoom: 14,
      filter: ['all', ['has', 'name'], ['in', ['get', 'kind'], ['literal', ['highway', 'major_road', 'minor_road']]]],
      layout: {
        'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': [FONT_SEMIBOLD],
        'text-size': zoomInterp([[14, 12], [18, 15]]), 'text-max-angle': 30,
        'text-offset': [0, -0.85], 'symbol-spacing': 210,
      },
      paint: { 'text-color': label, ...halo },
    },
    {
      id: 'label-path', type: 'symbol', source: 'basemap', 'source-layer': 'roads', minzoom: 15,
      filter: ['all', ['has', 'name'], ['==', ['get', 'kind'], 'path']],
      layout: {
        // A repeating line label can skip short connecting streets entirely.
        'symbol-placement': 'line-center', 'text-field': ['get', 'name'], 'text-font': [FONT_SEMIBOLD],
        'text-size': zoomInterp([[15, 12], [18, 13], [20, 15]]), 'text-offset': [0, -1],
        'text-max-angle': 35,
      },
      paint: { 'text-color': label, ...halo },
    },
    {
      id: 'label-poi', type: 'symbol', source: 'basemap', 'source-layer': 'pois', minzoom: 17,
      filter: ['in', ['get', 'kind'], ['literal', [
        'train_station', 'station', 'bus_stop', 'bus_station', 'hospital', 'clinic', 'doctors', 'pharmacy', 'marketplace',
        'mall', 'convenience', 'supermarket', 'toilets', 'townhall', 'government', 'school', 'university', 'college', 'place_of_worship',
      ]]],
      layout: { 'text-field': ['get', 'name'], 'text-font': [FONT_SEMIBOLD], 'text-size': 12.5, 'text-max-width': 8 },
      paint: { 'text-color': label, ...halo },
    },
    {
      id: 'label-place', type: 'symbol', maxzoom: 16, source: 'basemap', 'source-layer': 'places',
      filter: ['all', ['in', ['get', 'kind'], ['literal', ['locality', 'neighbourhood', 'macrohood', 'region']]],
        ['<=', ['coalesce', ['get', 'min_zoom'], 0], ['+', ['zoom'], 0.5]]],
      layout: {
        'text-field': NAME_EN, 'text-font': [FONT_SEMIBOLD], 'text-max-width': 8,
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, ['match', ['get', 'kind'], 'region', 13, 14], 12,
          ['match', ['get', 'kind'], 'locality', 20, 15], 16, ['match', ['get', 'kind'], 'locality', 22, 16]],
        'symbol-sort-key': ['coalesce', ['get', 'sort_key'], ['-', 0, ['coalesce', ['get', 'population'], 0]]],
      },
      paint: { 'text-color': label, ...halo },
    },
    {
      id: 'me', type: 'circle', source: 'me',
      paint: { 'circle-color': p.fits, 'circle-radius': 8, 'circle-stroke-color': p.surface, 'circle-stroke-width': 3 },
    },
  ];

  return {
    version: 8,
    name: `LANDAS Papel ${p.theme}${hc ? ' high contrast' : ''}`,
    glyphs: `${o.assetBase}/glyphs/{fontstack}/{range}.pbf`,
    sprite: `${o.assetBase}/sprites/landas`,
    state: Object.fromEntries(Object.entries(DEFAULT_FIT_STATE).map(([key, v]) => [key, { default: v }])),
    sources: {
      basemap: {
        type: 'vector', tiles: [pmtiles(o.archives.basemap)], minzoom: 0, maxzoom: 14,
        bounds: [116.9, 4.5, 126.7, 21.2], attribution: o.credits.osm,
      },
      pedestrian: {
        type: 'vector', tiles: [pmtiles(o.archives.pedestrian)], minzoom: 12, maxzoom: 15,
        bounds: [112.1661, 4.3826, 127.0742, 21.5303], attribution: o.credits.osm,
      },
      flood: {
        type: 'vector', tiles: [pmtiles(o.archives.flood)], minzoom: 13, maxzoom: 14,
        bounds: [118.2992, 5.9101, 125.7456, 16.4443], attribution: o.credits.flood,
      },
      me: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      'places-stops': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      'places-stations': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      'reported-floods': {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: (o.modes?.floods ?? []).map((c) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: c } })),
        },
      },
      [REPORTS_SOURCE]: { type: 'geojson', data: reportFeatures(o.modes?.reports) },
    },
    layers,
  };
}
