import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { savedName, useActiveProfile } from '../app/active-profile';
import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import { routeConditions } from '../modes/modes';
import { getModes, useModes } from '../modes/store';
import { avoidStorageKey, personalAvoids } from './avoids';
import { PlaceOptions, pin } from './PlaceOptions';
import { PinMap } from './PinMap';
import { Street, type Target, type Request } from './Street';
import { dataFolder, loadStations, matchStation } from '../places/data';
import { getRecentTrips, recordRecentTrip, subscribeSavedPlaces } from '../places/saved-places';
import { SearchBox } from '../search/SearchBox';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import { createRouter, type Router } from './client';
import { message, reasonText, trip, type Places } from './trip';
import type { CheckId, Profile, Route, RouteResult, LngLat, SegmentRef } from './types';
import { Measures, WalkDetail } from './WalkDetail';

/** Checks the selected card already states in words, so the notice under the map does not repeat them. */
const CARD_CHECK: Partial<Record<string, CheckId>> = { route_why_crossings_no_signal: 'crossing', route_why_has_steps: 'steps' };
const onCard = (route: Route) => route.cautions.flatMap((c) => CARD_CHECK[c.key] ?? []);

function syncTripPlaces(next: Places) {
  trip.places = next;
  delete trip.walk;
}

function Endpoint({ side, places, update }: { side: keyof Places; places: Places; update: (next: Places) => void }) {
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
          <button className="btn btn-quiet" onClick={() => change()}>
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

type Options = {
  profile: Profile;
  departure: string;
  avoids: SegmentRef[];
  avoid: (ref: SegmentRef) => void;
  closer: (p: LngLat, name?: string) => void;
};
function Choices({ from, to, profile, departure, avoids, avoid, closer }: Required<Places> & Options) {
  const [request, setRequest] = useState<Request>();
  const [destination, setDestination] = useState(to);
  const [target, select] = useState<Target>();
  const inspect = useCallback((at: LngLat) => select({ at }), []);

  const [result, setResult] = useState<RouteResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [index, choose] = useState(0);
  const [attempt, retry] = useState(0);
  const same = from.lat === to.lat && from.lon === to.lon;

  useEffect(() => {
    if (same) return;
    const ctrl = new AbortController();
    let router: Router | undefined;
    async function find() {
      const folder = await dataFolder();
      if (ctrl.signal.aborted) return;
      if (!folder) throw new Error('Missing walking data');
      router = createRouter({ dataBaseUrl: folder.replace(/\/+$/, '') });
      const modes = getModes();
      const date = departure ? new Date(departure + '+08:00') : new Date();
      const conditions = routeConditions(profile, modes, date, avoids, from);
      const stations = to.kind === 'station' ? await loadStations() : null;
      const station = stations && (stations.stations.find((s) => s.id === to.id) ?? matchStation(stations, to));
      const entrance = station?.entrances.find((e) => e.stepFree === 'yes');
      const end = entrance ? { ...to, lon: entrance.lon, lat: entrance.lat } : to;
      if (ctrl.signal.aborted) return;
      setDestination(end);
      setRequest({ router, ...conditions });
      const response = await router.route({ from, to: end, ...conditions }, { signal: ctrl.signal });
      if (!ctrl.signal.aborted) setResult(response);
    }
    void find().catch(() => {
      if (!ctrl.signal.aborted) setFailed(true);
    });
    return () => {
      ctrl.abort();
      router?.terminate();
    };
  }, [from, to, profile, same, attempt, departure, avoids]);

  const route = result?.routes[index];
  if (same) return <p role="alert">{m.atlas_trip_same()}</p>;
  if (failed)
    return (
      <div role="alert">
        <p>{m.place_route_error()}</p>
        <button
          className="btn btn-secondary"
          onClick={() => {
            setFailed(false);
            retry(attempt + 1);
          }}
        >
          {m.atlas_trip_retry()}
        </button>
      </div>
    );
  if (!result || !request) return <p role="status">{m.place_route_finding()}</p>;
  const closest = result.unreachable?.closest;
  const street = (
    <Street
      key={JSON.stringify(target)}
      target={target}
      route={route}
      select={select}
      request={request}
      avoid={avoid}
    />
  );
  if (!route || !route.distanceM)
    return (
      <section className="trip-stack">
        <p role="alert">{failure(result, to.name)}</p>
        {result.unreachable?.blockers
          .filter((b) => b.segment)
          .map((b, i) => (
            <button key={i} className="trip-option" onClick={() => select({ at: b.at, segment: b.segment! })}>
              {m.planner_not()} {reasonText(b.reason)}
            </button>
          ))}
        {street}
        {closest && (
          <>
            <h2 className="t-title">{m.planner_closest()}</h2>
            <PinMap center={closest} />
            <button className="btn btn-secondary" onClick={() => closer(closest, closest.street)}>
              {closest.street ? m.planner_instead_street({ street: closest.street }) : m.planner_instead()}
            </button>
          </>
        )}
      </section>
    );

  return (
    <section className="trip-stack">
      <h2 className="t-title">{result.routes.length > 1 ? m.atlas_trip_choices() : m.atlas_trip_walk()}</h2>
      <div>
        {result.routes.map((option, i) => (
          <button
            key={option.kind}
            className="trip-option"
            aria-pressed={i === index}
            onClick={() => {
              choose(i);
              select(undefined);
            }}
          >
            <span className="trip-card">
              <strong>{message(option.nameKey)}</strong>
              <span>{reasonText(option.headline)}</span>
              {option.via && <span className="trip-via">{m.route_card_via({ street: option.via })}</span>}
              {option.cautions.map((c) => (
                <span key={c.key} className="trip-caution">
                  <Icon name="state-problem" size={20} />
                  {reasonText(c)}
                </span>
              ))}
            </span>
            <Measures route={option} />
          </button>
        ))}
      </div>
      {destination !== to && <p>{m.planner_entrance({ name: to.name })}</p>}
      <WalkDetail route={route} from={from} to={destination} inspect={inspect} onCard={onCard(route)} />
      {street}
      {!departure && (
        <Link
          className="btn btn-primary"
          to="/go"
          onClick={() => {
            trip.walk = { from, to: destination, profile, route, avoid: request.avoid };
            recordRecentTrip(from, destination);
          }}
        >
          {m.atlas_trip_open()}
        </Link>
      )}
    </section>
  );
}

export function Component() {
  const profile = useActiveProfile();
  return <Planner key={profile.id} profile={profile} />;
}
function Planner({ profile }: { profile: Profile }) {
  const [places, setPlaces] = useState(() => trip.places);
  const { from, to } = places;
  const [recentTrips, setRecentTrips] = useState(getRecentTrips);
  useEffect(() => subscribeSavedPlaces(() => setRecentTrips(getRecentTrips())), []);
  const [departure, setDeparture] = useState(trip.departure ?? '');
  const [later, setLater] = useState(!!departure);
  const storeKey = avoidStorageKey(profile.id);
  const [avoids, setAvoids] = useState(() => personalAvoids(profile.id));
  const [storageFailed, setStorageFailed] = useState(false);
  function changeAvoid(next: SegmentRef[]) {
    delete trip.walk;
    setAvoids(next);
    try {
      localStorage.setItem(storeKey, JSON.stringify(next));
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }
  const modes = useModes();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  function leave(value: string) {
    setNow(Date.now());
    delete trip.walk;
    trip.departure = value;
    setDeparture(value);
  }
  const valid = !later || new Date(departure + '+08:00').getTime() > now;

  const update = (next: Places) => {
    syncTripPlaces(next);
    setPlaces(next);
  };
  return (
    <section className="folio">
      <header className="folio-heading">
        <h1>{m.atlas_trip_title()}</h1>
        <p>{m.atlas_trip_intro()}</p>
      </header>
      <div className="folio-body trip-stack">
        {recentTrips.length > 0 &&
          (!from && !to ? (
            <section className="trip-recent" aria-labelledby="trip-recent-title">
              <h2 id="trip-recent-title" className="trip-label">
                {m.planner_recent_trips()}
              </h2>
              <div className="trip-recent-list">
                {recentTrips.map((entry) => (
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
                ))}
              </div>
            </section>
          ) : (
            <details className="trip-why">
              <summary>{m.planner_recent_trips()}</summary>
              {recentTrips.map((entry) => (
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
              ))}
            </details>
          ))}
        <div className="trip-stops">
          <Endpoint side="from" places={places} update={update} />
          <Endpoint side="to" places={places} update={update} />
        </div>
        <div className="trip-tools">
          <Link to="/profiles" state={{ fromPlan: true }}>
            {m.atlas_trip_profile()} <strong>{savedName(profile) ?? message(profile.nameKey)}</strong>
          </Link>
          {from && to && (
            <button className="btn btn-quiet" onClick={() => update({ from: to, to: from })}>
              {m.atlas_trip_swap()}
            </button>
          )}
        </div>
        <div className="trip-depart">
          <label>
            <input
              type="checkbox"
              checked={later}
              onChange={(e) => {
                setLater(e.target.checked);
                if (!e.target.checked) leave('');
              }}
            />
            {m.planner_later()}
          </label>
          {later && (
            <>
              <label>
                {m.planner_time()}
                <input type="datetime-local" value={departure} onChange={(e) => leave(e.target.value)} />
              </label>
              {departure && !valid && <p role="alert">{m.planner_past()}</p>}
              <p>{m.planner_laterNote()}</p>
            </>
          )}
        </div>
        {avoids.length > 0 && (
          <div>
            <p>{m.planner_avoiding()}</p>
            <button className="btn btn-quiet" onClick={() => changeAvoid([])}>
              {m.planner_undo()}
            </button>
          </div>
        )}
        {storageFailed && <p role="alert">{m.planner_storage()}</p>}
        {from && to && valid && (
          <Choices
            key={JSON.stringify([from, to, profile, departure, avoids, modes.floods, modes.night.on, modes.rain.on])}
            from={from}
            to={to}
            profile={profile}
            departure={departure}
            avoids={avoids}
            avoid={(ref) => changeAvoid([...avoids, ref])}
            closer={(p, name) => update({ ...places, to: pin(p, name ?? m.planner_closest()) })}
          />
        )}
      </div>
      <aside className="folio-note folio-tip">
        <Turtle state="explaining" />
        <p>{m.atlas_trip_note()}</p>
      </aside>
    </section>
  );
}
