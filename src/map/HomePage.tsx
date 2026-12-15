import type { Map as MapLibreMap } from 'maplibre-gl';
import { Suspense, lazy, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useActiveProfile } from '../app/active-profile';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { formatLongDate } from '../i18n/format';
import { isLowData } from '../offline/low-data';
import { ModeStatus, ModeSwitches } from '../modes/ModeStatus';
import { applyModes } from '../modes/modes';
import { setModePlace, useModes } from '../modes/store';
import type { BaseProfileId } from '../routing/types';
import { Icon } from '../ui/Icon';
import { pickState, placePath } from '../places/links';
import { COVERAGE_MIN_ZOOM, type CoverageArea, type CoverageIndex, type CoverageOutlines, areaAt, loadCoverage, loadOutlines, needsOutlines, outlinesUrl } from './coverage';
import { type MapArchives, resolveArchives } from './archives';
import { assetBaseUrl, dataBaseUrl } from './data-url';
import { fitStateFor } from './fit';
import { Legend } from './Legend';
import type { MapViewState } from './MapView';
import { MapPreview } from './MapPreview';
import { parseMapHash, prefersReducedMotion } from './motion';
import './map.css';

const PROFILE_ICON: Record<BaseProfileId, string> = {
  wheelchair: 'profile-wheelchair', cane_senior: 'profile-cane', blind_low_vision: 'profile-low-vision',
  ligtas_night: 'profile-ligtas-night', standard: 'profile-standard',
};
const LEVEL_ICON = { well: 'state-ok', partly: 'checked-partly', not: 'state-unknown' } as const;
const LEGEND_SEEN = 'landas.legend.seen.v1';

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

const profileName = (key: string): string => (m as unknown as Record<string, () => string>)[key]?.() ?? key;

function legendSeen(): boolean {
  try {
    return localStorage.getItem(LEGEND_SEEN) === '1';
  } catch {
    return false;
  }
}

