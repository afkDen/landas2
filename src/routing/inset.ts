import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Map as LibreMap,
  LngLatBounds,
  addProtocol,
  setWorkerUrl,
  type GeoJSONSource,
  type LayerSpecification,
  type StyleSpecification,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { PMTiles, Protocol } from 'pmtiles';
import { m } from '../i18n';
import { type MapArchives, archiveProtocol } from '../map/archives';
import { assetBaseUrl } from '../map/data-url';
import { prefersReducedMotion } from '../map/motion';
import { normaliseColor, readPalette, type MapTheme } from '../map/palette';
import { buildStyle } from '../map/style';
import type { LngLat, Route } from './types';

let protocolReady = false;
function ensureProtocol() {
  if (protocolReady) return;
  setWorkerUrl(workerUrl);
  addProtocol('pmtiles', archiveProtocol({ Protocol, PMTiles }).tile);
  protocolReady = true;
}

const MANILA_CENTER: LngLat = { lon: 120.9842, lat: 14.5995 };

export interface RouteMapOptions {
  container: HTMLDivElement;
  archives: MapArchives;
  theme: MapTheme;
  highContrast: boolean;
  routes: Route[];
  selectedIndex?: number;
  idleCenter?: LngLat;
  idlePoint?: LngLat | null;
  focusAt?: LngLat | null;
  interactive?: boolean;
  onInspect?: (at: LngLat) => void;
  onSelectRoute?: (index: number) => void;
}

export interface RouteMapUpdate {
  routes: Route[];
  selectedIndex: number;
  idleCenter?: LngLat;
  idlePoint?: LngLat | null;
}

export interface RouteMapHandle {
  dispose: () => void;
  setFocus: (at: LngLat | null) => void;
  update: (next: RouteMapUpdate) => void;
  setTheme: (theme: MapTheme, highContrast: boolean) => void;
}

type FeatureCollection = Parameters<GeoJSONSource['setData']>[0];

function emptyCollection(): FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function altRoutesData(routes: Route[], selectedIndex: number): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: routes
      .map((r, i) => ({ r, i }))
      .filter(({ r, i }) => i !== selectedIndex && r.geometry.length >= 2)
      .map(({ r, i }) => ({
        type: 'Feature' as const,
        properties: { index: i },
        geometry: { type: 'LineString' as const, coordinates: r.geometry },
      })),
  };
}

function selectedRouteData(routes: Route[], selectedIndex: number): FeatureCollection {
  const active = routes[selectedIndex];
  if (!active || active.geometry.length < 2) return emptyCollection();
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: active.geometry },
      },
    ],
  };
}

function endpointsData(routes: Route[], selectedIndex: number): FeatureCollection {
  const active = routes[selectedIndex];
  if (!active || active.geometry.length < 2) return emptyCollection();
  return {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { kind: 'from' }, geometry: { type: 'Point', coordinates: active.geometry[0]! } },
      { type: 'Feature', properties: { kind: 'to' }, geometry: { type: 'Point', coordinates: active.geometry.at(-1)! } },
    ],
  };
}

function idlePointData(routes: Route[], idlePoint: LngLat | null | undefined): FeatureCollection {
  if (routes.length > 0 || !idlePoint) return emptyCollection();
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [idlePoint.lon, idlePoint.lat] } }],
  };
}

function focusData(focusAt: LngLat | null): FeatureCollection {
  if (!focusAt) return emptyCollection();
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [focusAt.lon, focusAt.lat] } }],
  };
}

function computeBounds(routes: Route[]): LngLatBounds | null {
  const b = new LngLatBounds();
  let count = 0;
  for (const r of routes) {
    for (const pt of r.geometry) {
      b.extend(pt);
      count++;
    }
  }
  return count >= 2 ? b : null;
}

function routesSignature(routes: Route[]): string {
  return routes
    .map((r) => `${r.kind}:${r.distanceM}:${r.geometry.length}:${r.geometry[0]?.join(',') ?? ''}:${r.geometry.at(-1)?.join(',') ?? ''}`)
    .join('|');
}

