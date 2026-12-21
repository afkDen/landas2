/**
 * The base map style, round 2 "Street level" (DESIGN.md R2 item 6, docs/design/round2/DIRECTION.md §6): a calm
 * picture of the street. Land, water, parks, buildings and roads at their real width (white on land at district zoom,
 * asphalt by street zoom), labels on top. The pedestrian layers (street detail and the fit exceptions) come from
 * street.ts and go in below the first label, so labels always read above lines. Built from the live design tokens
 * (palette.ts); theme, contrast and time-of-day changes go through `map.setStyle(style)`, which MapLibre diffs into
 * paint-property changes, so no tiles or style are downloaded again. The root `light` follows the sun (sky.ts).
 *
 * Data: the basemap archive (z0–14), the pedestrian archive (z14–16, layers ways/areas/points/street/road_areas; street
 * detail only in the z16 tiles, docs/DATA.md) and the flood archive
 * (z13–14), all through the pmtiles:// protocol, at the URLs archives.ts resolves. Glyphs and sprite are self-hosted under /glyphs and
 * /sprites, so the map makes no third-party requests.
 */
import type {
  ExpressionSpecification, FilterSpecification, LayerSpecification, StyleSpecification,
} from 'maplibre-gl';
import type { MapArchives } from './archives';
import { DEFAULT_FIT_STATE } from './fit';
import type { MapPalette } from './palette';
import { placeLayers } from '../places/map-style';
import { mapLight, type SunPosition } from '../modes/sun';
import { CROSSINGS_SOURCE, LAMP_LAYER as LAMP_ID, ONEWAY_LAYER, STREET_LAMP_LAYER, carriagewayLayers, streetLayers } from './street';
import { metres, zoomInterp } from './expr';

