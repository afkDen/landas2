import type { Map as MapLibreMap } from 'maplibre-gl';
import { Suspense, lazy, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { useActiveProfile } from '../app/active-profile';
import { useDisplay } from '../app/display';
import { useOnline } from '../app/offline/online';
import { holdForMap, mapSettled, whenIdle, whenQuiet } from '../app/quiet';
import { m } from '../i18n';
import { withMessages } from '../i18n/reactive';
import { applyModes } from '../modes/modes';
import { setModePlace, useModes } from '../modes/store';
import { isLowData } from '../offline/low-data';
import { askHere, useHere } from '../places/here';
import { pickState, placePath } from '../places/links';
import { useWide } from '../ui/media';
import { Icon } from '../ui/Icon';
import { type MapArchives, resolveArchives } from './archives';
import { COVERAGE_MIN_ZOOM } from './coverage';
import { assetBaseUrl, dataBaseUrl } from './data-url';
import { fitStateFor } from './fit';
import { useLayerChoice } from './layer-choice';
import { useMapLayers } from './layers';
import { MapChip } from './MapChip';
import { MapGuard } from './MapGuard';
import { MapPreview } from './MapPreview';
import { MapStill } from './MapStill';
import type { MapPanZoomEvent, MapViewState } from './MapView';
import { parseMapHash, prefersReducedMotion } from './motion';
import { type MapShell, type Spot, useOpenCard } from './shell';
import { LAST_VIEW, START, startView } from './start';
import { useSky } from './sky';
import { useArea } from './use-area';
import './map.css';
import './find.css';

// The map library is most of this screen's code, so it loads right after the first paint. In low-data mode a small
// drawing of the country stands in until the walker reaches for the map.
const loadMapModule = () => import('./MapView');
const MapView = lazy(() => loadMapModule().then((mod) => ({ default: mod.MapView })));
const loadOptions = () => withMessages(() => import('./MapOptions'));
const MapOptions = lazy(() => loadOptions().then((mod) => ({ default: mod.MapOptions })));

function rememberView(v: MapViewState) {
  // A first visit that never leaves the start keeps it, picture and all.
  if (Math.abs(v.lon - START.lon) < 0.0005 && Math.abs(v.lat - START.lat) < 0.0005 && v.zoom === START.zoom) return;
  try {
    localStorage.setItem(LAST_VIEW, JSON.stringify({ lon: Number(v.lon.toFixed(3)), lat: Number(v.lat.toFixed(3)), zoom: Math.round(v.zoom * 2) / 2 }));
  } catch {
    /* storage blocked: the next visit starts at the default place */
  }
}

/** Glides to a spot (or so that all spots show); jumps when the walker asked for less motion. */
function moveTo(map: MapLibreMap, spots: Spot[], zoom: number) {
  const still = prefersReducedMotion() || !map.isStyleLoaded();
  if (spots.length === 1) {
    const to = { center: [spots[0]!.lon, spots[0]!.lat] as [number, number], zoom };
    if (still) map.jumpTo(to);
    else map.easeTo({ ...to, duration: 600 });
    return;
  }
  const wide = map.getContainer().clientWidth > 700;
  const box = map.getContainer();
  const chip = (box.closest('.map-shell')?.querySelector('.map-shell-chip')?.getBoundingClientRect().bottom ?? 0) - box.getBoundingClientRect().top;
  const lons = spots.map((s) => s.lon);
  const lats = spots.map((s) => s.lat);
  map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], {
    // Room for the chip and the controls, the map credit (it grows with the text size) and the words beside a door.
    padding: { top: Math.max(88, chip + 24), bottom: 40 + 1.5 * parseFloat(getComputedStyle(document.documentElement).fontSize), left: 64, right: wide ? 184 : 158 }, maxZoom: zoom, animate: !still, duration: 600,
  });
}

/**
 * The map shell (DIRECTION.md §2): one map fills the screen and stays while the task over it changes (map home, search,
 * a place, a station, a street). The task is a sheet above the bottom bar on the phone and a panel beside the map on the
 * desktop, given by the child route. The map's controls ride above the sheet; a chip shows only when night, rain or a
 * reported flood changes the walk.
 */
