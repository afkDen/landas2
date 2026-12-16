import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { savedName, useActiveProfile } from '../app/active-profile';
import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import { routeConditions } from '../modes/modes';
import { getModes } from '../modes/store';
import { dataFolder } from '../places/data';
import { SearchBox } from '../search/SearchBox';
import { Turtle } from '../ui/Turtle';
import { createRouter, type Router } from './client';
import { message, reasonText, trip, type Places } from './trip';
import type { Profile, RouteResult } from './types';
import { Measures, WalkDetail } from './WalkDetail';

function Endpoint({ side, places, update }: { side: keyof Places; places: Places; update: (next: Places) => void }) {
  const field = useRef<HTMLDivElement>(null);
  const place = places[side];
  const other = side === 'to' ? places.from : places.to;
  const near = useMemo<[number, number] | undefined>(() => other && [other.lon, other.lat], [other]);
  const label = side === 'from' ? m.atlas_trip_from() : m.atlas_trip_to();
  const change = (next?: Places['from']) => {
    update({ ...places, [side]: next });
    requestAnimationFrame(() => field.current?.querySelector<HTMLElement>(next ? 'button' : 'input')?.focus());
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
    </div>
  );
}

function failure(result: RouteResult) {
  switch (result.error) {
    case 'too_far':
      return m.atlas_trip_far();
    case 'no_data_at_start':
      return m.atlas_trip_start();
    case 'no_data_at_destination':
      return m.atlas_trip_end();
  }
  const no = result.unreachable;
  if (!no) return m.atlas_trip_near();
  const reasons = no.reasons
    .filter(
      (r) => !['plan_no_route_closest', 'plan_no_route_try_hopeful', 'plan_no_route_change_limits'].includes(r.key),
    )
    .map(reasonText);
  for (const blocker of no.blockers) reasons.push(reasonText(blocker.reason));
  if (no.closest) reasons.push(m.atlas_trip_closest({ distance: formatDistance(no.closest.distanceToDestinationM) }));
  return [...new Set(reasons)].join(' ');
}

function Choices({ from, to, profile }: Required<Places> & { profile: Profile }) {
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
      const response = await router.route(
        { from, to, ...routeConditions(profile, modes, new Date()) },
        { signal: ctrl.signal },
      );
      if (!ctrl.signal.aborted) setResult(response);
    }
    void find().catch(() => {
      if (!ctrl.signal.aborted) setFailed(true);
    });
    return () => {
      ctrl.abort();
      router?.terminate();
    };
  }, [from, to, profile, same, attempt]);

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
  if (!result) return <p role="status">{m.place_route_finding()}</p>;
  if (!route || !route.distanceM) return <p role="alert">{failure(result)}</p>;

  return (
    <section className="trip-stack">
      <h2 className="t-title">{result.routes.length > 1 ? m.atlas_trip_choices() : m.atlas_trip_walk()}</h2>
      <div>
        {result.routes.map((option, i) => (
          <button key={option.kind} className="trip-option" aria-pressed={i === index} onClick={() => choose(i)}>
            <span>
              <strong>{message(option.nameKey)}</strong>
              <br />
              {reasonText(option.headline)}
            </span>
            <Measures route={option} />
          </button>
        ))}
      </div>
      <WalkDetail route={route} from={from} to={to} />
      <Link
        className="btn btn-primary"
        to="/go"
        onClick={() => {
          trip.walk = { from, to, profile, route };
        }}
      >
        {m.atlas_trip_open()}
      </Link>
    </section>
  );
}

export function Component() {
  const [places, setPlaces] = useState(trip.places);
  const profile = useActiveProfile();
  const { from, to } = places;
  const update = (next: Places) => {
    trip.places = next;
    delete trip.walk;
    setPlaces(next);
  };
  return (
    <section className="folio">
      <header className="folio-heading">
        <h1>{m.atlas_trip_title()}</h1>
        <p>{m.atlas_trip_intro()}</p>
      </header>
      <div className="folio-body trip-stack">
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
        {from && to && (
          <Choices key={JSON.stringify([from.id, to.id, profile])} from={from} to={to} profile={profile} />
        )}
      </div>
      <aside className="folio-note folio-tip">
        <Turtle state="explaining" />
        <p>{m.atlas_trip_note()}</p>
      </aside>
    </section>
  );
}
