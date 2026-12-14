import { AttributionControl, Map as MapLibreMap, addProtocol, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre finds its worker next to its own module, which a bundler moves; give it the emitted file instead.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ResolvedTheme } from '../app/display';
import { m } from '../i18n';
import { type FitState } from './fit';
import { readPalette } from './palette';
import { FIT_LAYERS, ROAD_LAYERS, STREET_ZOOM, buildStyle } from './style';

/** Whole Philippines (the basemap extract's box), the first view when the address has no map position. */
export const PH_BOUNDS: [[number, number], [number, number]] = [[116.9, 4.5], [126.7, 21.2]];

export type StreetDetail = 'shown' | 'missing' | 'zoomed-out';
export interface MapViewState {
  lon: number;
  lat: number;
  zoom: number;
  streetDetail: StreetDetail;
}

export interface MapViewProps {
  theme: ResolvedTheme;
  highContrast: boolean;
  fitState: FitState;
  layers: { fit: boolean; flood: boolean };
  dataBase: string;
  assetBase: string;
  onView: (v: MapViewState) => void;
  onLoadError: () => void;
  onMap?: (map: MapLibreMap | null) => void;
}

let protocolAdded = false;
function ensureProtocol() {
  if (protocolAdded) return;
  setWorkerUrl(workerUrl);
  addProtocol('pmtiles', new Protocol().tile);
  protocolAdded = true;
}

/** Runs now when the style is ready, else once it has loaded (style setters throw before that). */
function whenStyleReady(map: MapLibreMap, fn: () => void) {
  if (map.isStyleLoaded()) fn();
  else map.once('style.load', fn);
}

function applyFitState(map: MapLibreMap, state: FitState) {
  whenStyleReady(map, () => {
    for (const [k, v] of Object.entries(state)) map.setGlobalStateProperty(k, v);
  });
}

/** `#zoom/lat/lng` (MapLibre's hash format) → a camera, or null. */
export function parseMapHash(hash: string): { zoom: number; center: [number, number] } | null {
  const m = /^#(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/.exec(hash);
  if (!m) return null;
  return { zoom: Number(m[1]), center: [Number(m[3]), Number(m[2])] };
}

export const prefersReducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/**
 * The MapLibre map. Created once; theme, contrast and layer changes go through `setStyle` (diffed into paint
 * changes), profile changes through global state, so nothing is downloaded again.
 */
export function MapView(props: MapViewProps) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const latest = useRef(props);
  // Event handlers and the style updates read the newest props through this ref.
  useLayoutEffect(() => {
    latest.current = props;
  });
  const pedestrianFailed = useRef(false);
  // Read the address's map position once: removing a map clears the hash, which would lose it on a remount.
  const [startView] = useState(() => parseMapHash(window.location.hash));

  const styleFor = (p: MapViewProps) =>
    buildStyle({
      palette: readPalette(p.theme),
      highContrast: p.highContrast,
      dataBase: p.dataBase,
      assetBase: p.assetBase,
      layers: p.layers,
      credits: {
        osm: `<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">${m.app_credit_osm()}</a>`,
        flood: `<a href="/about/data">${m.app_credit_flood()}</a>`,
      },
    });

  useEffect(() => {
    if (!container.current) return;
    ensureProtocol();
    const p = latest.current;
    const hasPosition = startView !== null;
    const map = new MapLibreMap({
      container: container.current,
      style: styleFor(p),
      globalState: { ...p.fitState },
      bounds: hasPosition ? undefined : PH_BOUNDS,
      center: startView?.center,
      zoom: startView?.zoom,
      fitBoundsOptions: { padding: 16 },
      hash: true,
      minZoom: 4,
      maxZoom: 20,
      maxBounds: [[108, -2], [136, 27]],
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      fadeDuration: prefersReducedMotion() ? 0 : 300,
      localIdeographFontFamily: 'sans-serif',
      cancelPendingTileRequestsWhileZooming: true,
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.addControl(new AttributionControl({ compact: false }), 'bottom-right');
    const canvas = map.getCanvas();
    canvas.setAttribute('aria-label', m.map_canvas_aria());
    canvas.setAttribute('role', 'application');
    mapRef.current = map;
    p.onMap?.(map);
    if (import.meta.env.DEV) (window as unknown as { __landasMap?: MapLibreMap }).__landasMap = map;

    // The container may change size while the screen's CSS arrives; fit the country again once it has.
    map.once('load', () => {
      map.resize();
      if (!hasPosition) map.fitBounds(PH_BOUNDS, { padding: 16, animate: false });
    });

    let everIdle = false;
    const report = () => {
      const c = map.getCenter();
      const zoom = map.getZoom();
      let streetDetail: StreetDetail = 'zoomed-out';
      if (zoom >= STREET_ZOOM) {
        if (pedestrianFailed.current) streetDetail = 'missing';
        else if (!latest.current.layers.fit) streetDetail = 'shown';
        else {
          const streets = map.queryRenderedFeatures({ layers: FIT_LAYERS }).length;
          const roads = streets ? 0 : map.queryRenderedFeatures({ layers: ROAD_LAYERS }).length;
          streetDetail = streets > 0 || roads === 0 ? 'shown' : 'missing';
        }
      }
      latest.current.onView({ lon: c.lng, lat: c.lat, zoom, streetDetail });
    };
    // data-idle lets tests and evidence scripts wait until every tile and glyph has drawn.
    const el = container.current;
    map.on('idle', () => {
      everIdle = true;
      el.dataset.idle = 'true';
      report();
    });
    map.on('movestart', () => {
      el.dataset.idle = 'false';
    });
    map.on('dataloading', () => {
      el.dataset.idle = 'false';
    });
    map.on('moveend', report);
    map.on('error', (event) => {
      const e = event as unknown as { error?: Error; sourceId?: string };
      const msg = e.error?.message ?? '';
      if (/glyph|range/i.test(msg)) return; // a missing glyph range falls back to local fonts: cosmetic
      if (e.sourceId === 'pedestrian') {
        pedestrianFailed.current = true;
        return;
      }
      if (e.sourceId === 'flood') return;
      if (!everIdle && (e.sourceId === 'basemap' || !e.sourceId)) latest.current.onLoadError();
    });
    return () => {
      latest.current.onMap?.(null);
      mapRef.current = null;
      map.remove();
    };
    // The map is created once (startView never changes); later prop changes are applied by the effects below.
  }, [startView]);

  // Theme, contrast and layer visibility: a diffed style update (paint and layout changes only).
  const { theme, highContrast, layers, fitState } = props;
  const firstStyle = useRef(true);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (firstStyle.current) {
      firstStyle.current = false; // the constructor already has this style
      return;
    }
    whenStyleReady(map, () => {
      map.setStyle(styleFor(latest.current), { diff: true });
      applyFitState(map, latest.current.fitState);
    });
  }, [theme, highContrast, layers.fit, layers.flood]);

  // Profile: global state only, so the tiles stay as they are.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    applyFitState(map, fitState);
  }, [fitState]);

  return <div ref={container} className="map-canvas" data-testid="map" />;
}