export function Component() {
  const navigate = useNavigate();
  const location = useLocation();
  const openCard = useOpenCard();
  const display = useDisplay();
  const wide = useWide();
  const profile = useActiveProfile();
  const modes = useModes();
  const online = useOnline();
  const here = useHere();
  // The map agrees with the light on screen: lit streets show in the night map, not over a light theme the walker
  // picked, unless they always prefer lit streets.
  const dark = display.resolved === 'night';
  const fitState = useMemo(
    () => fitStateFor(applyModes(profile, { ...modes, night: { ...modes.night, on: modes.night.on && dark } }, new Date())),
    [profile, modes, dark],
  );
  const mapModes = useMemo(() => ({
    rain: modes.rain.on,
    floods: modes.floods.map((f): [number, number] => [f.lon, f.lat]),
    reports: modes.reports,
  }), [modes]);
  const assetBase = useMemo(() => assetBaseUrl(), []);
  const layerChoice = useLayerChoice(profile);
  const [view, setView] = useState<MapViewState | null>(null);
  const sky = useSky(view && view.zoom >= 10 ? view : null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [liveAnnounce, setLiveAnnounce] = useState('');
  const [loadError, setLoadError] = useState(false);
  /** This phone has no way to draw the map (no WebGL): the panel goes on without it. */
  const [cannotDraw, setCannotDraw] = useState(false);
  /** undefined while looking for the map data, null when none can be reached. */
  const [archives, setArchives] = useState<MapArchives | null | undefined>(undefined);
  const { area, areaOf } = useArea(archives, view);
  const [attempt, setAttempt] = useState(0);
  /** The address names a spot on the map. */
  const [linked] = useState(() => parseMapHash(window.location.hash) !== null);
  const [start] = useState(startView);
  /**
   * A picture of the view the map starts on, until the map itself has drawn. Only the first visit's start has one: a
   * remembered or linked view waits on plain land, never on a picture of somewhere else.
   */
  const [still, setStill] = useState(start === START && !isLowData());
  const [drawn, setDrawn] = useState(false);
  const onDrawn = useCallback(() => {
    setDrawn(true);
    mapSettled();
  }, []);
  const [mapWanted, setMapWanted] = useState(() => linked || !isLowData());
  const [slow, setSlow] = useState(false);
  const startNow = useRef(() => {});
  const pictureShown = useRef(() => {});
  const hasPicture = useRef(still);
  const onShown = useCallback(() => pictureShown.current(), []);
  const previewRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const optionsButton = useRef<HTMLButtonElement>(null);
  const optionsId = useId();
  const hintId = useId();

  useEffect(() => {
    if (!mapWanted) return;
    const ctrl = new AbortController();
    holdForMap();
    // The screen and its picture paint first; the map's code and the data check then share the line. Reaching for the
    // map skips the wait.
    let begun = false;
    const begin = () => {
      if (begun) return;
      begun = true;
      const code = loadMapModule().catch(() => null);
      resolveArchives(dataBaseUrl(), undefined, ctrl.signal).then(
        async (found) => {
          if (found && !(await code)) found = null;
          if (!ctrl.signal.aborted) setArchives(found);
        },
        () => undefined,
      );
    };
    startNow.current = begin;
    let idle = () => {};
    const quietly = () => {
      idle();
      idle = whenIdle(begin, 1200);
    };
    pictureShown.current = quietly;
    const first = window.setTimeout(quietly, hasPicture.current ? 1500 : 0);
    // Say that the map is loading only when it is taking a while; its picture already says what it will show.
    const wait = window.setTimeout(() => setSlow(true), hasPicture.current ? 8000 : 1500);
    return () => {
      clearTimeout(first);
      idle();
      clearTimeout(wait);
      ctrl.abort();
      mapSettled();
    };
  }, [attempt, mapWanted]);

  const wakeMap = (event: { target: EventTarget }) => {
    if (mapWanted) return startNow.current();
    if (!(event.target instanceof Element) || !event.target.closest('.map-preview, .map-side')) return;
    setMapWanted(true);
  };
  // With no map to come, nothing waits for one.
  useEffect(() => {
    if (archives === null || loadError || cannotDraw) mapSettled();
  }, [archives, loadError, cannotDraw]);
  useEffect(() => whenQuiet(() => void loadOptions().catch(() => undefined)), []);
  const retry = () => {
    setLoadError(false);
    setArchives(undefined);
    setAttempt((n) => n + 1);
  };

  // ---------- moving the map ----------
  /** A move asked for while the map was still loading. */
  const pending = useRef<{ spots: Spot[]; zoom: number } | null>(null);
  const moved = useRef(linked);
  const frame = useCallback((spots: Spot[], zoom = 17) => {
    if (!spots.length) return;
    moved.current = true;
    const live = mapRef.current;
    if (live) moveTo(live, spots, zoom);
    else pending.current = { spots, zoom };
  }, []);

  // The walker already lets the app know where they are: a map that nobody has moved yet starts there.
  const hereLon = here.at?.lon;
  const hereLat = here.at?.lat;
  useEffect(() => {
    if (hereLon === undefined || hereLat === undefined || moved.current || location.pathname !== '/') return;
    frame([{ lon: hereLon, lat: hereLat }], 16);
  }, [hereLon, hereLat, frame, location.pathname]);

  const [locateFailed, setLocateFailed] = useState(false);
  const locate = useCallback(async () => {
    setLocateFailed(false);
    const at = await askHere();
    if (at) frame([at], Math.max(mapRef.current?.getZoom() ?? 0, 16));
    else setLocateFailed(true);
  }, [frame]);
  useEffect(() => {
    if (!locateFailed) return;
    const t = window.setTimeout(() => setLocateFailed(false), 8000);
    return () => clearTimeout(t);
  }, [locateFailed]);

  // The walker's dot, put back after every restyle.
  useMapLayers('me', (live) => {
    const src = live.getSource('me') as { setData?: (d: unknown) => void } | undefined;
    src?.setData?.({
      type: 'FeatureCollection',
      features: hereLon === undefined ? [] : [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [hereLon, hereLat] } }],
    });
  }, undefined, [hereLon, hereLat]);

  // A link inside the app that names a spot ("Show on the map") moves the map that is already here.
  const linkedKey = useRef(location.key);
  useEffect(() => {
    if (linkedKey.current === location.key) return;
    linkedKey.current = location.key;
    const to = parseMapHash(location.hash);
    if (to) frame([{ lon: to.center[0], lat: to.center[1] }], to.zoom);
  }, [location, frame]);

  const pendingZoom = useRef(0);
  const onMap = useCallback((live: MapLibreMap | null) => {
    mapRef.current = live;
    setMap(live);
    if (!live) return;
    // Keyboard focus was on the drawing: hand it to the map so the arrow keys keep working.
    if (previewRef.current && document.activeElement === previewRef.current) live.getCanvas().focus();
    const ask = pending.current;
    if (ask) moveTo(live, ask.spots, ask.zoom);
    live.on('dragstart', () => {
      moved.current = true;
    });
    live.once('load', () => {
      pending.current = null;
      const delta = pendingZoom.current;
      pendingZoom.current = 0;
      if (delta) queueMicrotask(() => live.zoomTo(live.getZoom() + delta, { animate: !prefersReducedMotion() }));
    });
  }, []);

  const forgetPlace = useRef(() => {});
  const onView = useCallback((v: MapViewState) => {
    rememberView(v);
    setView(v);
    // The modes' clock and weather follow the place on screen once it is close enough to name a town.
    forgetPlace.current();
    if (v.zoom >= 10) forgetPlace.current = whenQuiet(() => setModePlace(v.lat, v.lon));
  }, []);

  // ---------- what a screen reader hears when the map moves ----------
  const zoomWords = (zoom: number) =>
    zoom >= 14 ? m.map_twin_zoom_street() : zoom >= 10 ? m.map_twin_zoom_city() : m.map_twin_zoom_country();
  const onPanZoom = useCallback((event: MapPanZoomEvent) => {
    moved.current = true;
    if (event.kind === 'zoom') return setLiveAnnounce(zoomWords(event.zoom));
    const direction = { north: m.map_dir_north, south: m.map_dir_south, east: m.map_dir_east, west: m.map_dir_west }[event.direction]();
    const live = mapRef.current;
    if (!live) return;
    const c = live.getCenter();
    const zoom = live.getZoom();
    const at = areaOf({ lon: c.lng, lat: c.lat, zoom });
    const summary = at
      ? { well: m.map_checked_badge_well, partly: m.map_checked_badge_partly, not: m.map_checked_badge_not }[at.level]({ placeName: at.name })
      : zoom < COVERAGE_MIN_ZOOM ? m.map_twin_area_overview() : '';
    setLiveAnnounce(m.map_twin_moved({ direction, summary }));
  }, [areaOf]);

  const zoomBy = (d: number) => {
    const live = mapRef.current;
    if (!live) {
      pendingZoom.current += d;
      return;
    }
    const next = Math.max(live.getMinZoom(), Math.min(live.getMaxZoom(), live.getZoom() + d));
    live.zoomTo(next, { animate: !prefersReducedMotion() });
    setLiveAnnounce(zoomWords(next));
  };

  // ---------- keys: "/" opens search, Escape closes the map options ----------
  const closeOptions = useCallback(() => {
    setOptionsOpen(false);
    optionsButton.current?.focus();
  }, []);
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.defaultPrevented || e.key !== '/' || t?.isContentEditable || t?.closest('input, textarea, select, dialog')) return;
      e.preventDefault();
      if (new URLSearchParams(window.location.search).get('find') !== '1') void navigate('/?find=1');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  // Without a map the panel still knows a place: where the map was last looking.
  const noMap = () => {
    setCannotDraw(true);
    setView({ ...start, streetDetail: 'zoomed-out' });
  };
  const zoomedOut = !!view && view.zoom < COVERAGE_MIN_ZOOM;
  let notice: string | null = null;
  if (cannotDraw) notice = m.find_map_cannot_draw();
  else if (locateFailed) notice = m.map_locate_error();
  else if (slow && mapWanted && !view && archives !== null) notice = m.map_loading();
  else if (view?.streetDetail === 'missing' && layerChoice.layers.fit) notice = m.map_no_detail_body();
  else if (!mapWanted) notice = m.offline_lowdata_on_note();
  const broken = !cannotDraw && (loadError || archives === null);
  // Not when the map is on its way to somewhere else: the walker's own place, a place or station page, a linked spot.
  const picture = still && !here.at && location.pathname === '/' && !location.hash && mapWanted && !broken && !cannotDraw;

  const shell = useMemo<MapShell>(
    () => ({ map, cannotDraw, view, start, area, modes, profile, online, wide, frame }),
    [map, cannotDraw, view, start, area, modes, profile, online, wide, frame],
  );

  return (
    <div className="map-shell home" data-theme-resolved={display.resolved}>
      <Outlet context={shell} />

      {/* In low-data mode reaching for the map (a touch, a scroll, a key or focus) loads the real one. */}
      <div className="map-shell-map home-map" role="region" aria-label={m.map_canvas_aria()} data-waiting={picture && !drawn ? '' : undefined}
        onPointerDownCapture={wakeMap} onWheelCapture={wakeMap} onKeyDownCapture={wakeMap} onFocusCapture={wakeMap}>
        {picture && <MapStill gone={drawn} onShown={onShown} onGone={() => setStill(false)} />}
        {(!mapWanted || broken || cannotDraw || (isLowData() && !view)) && <MapPreview ref={previewRef} interactive={!mapWanted} describedBy={hintId} />}
        <p id={hintId} className="sr">{m.map_twin_keyboard_hint()}</p>
        <p className="sr" role="status" aria-live="polite" aria-atomic="true" data-testid="map-live-announce">{liveAnnounce}</p>
        {archives && (
          <MapGuard onFail={noMap}>
            <Suspense fallback={null}>
              <MapView
                theme={display.resolved}
                highContrast={display.highContrast}
                fitState={fitState}
                layers={layerChoice.layers}
                archives={archives}
                assetBase={assetBase}
                start={start}
                onView={onView}
                onDrawn={onDrawn}
                onLoadError={() => setLoadError(true)}
                onMap={onMap}
                describedBy={hintId}
                onPanZoom={onPanZoom}
                onPlace={(pick) => void navigate(placePath(pick), { state: pickState(pick) })}
                onReport={(pick) => openCard({ kind: 'report', pick })}
                onInspect={(pick) => pick && openCard({ kind: 'street', pick })}
                modes={mapModes}
                sun={sky.sun}
                dusk={display.dusk}
              />
            </Suspense>
          </MapGuard>
        )}

        <div className="map-shell-chip">
          <MapChip modes={modes} night={dark} lamps={fitState.fitLitMatters && !zoomedOut} expanded={optionsOpen} onOpen={() => setOptionsOpen(true)} />
        </div>

        {!cannotDraw && (
          <div className="map-shell-fabs map-side">
            <button type="button" className="r2-fab" ref={optionsButton} aria-label={m.find_layers_title()} aria-expanded={optionsOpen}
              aria-controls={optionsId} onClick={() => setOptionsOpen((o) => !o)}>
              <Icon name="layers" />
            </button>
            <button type="button" className="r2-fab" aria-label={m.map_locate_button()} aria-busy={here.state === 'finding'} onClick={() => void locate()}>
              <Icon name="locate" />
            </button>
            {wide && (
              <span className="map-zoom">
                <button type="button" className="r2-fab" aria-label={m.map_zoom_in_button()} onClick={() => zoomBy(1)}><Stroke d="M12 5v14M5 12h14" /></button>
                <button type="button" className="r2-fab" aria-label={m.map_zoom_out_button()} onClick={() => zoomBy(-1)}><Stroke d="M5 12h14" /></button>
              </span>
            )}
          </div>
        )}

        {optionsOpen && !cannotDraw && (
          <Suspense fallback={null}><MapOptions id={optionsId} choice={layerChoice} sky={sky.choice} modes={modes} profile={profile} night={dark}
            lamps={fitState.fitLitMatters} fitState={fitState} online={online} onClose={closeOptions} /></Suspense>
        )}

        {(notice || broken) && (
          <div className="map-notice" role="status">
            <p>{broken ? m.map_load_error_body() : notice}</p>
            {broken && (
              <button type="button" className="r2-btn r2-btn-secondary" onClick={loadError ? () => window.location.reload() : retry}>
                {m.map_load_error_button()}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Stroke({ d }: { d: string }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <path d={d} />
    </svg>
  );
}
