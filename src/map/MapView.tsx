import { AttributionControl, type GeoJSONSource, Map as MapLibreMap, addProtocol, setWorkerUrl, type MapLayerMouseEvent } from 'maplibre-gl';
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
import { type PlacePick, STATION_TAP_LAYERS, STOP_TAP_LAYERS, attachPlaceLayers } from '../places/map-layers';
import { drawLamp } from './lamp';
import { drawPin } from './pins';
import { reapplyLayers, setLayerMap } from './layers';
import { linkAhead } from './link-ahead';
import type { SunPosition } from '../modes/sun';
import { CROSSINGS_SOURCE, FIT_LAYERS, REPORT_LAYERS, ROAD_LAYERS, STREET_ZOOM, buildStyle, type MapModes } from './style';
import type { ReportPick } from './ReportCard';
import type { StreetPick } from './inspect';
import { INSPECT_ZOOM, inspectAt, streetFeatures, streetNear } from './inspect-map';
import { spotCrossings } from './crossings';
import { forgetSteps } from './step-aside';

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
  layers: { fit: boolean; flood: boolean; rest?: boolean; transit?: boolean; stations?: boolean };
  archives: MapArchives;
  assetBase: string;
  onView: (v: MapViewState) => void;
  onLoadError: () => void;
  /** The map can take the screen: it has drawn everything once, or the walker is moving it already. */
  onDrawn?: () => void;
  onMap?: (map: MapLibreMap | null) => void;
  /** ID of the keyboard-instructions paragraph linked to the canvas via aria-describedby. */
  describedBy?: string;
  /** Notified when keyboard arrow pan or +/- zoom runs on the map. */
  onPanZoom?: (event: MapPanZoomEvent) => void;
  /** Night, rain and flood modes (src/modes): the flood hatch in rain, reported floods. */
  modes?: MapModes;
  /** A rest stop, transit stop or station was tapped (src/places). */
  onPlace?: (pick: PlacePick) => void;
  /** A reported-problem mark was tapped. */
  onReport?: (pick: ReportPick) => void;
  /** A tap on a street, crossing, curb or steps (null: nothing there), once the map is close enough to tell them apart. */
  onInspect?: (pick: StreetPick | null) => void;
  /** The first view when the address names none. */
  start?: { lon: number; lat: number; zoom: number };
  /** The sun at the map's place (sky.ts): the map's light, and dusk colours when `dusk` is set. */
  sun?: SunPosition;
  dusk?: boolean;
  /** A fixed first view (a map card): the address hash is then neither read nor written. */
  center?: { lon: number; lat: number; zoom: number };
  /** A picture of the map, not a control: no panning, zooming or keyboard, hidden from screen readers. */
  still?: boolean;
}

export { streetNear };

let protocolAdded = false;
function ensureProtocol() {
  if (protocolAdded) return;
  setWorkerUrl(workerUrl);
  addProtocol('pmtiles', archiveProtocol({ Protocol, PMTiles }).tile);
  protocolAdded = true;
}

/**
 * Runs now when the style is ready, else once the map is idle (style setters throw before the style has loaded).
 * `isStyleLoaded()` is also false while tiles of a loaded style are still arriving, and 'style.load' does not fire
 * again then, so waiting for it would drop the update (new reports arriving while the map draws); 'idle' always comes.
 */
function whenStyleReady(map: MapLibreMap, fn: () => void) {
  if (map.isStyleLoaded()) fn();
  else map.once('idle', fn);
}

