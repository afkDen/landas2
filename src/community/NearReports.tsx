import type { Map as MapLibreMap } from 'maplibre-gl';
import { Suspense, lazy, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useActiveProfile } from '../app/active-profile';
import { useDisplay } from '../app/display';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { type MapArchives, resolveArchives } from '../map/archives';
import { compassDirection } from '../map/a11y/around';
import { assetBaseUrl, dataBaseUrl } from '../map/data-url';
import { fitStateFor } from '../map/fit';
import { MapGuard } from '../map/MapGuard';
import { useSky } from '../map/sky';
import { away, reportStanding } from '../map/words';
import { DEFAULT_PLACE } from '../modes/modes';
import { setModePlace, setWalkPlaces, useModes } from '../modes/store';
import { distanceM } from '../places/data';
import { askHere, useHere } from '../places/here';
import { hazardUi } from '../reports/hazards';
import { Icon } from '../ui/Icon';
import { loadMapView } from '../map/load-view';
import { Rows, Section } from '../ui/Page';
import { EmptyState, ErrorState, LoadingRows } from '../ui/States';

const MapView = lazy(() => loadMapView().then((mod) => ({ default: mod.MapView })));
const NEAR_M = 1500;
const SHOWN = 4;
/** A report that has not arrived by now is not coming on this connection. */
const WAIT_MS = 9000;
const QUIET = { fit: false, flood: false, stations: true, rest: false, transit: false };

type Spot = { lon: number; lat: number };

/** Where the map was last left on this phone, if anywhere. */
function lastSpot(): Spot {
  try {
    const v = JSON.parse(localStorage.getItem('landas.map.view.v1') ?? 'null') as { lon?: unknown; lat?: unknown; zoom?: unknown } | null;
    if (v && typeof v.lon === 'number' && typeof v.lat === 'number' && Number(v.zoom) >= 10) return { lon: v.lon, lat: v.lat };
  } catch {
    /* nothing kept */
  }
  return { lon: DEFAULT_PLACE.lon, lat: DEFAULT_PLACE.lat };
}

/** Reported problems around the reader, or around the last place on their map until the phone's place is known. */
export function useNearReports() {
  const here = useHere();
  const modes = useModes();
  const online = useOnline();
  const [last] = useState(lastSpot);
  const [late, setLate] = useState(false);
  const known = here.at !== null;
  const lon = here.at?.lon ?? last.lon;
  const lat = here.at?.lat ?? last.lat;
  const spot = useMemo(() => ({ lon, lat }), [lon, lat]);
  useEffect(() => setModePlace(lat, lon), [lat, lon]);
  const waiting = modes.reportsFreshness === 'none' && online;
  useEffect(() => {
    if (!waiting) return;
    const t = window.setTimeout(() => setLate(true), WAIT_MS);
    return () => clearTimeout(t);
  }, [waiting, late]);
  useEffect(() => () => setWalkPlaces([]), []);
  const list = useMemo(() => modes.reports
    .map((r) => ({ r, d: distanceM(spot, r) }))
    .filter((x) => x.d <= NEAR_M)
    .sort((a, b) => a.d - b.d)
    .slice(0, SHOWN), [modes.reports, spot]);
  const retry = () => {
    setLate(false);
    setWalkPlaces([]);
    setWalkPlaces([spot]);
  };
  const state: 'loading' | 'failed' | 'ready' = modes.reportsFreshness !== 'none' ? 'ready' : waiting && !late ? 'loading' : 'failed';
  return { spot, known, finding: here.state === 'finding', off: here.state === 'off', list, state, retry, reports: modes.reports };
}

export type NearReports = ReturnType<typeof useNearReports>;