function buildRouteStyle(
  container: HTMLDivElement,
  archives: MapArchives,
  theme: MapTheme,
  highContrast: boolean,
  routes: Route[],
  selectedIndex: number,
  idlePoint: LngLat | null | undefined,
  focusAt: LngLat | null,
): StyleSpecification {
  const palette = readPalette(theme);
  const style = buildStyle({
    palette,
    highContrast,
    archives,
    assetBase: assetBaseUrl(),
    layers: { fit: false, flood: false },
    credits: { osm: m.app_credit_osm(), flood: m.app_credit_flood() },
  });

  // Keep only background and basemap layers from the base atlas style.
  const baseLayers = style.layers.filter(
    (layer) => layer.type === 'background' || ('source' in layer && layer.source === 'basemap'),
  );
  const nonSymbolBase = baseLayers.filter((layer) => layer.type !== 'symbol');
  const labels = baseLayers.filter((layer) => layer.type === 'symbol');
  for (const label of labels) {
    if (label.id === 'label-path') {
      label.layout = { ...label.layout, 'text-size': 12, 'text-offset': [0, -1.4] };
    }
  }

  const css = getComputedStyle(container);
  const routeColor = normaliseColor(css.getPropertyValue('--route')) || palette.fits;
  const routeEdge = normaliseColor(css.getPropertyValue('--route-edge')) || palette.ink;
  const routeCasing = normaliseColor(css.getPropertyValue('--route-casing')) || palette.surface;
  const routeAlt = normaliseColor(css.getPropertyValue('--route-alt')) || palette.ink2;
  const routeGlow = normaliseColor(css.getPropertyValue('--route-glow'));
  const focusColor = normaliseColor(css.getPropertyValue('--focus')) || palette.ink;
  const focusHalo = normaliseColor(css.getPropertyValue('--focus-halo')) || palette.surface;
  const tayum = normaliseColor(css.getPropertyValue('--tayum')) || palette.fits;

  const routeLayers: LayerSpecification[] = [
    {
      id: 'route-alt-casing',
      type: 'line',
      source: 'routes-alt',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': routeCasing, 'line-width': highContrast ? 7 : 6, 'line-opacity': 0.72 },
    },
    {
      id: 'route-alt',
      type: 'line',
      source: 'routes-alt',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': routeAlt,
        'line-width': highContrast ? 4.5 : 3.5,
        'line-opacity': 0.85,
        'line-dasharray': ['literal', [2, 1.5]],
      },
    },
  ];

  if (palette.theme !== 'light' && routeGlow && routeGlow !== 'transparent') {
    routeLayers.push({
      id: 'route-selected-glow',
      type: 'line',
      source: 'route-selected',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': routeGlow, 'line-width': 14, 'line-blur': 6, 'line-opacity': 0.35 },
    });
  }

  routeLayers.push(
    {
      id: 'route-selected-casing',
      type: 'line',
      source: 'route-selected',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': routeCasing, 'line-width': highContrast ? 11 : 9 },
    },
    {
      id: 'route-selected-edge',
      type: 'line',
      source: 'route-selected',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': routeEdge, 'line-width': highContrast ? 7.5 : 6 },
    },
    {
      id: 'route-selected',
      type: 'line',
      source: 'route-selected',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': routeColor, 'line-width': highContrast ? 5 : 4 },
    },
  );

  const markerLayers: LayerSpecification[] = [
    {
      id: 'idle-pin',
      type: 'circle',
      source: 'idle-point',
      paint: {
        'circle-color': tayum,
        'circle-radius': 8,
        'circle-stroke-color': palette.surface,
        'circle-stroke-width': 3,
      },
    },
    {
      id: 'route-from',
      type: 'circle',
      source: 'route-endpoints',
      filter: ['==', ['get', 'kind'], 'from'],
      paint: {
        'circle-color': routeCasing,
        'circle-radius': 7.5,
        'circle-stroke-color': routeColor,
        'circle-stroke-width': 3,
      },
    },
    {
      id: 'route-to',
      type: 'circle',
      source: 'route-endpoints',
      filter: ['==', ['get', 'kind'], 'to'],
      paint: {
        'circle-color': routeColor,
        'circle-radius': 8,
        'circle-stroke-color': routeCasing,
        'circle-stroke-width': 3,
      },
    },
    {
      id: 'focus-halo',
      type: 'circle',
      source: 'focus',
      paint: {
        'circle-color': focusHalo,
        'circle-radius': 13,
        'circle-opacity': 0.92,
      },
    },
    {
      id: 'focus-ring',
      type: 'circle',
      source: 'focus',
      paint: {
        'circle-color': tayum,
        'circle-radius': 7.5,
        'circle-stroke-color': focusColor,
        'circle-stroke-width': 3,
      },
    },
  ];

  style.sources = {
    basemap: style.sources.basemap!,
    'routes-alt': { type: 'geojson', data: altRoutesData(routes, selectedIndex) },
    'route-selected': { type: 'geojson', data: selectedRouteData(routes, selectedIndex) },
    'route-endpoints': { type: 'geojson', data: endpointsData(routes, selectedIndex) },
    'idle-point': { type: 'geojson', data: idlePointData(routes, idlePoint) },
    focus: { type: 'geojson', data: focusData(focusAt) },
  };
  style.layers = [...nonSymbolBase, ...routeLayers, ...labels, ...markerLayers];
  return style;
}

