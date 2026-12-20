/**
 * Map layers for rest stops, transit stops and LRT/MRT stations. Each kind has its own plate (DIRECTION §0.1): transit
 * stops a circle in indigo, rest stops a rounded square in jade, stations the larger neutral plate with a step-free
 * badge in the state colour, its shape carrying the state too. The plate and glyph are one image (src/map/pins.ts), so
 * a stop is placed, or dropped in a crowd, as a whole. Sources `places-stops` and `places-stations` start empty in the
 * style; map-layers.ts fills them.
 */
import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import type { MapPalette } from '../map/palette';

// Sprite cells are 30 px with a 3 px SDF buffer each side, so the drawn shape is 24 px at icon-size 1; pins are 24 px too.
const size = (z0: number, s0: number, z1: number, s1: number): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], z0, s0 / 24, z1, s1 / 24];

const GLYPH: ExpressionSpecification = [
  'match', ['get', 'kind'],
  'bench', 'bench', 'shade', 'shade', 'water', 'water', 'toilets', 'toilet', 'shelter', 'shelter',
  'bus_stop', 'bus', 'jeepney_stop', 'jeepney', 'terminal', 'bus', 'station', 'rail',
  'bench',
];

export function placeLayers(
  o: { layers: { rest?: boolean; transit?: boolean; stations?: boolean }; highContrast: boolean },
  p: MapPalette,
): LayerSpecification[] {
  const groups = [o.layers.rest ? 'rest' : null, o.layers.transit ? 'transit' : null].filter(Boolean) as string[];
  const stopsVis = groups.length ? 'visible' : 'none';
  const stationVis = (o.layers.stations ?? o.layers.transit) ? 'visible' : 'none';
  const groupFilter: ExpressionSpecification = ['in', ['get', 'group'], ['literal', groups]];
  const theme = `${p.theme}${o.highContrast ? '-hc' : ''}`;
  // Plates tell the kind apart by colour and shape (DIRECTION §0.1), drawn at run time from the tokens (src/map/pins.ts):
  // transit stops a circle in indigo, rest stops a rounded square in jade, stations the larger neutral plate.
  const pin = (kind: string, glyph: ExpressionSpecification | string): ExpressionSpecification =>
    ['concat', 'pin-', kind, '-', glyph, '-', theme] as ExpressionSpecification;
  return [
    // Stops claim their space: labels give way, and crowded stops thin out instead of stacking. Transit stops win over
    // rest stops. Toilets and shelters show from z16; benches, shade and water from z17, so a park is not a carpet.
    {
      id: 'stops-icon', type: 'symbol', source: 'places-stops', minzoom: 16,
      filter: ['all', groupFilter, ['any', ['>=', ['zoom'], 17], ['!', ['in', ['get', 'kind'], ['literal', ['bench', 'shade', 'water']]]]]],
      layout: {
        visibility: stopsVis,
        'icon-image': pin(['match', ['get', 'group'], 'rest', 'rest', 'transit'] as unknown as string, GLYPH),
        'icon-size': size(16, 20, 18, 26),
        'icon-allow-overlap': false, 'icon-ignore-placement': false, 'icon-padding': 1,
        'symbol-sort-key': ['match', ['get', 'group'], 'transit', 1, 2],
      },
    },
    // Stations always show (few, and the step-free badge matters); they still push labels away.
    {
      id: 'stations-icon', type: 'symbol', source: 'places-stations', minzoom: 13,
      layout: {
        visibility: stationVis, 'icon-image': pin('station', 'station'), 'icon-size': size(13, 22, 16, 30),
        'icon-allow-overlap': true, 'icon-ignore-placement': false, 'symbol-sort-key': 0,
      },
    },
    {
      id: 'stations-badge', type: 'symbol', source: 'places-stations', minzoom: 14,
      layout: {
        'icon-image': ['match', ['get', 'step'], 'yes', 'badge-ok', 'no', 'badge-problem', 'badge-unknown'],
        // Rides on its station, which always shows, so it never claims space of its own.
        'icon-allow-overlap': true, 'icon-ignore-placement': true, visibility: stationVis,
        'icon-size': size(14, 10, 16, 12), 'icon-offset': ['literal', [17, 17]],
      },
      paint: {
        'icon-color': ['match', ['get', 'step'], 'yes', p.fits, 'no', p.blocked, p.unknown],
        'icon-halo-color': p.surface, 'icon-halo-width': 1.5,
      },
    },
  ];
}