/** Crossings show from here (street.ts), and the tiles that hold them end at z16. */
const CROSSING_ZOOM = 16;
/** Which z16 tiles are on screen: the crossings are worked out again only when that changes. */
function tilesOnScreen(map: MapLibreMap): string {
  const n = 2 ** CROSSING_ZOOM;
  const x = (lng: number) => Math.floor(((lng + 180) / 360) * n);
  const y = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  const b = map.getBounds();
  return [x(b.getWest()), x(b.getEast()), y(b.getNorth()), y(b.getSouth())].join();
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
  const crossingsFor = useRef('');
  const placesRef = useRef<ReturnType<typeof attachPlaceLayers> | null>(null);
  // Read the address's map position once: removing a map clears the hash, which would lose it on a remount.
  const [startView] = useState(() =>
    props.center
      ? { center: [props.center.lon, props.center.lat] as [number, number], zoom: props.center.zoom }
      : parseMapHash(window.location.hash) ??
        (props.start ? { center: [props.start.lon, props.start.lat] as [number, number], zoom: props.start.zoom } : null),
  );

  const styleFor = (p: MapViewProps) =>
    buildStyle({
      palette: readPalette(p.theme),
      highContrast: p.highContrast,
      archives: p.archives,
      assetBase: p.assetBase,
      layers: p.layers,
      modes: p.modes,
      sun: p.sun,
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
      hash: !p.center,
      interactive: !p.still,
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
    const linking = linkAhead(map);
    // Lamp marks are drawn from the live tokens the first time a theme needs them (lamp.ts).
    map.setMissingStyleImageResolver((id) => {
      const image = drawLamp(id) ?? drawPin(id, map);
      if (image && !map.hasImage(id)) map.addImage(id, image.data, { pixelRatio: image.pixelRatio });
    });
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    map.keyboard.disable();
    map.addControl(new AttributionControl({ compact: false }), 'bottom-right');
    const canvas = map.getCanvas();
    if (p.still) {
      // The picture is hidden from screen readers; the attribution links beside it stay reachable.
      canvas.setAttribute('aria-hidden', 'true');
      canvas.tabIndex = -1;
    } else {
      canvas.setAttribute('aria-label', m.map_canvas_aria());
      canvas.setAttribute('role', 'application');
      if (p.describedBy) canvas.setAttribute('aria-describedby', p.describedBy);
    }
    mapRef.current = map;
    p.onMap?.(map);
    setLayerMap(map);
    placesRef.current = attachPlaceLayers(map, () => latest.current.layers, (pick) => latest.current.onPlace?.(pick));
    if (import.meta.env.DEV) (window as unknown as { __landasMap?: MapLibreMap }).__landasMap = map;
    // A mark is drawn in two layers, and each of them reports the same tap.
    let tapped: MouseEvent | null = null;
    const onReport = (e: MapLayerMouseEvent) => {
      if (e.originalEvent === tapped) return;
      tapped = e.originalEvent;
      const f = e.features?.[0];
      const id = (f?.properties as { id?: unknown } | undefined)?.id;
      if (typeof id !== 'string') return;
      const [lon, lat] = (f!.geometry as { coordinates: number[] }).coordinates as [number, number];
      latest.current.onReport?.({ id, street: streetNear(map, map.project([lon, lat])) });
    };
    // A tap that no mark claims asks what is on the street there.
    const marks = [...REPORT_LAYERS, ...STOP_TAP_LAYERS, ...STATION_TAP_LAYERS];
    map.on('click', (e) => {
      if (!latest.current.onInspect || map.getZoom() < INSPECT_ZOOM) return;
      const layers = marks.filter((id) => map.getLayer(id));
      if (map.queryRenderedFeatures(e.point, { layers }).length) return;
      latest.current.onInspect(inspectAt(map, e.point));
    });
    const pointer = () => (map.getCanvas().style.cursor = 'pointer');
    const plain = () => (map.getCanvas().style.cursor = '');
    for (const id of REPORT_LAYERS) {
      map.on('click', id, onReport);
      map.on('mouseenter', id, pointer);
      map.on('mouseleave', id, plain);
    }

    const el = container.current;
    // How many reported problems the map holds, for tests and evidence scripts to wait on (like data-idle).
    el.dataset.reports = String(p.modes?.reports?.length ?? 0);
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
    // One part failing is not a map that did not load: judge by what drew, once the map rests or 8 seconds later.
    let trouble: number | undefined;
    const settleTrouble = () => {
      if (trouble === undefined) return;
      clearTimeout(trouble);
      trouble = undefined;
      if (!map.queryRenderedFeatures().some((f) => f.source === 'basemap')) latest.current.onLoadError();
    };
    let shown = false;
    const drawn = () => {
      if (!shown) latest.current.onDrawn?.();
      shown = true;
    };
    map.on('movestart', drawn);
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
      if (linking()) return; // it draws once more when they are ready, then rests
      everIdle = true;
      settleTrouble();
      drawn();
      el.dataset.idle = 'true';
      report();
      if (map.getZoom() < CROSSING_ZOOM || !latest.current.layers.fit) return;
      const tiles = tilesOnScreen(map);
      if (tiles === crossingsFor.current) return;
      crossingsFor.current = tiles;
      const lines = spotCrossings(streetFeatures(map));
      void (map.getSource(CROSSINGS_SOURCE) as GeoJSONSource | undefined)?.setData({
        type: 'FeatureCollection',
        features: lines.map((f) => ({ type: 'Feature', properties: f.props, geometry: f.geometry as GeoJSON.LineString })),
      });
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
      if (!everIdle && (e.sourceId === 'basemap' || !e.sourceId)) trouble ??= window.setTimeout(settleTrouble, 8_000);
    });
    return () => {
      clearTimeout(trouble);
      el.removeEventListener('keydown', onKeyDown);
      latest.current.onMap?.(null);
      setLayerMap(null);
      placesRef.current?.detach();
      placesRef.current = null;
      mapRef.current = null;
      map.remove();
    };
    // The map is created once (startView never changes); later prop changes are applied by the effects below.
  }, [startView]);

  // Theme, contrast and layer visibility: a diffed style update (paint and layout changes only).
  const { theme, highContrast, layers, fitState, modes } = props;
  // The light moves with the sun's bearing in 10° steps, so a restyle happens a few times an hour at most.
  const sunKey = props.sun ? `${props.sun.phase}|${Math.round(props.sun.azimuth / 10)}` : '';
  const modesKey = modes
    ? `${modes.rain}|${modes.floods.join(';')}|${(modes.reports ?? []).map((r) => `${r.id}${r.confirmed ? '+' : '-'}`).join(';')}`
    : '';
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
      // The new style starts without the crossings and the picked thing's changes.
      crossingsFor.current = '';
      forgetSteps(map);
      map.getContainer().dataset.reports = String(latest.current.modes?.reports?.length ?? 0);
      applyFitState(map, latest.current.fitState);
      placesRef.current?.refresh();
      reapplyLayers(map);
    });
  }, [theme, highContrast, layers.fit, layers.flood, layers.rest, layers.transit, layers.stations, modesKey, props.dusk, sunKey]);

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