export interface StyleOptions {
  palette: MapPalette;
  highContrast: boolean;
  /** Absolute URLs of the three map archives (archives.ts). */
  archives: Pick<MapArchives, 'basemap' | 'pedestrian' | 'flood'>;
  /** Absolute origin for /glyphs and /sprites. */
  assetBase: string;
  /** rest / transit: the rest-stop and stops-and-stations layers (src/places/map-layers.ts fills their sources). */
  /** rest: rest stops; transit: bus and jeepney stops; stations: train stations (on unless set false). */
  layers: { fit: boolean; flood: boolean; rest?: boolean; transit?: boolean; stations?: boolean };
  credits: { osm: string; flood: string };
  /**
   * Night, rain and flood modes (src/modes). Rain shows the flood-susceptibility hatch (modelled) more strongly and
   * turns it on; reported floods are drawn as closed areas with the flooding sign.
   */
  modes?: MapModes;
  /** The sun at the map's place: the map's light comes from it (DIRECTION §6.6). */
  sun?: SunPosition;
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

/** Layers a "street details here?" check reads (MapView): the pedestrian hit layer plus the exception lines. */
export { CROSSING_LAYERS, CROSSINGS_SOURCE, FIT_LAYERS, HIT_LAYER, LAMP_LAYER, POINT_LAYER } from './street';
export const ROAD_LAYERS = ['road-path', 'road-edge', 'road'];
export const FLOOD_LAYER = 'flood-hatch';

/** Pedestrian lines appear from this zoom (the street-detail check and the twin's zoom tiers use it). */
export const STREET_ZOOM = 14;

type Interp = ExpressionSpecification;

/** Road edge extra (px) by zoom: thin at district zoom, a clear edge at street zoom. */
const edgeAdd = (z: number) => (z <= 14 ? 0.5 : z >= 17 ? 1.6 : 0.5 + ((z - 14) / 3) * 1.1);

/** Carriageway width by road class (metres). From street zoom the mapped widths draw over it (street.ts). */
const ROAD_M: ExpressionSpecification = ['match', ['coalesce', ['get', 'kind_detail'], ''],
  ['motorway', 'trunk'], 22, 'primary', 16, 'secondary', 13, 'tertiary', 10.5,
  ['residential', 'unclassified', 'living_street'], 7, 'service', 4.5, 7];
/** From z17 the class-width road thins to a bed under the mapped one, so it never shows past a narrower street's edge. */
const BED = (z: number) => (z >= 17 ? 0.6 : 1);

/**
 * Seas and places far from the Philippines carry names in other scripts (the South China Sea is labelled in Chinese);
 * the English name comes first there. Streets and shops keep their local name, as the walker sees it on the sign.
 */
const NAME_EN: ExpressionSpecification = ['coalesce', ['get', 'name:en'], ['get', 'name']];
const DIGITS: ExpressionSpecification = ['literal', ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']];
/** Map data also calls a sitio, a bend or an underpass a "locality": only towns and cities get the big letters. */
const TOWN = (big: number, small: number): ExpressionSpecification =>
  ['match', ['coalesce', ['get', 'kind_detail'], ''], ['city', 'town'], big, small];
/** Numbered barangays ("Barangay 659") and bare numbers read as codes to a visitor: not labelled at district zoom. */
const NUMBERED: ExpressionSpecification = ['any',
  ['in', ['slice', ['to-string', ['get', 'name']], 0, 1], DIGITS],
  ['all', ['==', ['slice', ['to-string', ['get', 'name']], 0, 9], 'Barangay '], ['in', ['slice', ['to-string', ['get', 'name']], 9, 10], DIGITS]],
];

function pmtiles(archiveUrl: string): string {
  return `pmtiles://${archiveUrl}/{z}/{x}/{y}`;
}

type Layout = Record<string, unknown> | undefined;
const layoutOf = (l: LayerSpecification): Layout => (l as { layout?: Record<string, unknown> }).layout;
const isIconLayer = (l: LayerSpecification) => l.type === 'symbol' && layoutOf(l)?.['icon-image'] !== undefined && layoutOf(l)?.['text-field'] === undefined;
const isTextLayer = (l: LayerSpecification) => l.type === 'symbol' && layoutOf(l)?.['text-field'] !== undefined && layoutOf(l)?.['icon-image'] === undefined;
/** Among icons, the higher layer wins a collision: reported problems, then stations, transit and rest stops, then street detail. */
const iconRank = (id: string) => (id.startsWith('report-') ? 4 : id.startsWith('stations-') ? 3 : id.startsWith('stops-') ? 2 : 1);
/**
 * Scenery drawn with icons that must never hide a label: lamp dots and one-way arrows draw under every label and are
 * placed after them, so a lamp that would touch a name is the one left out (street.ts).
 */
const SCENERY_BELOW = new Set([LAMP_ID, STREET_LAMP_LAYER, ONEWAY_LAYER]);
/** The walker's own marks (location now; route and selection layers join above them at run time). */
const OWN_MARKS = new Set(['me-halo', 'me']);

/**
 * Map icons always sit on top (owner, 2026-12-21). MapLibre places symbols from the top layer down, so every icon layer
 * goes above every text-only label layer and is placed first; icons keep `icon-ignore-placement: false`, so a label that
 * would cover one hides or moves instead, and labels never overlap one another or an icon. Layers that carry an icon and
 * their own text let the text step aside (`text-optional`, variable anchors). The walker's own marks stay above all.
 */
export function iconsOnTop(layers: LayerSpecification[]): LayerSpecification[] {
  const own = layers.filter((l) => OWN_MARKS.has(l.id));
  const rest = layers.filter((l) => !OWN_MARKS.has(l.id));
  const below = rest.filter((l) => SCENERY_BELOW.has(l.id));
  const icons = rest.filter((l) => isIconLayer(l) && !SCENERY_BELOW.has(l.id))
    .map((l, i) => ({ l, i }))
    .sort((a, b) => iconRank(a.l.id) - iconRank(b.l.id) || a.i - b.i)
    .map(({ l }) => ({ ...l, layout: { ...layoutOf(l), 'icon-ignore-placement': false } }) as LayerSpecification);
  const labels = rest.filter(isTextLayer).map((l) => ({ ...l, layout: { ...layoutOf(l), 'text-allow-overlap': false } }) as LayerSpecification);
  const both = rest.filter((l) => l.type === 'symbol' && !isIconLayer(l) && !isTextLayer(l)).map((l) => ({
    ...l,
    layout: {
      'text-variable-anchor': ['right', 'left', 'top', 'bottom'], 'text-radial-offset': 1.1, 'text-justify': 'auto',
      ...layoutOf(l), 'text-optional': true, 'icon-ignore-placement': false, 'text-allow-overlap': false, 'symbol-z-order': 'source',
    },
  }) as LayerSpecification);
  const base = rest.filter((l) => l.type !== 'symbol');
  return [...base, ...below, ...labels, ...both, ...icons, ...own];
}

export function buildStyle(o: StyleOptions): StyleSpecification {
  const p = o.palette;
  const hc = o.highContrast;
  const night = p.theme === 'night';
  // High contrast: the basemap drops to two greys, state lines gain an ink casing and 1.5× width (DESIGN §10).
  const land = hc ? p.surface : p.land;
  const water = hc ? p.sunk : p.water;
  const park = hc ? p.surface : p.park;
  const bldg = hc ? p.sunk : p.bldg;
  const road = hc ? p.sunk : p.road;
  const label = hc ? p.ink : p.ink2;
  const roadEdge = hc ? p.ink2 : p.roadEdge ?? p.casing;
  const asphalt = hc ? p.sunk : p.asphalt ?? p.road;
  const asphaltEdge = hc ? p.ink2 : p.asphaltEdge ?? p.casing;
  const street = { palette: p, highContrast: hc, fitVisible: o.layers.fit };
  const bed = o.layers.fit ? BED : undefined;
  const halo = { 'text-halo-color': land, 'text-halo-width': 1.5 } as const;
  // Roads are white on land at district zoom and turn asphalt by street zoom, so white sidewalks and zebras read.
  const roadFill: Interp = ['interpolate', ['linear'], ['zoom'], 15.5, road, 17, asphalt];
  const roadLine: Interp = ['interpolate', ['linear'], ['zoom'], 15.5, roadEdge, 17, asphaltEdge];
  const isRoad: ExpressionSpecification = ['in', ['get', 'kind'], ['literal', ['highway', 'major_road', 'minor_road']]];
  const roadLayer = (id: string, filter: FilterSpecification, paint: Record<string, unknown>, minzoom: number): LayerSpecification =>
    ({ id, type: 'line', source: 'basemap', 'source-layer': 'roads', minzoom, filter, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint }) as LayerSpecification;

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
    // Street trees (z16 `street` layer): a pale canopy with a soft edge, about 8 m across, under everything that is built or named. Shade
    // to feel, not marks to count.
    {
      id: 'street-tree', type: 'circle', source: 'pedestrian', 'source-layer': 'street', minzoom: 17,
      filter: ['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'kind'], 'tree']],
      layout: { visibility: hc ? 'none' : 'visible' },
      paint: {
        'circle-color': p.jade ?? park, 'circle-opacity': p.theme === 'light' ? 0.09 : 0.05, 'circle-blur': 0.7,
        'circle-radius': metres(5, 0), 'circle-pitch-alignment': 'map',
      },
    },
    // Buildings: flat, quiet footprints from 14; from 16 a fine edge so blocks read at street zoom.
    { id: 'buildings', type: 'fill', source: 'basemap', 'source-layer': 'buildings', minzoom: 14, paint: { 'fill-color': bldg } },
    {
      id: 'building-outline', type: 'line', source: 'basemap', 'source-layer': 'buildings', minzoom: 16,
      paint: { 'line-color': hc ? p.ink2 : p.bldgEdge ?? p.casing, 'line-width': zoomInterp([[16, 0.5], [18, 1], [20, 1.5]]) },
    },
    // Street zoom (z16 data, docs/DATA.md): mapped road and walkway surfaces fade in as the roads turn
    // asphalt. They set the scene; the walk lines carry meaning.
    {
      id: 'road-area', type: 'fill', source: 'pedestrian', 'source-layer': 'road_areas', minzoom: 16,
      paint: {
        'fill-color': ['match', ['get', 'kind'], ['footway', 'pedestrian', 'traffic_island', 'path'], hc ? p.surface : p.walk ?? road, asphalt],
        'fill-opacity': zoomInterp([[16, 0], [17, 1]]),
      },
    },
    // What stands on the street that a walker uses, close up only: doors (with steps, step-free or not known), crossing
    // buttons and beeping signals. Small and in the map's own grey: indigo is kept for "for you". A chosen place or
    // station marks its own doors at every zoom (places/door-layers.ts).
    {
      id: 'street-detail', type: 'symbol', source: 'pedestrian', 'source-layer': 'street', minzoom: 18,
      filter: ['all', ['==', ['geometry-type'], 'Point'], ['any',
        ['==', ['get', 'kind'], 'entrance'],
        ['all', ['==', ['get', 'kind'], 'traffic_signals'], ['any', ['==', ['get', 'button'], 'yes'], ['==', ['get', 'audible'], 'yes']]],
      ]] as FilterSpecification,
      layout: {
        'icon-image': ['concat', 'pin-street-', ['match', ['get', 'kind'],
          'traffic_signals', ['case', ['==', ['get', 'audible'], 'yes'], 'beeps', 'button-to-cross'],
          ['case',
            ['any', ['==', ['get', 'wheelchair'], 'yes'], ['==', ['get', 'entrance'], 'step_free']], 'entrance-step-free',
            ['==', ['get', 'entrance'], 'staircase'], 'entrance-steps',
            'entrance']], `-${p.theme}${hc ? '-hc' : ''}`],
        'icon-size': zoomInterp([[18, 16 / 24], [20, 22 / 24]]),
        'icon-allow-overlap': false,
        'symbol-sort-key': ['match', ['get', 'kind'], 'entrance', 0, 1],
      },
    },
    // Paths in the base map: a fine line at district zoom; from 15 the pedestrian layer draws them as walks.
    roadLayer('road-path', ['==', ['get', 'kind'], 'path'], { 'line-color': hc ? p.ink2 : p.walkEdge ?? p.casing, 'line-width': zoomInterp([[14, 0.6], [16, 1], [18, 1.5]]) }, 14),
    // Roads at their real width by class; minor roads have no edge below 13 (one street, one line).
    roadLayer('road-edge', ['all', isRoad, ['!=', ['get', 'kind_detail'], 'service']] as FilterSpecification,
      { 'line-color': roadLine, 'line-width': metres(ROAD_M, hc ? 1.5 : 1, edgeAdd, true, bed) }, 12),
    roadLayer('road', isRoad as FilterSpecification, { 'line-color': roadFill, 'line-width': metres(ROAD_M, hc ? 1.5 : 1, undefined, true, bed) }, 6),
    ...carriagewayLayers(street),
    {
      id: 'rail', type: 'line', source: 'basemap', 'source-layer': 'roads', minzoom: 11,
      filter: ['==', ['get', 'kind'], 'rail'],
      // The tracks run high over the street: a landmark from afar, a trace once the sidewalks and crossings show.
      paint: {
        'line-color': p.ink3, 'line-width': zoomInterp([[11, 0.8], [16, 2]]), 'line-dasharray': ['literal', [3, 2]],
        'line-opacity': zoomInterp([[16, 1], [17, hc ? 1 : 0.4]]),
      },
    },
    // ---- pedestrian layers: street detail and fit exceptions (street.ts) ----
    ...streetLayers(street),
    // Reported floods (closed for every profile): an achuete-ringed area about the closure's 40 m, plus the sign.
    {
      id: 'flood-report-area', type: 'circle', source: 'reported-floods', minzoom: 12,
      paint: {
        'circle-color': p.blocked, 'circle-opacity': 0.16, 'circle-stroke-color': p.blocked, 'circle-stroke-width': 2,
        'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 12, 1.1, 20, 277], // 40 m at 14.6° N
      },
    },
    // Problems people reported (every kind): a luyang triangle, outlined until someone else confirms it and filled
    // after, with the kind's glyph inside (DESIGN §3). Shape, fill and glyph carry it, never colour alone.
    {
      id: 'report-plate', type: 'symbol', source: REPORTS_SOURCE, minzoom: 12,
      layout: {
        'icon-image': ['case', ['get', 'confirmed'], 'report-tri', 'report-ring'],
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
          14, ['case', ['get', 'confirmed'], 10 / 24, 9 / 24],
          16, ['case', ['get', 'confirmed'], 12 / 24, 10 / 24],
          19, ['case', ['get', 'confirmed'], 14 / 24, 12 / 24]],
        'icon-offset': ['literal', [0, 5]],
        'icon-allow-overlap': true,
        'symbol-sort-key': ['case', ['get', 'confirmed'], 1, 0],
      },
      paint: { 'icon-color': ['case', ['get', 'confirmed'], p.theme === 'light' ? p.ink : land, p.luyang] },
    },
    // Stations and stops: hidden below z15, where their badges covered the streets (AUDIT, before/27 and 29).
    ...placeLayers(o, p).map((l) => ({ ...l, minzoom: Math.max(l.minzoom ?? 0, 15) }) as LayerSpecification),
    // ---- labels ----
    {
      id: 'label-water', type: 'symbol', source: 'basemap', 'source-layer': 'water', minzoom: 5,
      filter: ['all', ['==', ['geometry-type'], 'Point'], ['has', 'name']],
      layout: { 'text-field': NAME_EN, 'text-font': [FONT_ITALIC], 'text-size': zoomInterp([[5, 12], [12, 14]]), 'text-max-width': 8 },
      paint: { 'text-color': label, ...halo },
    },
    {
      id: 'label-road', type: 'symbol', source: 'basemap', 'source-layer': 'roads', minzoom: 14,
      filter: ['all', ['has', 'name'], isRoad],
      layout: {
        // Road names follow the carriageway, on the road itself once it is wide enough to hold them.
        'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': [FONT_SEMIBOLD],
        'text-size': zoomInterp([[14, 12], [18, 15]]), 'text-max-angle': 30,
        // Close enough together that a name a station or signal pushes away comes back a few steps along.
        'symbol-spacing': 190,
      },
      paint: { 'text-color': label, ...halo },
    },
    {
      id: 'label-path', type: 'symbol', source: 'basemap', 'source-layer': 'roads', minzoom: 16,
      filter: ['all', ['has', 'name'], ['==', ['get', 'kind'], 'path']],
      layout: {
        'symbol-placement': 'line-center', 'text-field': ['get', 'name'], 'text-font': [FONT_SEMIBOLD],
        'text-size': zoomInterp([[16, 12], [18, 13], [20, 15]]), 'text-offset': [0, -1], 'text-max-angle': 35,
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
        ['<=', ['coalesce', ['get', 'min_zoom'], 0], ['+', ['zoom'], 0.5]], ['!', NUMBERED]],
      layout: {
        'text-field': NAME_EN, 'text-font': [FONT_SEMIBOLD], 'text-max-width': 8,
        'text-size': ['interpolate', ['linear'], ['zoom'], 5, ['match', ['get', 'kind'], 'region', 13, 14], 12,
          TOWN(20, 15), 16, TOWN(22, 16)],
        'symbol-sort-key': ['coalesce', ['get', 'sort_key'], ['-', 0, ['coalesce', ['get', 'population'], 0]]],
      },
      paint: { 'text-color': label, ...halo },
    },
    { id: 'me-halo', type: 'circle', source: 'me', paint: { 'circle-color': p.fits, 'circle-opacity': 0.18, 'circle-radius': 20 } },
    {
      id: 'me', type: 'circle', source: 'me',
      paint: { 'circle-color': p.fits, 'circle-radius': 8, 'circle-stroke-color': p.surface, 'circle-stroke-width': 3 },
    },
  ];

  return {
    version: 8,
    layers: iconsOnTop(layers),
    name: `LANDAS street level ${p.theme}${hc ? ' high contrast' : ''}`,
    ...(o.sun && { light: mapLight(o.sun) }),
    glyphs: `${o.assetBase}/glyphs/{fontstack}/{range}.pbf`,
    sprite: `${o.assetBase}/sprites/landas`,
    state: Object.fromEntries(Object.entries(DEFAULT_FIT_STATE).map(([key, v]) => [key, { default: v }])),
    sources: {
      basemap: {
        type: 'vector', tiles: [pmtiles(o.archives.basemap)], minzoom: 0, maxzoom: 14,
        bounds: [116.9, 4.5, 126.7, 21.2], attribution: o.credits.osm,
      },
      pedestrian: {
        type: 'vector', tiles: [pmtiles(o.archives.pedestrian)], minzoom: 14, maxzoom: 16,
        bounds: [112.1661, 4.3826, 127.0742, 21.5303], attribution: o.credits.osm,
      },
      flood: {
        type: 'vector', tiles: [pmtiles(o.archives.flood)], minzoom: 13, maxzoom: 14,
        bounds: [118.2992, 5.9101, 125.7456, 16.4443], attribution: o.credits.flood,
      },
      me: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
      [CROSSINGS_SOURCE]: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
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
  };
}
