import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { savedName, useActiveProfile } from '../app/active-profile';
import { useDisplay } from '../app/display';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import { resolveArchives, type MapArchives } from '../map/archives';
import { dataBaseUrl } from '../map/data-url';
import { applyModes, routeConditions } from '../modes/modes';
import { getModes, setWalkPlaces, useModes } from '../modes/store';
import { routeReportWarnings } from './report-words';
import { useLowData } from '../offline/low-data';
import { dataFolder, loadStations, matchStation } from '../places/data';
import { getRecentTrips, recordRecentTrip, subscribeSavedPlaces } from '../places/saved-places';
import { RouteSketch } from '../places/WalkHere';
import { SearchBox } from '../search/SearchBox';
import type { SearchResult } from '../search/engine';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import { avoidStorageKey, personalAvoids } from './avoids';
import { createRouter, type Router } from './client';
import type { RouteMapHandle } from './inset';
import { PinMap } from './PinMap';
import { PlaceOptions, pin } from './PlaceOptions';
import { Street, type Request, type Target } from './Street';
import { message, reasonText, trip, type Places } from './trip';
import type { CheckId, LngLat, Profile, Route, RouteResult, SegmentRef } from './types';
import { HabiStrip, Measures, WalkDetail } from './WalkDetail';

const SHEET_HEIGHTS = ['peek', 'half', 'full'] as const;
type SheetHeight = (typeof SHEET_HEIGHTS)[number];

/** Checks the selected card already states in words, so the notice under the map does not repeat them. */
const CARD_CHECK: Partial<Record<string, CheckId>> = {
  route_why_crossings_no_signal: 'crossing',
  route_why_has_steps: 'steps',
};
const onCard = (route: Route) => route.cautions.flatMap((c) => CARD_CHECK[c.key] ?? []);

function syncTripPlaces(next: Places) {
  trip.places = next;
  delete trip.walk;
}

function Endpoint({
  side,
  places,
  update,
}: {
  side: keyof Places;
  places: Places;
  update: (next: Places) => void;
}) {
  const field = useRef<HTMLDivElement>(null);
  const place = places[side];
  const other = side === 'to' ? places.from : places.to;
  const near = useMemo<[number, number] | undefined>(() => other && [other.lon, other.lat], [other]);
  const label = side === 'from' ? m.atlas_trip_from() : m.atlas_trip_to();
  const change = (next?: Places['from']) => {
    update({ ...trip.places, [side]: next });
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!active || active === document.body || field.current?.contains(active)) {
        field.current?.querySelector<HTMLElement>(next ? 'button' : 'input')?.focus();
      }
    });
  };
  return (
    <div role="group" aria-label={label} ref={field} className="trip-stop">
      <div className="trip-label">{label}</div>
      {place ? (
        <div className="trip-place">
          <div>
            <strong>{place.name}</strong>
            {place.area && <p>{place.area}</p>}
          </div>
          <button type="button" className="btn btn-quiet" onClick={() => change()}>
            {m.atlas_trip_change()}
            <span className="sr">{label}</span>
          </button>
        </div>
      ) : (
        <SearchBox near={near} onSelect={change} />
      )}
      <PlaceOptions key={place?.id ?? side} place={place} other={other} change={change} />
    </div>
  );
}

/** The no-route message: what is missing first, then where the walker can get to, then what they could change. */
function failure(result: RouteResult, place: string) {
  switch (result.error) {
    case 'passage_unverified':
      return m.planner_unverified();
    case 'too_far':
      return m.atlas_trip_far();
    case 'no_data_at_start':
      return m.atlas_trip_start();
    case 'no_data_at_destination':
      return m.atlas_trip_end();
  }
  const no = result.unreachable;
  if (!no) return m.atlas_trip_near();
  const later = ['plan_no_route_closest', 'plan_no_route_try_hopeful', 'plan_no_route_change_limits'];
  const reasons = no.reasons.filter((r) => !later.includes(r.key)).map(reasonText);
  for (const blocker of no.blockers) reasons.push(reasonText(blocker.reason));
  const closest = no.closest;
  if (closest) {
    // Keep the number and its unit together when the sentence wraps.
    const distance = formatDistance(closest.distanceToDestinationM).replace(' ', '\u00a0');
    reasons.push(
      closest.street
        ? m.atlas_trip_closest_street({ street: closest.street, distance, place })
        : m.atlas_trip_closest({ distance, place }),
    );
  }
  for (const r of no.reasons) if (r.key !== 'plan_no_route_closest' && later.includes(r.key)) reasons.push(reasonText(r));
  return [...new Set(reasons)].join(' ');
}

