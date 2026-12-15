/**
 * Habi, soft: map style. Built on the app's style (colours from the CSS custom properties in habi.css), then:
 * - the basemap recedes (sand land, sea-glass water and parks, roads as pale strips, rail and POI labels quieter);
 * - the fit network is laid on top like woven strips with a soft contact shadow (the same upper-left light as the
 *   turtle render), so "woven" (fits), "barred" (blocked) and "bare" (not checked yet) read at a glance;
 * - "bare" is a calm hollow strip with a darker edge than before, legible for low vision without looking like a warning;
 * - the flood hatch only shows in rain mode or from Layers; transit badges start at z17.
 */
import type { LayerSpecification, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import { appStyle, type StyleCtx } from '../../lab/LabMap';

export const isDark = () => document.documentElement.dataset.theme === 'dark';

type Line = Extract<LayerSpecification, { type: 'line' }>;

const z = (stops: Array<[number, number]>) => ['interpolate', ['linear'], ['zoom'], ...stops.flat()] as unknown as number;

export function habiStyle(ctx: StyleCtx): StyleSpecification {
  const dark = isDark();
  const s = appStyle(ctx, dark ? 'night' : 'light', { transit: true });
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  const shadow = v('--map-strip-shadow');
  const layers = s.layers as LayerSpecification[];
  const byId = (id: string) => layers.find((l) => l.id === id) as Line | undefined;

  // Basemap recedes.
  const flood = layers.find((l) => l.id === 'flood-hatch');
  if (flood) (flood.layout ??= {}).visibility = 'none';
  const rail = byId('rail');
  if (rail) rail.paint = { ...rail.paint, 'line-opacity': 0.55 };
  for (const id of ['stops-plate', 'stops-icon']) {
    const l = layers.find((x) => x.id === id);
    if (l) l.minzoom = 17;
  }
  const poi = layers.find((l) => l.id === 'label-poi');
  if (poi) poi.minzoom = 17;

  // Fits: the widest strip, laid on the map with a pale selvedge (edge) and a soft contact shadow.
  const fitsAt = layers.findIndex((l) => l.id === 'ped-fits');
  const fits = layers[fitsAt] as Line;
  const W = (k = 1, add = 0) => z([[14, 2.2 * k + add], [15, 3 * k + add], [16, 4 * k + add], [18, 7.5 * k + add], [20, 12 * k + add]]);
  fits.paint = { ...fits.paint, 'line-width': W() };
  const fitsEdge: Line = {
    ...fits, id: 'habi-fits-edge',
    paint: { 'line-color': v('--map-strip-edge'), 'line-width': W(1, 2.5) },
  };
  const fitsShadow: Line = {
    ...fits, id: 'habi-fits-shadow',
    paint: { 'line-color': shadow, 'line-width': W(1, 3), 'line-blur': 2.5, 'line-translate': [1.2, 1.8] },
  };
  layers.splice(fitsAt, 0, fitsShadow, fitsEdge);

  // Bare (not checked yet): a running stitch, a lighter dashed stroke (Conclusions 4), never a hollow double line
  // and never a blur. One layer at every zoom, so it stays calm; drawn at 78% (about 2.9:1 on land, 5:1 on road fill; the dash itself carries the meaning), quieter than the woven strips.
  for (const id of ['ped-unknown-casing', 'ped-unknown-core']) {
    const l = byId(id);
    if (l) (l.layout ??= {}).visibility = 'none';
  }
  const uLine = byId('ped-unknown-line');
  if (uLine) {
    delete uLine.maxzoom;
    uLine.layout = { ...uLine.layout, 'line-cap': 'butt' };
    uLine.paint = { ...uLine.paint, 'line-width': W(0.5), 'line-opacity': 0.78, 'line-dasharray': ['literal', [2, 1.8]] } as Line['paint'];
  }

  // Roads: soft pale bands with no outline, so the walking strips are the only lines with edges.
  for (const id of ['road-minor-casing', 'road-major-casing']) {
    const l = byId(id);
    if (l) (l.layout ??= {}).visibility = 'none';
  }

  // Barred (blocked): keep the kerb-paint stripe, a little sturdier.
  const bars = byId('ped-blocked-bars');
  if (bars) bars.paint = { ...bars.paint, 'line-width': z([[16, 6], [20, 10]]) };

  // Labels: road names a touch quieter so the strips come first.
  const road = layers.find((l) => l.id === 'label-road');
  if (road && road.type === 'symbol') road.paint = { ...road.paint, 'text-opacity': 0.85 };
  return s;
}

/** A hand-placed route (lon, lat) along real streets near Ayala, drawn in onReady. */
export type Route = { id: string; coords: Array<[number, number]>; selected?: boolean; bare?: boolean };

export function drawRoutes(map: MapLibreMap, routes: Route[]) {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  const rank = (r: Route) => (r.bare ? 2 : r.selected ? 1 : 0);
  const order = [...routes].sort((a, b) => rank(a) - rank(b));
  for (const r of order) {
    map.addSource(`route-${r.id}`, { type: 'geojson', lineMetrics: true, data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: r.coords } } });
    if (r.bare) {
      // A stretch of the chosen route nobody has checked: the route goes hollow there (DESIGN §10).
      map.addLayer({ id: `route-${r.id}`, type: 'line', source: `route-${r.id}`, layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: { 'line-color': v('--map-land'), 'line-width': z([[14, 2], [17, 4]]) } });
      continue;
    }
    if (r.selected) {
      map.addLayer({ id: `route-${r.id}-shadow`, type: 'line', source: `route-${r.id}`, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': v('--map-strip-shadow'), 'line-width': z([[14, 9], [17, 17]]), 'line-blur': 4, 'line-translate': [1.5, 2.5] } });
      map.addLayer({ id: `route-${r.id}-casing`, type: 'line', source: `route-${r.id}`, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': v('--route-casing'), 'line-width': z([[14, 8], [17, 15]]) } });
      map.addLayer({ id: `route-${r.id}`, type: 'line', source: `route-${r.id}`, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': v('--route'), 'line-width': z([[14, 4.5], [17, 9]]) } });
    } else {
      map.addLayer({ id: `route-${r.id}-casing`, type: 'line', source: `route-${r.id}`, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': v('--route-casing'), 'line-width': z([[14, 6], [17, 11]]) } });
      map.addLayer({ id: `route-${r.id}`, type: 'line', source: `route-${r.id}`, layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': v('--route-alt'), 'line-width': z([[14, 3.5], [17, 6.5]]) } });
    }
  }
}
