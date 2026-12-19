import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { getAppLocale, m } from '../../i18n';
import { formatDistance, speakDistance } from '../../i18n/format';
import { findLocalVoice } from '../../i18n/voice';
import { loadStations, loadStops, type StopKind, type StopsIndex } from '../../places/data';
import type { Known, StationsData } from '../../places/stations-types';
import { kindIcon, kindLabel } from '../../search/kinds';
import { Icon } from '../../ui/Icon';
import { COVERAGE_MIN_ZOOM, type CoverageArea } from '../coverage';
import type { MapViewState } from '../MapView';
import { type DirectionKey, compassDirection, nearbyStops, type Point, selectAroundCallouts } from './around';
import type { KnownReport } from '../../modes/reports';
import { hazardUi } from '../../reports/hazards';
import { distanceM } from '../../reports/rules';
import { reportStanding, type ReportPick } from '../ReportCard';
import './a11y.css';

export interface MapTextTwinProps {
  id: string;
  area: CoverageArea | null;
  view: MapViewState | null;
  voiceEnabled: boolean;
  onClose: () => void;
  /** Live reported problems; the ones near the map's centre are listed, each opening its summary. */
  reports?: readonly KnownReport[];
  onReport?: (pick: ReportPick) => void;
}

/** Reported problems listed in the text twin: within this distance of the map's centre, nearest first. */
const REPORTS_NEAR_M = 600;
const REPORTS_MAX = 8;

const DEFAULT_MANILA_CENTER: Point = { lon: 120.9842, lat: 14.5995 };

const DIRECTION_LABEL: Record<DirectionKey, () => string> = {
  north: m.map_dir_north,
  northeast: m.map_dir_northeast,
  east: m.map_dir_east,
  southeast: m.map_dir_southeast,
  south: m.map_dir_south,
  southwest: m.map_dir_southwest,
  west: m.map_dir_west,
  northwest: m.map_dir_northwest,
};

const STOP_KIND_LABEL: Partial<Record<StopKind, () => string>> = {
  bench: m.place_kind_bench,
  shade: m.place_kind_shade,
  water: m.place_kind_water,
  toilets: m.place_kind_toilets,
  shelter: m.place_kind_shelter,
  bus_stop: m.place_kind_bus_stop,
  jeepney_stop: m.place_kind_jeepney_stop,
  terminal: m.place_kind_terminal,
  station: m.place_kind_station,
};

const STOP_KIND_ICON: Partial<Record<StopKind, string>> = {
  bench: 'bench',
  shade: 'shade',
  water: 'water',
  toilets: 'toilet',
  shelter: 'shelter',
  bus_stop: 'bus',
  jeepney_stop: 'jeepney',
  terminal: 'bus',
  station: 'station',
};

const CHECKED_LABEL = {
  well: m.atlas_trip_checked,
  partly: m.app_icon_checked_partly_aria,
  not: m.map_legend_unknown,
} as const;

const STEP_FREE_BADGE: Record<Known, { icon: string; text: () => string }> = {
  yes: { icon: 'state-ok', text: m.place_step_free_yes },
  no: { icon: 'state-problem', text: m.place_step_free_no },
  unknown: { icon: 'state-unknown', text: m.place_step_free_unknown },
};

function stopKindLabel(kind: StopKind): string {
  return (STOP_KIND_LABEL[kind] ?? (() => kindLabel(kind)))();
}

function stopKindIcon(kind: StopKind): string {
  return STOP_KIND_ICON[kind] ?? kindIcon(kind);
}

function cancelSpeech() {
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis?.cancel();
    }
  } catch {
    /* speech synthesis unavailable */
  }
}

function speakCallout(text: string) {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !window.speechSynthesis) return;
    if (typeof SpeechSynthesisUtterance === 'undefined') return;
    const locale = getAppLocale();
    const voices = window.speechSynthesis.getVoices?.() ?? [];
    const matched = findLocalVoice(locale, voices);
    if (locale === 'fil' && !matched) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    if (matched) utterance.voice = matched;
    utterance.lang = matched?.lang ?? (locale === 'fil' ? 'fil-PH' : 'en-PH');
    window.speechSynthesis.speak(utterance);
  } catch {
    /* speech synthesis unavailable */
  }
}

type TwinData = { stops: StopsIndex | null; stations: StationsData | null };

/**
 * Non-visual text twin for the map: area summary, "Around me" live stop callouts, and an accessible list of
 * nearby rest and transit stops. Fetches stop and station datasets only once opened.
 */
