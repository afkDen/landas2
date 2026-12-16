import { useState } from 'react';
import { Link } from 'react-router';
import { savedName, useActiveProfile } from '../app/active-profile';
import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import { Measures, WalkDetail } from '../routing/WalkDetail';
import { message, trip } from '../routing/trip';
import type { Route } from '../routing/types';
import { Turtle } from '../ui/Turtle';

function Streets({ route }: { route: Route }) {
  const streets: { name: string; meters: number }[] = [];
  for (const step of route.steps) {
    const name =
      step.kind === 'crossing'
        ? m.atlas_trip_crossing()
        : step.kind === 'steps'
          ? m.atlas_trip_stairs()
          : step.name || m.atlas_trip_path();
    const last = streets.at(-1);
    if (last?.name === name) last.meters += step.lengthM;
    else streets.push({ name, meters: step.lengthM });
  }
  return (
    <section>
      <h2 className="t-title">{m.atlas_trip_streets()}</h2>
      <ol className="trip-streets">
        {streets.map(({ name, meters }, i) => (
          <li key={i}>
            <span>{name}</span>
            <strong>{formatDistance(meters)}</strong>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Component() {
  const profile = useActiveProfile();
  const [done, setDone] = useState(false);
  const walk = trip.walk;
  if (done || !walk || walk.profile !== profile)
    return (
      <section className="folio">
        <header className="folio-heading">
          <h1>{done ? m.atlas_trip_finish() : m.atlas_trip_walk()}</h1>
        </header>
        <div className="folio-body trip-stack">
          <Turtle size={144} state={done ? 'success' : 'idle'} />
          {!done && <p>{m.atlas_trip_empty()}</p>}
          <Link className="btn btn-primary" to="/plan">
            {m.atlas_trip_title()}
          </Link>
        </div>
      </section>
    );
  const { from, to, route } = walk;
  return (
    <section className="folio">
      <header className="folio-heading">
        <h1>{m.atlas_trip_walk()}</h1>
        <p>{m.atlas_trip_overview()}</p>
      </header>
      <div className="folio-body trip-stack">
        <div className="trip-stops">
          <p className="trip-stop">
            {m.atlas_trip_from()} <strong>{from.name}</strong>
          </p>
          <p className="trip-stop">
            {m.atlas_trip_to()} <strong>{to.name}</strong>
          </p>
        </div>
        <Measures route={route} />
        <WalkDetail {...walk} />
        <Link className="btn btn-secondary" to="/plan">
          {m.atlas_trip_back()}
        </Link>
        <Streets route={route} />
        <button
          className="btn btn-primary"
          onClick={() => {
            delete trip.walk;
            trip.places = {};
            setDone(true);
            window.scrollTo(0, 0);
          }}
        >
          {m.atlas_trip_done()}
        </button>
      </div>
      <aside className="folio-note folio-tip">
        <Turtle state="explaining" />
        <div>
          <h2>{savedName(profile) ?? message(profile.nameKey)}</h2>
          <p>{message(route.headline.key, route.headline.params)}</p>
        </div>
      </aside>
    </section>
  );
}
