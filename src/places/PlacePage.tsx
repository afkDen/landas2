import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import { m } from '../i18n';
import { formatLongDate } from '../i18n/format';
import { kindIcon, kindLabel } from '../search/kinds';
import { Icon } from '../ui/Icon';
import { STOP_KINDS, type StopKind, loadStations, loadStops, matchStation } from './data';
import type { PlaceHint } from './links';
import { PlanLink } from '../routing/PlaceOptions';
import { WalkHere } from './WalkHere';
import './places.css';

const STOP_LABEL: Record<StopKind, () => string> = {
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
const STOP_ICON: Record<StopKind, string> = {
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
const isStopKind = (k: string): k is StopKind => (STOP_KINDS as readonly string[]).includes(k);

type Resolved = { place: PlaceHint; covered?: boolean | null; extractDate?: string | null } | null | undefined;

/**
 * /place/:id — a place from search or the map: a rest stop, a transit stop, or any named place. One headline, the
 * facts a walker needs in plain words, one primary action ("Walk here") and the source behind More info.
 * A rail station of LRT-1, LRT-2 or MRT-3 opens its station page instead.
 */
export function Component() {
  const { id = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const hint = (location.state as { place?: PlaceHint } | null)?.place;
  const [resolved, setResolved] = useState<Resolved>(undefined);
  const [station, setStation] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const stops = /^[nwr]\d+$/.test(id) ? await loadStops() : null;
      const stop = stops?.byRef.get(id);
      const place: PlaceHint | undefined =
        hint && hint.id === id
          ? hint
          : stop
            ? { id, name: stop.name, kind: stop.kind, lon: stop.lon, lat: stop.lat, stepFree: stop.stepFree }
            : undefined;
      if (!live) return;
      if (!place) return setResolved(null);
      if (place.kind === 'station') {
        const s = matchStation(await loadStations(), place);
        if (!live) return;
        if (s) return setStation(s.id);
      }
      setResolved({ place, covered: stop?.covered ?? null, extractDate: stops?.extractDate ?? null });
    })();
    return () => {
      live = false;
    };
  }, [id, hint]);

  if (station) return <Navigate to={`/station/${station}`} replace />;
  const back = (
    <button
      type="button"
      className="btn btn-quiet plc-back"
      onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
    >
      <Icon name="back" />
      <span>{m.place_back_button()}</span>
    </button>
  );
  if (resolved === undefined) {
    return (
      <section className="plc" aria-busy="true">
        {back}
        <p className="plc-quiet" role="status">
          {m.place_loading()}
        </p>
      </section>
    );
  }
  if (resolved === null) {
    return (
      <section className="plc" aria-labelledby="plc-title">
        {back}
        <h1 id="plc-title">{m.place_not_found_title()}</h1>
        <p>{m.place_not_found_body()}</p>
        <Link to="/search" className="btn btn-secondary">
          {m.place_search_link()}
        </Link>
      </section>
    );
  }

  const { place, covered, extractDate } = resolved;
  const stopKind = isStopKind(place.kind) ? place.kind : null;
  const label = stopKind ? STOP_LABEL[stopKind]() : kindLabel(place.kind);
  const icon = stopKind ? STOP_ICON[stopKind] : kindIcon(place.kind);
  const title = place.name || label;
  const step = place.stepFree === 'yes' || place.stepFree === 'no' ? place.stepFree : 'unknown';
  const facts: string[] = [];
  if (stopKind === 'toilets') {
    facts.push(
      {
        yes: m.place_toilet_wheelchair_yes,
        no: m.place_toilet_wheelchair_no,
        unknown: m.place_toilet_wheelchair_unknown,
      }[step](),
    );
  } else if (stopKind) {
    facts.push(
      { yes: m.place_stop_step_free_yes, no: m.place_stop_step_free_no, unknown: m.place_stop_step_free_unknown }[
        step
      ](),
    );
  } else {
    facts.push(
      {
        yes: m.place_entrance_step_free_yes,
        no: m.place_entrance_step_free_no,
        unknown: m.place_entrance_unknown,
      }[step](),
    );
  }
  if (covered) facts.push(m.place_covered_yes());

  return (
    <section className="plc folio" aria-labelledby="plc-title">
      <header className="folio-heading">
        {back}
        <div className="plc-head">
          <span className="plc-plate" aria-hidden="true">
            <Icon name={icon} />
          </span>
          <div>
            <h1 id="plc-title">{title}</h1>
            <p className="plc-sub">{place.name ? label : (place.area ?? '')}</p>
          </div>
        </div>
      </header>
      <div className="folio-body">
        <p className={`plc-state plc-state-${step}`} data-testid="place-entrance-state">
          <Icon name={step === 'yes' ? 'state-ok' : step === 'no' ? 'state-problem' : 'state-unknown'} size={20} />
          <span>{facts[0]}</span>
        </p>
        {facts.slice(1).map((f) => (
          <p key={f}>{f}</p>
        ))}
        <WalkHere to={{ lon: place.lon, lat: place.lat }} placeName={title} />
        <div className="plc-links">
          <PlanLink place={{ ...place, name: title }} />
          <Link className="plc-link" to={`/#18/${place.lat.toFixed(5)}/${place.lon.toFixed(5)}`}>
            <Icon name="place" size={20} />
            {m.place_show_on_map_link()}
          </Link>
        </div>
        <Disclosure label={m.place_more_button()}>
          <p>{m.place_more_source_body()}</p>
          {extractDate && (
            <p>{m.place_more_checked_body({ date: formatLongDate(new Date(`${extractDate}T00:00:00+08:00`)) })}</p>
          )}
        </Disclosure>
      </div>
    </section>
  );
}
