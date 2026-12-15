/**
 * Map layers for rest stops, transit stops and LRT/MRT stations (DESIGN.md §6 "Map sprite": rounded-square plate
 * in --surface with the glyph in --ink; stations carry a step-free badge in the state colour, its shape carrying the
 * state too). Sources `places-stops` and `places-stations` start empty in the style; map-layers.ts fills them.
 */
import type { ExpressionSpecification, LayerSpecification } from 'maplibre-gl';
import type { MapPalette } from '../map/palette';

// Sprite cells are 30 px with a 3 px SDF buffer each side, so the drawn shape is 24 px at icon-size 1.
const size = (z0: number, s0: number, z1: number, s1: number): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], z0, s0 / 24, z1, s1 / 24];

const GLYPH: ExpressionSpecification = [
  'match', ['get', 'kind'],
  'bench', 'bench', 'shade', 'shade', 'water', 'water', 'toilets', 'toilet', 'shelter', 'shelter',
  'bus_stop', 'bus', 'jeepney_stop', 'jeepney', 'terminal', 'bus', 'station', 'rail',
  'bench',
];

export function placeLayers(
  o: { layers: { rest?: boolean; transit?: boolean }; highContrast: boolean },
  p: MapPalette,
): LayerSpecification[] {
  const groups = [o.layers.rest ? 'rest' : null, o.layers.transit ? 'transit' : null].filter(Boolean) as string[];
  const stopsVis = groups.length ? 'visible' : 'none';
  const stationVis = o.layers.transit ? 'visible' : 'none';
  const groupFilter: ExpressionSpecification = ['in', ['get', 'group'], ['literal', groups]];
  const plateSize = size(16, 20, 18, 24);
  const stationSize = size(13, 18, 16, 24);
  const plate = {
    'icon-image': 'plate', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
  } as const;
  const platePaint = { 'icon-color': p.surface, 'icon-halo-color': o.highContrast ? p.ink : p.ink3, 'icon-halo-width': 1 };
  return [
    {
      id: 'stops-plate', type: 'symbol', source: 'places-stops', minzoom: 16, filter: groupFilter,
      layout: { ...plate, visibility: stopsVis, 'icon-size': plateSize },
      paint: platePaint,
    },
    {
      id: 'stops-icon', type: 'symbol', source: 'places-stops', minzoom: 16, filter: groupFilter,
      layout: { 'icon-image': GLYPH, 'icon-allow-overlap': true, 'icon-ignore-placement': true, visibility: stopsVis, 'icon-size': size(16, 14, 18, 17) },
      paint: { 'icon-color': p.ink },
    },
    {
      id: 'stations-plate', type: 'symbol', source: 'places-stations', minzoom: 13,
      layout: { ...plate, visibility: stationVis, 'icon-size': stationSize },
      paint: platePaint,
    },
    {
      id: 'stations-icon', type: 'symbol', source: 'places-stations', minzoom: 13,
      layout: { 'icon-image': 'station', 'icon-allow-overlap': true, 'icon-ignore-placement': true, visibility: stationVis, 'icon-size': size(13, 13, 16, 17) },
      paint: { 'icon-color': p.ink },
    },
    {
      id: 'stations-badge', type: 'symbol', source: 'places-stations', minzoom: 14,
      layout: {
        'icon-image': ['match', ['get', 'step'], 'yes', 'badge-ok', 'no', 'badge-problem', 'badge-unknown'],
        'icon-allow-overlap': true, 'icon-ignore-placement': true, visibility: stationVis,
        'icon-size': size(14, 10, 16, 12), 'icon-offset': ['literal', [16, 16]],
      },
      paint: {
        'icon-color': ['match', ['get', 'step'], 'yes', p.fits, 'no', p.blocked, p.unknown],
        'icon-halo-color': p.surface, 'icon-halo-width': 1.5,
      },
    },
  ];
}