function fitPadding(container: HTMLDivElement): number {
  const minDim = Math.min(container.clientWidth || 320, container.clientHeight || 320);
  return Math.max(24, Math.min(52, Math.floor(minDim * 0.16)));
}

export function createRouteMap(options: RouteMapOptions): RouteMapHandle {
  ensureProtocol();

  const { container, archives } = options;
  let theme = options.theme;
  let highContrast = options.highContrast;
  let routes = options.routes;
  let selectedIndex = options.selectedIndex ?? 0;
  let idleCenter = options.idleCenter ?? MANILA_CENTER;
  let idlePoint = options.idlePoint ?? null;
  let focusAt: LngLat | null = options.focusAt ?? null;
  let lastSig = routesSignature(routes);
  let lastBounds = computeBounds(routes);
  let userMoved = false;

  const initialBounds = lastBounds;
  const startCenter = idlePoint ?? idleCenter;
  const interactive = !!options.interactive || !!options.onInspect || !!options.onSelectRoute;
  const padding = fitPadding(container);

  const map = new LibreMap({
    container,
    style: buildRouteStyle(container, archives, theme, highContrast, routes, selectedIndex, idlePoint, focusAt),
    ...(initialBounds
      ? { bounds: initialBounds, fitBoundsOptions: { padding, maxZoom: 18.75 } }
      : { center: [startCenter.lon, startCenter.lat], zoom: idlePoint ? 16 : 14 }),
    interactive,
    keyboard: false,
    scrollZoom: !!options.interactive,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: false,
    fadeDuration: 0,
    trackResize: false,
  });

  if (interactive) {
    map.touchZoomRotate.disableRotation();
    map.getCanvas().setAttribute('tabindex', '-1');
    map.on('dragstart', () => {
      userMoved = true;
    });
    map.on('wheel', () => {
      userMoved = true;
    });
    map.on('click', (event) => {
      if (options.onSelectRoute && map.getLayer('route-alt')) {
        const box: [[number, number], [number, number]] = [
          [event.point.x - 10, event.point.y - 10],
          [event.point.x + 10, event.point.y + 10],
        ];
        const hit = map.queryRenderedFeatures(box, { layers: ['route-alt'] })[0];
        const idx = hit?.properties?.index;
        if (typeof idx === 'number' || (typeof idx === 'string' && idx !== '')) {
          options.onSelectRoute(Number(idx));
          return;
        }
      }
      options.onInspect?.({ lon: event.lngLat.lng, lat: event.lngLat.lat });
    });
    map.on('mousemove', (event) => {
      const canvas = map.getCanvas();
      if (options.onSelectRoute && map.getLayer('route-alt')) {
        const box: [[number, number], [number, number]] = [
          [event.point.x - 8, event.point.y - 8],
          [event.point.x + 8, event.point.y + 8],
        ];
        const hit = map.queryRenderedFeatures(box, { layers: ['route-alt'] }).length > 0;
        if (hit) {
          canvas.style.cursor = 'pointer';
          return;
        }
      }
      canvas.style.cursor = options.onInspect ? 'crosshair' : '';
    });
  }

  const syncData = () => {
    const set = (id: string, data: FeatureCollection) => {
      const src = map.getSource(id) as GeoJSONSource | undefined;
      src?.setData(data);
    };
    set('routes-alt', altRoutesData(routes, selectedIndex));
    set('route-selected', selectedRouteData(routes, selectedIndex));
    set('route-endpoints', endpointsData(routes, selectedIndex));
    set('idle-point', idlePointData(routes, idlePoint));
    set('focus', focusData(focusAt));
  };

  map.on('style.load', syncData);

  const resize = new ResizeObserver(() => {
    map.resize();
    if (lastBounds && !userMoved) {
      map.fitBounds(lastBounds, { padding: fitPadding(container), maxZoom: 18.75, animate: false });
    }
  });
  resize.observe(container);

  map.on('idle', () => {
    const streets = map
      .queryRenderedFeatures()
      .some((feature) => feature.source === 'basemap' && feature.sourceLayer === 'roads');
    container.toggleAttribute('data-ready', streets);
  });
  map.on('webglcontextlost', () => container.removeAttribute('data-ready'));

  return {
    setFocus(at) {
      focusAt = at;
      if (at) container.setAttribute('data-focus', `${at.lat.toFixed(6)},${at.lon.toFixed(6)}`);
      else container.removeAttribute('data-focus');
      (map.getSource('focus') as GeoJSONSource | undefined)?.setData(focusData(at));
    },
    update(next) {
      const prevIdlePoint = idlePoint;
      routes = next.routes;
      selectedIndex = next.selectedIndex;
      if (next.idleCenter) idleCenter = next.idleCenter;
      idlePoint = next.idlePoint ?? null;

      syncData();

      const nextSig = routesSignature(routes);
      if (nextSig !== lastSig) {
        lastSig = nextSig;
        lastBounds = computeBounds(routes);
        userMoved = false;
        const duration = prefersReducedMotion() ? 0 : 400;
        if (lastBounds) {
          map.fitBounds(lastBounds, { padding: fitPadding(container), maxZoom: 18.75, duration });
        } else {
          const target = idlePoint ?? idleCenter;
          map.easeTo({ center: [target.lon, target.lat], zoom: idlePoint ? 16 : 14, duration });
        }
      } else if (
        routes.length === 0 &&
        (prevIdlePoint?.lat !== idlePoint?.lat || prevIdlePoint?.lon !== idlePoint?.lon)
      ) {
        const target = idlePoint ?? idleCenter;
        map.easeTo({
          center: [target.lon, target.lat],
          zoom: idlePoint ? 16 : 14,
          duration: prefersReducedMotion() ? 0 : 400,
        });
      }
    },
    setTheme(nextTheme, nextHC) {
      if (nextTheme === theme && nextHC === highContrast) return;
      theme = nextTheme;
      highContrast = nextHC;
      map.setStyle(buildRouteStyle(container, archives, theme, highContrast, routes, selectedIndex, idlePoint, focusAt), {
        diff: true,
      });
    },
    dispose() {
      resize.disconnect();
      map.remove();
      container.removeAttribute('data-ready');
      container.removeAttribute('data-focus');
    },
  };
}

