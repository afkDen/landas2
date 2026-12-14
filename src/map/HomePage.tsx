import type { Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useActiveProfile } from '../app/active-profile';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { formatLongDate } from '../i18n/format';
import type { BaseProfileId } from '../routing/types';
import { Icon } from '../ui/Icon';
import { COVERAGE_MIN_ZOOM, type CoverageArea, type CoverageIndex, areaAt, loadCoverage } from './coverage';
import { assetBaseUrl, dataBaseUrl } from './data-url';
import { fitStateFor } from './fit';
import { Legend } from './Legend';
import { MapView, type MapViewState, prefersReducedMotion } from './MapView';
import './map.css';

const PROFILE_ICON: Record<BaseProfileId, string> = {
  wheelchair: 'profile-wheelchair', cane_senior: 'profile-cane', blind_low_vision: 'profile-low-vision',
  ligtas_night: 'profile-ligtas-night', standard: 'profile-standard',
};
const LEVEL_ICON = { well: 'state-ok', partly: 'checked-partly', not: 'state-unknown' } as const;
const LEGEND_SEEN = 'landas.legend.seen.v1';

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
  const fitState = useMemo(() => fitStateFor(profile), [profile]);
  const dataBase = useMemo(() => dataBaseUrl(), []);
  const assetBase = useMemo(() => assetBaseUrl(), []);
  const [layers, setLayers] = useState({ fit: true, flood: false });
  const [view, setView] = useState<MapViewState | null>(null);
  const [coverage, setCoverage] = useState<CoverageIndex | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(() => !legendSeen());
  const [loadError, setLoadError] = useState(false);
  const [locateError, setLocateError] = useState(false);
  const mapRef = useRef<MapLibreMap | null>(null);
  const moreId = useId();
  const layersId = useId();

  useEffect(() => {
    let live = true;
    loadCoverage(dataBase).then((c) => live && setCoverage(c), () => undefined);
    return () => {
      live = false;
    };
  }, [dataBase]);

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

  const area: CoverageArea | null = coverage && view && view.zoom >= COVERAGE_MIN_ZOOM ? areaAt(coverage, view.lon, view.lat) : null;
  const zoomedOut = view !== null && view.zoom < COVERAGE_MIN_ZOOM;

  const dismissLegend = () => {
    setLegendOpen(false);
    try {
      localStorage.setItem(LEGEND_SEEN, '1');
    } catch {
      /* storage blocked */
    }
  };

  const locate = useCallback(() => {
    setLocateError(false);
    if (!('geolocation' in navigator)) return setLocateError(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const map = mapRef.current;
        if (!map) return;
        const center: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        const src = map.getSource('me') as { setData?: (d: unknown) => void } | undefined;
        src?.setData?.({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: center } });
        const zoom = Math.max(map.getZoom(), 16);
        if (prefersReducedMotion()) map.jumpTo({ center, zoom });
        else map.easeTo({ center, zoom, duration: 600 });
      },
      () => setLocateError(true),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }, []);

  const zoomBy = (d: number) => {
    const map = mapRef.current;
    if (!map) return;
    if (d > 0) map.zoomIn({ animate: !prefersReducedMotion() });
    else map.zoomOut({ animate: !prefersReducedMotion() });
  };

  let notice: string | null = null;
  if (locateError) notice = m.map_locate_error();
  else if (view?.streetDetail === 'missing' && layers.fit) notice = m.map_no_detail_body();
  else if (view && layers.fit && view.zoom >= 11 && view.zoom < 14) notice = m.map_zoom_streets_hint();

  const badgeText = area
    ? { well: m.map_checked_badge_well, partly: m.map_checked_badge_partly, not: m.map_checked_badge_not }[area.level]({ placeName: area.name })
    : null;

  return (
    <div className="home" data-theme-resolved={display.resolved}>
      <section className="home-panel" aria-labelledby="home-title">
        <h1 id="home-title" className="wordmark">
          <Link to="/">{m.app_name()}</Link>
        </h1>
        {/* Search lives on /search (T025); this is its entry point on the map. */}
        <Link to="/search" className="search-entry" aria-keyshortcuts="/">
          <Icon name="search" />
          <span>{m.map_search_button()}</span>
        </Link>
        <div className="panel-legend">
          <Legend flood={layers.flood} />
        </div>
      </section>

      <div className="home-map">
        <MapView
          theme={display.resolved}
          highContrast={display.highContrast}
          fitState={fitState}
          layers={layers}
          dataBase={dataBase}
          assetBase={assetBase}
          onView={setView}
          onLoadError={() => setLoadError(true)}
          onMap={(map) => {
            mapRef.current = map;
          }}
        />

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
              <Legend flood={layers.flood} />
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
            <Legend flood={layers.flood} />
          </section>
        )}

        {(notice || loadError) && (
          <div className="map-notice" role="status">
            {loadError ? (
              <>
                <p>{m.map_load_error_body()}</p>
                <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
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
