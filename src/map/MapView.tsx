import { AttributionControl, Map as MapLibreMap, addProtocol, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre finds its worker next to its own module, which a bundler moves; give it the emitted file instead.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { PMTiles, Protocol } from 'pmtiles';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ResolvedTheme } from '../app/display';
import { m } from '../i18n';
import { type MapArchives, archiveProtocol } from './archives';
import { type FitState } from './fit';
import { parseMapHash, prefersReducedMotion } from './motion';
import { readPalette } from './palette';
import { type PlacePick, attachPlaceLayers } from '../places/map-layers';
import { drawLamp } from './lamp';
import { FIT_LAYERS, ROAD_LAYERS, STREET_ZOOM, buildStyle, type MapModes } from './style';

/** Whole Philippines (the basemap extract's box), the first view when the address has no map position. */
export const PH_BOUNDS: [[number, number], [number, number]] = [[116.9, 4.5], [126.7, 21.2]];

export type StreetDetail = 'shown' | 'missing' | 'zoomed-out';
export interface MapViewState {
  lon: number;
  lat: number;
  zoom: number;
  streetDetail: StreetDetail;
}

export type MapPanZoomEvent =
  | { kind: 'pan'; direction: 'north' | 'south' | 'east' | 'west' }
  | { kind: 'zoom'; delta: number; zoom: number };

export interface MapViewProps {
  theme: ResolvedTheme;
  highContrast: boolean;
  fitState: FitState;
  layers: { fit: boolean; flood: boolean; rest?: boolean; transit?: boolean };
  archives: MapArchives;
  assetBase: string;
  onView: (v: MapViewState) => void;
  onLoadError: () => void;
  onMap?: (map: MapLibreMap | null) => void;
  /** ID of the keyboard-instructions paragraph linked to the canvas via aria-describedby. */
  describedBy?: string;
  /** Notified when keyboard arrow pan or +/- zoom runs on the map. */
  onPanZoom?: (event: MapPanZoomEvent) => void;
  /** Night, rain and flood modes (src/modes): the flood hatch in rain, reported floods. */
  modes?: MapModes;
  /** A rest stop, transit stop or station was tapped (src/places). */
  onPlace?: (pick: PlacePick) => void;
}

let protocolAdded = false;
function ensureProtocol() {
  if (protocolAdded) return;
  setWorkerUrl(workerUrl);
  addProtocol('pmtiles', archiveProtocol({ Protocol, PMTiles }).tile);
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

export { parseMapHash, prefersReducedMotion };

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
  const placesRef = useRef<ReturnType<typeof attachPlaceLayers> | null>(null);
  // Read the address's map position once: removing a map clears the hash, which would lose it on a remount.
  const [startView] = useState(() => parseMapHash(window.location.hash));

  const styleFor = (p: MapViewProps) =>
    buildStyle({
      palette: readPalette(p.theme),
      highContrast: p.highContrast,
      archives: p.archives,
      assetBase: p.assetBase,
      layers: p.layers,
      modes: p.modes,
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
      // The style is checked against the spec in unit tests (style.test.ts); validating it again on every start costs
      // a phone a long main-thread pause before the first frame.
      validateStyle: false,
    });
    // Lamp marks are drawn from the live tokens the first time a theme needs them (lamp.ts).
    map.setMissingStyleImageResolver((id) => {
      const lamp = drawLamp(id);
      if (lamp && !map.hasImage(id)) map.addImage(id, lamp.data, { pixelRatio: lamp.pixelRatio });
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.keyboard.disable();
    map.addControl(new AttributionControl({ compact: false }), 'bottom-right');
    const canvas = map.getCanvas();
    canvas.setAttribute('aria-label', m.map_canvas_aria());
    canvas.setAttribute('role', 'application');
    if (p.describedBy) canvas.setAttribute('aria-describedby', p.describedBy);
    mapRef.current = map;
    p.onMap?.(map);
    placesRef.current = attachPlaceLayers(map, () => latest.current.layers, (pick) => latest.current.onPlace?.(pick));
    if (import.meta.env.DEV) (window as unknown as { __landasMap?: MapLibreMap }).__landasMap = map;

    const el = container.current;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.target !== canvas && e.target !== el) return;
      let pan: ['north' | 'south' | 'east' | 'west', [number, number]] | null = null;
      let zoomDelta = 0;
      switch (e.key) {
        case 'ArrowUp':
          if (!e.shiftKey) pan = ['north', [0, -100]];
          break;
        case 'ArrowDown':
          if (!e.shiftKey) pan = ['south', [0, 100]];
          break;
        case 'ArrowLeft':
          if (!e.shiftKey) pan = ['west', [-100, 0]];
          break;
        case 'ArrowRight':
          if (!e.shiftKey) pan = ['east', [100, 0]];
          break;
        case '+':
        case '=':
          zoomDelta = 1;
          break;
        case '-':
        case '_':
          zoomDelta = -1;
          break;
        default:
          return;
      }
      if (pan) {
        e.preventDefault();
        const [direction, offset] = pan;
        map.panBy(offset, { animate: false });
        latest.current.onPanZoom?.({ kind: 'pan', direction });
      } else if (zoomDelta) {
        e.preventDefault();
        const nextZoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), map.getZoom() + zoomDelta));
        map.zoomTo(nextZoom, { animate: false });
        latest.current.onPanZoom?.({ kind: 'zoom', delta: zoomDelta, zoom: nextZoom });
      }
    };
    el.addEventListener('keydown', onKeyDown);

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
    // The first view is known before any tile arrives. Report it now, so the checked note does not wait for the map to
    // go idle: on a cache miss the data host's edge holds a large archive back for many seconds before the first range.
    // Whether streets drew is not known yet, so it reads as shown until the first idle says otherwise.
    {
      const c = map.getCenter();
      const zoom = map.getZoom();
      latest.current.onView({ lon: c.lng, lat: c.lat, zoom, streetDetail: zoom >= STREET_ZOOM ? 'shown' : 'zoomed-out' });
    }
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
      el.removeEventListener('keydown', onKeyDown);
      latest.current.onMap?.(null);
      placesRef.current?.detach();
      placesRef.current = null;
      mapRef.current = null;
      map.remove();
    };
    // The map is created once (startView never changes); later prop changes are applied by the effects below.
  }, [startView]);

  // Theme, contrast and layer visibility: a diffed style update (paint and layout changes only).
  const { theme, highContrast, layers, fitState, modes } = props;
  const modesKey = modes ? `${modes.rain}|${modes.floods.join(';')}` : '';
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
      placesRef.current?.refresh();
    });
  }, [theme, highContrast, layers.fit, layers.flood, layers.rest, layers.transit, modesKey]);

  // Profile: global state only, so the tiles stay as they are.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    applyFitState(map, fitState);
  }, [fitState]);

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas();
    if (!canvas) return;
    if (props.describedBy) canvas.setAttribute('aria-describedby', props.describedBy);
    else canvas.removeAttribute('aria-describedby');
  }, [props.describedBy]);

  return <div ref={container} className="map-canvas" data-testid="map" />;
}