function formatFocusAttr(at: LngLat): string {
  return `${at.lat.toFixed(6)},${at.lon.toFixed(6)}`;
}

function PlanMap({
  routes,
  selectedIndex,
  focusAt,
  idlePoint,
  label,
  onSelectRoute,
  onInspect,
  inert,
}: {
  routes: Route[];
  selectedIndex: number;
  focusAt: LngLat | null;
  idlePoint: LngLat | null;
  label: string;
  onSelectRoute: (index: number) => void;
  onInspect?: (at: LngLat) => void;
  inert: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handleRef = useRef<RouteMapHandle | null>(null);
  const { resolved, highContrast } = useDisplay();
  const [archives, setArchives] = useState<MapArchives | null | undefined>(undefined);
  const selectedRoute = routes[selectedIndex];
  const lowData = useLowData();
  const online = useOnline();
  // Low-data mode never loads map tiles here: the route sketch stands in. With no signal and nothing to draw yet, the
  // idle map would read streets outside the saved area, so it waits until there is a route.
  const liveMap = !lowData && (online || routes.length > 0);

  const latest = useRef({
    routes,
    selectedIndex,
    focusAt,
    idlePoint,
    resolved,
    highContrast,
    onSelectRoute,
    onInspect,
  });
  useLayoutEffect(() => {
    latest.current = {
      routes,
      selectedIndex,
      focusAt,
      idlePoint,
      resolved,
      highContrast,
      onSelectRoute,
      onInspect,
    };
  });

  useEffect(() => {
    if (!liveMap) return;
    const ctrl = new AbortController();
    resolveArchives(dataBaseUrl(), undefined, ctrl.signal)
      .then((found) => {
        if (!ctrl.signal.aborted) setArchives(found);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setArchives(null);
      });
    return () => ctrl.abort();
  }, [liveMap]);

  useEffect(() => {
    if (!liveMap || !archives || !host.current) return;
    const ctrl = new AbortController();
    let mountedHandle: RouteMapHandle | null = null;
    async function mount() {
      const { createRouteMap } = await import('./inset');
      if (ctrl.signal.aborted || !host.current) return;
      const cur = latest.current;
      mountedHandle = createRouteMap({
        container: host.current,
        archives: archives!,
        theme: cur.resolved,
        highContrast: cur.highContrast,
        routes: cur.routes,
        selectedIndex: cur.selectedIndex,
        idlePoint: cur.idlePoint,
        focusAt: cur.focusAt,
        interactive: true,
        onSelectRoute: (idx) => latest.current.onSelectRoute(idx),
        onInspect: (at) => latest.current.onInspect?.(at),
      });
      handleRef.current = mountedHandle;
    }
    void mount().catch(() => {});
    return () => {
      ctrl.abort();
      handleRef.current = null;
      mountedHandle?.dispose();
    };
  }, [archives, liveMap]);

  useEffect(() => {
    handleRef.current?.update({ routes, selectedIndex, idlePoint });
  }, [routes, selectedIndex, idlePoint]);

  useEffect(() => {
    handleRef.current?.setFocus(focusAt);
    const el = host.current;
    if (!el) return;
    if (focusAt) el.setAttribute('data-focus', formatFocusAttr(focusAt));
    else el.removeAttribute('data-focus');
  }, [focusAt]);

  useEffect(() => {
    handleRef.current?.setTheme(resolved, highContrast);
  }, [resolved, highContrast]);

  return (
    <div className="plan-map-pane" inert={inert || undefined}>
      {routes.length > 0 && <p className="trip-map-help">{m.planner_inspect()}</p>}
      <div
        className={routes.length > 0 ? 'trip-inset' : 'trip-inset planner-map-idle'}
        role="img"
        aria-label={label}
      >
        {selectedRoute && <RouteSketch geometry={selectedRoute.geometry} label={label} />}
        {liveMap && <div ref={host} aria-hidden="true" className="trip-map" data-interactive="true" />}
      </div>
      {routes.length === 0 &&
        (liveMap ? (
          <p className="plan-map-hint" role="note">
            {m.planner_map_idle_hint()}
          </p>
        ) : (
          // No live map to sit on: the turtle and the hint fill the pane instead of a blank field.
          <div className="plan-map-rest">
            <Turtle state="explaining" moving={false} />
            <p className="plan-map-hint" role="note">
              {m.planner_map_idle_hint()}
              {lowData && <span className="plan-map-hint-sub">{m.offline_lowdata_on_note()}</span>}
            </p>
          </div>
        ))}
      {routes.length > 0 ? (
        <a
          className="trip-credit"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
        >
          {m.app_credit_osm()}
        </a>
      ) : (
        liveMap && (
          <div className="maplibregl-ctrl-attrib plan-idle-credit">
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
              {m.app_credit_osm()}
            </a>
          </div>
        )
      )}
    </div>
  );
}

interface PlanState {
  key: string;
  result: RouteResult | null;
  failed: boolean;
  request?: Request;
  destination: SearchResult;
}

export function Component() {
  const profile = useActiveProfile();
  return <Planner key={profile.id} profile={profile} />;
}

function Planner({ profile }: { profile: Profile }) {
  const shellRef = useRef<HTMLDivElement>(null);
  const sheetBodyRef = useRef<HTMLDivElement>(null);
  const choicesRef = useRef<HTMLElement>(null);
  const dragStartY = useRef<number | null>(null);

  const [places, setPlaces] = useState(() => trip.places);
  const { from, to } = places;
  const [recentTrips, setRecentTrips] = useState(getRecentTrips);
  useEffect(() => subscribeSavedPlaces(() => setRecentTrips(getRecentTrips())), []);
  const [departure, setDeparture] = useState(trip.departure ?? '');
  const [later, setLater] = useState(!!departure);
  const storeKey = avoidStorageKey(profile.id);
  const [avoids, setAvoids] = useState(() => personalAvoids(profile.id));
  const [storageFailed, setStorageFailed] = useState(false);

  const modes = useModes();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const [isPhone, setIsPhone] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 959px)').matches : false,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 959px)');
    const onChange = () => setIsPhone(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useLayoutEffect(() => {
    const shell = shellRef.current;
    const header = document.querySelector<HTMLElement>('.app-header');
    if (!shell || !header) return;
    const sync = () => {
      shell.style.setProperty('--nav-h', `${Math.round(header.getBoundingClientRect().height)}px`);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(header);
    return () => ro.disconnect();
  }, []);

  const [sheetHeight, setSheetHeight] = useState<SheetHeight>('full');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [focusAt, setFocusAt] = useState<LngLat | null>(null);
  const [target, setTarget] = useState<Target | undefined>(undefined);
  const [attempt, retry] = useState(0);
  const [plan, setPlan] = useState<PlanState | null>(null);

  function leave(value: string) {
    setNow(Date.now());
    delete trip.walk;
    trip.departure = value;
    setDeparture(value);
  }

  // The reports along a walk between the two places count for the router and the warnings.
  useEffect(() => {
    setWalkPlaces(from && to ? [from, to] : []);
  }, [from, to]);
  useEffect(() => () => setWalkPlaces([]), []);
  /** Reports the router acts on, as a key: a new or cleared report finds the routes again. */
  const reportsKey = modes.reports.map((r) => `${r.id}${r.confirmed ? '+' : '-'}`).join(';');

  const valid = !later || new Date(departure + '+08:00').getTime() > now;
  const same = !!(from && to && from.lat === to.lat && from.lon === to.lon);
  const readyToRoute = !!(from && to && valid && !same);
  const queryKey = useMemo(
    () =>
      readyToRoute
        ? JSON.stringify([from, to, profile.id, departure, avoids, modes.floods, reportsKey, modes.night.on, modes.rain.on, attempt])
        : '',
    [readyToRoute, from, to, profile.id, departure, avoids, modes.floods, reportsKey, modes.night.on, modes.rain.on, attempt],
  );

  useEffect(() => {
    if (!readyToRoute || !from || !to) return;
    const ctrl = new AbortController();
    let router: Router | undefined;
    const activeKey = queryKey;
    async function find() {
      const folder = await dataFolder();
      if (ctrl.signal.aborted) return;
      if (!folder) throw new Error('Missing walking data');
      router = createRouter({ dataBaseUrl: folder.replace(/\/+$/, '') });
      const currentModes = getModes();
      const date = departure ? new Date(departure + '+08:00') : new Date();
      const conditions = routeConditions(profile, currentModes, date, avoids, from!);
      const stations = to!.kind === 'station' ? await loadStations() : null;
      const station = stations && (stations.stations.find((s) => s.id === to!.id) ?? matchStation(stations, to!));
      const entrance = station?.entrances.find((e) => e.stepFree === 'yes');
      const end = entrance ? { ...to!, lon: entrance.lon, lat: entrance.lat } : to!;
      if (ctrl.signal.aborted) return;
      const request: Request = { router, ...conditions };
      const response = await router.route({ from: from!, to: end, ...conditions }, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setPlan({ key: activeKey, result: response, failed: false, request, destination: end });
      setSelectedIndex(0);
      setFocusAt(null);
      setTarget(undefined);
      setSheetHeight(response.routes.length > 0 ? 'half' : 'full');
      if (response.routes.length > 0 && window.matchMedia('(max-width: 959px)').matches) {
        requestAnimationFrame(() => {
          const body = sheetBodyRef.current;
          const choices = choicesRef.current;
          if (body && choices) body.scrollTop = Math.max(0, choices.offsetTop - 12);
        });
      }
    }
    void find().catch(() => {
      if (!ctrl.signal.aborted) {
        setPlan({ key: activeKey, result: null, failed: true, destination: to });
        setSheetHeight('full');
      }
    });
    return () => {
      ctrl.abort();
      router?.terminate();
    };
  }, [readyToRoute, queryKey, from, to, profile, departure, avoids]);

  const activePlan = readyToRoute && plan?.key === queryKey ? plan : null;
  const routes = useMemo(() => activePlan?.result?.routes ?? [], [activePlan]);
  const safeIndex = routes.length > 0 ? Math.min(selectedIndex, routes.length - 1) : 0;
  const route = routes[safeIndex];

  const update = (next: Places) => {
    syncTripPlaces(next);
    setPlaces(next);
    setSelectedIndex(0);
    setFocusAt(null);
    setTarget(undefined);
    if (!next.from || !next.to) setSheetHeight('full');
  };

  function changeAvoid(next: SegmentRef[]) {
    delete trip.walk;
    setAvoids(next);
    setSelectedIndex(0);
    setFocusAt(null);
    setTarget(undefined);
    try {
      localStorage.setItem(storeKey, JSON.stringify(next));
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }

  const inspectAt = useCallback((at: LngLat) => {
    setTarget({ at });
    setFocusAt(at);
    setSheetHeight((prev) => (prev === 'peek' ? 'half' : prev));
  }, []);

  const inspectCell = useCallback((nextTarget: { at: LngLat; segment: SegmentRef }) => {
    setTarget(nextTarget);
    setFocusAt(nextTarget.at);
    setSheetHeight((prev) => (prev === 'peek' ? 'half' : prev));
  }, []);

  const selectRoute = useCallback((idx: number) => {
    setSelectedIndex(idx);
    setTarget(undefined);
    setFocusAt(null);
  }, []);

  const sheetIdx = SHEET_HEIGHTS.indexOf(sheetHeight);
  const resizeSheet = (delta: number) => {
    const next = SHEET_HEIGHTS[sheetIdx + delta];
    if (next) setSheetHeight(next);
  };

  const idlePoint = useMemo<LngLat | null>(() => {
    if (routes.length > 0) return null;
    const p = from ?? to;
    return p ? { lon: p.lon, lat: p.lat } : null;
  }, [routes.length, from, to]);

  const mapLabel =
    from && to ? m.atlas_trip_sketch({ start: from.name, end: to.name }) : m.planner_map_route_aria();

  const recentMarkup = (list: typeof recentTrips) =>
    list.map((entry) => (
      <button
        key={`${entry.from.id}|${entry.to.id}`}
        type="button"
        className="trip-option"
        onClick={() => update({ from: entry.from, to: entry.to })}
      >
        <span className="trip-card">
          <strong>{entry.from.name}</strong>
          <span>{m.planner_recent_to({ name: entry.to.name })}</span>
        </span>
      </button>
    ));

  const closest = activePlan?.result?.unreachable?.closest;
  const hasRoutes = routes.length > 0;
  const showingRoutes = readyToRoute && !!activePlan && !activePlan.failed && hasRoutes && !!route && route.distanceM > 0;

  return (
    <div ref={shellRef} className="plan-shell" data-sheet={sheetHeight}>
      <section className="plan-sheet" data-height={sheetHeight} aria-label={m.atlas_trip_title()}>
        <div className="plan-sheet-tools">
          <button
            type="button"
            className="btn btn-quiet plan-resize"
            aria-disabled={!SHEET_HEIGHTS[sheetIdx - 1]}
            onClick={() => resizeSheet(-1)}
          >
            <Icon name="back" size={16} />
            <span>{m.planner_sheet_shrink()}</span>
          </button>
          <div
            className="plan-grip"
            aria-hidden="true"
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button > 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              dragStartY.current = event.clientY;
            }}
            onPointerUp={(event) => {
              if (!event.isPrimary || dragStartY.current === null) return;
              const travel = dragStartY.current - event.clientY;
              dragStartY.current = null;
              if (Math.abs(travel) >= 24) resizeSheet(Math.sign(travel));
            }}
            onPointerCancel={() => {
              dragStartY.current = null;
            }}
          />
          <button
            type="button"
            className="btn btn-quiet plan-resize"
            aria-disabled={!SHEET_HEIGHTS[sheetIdx + 1]}
            onClick={() => resizeSheet(1)}
          >
            <span>{m.planner_sheet_expand()}</span>
            <Icon name="back" size={16} />
          </button>
        </div>

        <div ref={sheetBodyRef} className="plan-sheet-body">
          <header className="plan-head">
            <h1>{m.atlas_trip_title()}</h1>
            {!showingRoutes && <p>{m.atlas_trip_intro()}</p>}
          </header>

          <div className="trip-stack">
            {recentTrips.length > 0 && !from && !to && (
              <section className="trip-recent" aria-labelledby="trip-recent-title">
                <h2 id="trip-recent-title" className="trip-label">
                  {m.planner_recent_trips()}
                </h2>
                <div className="trip-recent-list">{recentMarkup(recentTrips)}</div>
              </section>
            )}

            <div className="trip-stops" data-compact={showingRoutes ? 'true' : undefined}>
              <Endpoint side="from" places={places} update={update} />
              <Endpoint side="to" places={places} update={update} />
            </div>

            <div className="trip-tools">
              <Link to="/profiles" state={{ fromPlan: true }}>
                {m.atlas_trip_profile()} <strong>{savedName(profile) ?? message(profile.nameKey)}</strong>
              </Link>
              {from && to && (
                <button type="button" className="btn btn-quiet" onClick={() => update({ from: to, to: from })}>
                  {m.atlas_trip_swap()}
                </button>
              )}
              <label className="trip-later-toggle">
                <input
                  type="checkbox"
                  checked={later}
                  onChange={(e) => {
                    setLater(e.target.checked);
                    if (!e.target.checked) leave('');
                  }}
                />
                <span>{m.planner_later()}</span>
              </label>
            </div>

            {later && (
              <div className="trip-depart">
                <label>
                  {m.planner_time()}
                  <input type="datetime-local" value={departure} onChange={(e) => leave(e.target.value)} />
                </label>
                {departure && !valid && <p role="alert">{m.planner_past()}</p>}
                <p>{m.planner_laterNote()}</p>
              </div>
            )}

            {avoids.length > 0 && (
              <div className="trip-avoid-bar">
                <p>{m.planner_avoiding()}</p>
                <button type="button" className="btn btn-quiet" onClick={() => changeAvoid([])}>
                  {m.planner_undo()}
                </button>
              </div>
            )}

            {storageFailed && <p role="alert">{m.planner_storage()}</p>}

            {from && to && valid && (
              <>
                {same && <p role="alert">{m.atlas_trip_same()}</p>}
                {!same && activePlan?.failed && (
                  <div role="alert">
                    <p>{m.place_route_error()}</p>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => retry((n) => n + 1)}
                    >
                      {m.atlas_trip_retry()}
                    </button>
                  </div>
                )}
                {!same && !activePlan && <p role="status">{m.place_route_finding()}</p>}
                {!same && activePlan && !activePlan.failed && activePlan.result && activePlan.request && (
                  <>
                    {!route || !route.distanceM ? (
                      <section className="trip-stack">
                        <p role="alert">{failure(activePlan.result, to.name)}</p>
                        {activePlan.result.unreachable?.blockers
                          .filter((b) => b.segment)
                          .map((b, i) => (
                            <button
                              key={i}
                              type="button"
                              className="trip-option"
                              onClick={() => setTarget({ at: b.at, segment: b.segment! })}
                            >
                              {m.planner_not()} {reasonText(b.reason)}
                            </button>
                          ))}
                        <Street
                          key={JSON.stringify(target)}
                          target={target}
                          route={route}
                          select={setTarget}
                          request={activePlan.request}
                          avoid={(ref) => changeAvoid([...avoids, ref])}
                        />
                        {closest && (
                          <>
                            <h2 className="t-title">{m.planner_closest()}</h2>
                            <PinMap center={closest} />
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() =>
                                update({ ...places, to: pin(closest, closest.street ?? m.planner_closest()) })
                              }
                            >
                              {closest.street
                                ? m.planner_instead_street({ street: closest.street })
                                : m.planner_instead()}
                            </button>
                          </>
                        )}
                      </section>
                    ) : (
                      <section ref={choicesRef} className="trip-stack" aria-labelledby="plan-choices-title">
                        <h2 id="plan-choices-title" className="t-title">
                          {routes.length > 1 ? m.atlas_trip_choices() : m.atlas_trip_walk()}
                        </h2>
                        <div className="trip-choices">
                          {routes.map((option, i) => {
                            const selected = i === safeIndex;
                            // At most two reported problems on the card face; the walk detail lists them all.
                            const reported = routeReportWarnings(option, modes.reports, applyModes(profile, modes, new Date())).slice(0, 2);
                            return (
                              <div key={option.kind} className="trip-choice" data-selected={selected ? 'true' : undefined}>
                                <button
                                  type="button"
                                  className="trip-option"
                                  aria-pressed={selected}
                                  onClick={() => selectRoute(i)}
                                >
                                  <span className="trip-card">
                                    <strong>{message(option.nameKey)}</strong>
                                    <span>{reasonText(option.headline)}</span>
                                    {option.via && (
                                      <span className="trip-via">{m.route_card_via({ street: option.via })}</span>
                                    )}
                                    {option.cautions.map((c) => (
                                      <span key={c.key} className="trip-caution">
                                        <Icon name="state-problem" size={20} />
                                        {reasonText(c)}
                                      </span>
                                    ))}
                                    {reported.map((text) => (
                                      <span key={text} className="trip-caution trip-caution-report">
                                        <Icon name="report" size={20} />
                                        {text}
                                      </span>
                                    ))}
                                  </span>
                                  <Measures route={option} />
                                </button>
                                {selected && (
                                  <HabiStrip
                                    key={`${option.kind}-${option.distanceM}-${option.geometry.length}`}
                                    route={option}
                                    onFocusCell={setFocusAt}
                                    onInspectCell={inspectCell}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {activePlan.destination !== to && <p>{m.planner_entrance({ name: to.name })}</p>}
                        <WalkDetail
                          hideMap
                          route={route}
                          from={from}
                          to={activePlan.destination}
                          inspect={inspectAt}
                          onCard={onCard(route)}
                          profile={profile}
                        />
                        <Street
                          key={JSON.stringify(target)}
                          target={target}
                          route={route}
                          select={setTarget}
                          request={activePlan.request}
                          avoid={(ref) => changeAvoid([...avoids, ref])}
                        />
                        {!departure && (
                          <Link
                            className="btn btn-primary"
                            to="/go"
                            onClick={() => {
                              trip.walk = {
                                from,
                                to: activePlan.destination,
                                profile,
                                route,
                                avoid: activePlan.request!.avoid,
                              };
                              recordRecentTrip(from, activePlan.destination);
                            }}
                          >
                            {m.atlas_trip_open()}
                          </Link>
                        )}
                      </section>
                    )}
                  </>
                )}
              </>
            )}

            {recentTrips.length > 0 && (from || to) && (
              <details className="trip-why">
                <summary>{m.planner_recent_trips()}</summary>
                {recentMarkup(recentTrips)}
              </details>
            )}

            <aside className="folio-note folio-tip">
              <Turtle state="explaining" />
              <p>{m.atlas_trip_note()}</p>
            </aside>
          </div>
        </div>
      </section>

      <PlanMap
        routes={routes}
        selectedIndex={safeIndex}
        focusAt={focusAt}
        idlePoint={idlePoint}
        label={mapLabel}
        onSelectRoute={selectRoute}
        onInspect={showingRoutes ? inspectAt : undefined}
        inert={isPhone && sheetHeight === 'full'}
      />
    </div>
  );
}
