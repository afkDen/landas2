import type { Map as MapLibreMap } from 'maplibre-gl';
import { Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useActiveProfile } from '../app/active-profile';
import { useLayerChoice } from './layer-choice';
import { setDisplay, useDisplay, type SkyChoice } from '../app/display';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { isLowData } from '../offline/low-data';
import { applyModes } from '../modes/modes';
import { setModePlace, useModes } from '../modes/store';
import { Icon } from '../ui/Icon';
import { pickState, placePath } from '../places/links';
import { COVERAGE_MIN_ZOOM, type CoverageArea, type CoverageIndex, type CoverageOutlines, areaAt, loadCoverage, loadOutlines, needsOutlines, outlinesUrl } from './coverage';
import { type MapArchives, resolveArchives } from './archives';
import { assetBaseUrl, dataBaseUrl } from './data-url';
import { fitStateFor } from './fit';
import { HomePanel } from './HomePanel';
import { MapStatus } from './MapStatus';
import type { MapPanZoomEvent, MapViewState } from './MapView';
import { MapPreview } from './MapPreview';
import { MapTextTwin } from './a11y/MapTextTwin';
import { ReportCard, type ReportPick } from './ReportCard';
import { parseMapHash, prefersReducedMotion } from './motion';
import { useSky } from './sky';
import { Panel } from '../ui/Panel';
import { Sheet } from '../ui/Sheet';
import { useWide } from '../ui/media';
import './map.css';

// The map library is most of this screen's code. On a first visit the home shows MapPreview and loads it only when
// the walker reaches for the map; once it has been seen (its code is then cached), or when the address names a place
// on the map, it loads straight after the first paint. Either way only when the map data can be reached.
const MapView = lazy(() => import('./MapView').then((mod) => ({ default: mod.MapView })));
const loadMapModule = () => import('./MapView');
const MAP_SEEN = 'landas.map.seen.v1';

function mapSeen(): boolean {
  try {
    return localStorage.getItem(MAP_SEEN) === '1';
  } catch {
    return false;
  }
}

function rememberMapSeen() {
  try {
    localStorage.setItem(MAP_SEEN, '1');
  } catch {
    /* storage blocked: the preview shows again next time */
  }
}

/**
 * Runs `fn` once the browser has painted the current frame and has a quiet moment (an idle callback, or a short
 * timer where those are missing), so the first screen is on the glass before heavier work starts. Returns a cancel.
 */
function afterPaint(fn: () => void): () => void {
  let idle = 0;
  let timer = 0;
  const frame = requestAnimationFrame(() => {
    timer = window.setTimeout(() => {
      if ('requestIdleCallback' in window) idle = window.requestIdleCallback(fn, { timeout: 300 });
      else fn();
    }, 0);
  });
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    if (idle) window.cancelIdleCallback(idle);
  };
}

/**
 * Map home (DIRECTION.md §2): the map fills the screen; the task surface is a sheet above the bottom bar on the phone
 * and a panel beside the map on the desktop. Map controls ride above the sheet; the chip says what the map is showing.
 */