export function MapTextTwin({ id, area, view, voiceEnabled, onClose, reports = [], onReport }: MapTextTwinProps) {
  const titleId = `${id}-title`;
  const closeRef = useRef<HTMLButtonElement>(null);
  const mountedRef = useRef(true);
  const [data, setData] = useState<TwinData | null>(null);
  const dataRef = useRef<TwinData | null>(null);
  const loadRef = useRef<Promise<TwinData> | null>(null);

  const [areaSummary, setAreaSummary] = useState<string>('');
  const [aroundOn, setAroundOn] = useState(false);
  const aroundActiveRef = useRef(false);
  const [calloutText, setCalloutText] = useState('');
  const [liveCenter, setLiveCenter] = useState<Point | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const announcedRef = useRef<Set<string>>(new Set());
  const pendingCenterRef = useRef<{ point: Point; fallback: boolean } | null>(null);
  const voiceRef = useRef(voiceEnabled);

  const isCountryOverview = !view || view.zoom < COVERAGE_MIN_ZOOM;
  const mapCenter = useMemo<Point>(
    () => (view && !isCountryOverview ? { lon: view.lon, lat: view.lat } : DEFAULT_MANILA_CENTER),
    [view, isCountryOverview],
  );
  const mapCenterRef = useRef(mapCenter);

  useEffect(() => {
    voiceRef.current = voiceEnabled;
  }, [voiceEnabled]);

  useEffect(() => {
    mapCenterRef.current = mapCenter;
  }, [mapCenter]);

  const ensureData = useCallback(() => {
    if (dataRef.current) return Promise.resolve(dataRef.current);
    loadRef.current ??= Promise.all([loadStops(), loadStations().catch(() => null)]).then(([stops, stations]) => {
      const loaded = { stops, stations };
      dataRef.current = loaded;
      return loaded;
    });
    return loadRef.current;
  }, []);

  const stopWatchAndSpeech = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    cancelSpeech();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    closeRef.current?.focus();
    void ensureData().then((loaded) => {
      if (mountedRef.current) setData(loaded);
    });
    return () => {
      mountedRef.current = false;
      aroundActiveRef.current = false;
      stopWatchAndSpeech();
    };
  }, [ensureData, stopWatchAndSpeech]);

  const emitCallouts = useCallback((center: Point, loaded: TwinData, fallback: boolean) => {
    if (!mountedRef.current || !aroundActiveRef.current) return;
    const nearby = nearbyStops(center, loaded.stops, loaded.stations, 300, 12);
    const hits = selectAroundCallouts(center, nearby, announcedRef.current, 120);
    if (hits.length === 0) {
      if (fallback) setCalloutText(m.map_twin_around_fallback());
      return;
    }
    const screenCallout = hits
      .map((s) =>
        m.map_twin_around_callout({
          name: s.name || stopKindLabel(s.kind),
          distance: formatDistance(s.distanceM),
          direction: DIRECTION_LABEL[s.direction](),
        }),
      )
      .join(' ');
    const spokenCallout = hits
      .map((s) =>
        m.map_twin_around_callout({
          name: s.name || stopKindLabel(s.kind),
          distance: speakDistance(s.distanceM),
          direction: DIRECTION_LABEL[s.direction](),
        }),
      )
      .join(' ');
    setCalloutText(fallback ? `${m.map_twin_around_fallback()} ${screenCallout}` : screenCallout);
    if (voiceRef.current) speakCallout(spokenCallout);
  }, []);

  const describeArea = async () => {
    const loaded = await ensureData();
    if (!mountedRef.current) return;
    setData(loaded);
    const near = nearbyStops(mapCenter, loaded.stops, loaded.stations, 300, 12);
    const stopsText =
      near.length > 0 ? m.map_twin_stops_count({ count: near.length }) : m.map_twin_no_stops();
    if (isCountryOverview) {
      setAreaSummary(`${m.map_twin_area_overview()} ${stopsText}`);
      return;
    }
    if (area) {
      setAreaSummary(
        m.map_twin_area_known({
          area: area.name,
          checked: CHECKED_LABEL[area.level](),
          stops: stopsText,
        }),
      );
      return;
    }
    setAreaSummary(`${m.atlas_status_missing()} ${stopsText}`);
  };

  const toggleAround = () => {
    if (aroundActiveRef.current) {
      aroundActiveRef.current = false;
      pendingCenterRef.current = null;
      stopWatchAndSpeech();
      setAroundOn(false);
      setLiveCenter(null);
      setCalloutText(m.map_twin_around_off());
      return;
    }

    aroundActiveRef.current = true;
    announcedRef.current.clear();
    pendingCenterRef.current = null;
    setAroundOn(true);
    setLiveCenter(null);
    setCalloutText(m.map_twin_around_on());

    const runWithCenter = (point: Point, fallback: boolean) => {
      if (dataRef.current) {
        emitCallouts(point, dataRef.current, fallback);
      } else {
        pendingCenterRef.current = { point, fallback };
        void ensureData().then((loaded) => {
          if (!mountedRef.current) return;
          setData(loaded);
          const pending = pendingCenterRef.current;
          pendingCenterRef.current = null;
          if (pending && aroundActiveRef.current) {
            emitCallouts(pending.point, loaded, pending.fallback);
          }
        });
      }
    };

    if (!('geolocation' in navigator)) {
      runWithCenter(mapCenterRef.current, true);
      return;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (!mountedRef.current || !aroundActiveRef.current) return;
        const point = { lon: pos.coords.longitude, lat: pos.coords.latitude };
        setLiveCenter(point);
        runWithCenter(point, false);
      },
      () => {
        if (!mountedRef.current || !aroundActiveRef.current) return;
        if (watchIdRef.current !== null && 'geolocation' in navigator) {
          navigator.geolocation.clearWatch(watchIdRef.current);
          watchIdRef.current = null;
        }
        setLiveCenter(null);
        runWithCenter(mapCenterRef.current, true);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
    );
  };

  const listCenter = aroundOn && liveCenter ? liveCenter : mapCenter;
  const stopsList = useMemo(
    () => (data ? nearbyStops(listCenter, data.stops, data.stations, 300, 12) : []),
    [data, listCenter],
  );

  const reportsList = useMemo(
    () =>
      reports
        .map((r) => ({ r, d: distanceM(mapCenter, r), dir: compassDirection(mapCenter, r) }))
        .filter((x) => x.d <= REPORTS_NEAR_M)
        .sort((a, b) => a.d - b.d)
        .slice(0, REPORTS_MAX),
    [reports, mapCenter],
  );

  return (
    <section
      id={id}
      className="card map-twin"
      role="region"
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="card-head">
        <h2 id={titleId}>{m.map_twin_title()}</h2>
        <button
          ref={closeRef}
          type="button"
          className="btn-icon-quiet"
          aria-label={m.app_icon_close_aria()}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>

      <div className="map-twin-actions">
        <button type="button" className="btn btn-secondary map-twin-action" onClick={() => void describeArea()}>
          {m.map_twin_describe_button()}
        </button>
        <button
          type="button"
          className="btn btn-secondary map-twin-action"
          aria-pressed={aroundOn}
          onClick={toggleAround}
        >
          {m.map_twin_around_button()}
        </button>
      </div>

      {areaSummary && (
        <p className="map-twin-summary" role="status" data-testid="map-area-summary">
          {areaSummary}
        </p>
      )}

      {calloutText && (
        <p className="map-twin-callout" role="status" data-testid="around-callout">
          {calloutText}
        </p>
      )}

      {reportsList.length > 0 && onReport && (
        <div className="map-twin-nearby" data-testid="twin-reports">
          <h3>{m.map_twin_reports_title()}</h3>
          <ul className="map-twin-list">
            {reportsList.map(({ r, d, dir }) => {
              const ui = hazardUi(r.hazard);
              return (
                <li key={r.id}>
                  <button type="button" className="map-twin-stop" onClick={() => onReport({ id: r.id })}>
                    <span className="map-twin-stop-icon" aria-hidden="true">
                      <Icon name={ui?.icon ?? 'report'} size={20} />
                    </span>
                    <span className="map-twin-stop-body">
                      <span className="map-twin-stop-name">{ui?.label()}</span>{' '}
                      <span className="map-twin-stop-meta">
                        {m.map_twin_where({ distance: formatDistance(d), direction: DIRECTION_LABEL[dir]() })} · {reportStanding(r)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="map-twin-nearby">
        <h3>{m.map_twin_nearby_title()}</h3>
        {!data ? (
          <p className="map-twin-empty" role="status">
            {m.app_loading()}
          </p>
        ) : stopsList.length === 0 ? (
          <p className="map-twin-empty">{m.map_twin_nearby_empty()}</p>
        ) : (
          <ul className="map-twin-list">
            {stopsList.map((stop) => {
              const kindText = stopKindLabel(stop.kind);
              const title = stop.name || kindText;
              const whereText = m.map_twin_where({
                distance: formatDistance(stop.distanceM),
                direction: DIRECTION_LABEL[stop.direction](),
              });
              const metaText = stop.name ? `${kindText} · ${whereText}` : whereText;
              const step = STEP_FREE_BADGE[stop.stepFree];
              return (
                <li key={`${stop.type}:${stop.id}`}>
                  <Link
                    to={stop.href}
                    state={stop.placeHint ? { place: stop.placeHint } : undefined}
                    className="map-twin-stop"
                  >
                    <span className="map-twin-stop-icon" aria-hidden="true">
                      <Icon name={stopKindIcon(stop.kind)} size={20} />
                    </span>
                    <span className="map-twin-stop-body">
                      <span className="map-twin-stop-name">{title}</span>{' '}
                      <span className="map-twin-stop-meta">{metaText}</span>
                    </span>{' '}
                    <span className={`map-twin-badge map-twin-badge-${stop.stepFree}`}>
                      <Icon name={step.icon} size={16} />
                      <span>{step.text()}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