/** Backwards-compatible single-route inset entry point used by NavigatePage's WalkDetail. */
export function drawInset(
  container: HTMLDivElement,
  geometry: Route['geometry'],
  archives: MapArchives,
  theme: MapTheme,
  highContrast: boolean,
  inspect?: (at: LngLat) => void,
) {
  const syntheticRoute = { geometry } as Route;
  const handle = createRouteMap({
    container,
    archives,
    theme,
    highContrast,
    routes: [syntheticRoute],
    selectedIndex: 0,
    interactive: !!inspect,
    onInspect: inspect,
  });
  return () => handle.dispose();
}

export function pinMap(
  container: HTMLDivElement,
  center: LngLat,
  archives: MapArchives,
  theme: MapTheme,
  highContrast: boolean,
  change?: (point: LngLat) => void,
) {
  ensureProtocol();
  const style = buildStyle({
    palette: readPalette(theme),
    highContrast,
    archives,
    assetBase: assetBaseUrl(),
    layers: { fit: false, flood: false },
    credits: { osm: m.app_credit_osm(), flood: m.app_credit_flood() },
  });
  const map = new LibreMap({
    container,
    style,
    center: [center.lon, center.lat],
    zoom: change ? 15 : 18,
    interactive: !!change,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    fadeDuration: 0,
  });
  map.getCanvas().setAttribute('aria-label', m.map_canvas_aria());
  if (change) {
    map.on('click', ({ lngLat }) => map.jumpTo({ center: lngLat }));
    map.on('moveend', () => {
      const c = map.getCenter();
      change({ lon: c.lng, lat: c.lat });
    });
  }
  map.on('idle', () => {
    const ready = map
      .queryRenderedFeatures()
      .some((feature) => feature.source === 'basemap' && feature.sourceLayer === 'roads');
    container.toggleAttribute('data-ready', ready);
    if (ready) {
      const c = map.getCenter();
      change?.({ lon: c.lng, lat: c.lat });
    }
  });
  return () => map.remove();
}