export function Component() {
  const navigate = useNavigate();
  const display = useDisplay();
  const wide = useWide();
  const profile = useActiveProfile();
  // Night, rain and flood modes: night shows lit streets, rain the flood areas, and reported floods as closed.
  const modes = useModes();
  const fitState = useMemo(() => fitStateFor(applyModes(profile, modes, new Date())), [profile, modes]);
  const mapModes = useMemo(() => ({
    rain: modes.rain.on,
    floods: modes.floods.map((f): [number, number] => [f.lon, f.lat]),
    reports: modes.reports,
  }), [modes]);
  const online = useOnline();
  /** The reported problem whose summary is open, and the control to give focus back to when it closes. */
  const [reportPick, setReportPick] = useState<ReportPick | null>(null);
  const reportReturn = useRef<HTMLElement | null>(null);
  const reportId = useId();
  const dataBase = useMemo(() => dataBaseUrl(), []);
  const assetBase = useMemo(() => assetBaseUrl(), []);
  const { choice, set: setLayer, layers, restFromProfile } = useLayerChoice(profile);
  const [view, setView] = useState<MapViewState | null>(null);
  const sky = useSky(view && view.zoom >= 10 ? view : null);
  const [coverage, setCoverage] = useState<CoverageIndex | null>(null);
  /** City outlines: undefined until loaded, null when they cannot be had (the badge then goes by the smallest box). */
  const [outlines, setOutlines] = useState<CoverageOutlines | null | undefined>(undefined);
  const [layersOpen, setLayersOpen] = useState(false);
  const [twinOpen, setTwinOpen] = useState(false);
  const [liveAnnounce, setLiveAnnounce] = useState('');
  const [loadError, setLoadError] = useState(false);
  /** undefined while looking for the map data, null when none can be reached. */
  const [archives, setArchives] = useState<MapArchives | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [startView] = useState(() => parseMapHash(window.location.hash));
  /** The live map is wanted: seen before, a place in the address, or the walker reached for the preview. */
  // Low-data mode keeps the still preview until the walker reaches for the map, even on a return visit.
  const [mapWanted, setMapWanted] = useState(() => startView !== null || (mapSeen() && !isLowData()));
  /** The walker reached for the preview, so a visible "Loading the map" is owed while it comes. */
  const [reached, setReached] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const [locateError, setLocateError] = useState(false);
  const mapRef = useRef<MapLibreMap | null>(null);
  const layersButton = useRef<HTMLButtonElement>(null);
  const twinButton = useRef<HTMLButtonElement>(null);
  const layersId = useId();
  const twinId = useId();
  const hintId = useId();

  useEffect(() => {
    const ctrl = new AbortController();
    // Start after the panel has painted, so the search and the hint appear first instead of sharing a slow line with the
    // map code. Then fetch that code alongside the data check: both are needed before the first tile draws.
    const start = () => {
      const code = loadMapModule().catch(() => null);
      resolveArchives(dataBase, undefined, ctrl.signal).then(
        async (found) => {
          if (found && !(await code)) found = null;
          if (!ctrl.signal.aborted) setArchives(found);
        },
        () => undefined,
      );
    };
    if (!mapWanted) return;
    const cancel = afterPaint(start);
    return () => {
      cancel();
      ctrl.abort();
    };
  }, [dataBase, attempt, mapWanted]);

  // The checked badge needs the coverage file only once the view is close enough to name a town, so a first visit to
  // the whole-country view does not spend a slow connection on it.
  const startZoom = startView?.zoom ?? 0;
  const wantCoverage = (view?.zoom ?? startZoom) >= COVERAGE_MIN_ZOOM;
  useEffect(() => {
    if (!archives || !wantCoverage) return;
    let live = true;
    loadCoverage(archives.coverage).then((c) => live && setCoverage(c), () => undefined);
    return () => {
      live = false;
    };
  }, [archives, wantCoverage]);

  // Boxes overlap at every city border (Pasig's box holds Cubao), so where more than one holds the map centre the
  // outlines decide. They load only then, after the map has drawn, and once.
  const badgeView = coverage && view && view.zoom >= COVERAGE_MIN_ZOOM ? view : null;
  const wantOutlines = !!(coverage && badgeView && needsOutlines(coverage, badgeView.lon, badgeView.lat));
  useEffect(() => {
    if (!archives || !wantOutlines || outlines !== undefined) return;
    let live = true;
    loadOutlines(outlinesUrl(archives.coverage)).then(
      (o) => live && setOutlines(o),
      () => live && setOutlines(null),
    );
    return () => {
      live = false;
    };
  }, [archives, wantOutlines, outlines]);

  const wakeMap = (event: { target: EventTarget }) => {
    if (!(event.target instanceof Element) || !event.target.closest(".map-preview, .map-side")) return;
    if (mapWanted) return;
    setReached(true);
    setMapWanted(true);
  };

  const retry = () => {
    setLoadError(false);
    setArchives(undefined);
    setAttempt((n) => n + 1);
  };

  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    if (!mapWanted) el.setAttribute('aria-describedby', hintId);
    else el.removeAttribute('aria-describedby');
  }, [hintId, mapWanted]);

  const openReport = useCallback((pick: ReportPick) => {
    const active = document.activeElement;
    reportReturn.current = active instanceof HTMLElement && active !== document.body ? active : mapRef.current?.getCanvas() ?? null;
    setLayersOpen(false);
    setReportPick(pick);
  }, []);
  const closeReport = useCallback(() => {
    setReportPick(null);
    const back = reportReturn.current;
    reportReturn.current = null;
    if (back?.isConnected) back.focus();
    else mapRef.current?.getCanvas().focus();
  }, []);

  // "/" opens search (DESIGN §5, desktop keyboard); Escape closes an open panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      // Typing fields keep their keys; a switch or radio in the Layers panel still closes it on Escape.
      const typing = t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName)
        || (t.tagName === 'INPUT' && !/^(checkbox|radio)$/.test((t as HTMLInputElement).type)));
      if (t?.closest('dialog') || typing) return;
      if (e.key === '/' && t?.tagName !== 'INPUT') {
        e.preventDefault();
        void navigate('/search');
      } else if (e.key === 'Escape') {
        if (reportPick) closeReport();
        if (layersOpen) layersButton.current?.focus();
        if (twinOpen) twinButton.current?.focus();
        setLayersOpen(false);
        setTwinOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, layersOpen, twinOpen, reportPick, closeReport]);

  // While the outlines load the badge waits rather than name a neighbouring city for a moment.
  const area: CoverageArea | null =
    coverage && badgeView && !(wantOutlines && outlines === undefined) ? areaAt(coverage, badgeView.lon, badgeView.lat, outlines) : null;
  // Known before the map has drawn: the first view is the whole country unless the address names a closer one.
  const zoomedOut = (view?.zoom ?? startZoom) < COVERAGE_MIN_ZOOM && archives !== null;

  /** Marks the walker's position and moves there; waits for the map's style when it is still loading. */
  const showPosition = useCallback((map: MapLibreMap, center: [number, number]) => {
    const apply = () => {
      const src = map.getSource('me') as { setData?: (d: unknown) => void } | undefined;
      src?.setData?.({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: center } });
      const zoom = Math.max(map.getZoom(), 16);
      if (prefersReducedMotion()) map.jumpTo({ center, zoom });
      else map.easeTo({ center, zoom, duration: 600 });
    };
    if (map.loaded()) apply();
    else map.once('load', apply);
  }, []);

  const pendingPosition = useRef<[number, number] | null>(null);
  const locate = useCallback(() => {
    setLocateError(false);
    if (!('geolocation' in navigator)) return setLocateError(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const center: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        const map = mapRef.current;
        // The map may still be on its way (a first visit loads it on this tap): show the place once it is here.
        if (map) showPosition(map, center);
        else pendingPosition.current = center;
      },
      () => setLocateError(true),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }, [showPosition]);

  const pendingZoom = useRef(0);
  const onMap = useCallback(
    (map: MapLibreMap | null) => {
      mapRef.current = map;
      if (!map) return;
      // Keyboard focus was on the preview: hand it to the real map so the arrow keys keep working.
      if (previewRef.current && document.activeElement === previewRef.current) map.getCanvas().focus();
      const center = pendingPosition.current;
      pendingPosition.current = null;
      if (center) showPosition(map, center);
      map.once('load', () => {
        const delta = pendingZoom.current;
        pendingZoom.current = 0;
        if (delta) queueMicrotask(() => map.zoomTo(map.getZoom() + delta, { animate: !prefersReducedMotion() }));
      });
    },
    [showPosition],
  );

  const onView = useCallback((v: MapViewState) => {
    rememberMapSeen();
    setView(v);
    // The modes' clock and weather follow the place on screen once it is close enough to name a town.
    if (v.zoom >= 10) setModePlace(v.lat, v.lon);
  }, []);

  const zoomTierMessage = (zoom: number) => {
    if (zoom >= 14) return m.map_twin_zoom_street();
    if (zoom >= 10) return m.map_twin_zoom_city();
    return m.map_twin_zoom_country();
  };

  const onPanZoom = useCallback(
    (event: MapPanZoomEvent) => {
      if (event.kind === 'zoom') {
        setLiveAnnounce(zoomTierMessage(event.zoom));
        return;
      }
      const dirText = {
        north: m.map_dir_north,
        south: m.map_dir_south,
        east: m.map_dir_east,
        west: m.map_dir_west,
      }[event.direction]();
      const map = mapRef.current;
      const center = map?.getCenter();
      const zoom = map?.getZoom() ?? view?.zoom ?? startZoom;
      const nextArea =
        coverage && center && zoom >= COVERAGE_MIN_ZOOM && !(wantOutlines && outlines === undefined)
          ? areaAt(coverage, center.lng, center.lat, outlines)
          : area;
      const summary =
        zoom >= COVERAGE_MIN_ZOOM && nextArea
          ? {
              well: m.map_checked_badge_well,
              partly: m.map_checked_badge_partly,
              not: m.map_checked_badge_not,
            }[nextArea.level]({ placeName: nextArea.name })
          : m.map_twin_area_overview();
      setLiveAnnounce(m.map_twin_moved({ direction: dirText, summary }));
    },
    [area, coverage, outlines, startZoom, view?.zoom, wantOutlines],
  );

  const zoomBy = (d: number) => {
    const map = mapRef.current;
    if (!map?.isStyleLoaded() && !view) {
      pendingZoom.current += d;
      return;
    }
    if (!map) return;
    const nextZoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), map.getZoom() + d));
    if (d > 0) map.zoomIn({ animate: !prefersReducedMotion() });
    else map.zoomOut({ animate: !prefersReducedMotion() });
    setLiveAnnounce(zoomTierMessage(nextZoom));
  };

  const closeTwin = useCallback(() => {
    setTwinOpen(false);
    twinButton.current?.focus();
  }, []);


  let notice: string | null = null;
  if (locateError) notice = m.map_locate_error();
  else if (reached && archives === undefined) notice = m.map_loading();
  else if (view?.streetDetail === 'missing' && layers.fit) notice = m.map_no_detail_body();
  else if (view && layers.fit && view.zoom >= 11 && view.zoom < 14) notice = m.map_zoom_streets_hint();
  else if (!mapWanted && isLowData()) notice = m.offline_lowdata_on_note();

  // Rain mode turns the flood areas on, so the legend explains them; reported floods get their own line.
  const floodLegend = layers.flood || modes.rain.on;
  const reportedLegend = modes.floods.length > 0;
  // Reported problems of every kind: the legend explains the two marks the map is showing.
  const reportsLegend = {
    confirmed: modes.reports.some((r) => r.confirmed),
    open: modes.reports.some((r) => !r.confirmed),
    old: modes.reports.length > 0 && (!online || modes.reportsFreshness === 'old'),
  };

  const skyChoices: Array<[SkyChoice, string]> = [['sun', m.shell_time_sun()], ['day', m.shell_time_day()], ['night', m.shell_time_night()]];
  const body = <HomePanel wide={wide} area={area} />;

  return (
    <div className="map-shell home" data-theme-resolved={display.resolved}>
      {wide && <Panel label={m.shell_home_title()}>{body}</Panel>}

      {/* Reaching for the map (a touch, a scroll, a key or focus) loads the real one on a first visit. */}
      <div className="map-shell-map home-map" role="region" aria-label={m.map_canvas_aria()}
        onPointerDownCapture={wakeMap} onWheelCapture={wakeMap} onKeyDownCapture={wakeMap} onFocusCapture={wakeMap}>
        <MapPreview ref={previewRef} interactive={!mapWanted} />
        <p id={hintId} className="sr">
          {m.map_twin_keyboard_hint()}
        </p>
        <p className="sr" role="status" aria-live="polite" aria-atomic="true" data-testid="map-live-announce">
          {liveAnnounce}
        </p>
        {archives && (
          <Suspense fallback={null}>
            <MapView
              theme={display.resolved}
              highContrast={display.highContrast}
              fitState={fitState}
              layers={layers}
              archives={archives}
              assetBase={assetBase}
              onView={onView}
              onLoadError={() => setLoadError(true)}
              onMap={onMap}
              describedBy={hintId}
              onPanZoom={onPanZoom}
              onPlace={(pick) => void navigate(placePath(pick), { state: pickState(pick) })}
              onReport={openReport}
              modes={mapModes}
              sun={sky.sun}
              dusk={display.dusk}
            />
          </Suspense>
        )}
        {mapWanted && !reached && archives === undefined && (
          <p className="sr" role="status">
            {m.map_loading()}
          </p>
        )}

        <div className="map-shell-chip">
          <MapStatus area={area} coverage={coverage} zoomedOut={zoomedOut} profile={profile} floodLegend={floodLegend}
            reportedLegend={reportedLegend} reportsLegend={reportsLegend} />
          {/* Night already shows in the status card above; the chip names only the evening light it does not. */}
          {mapWanted && !zoomedOut && sky.phase === 'dusk' && (
            <p className="r2-mapchip" data-testid="map-sky">
              <Icon name="layer-lit-streets" weight="bold" />
              {m.shell_map_dusk()}
            </p>
          )}
        </div>

        <div className="map-shell-fabs map-side">
          <button
            type="button"
            className="r2-fab"
            ref={layersButton}
            aria-label={m.map_layers_button()}
            aria-expanded={layersOpen}
            aria-controls={layersId}
            onClick={() => {
              setLayersOpen((o) => {
                const next = !o;
                if (next) setTwinOpen(false);
                return next;
              });
            }}
          >
            <Icon name="layers" />
          </button>
          <button
            type="button"
            className="r2-mapchip map-twin-trigger"
            ref={twinButton}
            aria-expanded={twinOpen}
            aria-controls={twinId}
            onClick={() => {
              setTwinOpen((o) => {
                const next = !o;
                if (next) setLayersOpen(false);
                return next;
              });
            }}
          >
            <Icon name="place" weight="bold" />
            <span>{m.map_twin_button()}</span>
          </button>
          <button type="button" className="r2-fab" aria-label={m.map_locate_button()} onClick={locate}>
            <Icon name="locate" />
          </button>
          {wide && (
            <span className="map-zoom">
              <button type="button" className="r2-fab" aria-label={m.map_zoom_in_button()} onClick={() => zoomBy(1)}>
                <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
              </button>
              <button type="button" className="r2-fab" aria-label={m.map_zoom_out_button()} onClick={() => zoomBy(-1)}>
                <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M5 12h14" /></svg>
              </button>
            </span>
          )}
        </div>

        {twinOpen && (
          <MapTextTwin
            id={twinId}
            area={area}
            view={view}
            voiceEnabled={display.voice === true}
            onClose={closeTwin}
            reports={modes.reports}
            onReport={openReport}
          />
        )}

        {reportPick && (
          <ReportCard id={reportId} pick={reportPick} modes={modes} profile={profile} online={online} onClose={closeReport} />
        )}

        {layersOpen && (
          <section id={layersId} className="r2-card layers-card" role="region" aria-labelledby={`${layersId}-t`}>
            <div className="card-head">
              <h2 id={`${layersId}-t`}>{m.map_layers_title()}</h2>
              <button type="button" className="btn-icon-quiet" aria-label={m.map_layers_close_aria()} onClick={() => { setLayersOpen(false); layersButton.current?.focus(); }}>
                <Icon name="close" />
              </button>
            </div>
            <label className="toggle">
              <input type="checkbox" checked={choice.fit} onChange={(e) => setLayer({ fit: e.target.checked })} />
              <Icon name="layer-street-details" />
              <span>{m.map_layer_fit_label()}</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={choice.flood} onChange={(e) => setLayer({ flood: e.target.checked })} />
              <Icon name="layer-flood-areas" />
              <span>{m.map_layer_flood_label()}</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={choice.stations} onChange={(e) => setLayer({ stations: e.target.checked })} />
              <span className="layer-key layer-key-station" aria-hidden="true"><Icon name="station" weight="bold" /></span>
              <span>{m.map_layer_stations_label()}</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={choice.stops} onChange={(e) => setLayer({ stops: e.target.checked })} />
              <span className="layer-key layer-key-transit" aria-hidden="true"><Icon name="jeepney" weight="bold" /></span>
              <span>{m.map_layer_stops_label()}</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={layers.rest} aria-describedby={restFromProfile ? `${layersId}-rest` : undefined}
                onChange={(e) => setLayer({ rest: e.target.checked })} />
              <span className="layer-key layer-key-rest" aria-hidden="true"><Icon name="bench" weight="bold" /></span>
              <span>{m.place_layer_rest_label()}</span>
            </label>
            {restFromProfile && <p id={`${layersId}-rest`} className="r2-sub layers-note">{m.map_layer_rest_profile_note()}</p>}
            <fieldset className="layers-sky">
              <legend>{m.shell_time_title()}</legend>
              <p className="r2-sub">{m.shell_time_hint()}</p>
              <div className="layers-sky-options">
                {skyChoices.map(([value, label]) => (
                  <label key={value}>
                    <input type="radio" name={`${layersId}-sky`} value={value} checked={sky.choice === value}
                      onChange={() => setDisplay({ sky: value })} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Link to="/offline" className="btn btn-quiet layers-offline">
              <Icon name="download" />
              {m.offline_title()}
            </Link>
          </section>
        )}

        {(notice || loadError || archives === null) && (
          <div className="map-notice" role="status">
            {loadError || archives === null ? (
              <>
                <p>{m.map_load_error_body()}</p>
                <button type="button" className="btn btn-secondary" onClick={loadError ? () => window.location.reload() : retry}>
                  {m.map_load_error_button()}
                </button>
              </>
            ) : (
              <p>{notice}</p>
            )}
          </div>
        )}
      </div>

      {!wide && <Sheet label={m.shell_home_title()}>{body}</Sheet>}
    </div>
  );
}