/** The streets around with every reported problem pinned: a picture that opens the big map at the same place. */
export function NearReportsMap({ near }: { near: NearReports }) {
  const display = useDisplay();
  const profile = useActiveProfile();
  const fitState = useMemo(() => fitStateFor(profile), [profile]);
  const { lon, lat } = near.spot;
  const [center] = useState(() => ({ lon, lat, zoom: 15 }));
  const sky = useSky(center);
  const modes = useMemo(() => ({ rain: false, floods: [], reports: near.reports }), [near.reports]);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [archives, setArchives] = useState<MapArchives | null>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    const t = window.setTimeout(() => {
      resolveArchives(dataBaseUrl(), undefined, c.signal).then(setArchives, () => c.signal.aborted || setArchives(null));
    }, 0);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, []);

  // The listed problems fill the picture; with none, the streets around the place do.
  const frame = useEffectEvent((on: MapLibreMap) => {
    const xs = [lon, ...near.list.map(({ r }) => r.lon)];
    const ys = [lat, ...near.list.map(({ r }) => r.lat)];
    const { clientWidth: w, clientHeight: h } = on.getContainer();
    on.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: Math.min(64, w / 6, h / 6), maxZoom: 16, duration: 0 });
  });
  const ids = near.list.map(({ r }) => r.id).join();
  useEffect(() => {
    if (!map) return;
    const again = () => frame(map);
    again();
    map.on('resize', again);
    return () => {
      map.off('resize', again);
    };
  }, [map, lon, lat, ids]);

  const off = archives === null || failed;
  return (
    <Link className="r2-card cm-near-map" to={`/#16/${lat.toFixed(4)}/${lon.toFixed(4)}`} data-off={off || undefined}>
      {!off && archives && (
        <MapGuard onFail={() => setFailed(true)}>
          <Suspense fallback={null}>
            <MapView
              theme={display.resolved}
              highContrast={display.highContrast}
              fitState={fitState}
              layers={QUIET}
              archives={archives}
              assetBase={assetBaseUrl()}
              onView={() => undefined}
              onLoadError={() => setFailed(true)}
              onMap={setMap}
              modes={modes}
              center={center}
              still
              sun={sky.sun}
              dusk={display.dusk}
            />
          </Suspense>
        </MapGuard>
      )}
      <span className="r2-mapchip">
        <Icon name="map" />
        <span>{m.civic_near_open()}</span>
      </span>
    </Link>
  );
}

/** The nearest problems in words, each with the page where people say whether it is still there. */
export function NearReportsList({ near }: { near: NearReports }) {
  return (
    <Section
      id="help-near"
      title={near.known ? m.civic_near_title() : m.civic_near_elsewhere()}
      end={!near.known && (
        <button type="button" className="r2-link" disabled={near.finding} onClick={() => void askHere()}>{m.find_use_location()}</button>
      )}
    >
      {!near.known && <p className="r2-sub cm-under">{near.off ? m.place_route_location_error() : m.civic_near_elsewhere_sub()}</p>}
      {near.state === 'loading' ? <LoadingRows count={3} label={m.civic_near_loading()} />
        : near.state === 'failed' ? (
          <ErrorState title={m.civic_near_failed()} onRetry={near.retry}>{m.civic_near_failed_body()}</ErrorState>
        ) : near.list.length ? (
          <Rows rows={near.list.map(({ r, d }) => ({
            key: r.id,
            icon: hazardUi(r.hazard)?.icon ?? 'report',
            tone: 'warn',
            title: hazardUi(r.hazard)?.label() ?? m.map_legend_report_open(),
            sub: near.known ? away(d, compassDirection(near.spot, r)) : reportStanding(r),
            to: `/report/${encodeURIComponent(r.id)}`,
            end: <span className="cm-ask">{m.civic_near_ask()}</span>,
          }))} />
        ) : (
          <div className="r2-card">
            <EmptyState title={near.known ? m.civic_near_none() : m.civic_near_none_elsewhere()} object="report">{m.civic_near_none_body()}</EmptyState>
          </div>
        )}
    </Section>
  );
}