/** Map home (DESIGN.md §11.1): the real map, the walker's fit layer, a plain checked note and one way onward. */
export function Component() {
  const navigate = useNavigate();
  const display = useDisplay();
  const profile = useActiveProfile();
  // Night, rain and flood modes: night shows lit streets, rain the flood areas, and reported floods as closed.
  const modes = useModes();
  const fitState = useMemo(() => fitStateFor(applyModes(profile, modes, new Date())), [profile, modes]);
  const mapModes = useMemo(() => ({ rain: modes.rain.on, floods: modes.floods.map((f): [number, number] => [f.lon, f.lat]) }), [modes]);
  const dataBase = useMemo(() => dataBaseUrl(), []);
  const assetBase = useMemo(() => assetBaseUrl(), []);
  const [layers, setLayers] = useState({ fit: true, flood: false, rest: true, transit: true });
  const [view, setView] = useState<MapViewState | null>(null);
  const [coverage, setCoverage] = useState<CoverageIndex | null>(null);
  /** City outlines: undefined until loaded, null when they cannot be had (the badge then goes by the smallest box). */
  const [outlines, setOutlines] = useState<CoverageOutlines | null | undefined>(undefined);
  const [moreOpen, setMoreOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(() => !legendSeen());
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
  const moreId = useId();
  const layersId = useId();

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

  const wakeMap = () => {
    if (mapWanted) return;
    setReached(true);
    setMapWanted(true);
  };

  const retry = () => {
    setLoadError(false);
    setArchives(undefined);
    setAttempt((n) => n + 1);
  };

  // "/" opens search (DESIGN §5, desktop keyboard); Escape closes an open panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === '/') {
        e.preventDefault();
        void navigate('/search');
      } else if (e.key === 'Escape') {
        setLayersOpen(false);
        setMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  // While the outlines load the badge waits rather than name a neighbouring city for a moment.
  const area: CoverageArea | null =
    coverage && badgeView && !(wantOutlines && outlines === undefined) ? areaAt(coverage, badgeView.lon, badgeView.lat, outlines) : null;
  // Known before the map has drawn: the first view is the whole country unless the address names a closer one.
  const zoomedOut = (view?.zoom ?? startZoom) < COVERAGE_MIN_ZOOM && archives !== null;

  const dismissLegend = () => {
    setLegendOpen(false);
    try {
      localStorage.setItem(LEGEND_SEEN, '1');
    } catch {
      /* storage blocked */
    }
  };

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

  const onMap = useCallback(
    (map: MapLibreMap | null) => {
      mapRef.current = map;
      if (!map) return;
      // Keyboard focus was on the preview: hand it to the real map so the arrow keys keep working.
      if (previewRef.current && document.activeElement === previewRef.current) map.getCanvas().focus();
      const center = pendingPosition.current;
      pendingPosition.current = null;
      if (center) showPosition(map, center);
    },
    [showPosition],
  );

  const onView = useCallback((v: MapViewState) => {
    rememberMapSeen();
    setView(v);
    // The modes' clock and weather follow the place on screen once it is close enough to name a town.
    if (v.zoom >= 10) setModePlace(v.lat, v.lon);
  }, []);

  const zoomBy = (d: number) => {
    const map = mapRef.current;
    if (!map) return;
    if (d > 0) map.zoomIn({ animate: !prefersReducedMotion() });
    else map.zoomOut({ animate: !prefersReducedMotion() });
  };

  let notice: string | null = null;
  if (locateError) notice = m.map_locate_error();
  else if (reached && archives === undefined) notice = m.map_loading();
  else if (view?.streetDetail === 'missing' && layers.fit) notice = m.map_no_detail_body();
  else if (view && layers.fit && view.zoom >= 11 && view.zoom < 14) notice = m.map_zoom_streets_hint();
  else if (!mapWanted && isLowData()) notice = m.offline_lowdata_on_note();

  // Rain mode turns the flood areas on, so the legend explains them; reported floods get their own line.
  const floodLegend = layers.flood || modes.rain.on;
  const reportedLegend = modes.floods.length > 0;

  const badgeText = area
    ? { well: m.map_checked_badge_well, partly: m.map_checked_badge_partly, not: m.map_checked_badge_not }[area.level]({ placeName: area.name })
    : null;

  return (
    <div className="home" data-theme-resolved={display.resolved}>
      <section className="home-panel" aria-labelledby="home-title">
        <h1 id="home-title" className="wordmark">
          <Link to="/">{m.app_name()}</Link>
        </h1>
        {/* Search lives on /search; this is its entry point on the map. */}
        <Link to="/search" className="search-entry" aria-keyshortcuts="/">
          <Icon name="search" />
          <span>{m.map_search_button()}</span>
        </Link>
        <div className="panel-legend">
          <Legend flood={floodLegend} reported={reportedLegend} />
        </div>
      </section>

      {/* Reaching for the map (a touch, a scroll, a key or focus) loads the real one on a first visit. */}
      <div className="home-map" onPointerDownCapture={wakeMap} onWheelCapture={wakeMap} onKeyDownCapture={wakeMap} onFocusCapture={wakeMap}>
        <MapPreview ref={previewRef} interactive={!mapWanted} />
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
              onPlace={(pick) => void navigate(placePath(pick), { state: pickState(pick) })}
              modes={mapModes}
            />
          </Suspense>
        )}
        {mapWanted && !reached && archives === undefined && (
          <p className="sr" role="status">
            {m.map_loading()}
          </p>
        )}

        <div className="map-top">
          <div className="map-status">
            <span className="chip">
              <Icon name={PROFILE_ICON[profile.base]} size={20} />
              <span className="sr">{m.map_profile_chip_aria({ profileName: profileName(profile.nameKey) })}</span>
              <span aria-hidden="true">{profileName(profile.nameKey)}</span>
            </span>
            {zoomedOut && <span className="chip chip-quiet">{m.map_checked_zoom_hint()}</span>}
            {area && badgeText && (
              <button
                type="button"
                className="chip chip-button"
                aria-expanded={moreOpen}
                aria-controls={moreId}
                data-level={area.level}
                onClick={() => {
                  setMoreOpen((o) => !o);
                  setLayersOpen(false);
                }}
              >
                <Icon name={LEVEL_ICON[area.level]} size={20} className={`level-${area.level}`} />
                <span>{badgeText}</span>
                <Icon name="info" size={20} className="chip-more" />
              </button>
            )}
          </div>
          <ModeStatus
            hidePanel={moreOpen}
            onOpen={() => {
              setMoreOpen(false);
              setLayersOpen(false);
            }}
          />
          {area && moreOpen && coverage && (
            <section id={moreId} className="card more-card" role="region" aria-label={m.app_icon_info_aria()} data-disclosure="more">
              <div className="card-head">
                <h2>{m.map_checked_more_title({ placeName: area.name })}</h2>
                <button type="button" className="btn-icon-quiet" aria-label={m.map_checked_more_close_aria()} onClick={() => setMoreOpen(false)}>
                  <Icon name="close" />
                </button>
              </div>
              <p>
                {area.tier >= 3
                  ? m.map_checked_more_basic()
                  : area.level === 'well'
                    ? m.map_checked_more_area_well({ placeName: area.name })
                    : area.level === 'partly'
                      ? m.map_checked_more_area_partly({ placeName: area.name })
                      : m.map_checked_more_area_not()}
              </p>
              <p>{m.map_checked_more_how()}</p>
              <p>{m.map_checked_more_share({ count: Math.round(area.checked * 100) })}</p>
              {coverage.extractDate && <p className="quiet">{m.map_checked_more_updated({ date: formatLongDate(new Date(`${coverage.extractDate}T00:00:00+08:00`)) })}</p>}
              <p className="card-links">
                <Link to="/community">{m.map_checked_more_help_link()}</Link>
                <Link to="/about/coverage">{m.map_checked_more_about_link()}</Link>
              </p>
            </section>
          )}
          {legendOpen && !moreOpen && (
            <div className="card legend-card phone-only">
              <Legend flood={floodLegend} reported={reportedLegend} />
              <button type="button" className="btn btn-quiet" onClick={dismissLegend}>
                {m.map_legend_dismiss_button()}
              </button>
            </div>
          )}
        </div>

        <div className="map-side">
          <button
            type="button"
            className="btn btn-icon"
            aria-label={m.map_layers_button()}
            aria-expanded={layersOpen}
            aria-controls={layersId}
            onClick={() => {
              setLayersOpen((o) => !o);
              setMoreOpen(false);
            }}
          >
            <Icon name="layers" />
          </button>
          <button type="button" className="btn btn-icon" aria-label={m.map_locate_button()} onClick={locate}>
            <Icon name="locate" />
          </button>
          <span className="desktop-only map-zoom">
            <button type="button" className="btn btn-icon" aria-label={m.map_zoom_in_button()} onClick={() => zoomBy(1)}>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v14M5 12h14" /></svg>
            </button>
            <button type="button" className="btn btn-icon" aria-label={m.map_zoom_out_button()} onClick={() => zoomBy(-1)}>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12h14" /></svg>
            </button>
          </span>
        </div>

        {layersOpen && (
          <section id={layersId} className="card layers-card" role="region" aria-labelledby={`${layersId}-t`}>
            <div className="card-head">
              <h2 id={`${layersId}-t`}>{m.map_layers_title()}</h2>
              <button type="button" className="btn-icon-quiet" aria-label={m.map_layers_close_aria()} onClick={() => setLayersOpen(false)}>
                <Icon name="close" />
              </button>
            </div>
            <label className="toggle">
              <input type="checkbox" checked={layers.fit} onChange={(e) => setLayers((l) => ({ ...l, fit: e.target.checked }))} />
              <Icon name="layer-street-details" />
              <span>{m.map_layer_fit_label()}</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={layers.flood} onChange={(e) => setLayers((l) => ({ ...l, flood: e.target.checked }))} />
              <Icon name="layer-flood-areas" />
              <span>{m.map_layer_flood_label()}</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={layers.rest} onChange={(e) => setLayers((l) => ({ ...l, rest: e.target.checked }))} />
              <Icon name="bench" />
              <span>{m.place_layer_rest_label()}</span>
            </label>
            <label className="toggle">
              <input type="checkbox" checked={layers.transit} onChange={(e) => setLayers((l) => ({ ...l, transit: e.target.checked }))} />
              <Icon name="station" />
              <span>{m.place_layer_transit_label()}</span>
            </label>
            <ModeSwitches />
            <Legend flood={floodLegend} reported={reportedLegend} />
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
    </div>
  );
}
