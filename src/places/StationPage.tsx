import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../account/api';
import { Disclosure } from '../account/Disclosure';
import { m } from '../i18n';
import { formatClock, formatLongDate } from '../i18n/format';
import { Icon } from '../ui/Icon';
import { loadStations } from './data';
import { StaffPanel, facilityLabel } from './StaffPanel';
import type { Known, Station, StationFacility, StationsData } from './stations-types';
import { type FacilityState, type FacilityStatus, needsCaution, readStatus, upcomingRepair } from './status';
import { PlanLink } from '../routing/PlaceOptions';
import { WalkHere } from './WalkHere';
import './places.css';

export interface StatusResponse {
  facilities: Record<string, FacilityStatus>;
  signedIn: boolean;
  canManage: boolean;
}

/** "20 December" in Manila time (dates on walker screens carry no year or clock). */
export const dayMonth = (d: Date) =>
  new Intl.DateTimeFormat('en-PH', { day: 'numeric', month: 'long', timeZone: 'Asia/Manila' }).format(d);
const when = (iso: string) => {
  const d = new Date(iso);
  return `${formatLongDate(d)}, ${formatClock(d)}`;
};
const sourceDate = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric', timeZone: 'Asia/Manila' }).format(
        new Date(`${iso}T00:00:00+08:00`),
      )
    : null;

export const facilityName = (f: StationFacility) => facilityLabel(f.kind);

function statusWords(s: FacilityState): string {
  switch (s.state) {
    case 'working':
      return m.station_status_working();
    case 'not_working':
      return m.station_status_not_working();
    case 'closed':
      return m.station_status_closed({ date: dayMonth(s.until) });
    default:
      return s.stale ? m.station_status_stale() : m.station_status_unknown();
  }
}
const stateIcon = (s: FacilityState) =>
  s.state === 'working' ? 'state-ok' : s.state === 'unknown' ? 'state-unknown' : 'state-problem';
const stateClass = (s: FacilityState) => (s.state === 'working' ? 'yes' : s.state === 'unknown' ? 'unknown' : 'no');

/** The one headline about getting to the trains without stairs (docs/VOICE.md §7.3). */
export function stationHeadline(
  station: Station,
  states: Map<string, FacilityState>,
): { text: string; state: 'yes' | 'no' | 'unknown'; caution: string | null } {
  const lifts = station.facilities
    .filter((f) => f.kind === 'elevator')
    .map((f) => states.get(f.id) ?? { state: 'unknown' as const, stale: false });
  if (!lifts.length) {
    if (station.stepFree === 'no')
      return { text: m.station_headline_no_elevator(), state: 'no', caution: m.station_headline_no_elevator() };
    return { text: m.station_headline_elevator_unknown(), state: 'unknown', caution: m.station_caution_body() };
  }
  if (lifts.some((s) => s.state === 'working'))
    return { text: m.station_headline_working(), state: 'yes', caution: null };
  const caution = m.place_route_caution();
  // Report a problem only when every elevator is known to be down; one closed among unknown ones is still unknown.
  const down = lifts.filter((s) => s.state === 'closed' || s.state === 'not_working');
  if (down.length === lifts.length) {
    const closed = down.find((s): s is Extract<FacilityState, { state: 'closed' }> => s.state === 'closed');
    if (closed && down.every((s) => s.state === 'closed'))
      return { text: m.station_headline_closed({ date: dayMonth(closed.until) }), state: 'no', caution };
    return { text: m.station_headline_not_working(), state: 'no', caution };
  }
  if (lifts.some((s) => s.state === 'unknown' && s.stale))
    return { text: m.station_headline_stale(), state: 'unknown', caution };
  return { text: m.station_headline_unknown(), state: 'unknown', caution };
}

const UNKNOWN: Known = 'unknown';
const stepWord = (k: Known) =>
  ({ yes: m.place_step_free_yes, no: m.place_step_free_no, unknown: m.place_step_free_unknown })[k]();

/**
 * /station/:id — an LRT-1, LRT-2 or MRT-3 station (SPEC AC17). Headline: can I reach the trains without stairs
 * today? Then the one primary action, the elevators and escalators with today's status (walkers can say if one
 * works), the entrances, and everything else behind More info. Station staff get their own panel.
 */
export function Component() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<StationsData | null>(null);
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    void loadStations().then(setData);
  }, []);
  const station = data?.stations.find((s) => s.id === id) ?? null;

  const refresh = useCallback(
    () =>
      api<StatusResponse>('GET', `/api/stations/${encodeURIComponent(id)}/status`).then(
        (s) => {
          setStatus(s);
          setOffline(false);
          setNow(new Date());
        },
        () => {
          setOffline(true);
          setNow(new Date());
        },
      ),
    [id],
  );
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const states = useMemo(() => {
    const out = new Map<string, FacilityState>();
    for (const f of station?.facilities ?? []) out.set(f.id, readStatus(status?.facilities[f.id], now));
    return out;
  }, [station, status, now]);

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
  if (!data) {
    return (
      <section className="plc" aria-busy="true">
        {back}
        <p className="plc-quiet" role="status">
          {m.place_loading()}
        </p>
      </section>
    );
  }
  if (!station) {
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

  const head = stationHeadline(station, states);
  // Elevators first: they are what decides a step-free trip.
  const ORDER = { elevator: 0, ramp: 1, escalator: 2, toilet: 3 } as const;
  const lifts = station.facilities.filter((f) => f.kind !== 'toilet').sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  const toilets = station.facilities.filter((f) => f.kind === 'toilet');
  // Walk to a step-free entrance when one is known, else to an elevator or any entrance on the map, else to the
  // station itself (its point can sit over the road, where no walk ends).
  const lift = station.facilities.find((f) => f.kind === 'elevator' && f.lon !== null && f.lat !== null);
  const target =
    station.entrances.find((e) => e.stepFree === 'yes') ??
    (lift ? { lon: lift.lon!, lat: lift.lat! } : undefined) ??
    station.entrances[0] ??
    station;
  const line = data.lines[station.line];
  const sources = [...new Set([...station.sources, ...station.facilities.flatMap((f) => f.sources), ...line.sources])];

  return (
    <section className="plc folio" aria-labelledby="plc-title" data-station={station.id}>
      <header className="folio-heading">
        {back}
        <div className="plc-head">
          <span className="plc-plate" aria-hidden="true">
            <Icon name="station" />
          </span>
          <div>
            <h1 id="plc-title">{station.name}</h1>
            <p className="plc-sub">{m.station_line_city({ lineName: line.name, cityName: station.city })}</p>
          </div>
        </div>
      </header>
      <div className="folio-body">
        <p className={`plc-state plc-state-${head.state}`} data-testid="station-headline">
          <Icon
            name={head.state === 'yes' ? 'state-ok' : head.state === 'no' ? 'state-problem' : 'state-unknown'}
            size={24}
          />
          <span>{head.text}</span>
        </p>
        {offline && <p className="plc-quiet">{m.station_status_offline()}</p>}
        {head.caution && head.state !== 'no' && (
          <div className="plc-caution" role="note" data-testid="station-caution">
            <p className="plc-caution-title">{m.station_caution_title()}</p>
            <p>{m.station_caution_body()}</p>
          </div>
        )}

        <WalkHere to={{ lon: target.lon, lat: target.lat }} placeName={station.name} caution={head.caution} />

        <div className="plc-links">
          <PlanLink place={{ id: station.id, name: station.name, kind: 'station', lon: station.lon, lat: station.lat }} />
          <Link className="plc-link" to={`/#18/${target.lat.toFixed(5)}/${target.lon.toFixed(5)}`}>
            <Icon name="place" size={20} />
            {m.place_show_on_map_link()}
          </Link>
        </div>
        <h2 className="plc-h2 t-title">{m.station_section_lifts_title()}</h2>
        {lifts.length ? (
          <ul className="plc-list">
            {lifts.map((f) => (
              <FacilityRow
                key={f.id}
                station={station}
                facility={f}
                state={states.get(f.id)!}
                signedIn={!!status?.signedIn}
                onSaved={refresh}
              />
            ))}
          </ul>
        ) : (
          <p className="plc-quiet">{m.station_lifts_empty()}</p>
        )}

        <h2 className="plc-h2 t-title">{m.station_section_entrances_title()}</h2>
        {station.entrances.length ? (
          <ul className="plc-list">
            {station.entrances.map((e) => (
              <li key={e.id} className="plc-row">
                <Icon
                  name={e.stepFree === 'yes' ? 'state-ok' : e.stepFree === 'no' ? 'state-problem' : 'state-unknown'}
                  size={20}
                  className={`plc-ic-${e.stepFree}`}
                />
                <span className="plc-row-main">
                  <span>{e.label ?? m.station_entrance_label()}</span>
                  <span className="plc-quiet">{stepWord(e.stepFree)}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="plc-quiet">{m.station_entrances_empty()}</p>
        )}

        {toilets.length > 0 && (
          <>
            <h2 className="plc-h2 t-title">{m.station_section_toilets_title()}</h2>
            <ul className="plc-list">
              {toilets.map((t) => (
                <li key={t.id} className="plc-row">
                  <Icon name="toilet" size={20} />
                  <span className="plc-row-main">
                    <span>{t.where ?? m.station_facility_toilet()}</span>
                    <span className="plc-quiet">{stepWord(t.stepFree ?? UNKNOWN)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}

        {status?.canManage && <StaffPanel station={station} onSaved={refresh} />}

        <Disclosure label={m.station_more_button()}>
          <p>{m.station_more_status_body()}</p>
          {station.facilities.map((f) => {
            const s = status?.facilities[f.id];
            const repair = upcomingRepair(s, now);
            return (
              <div key={f.id}>
                {s?.updatedAt && s.status !== 'unknown' && (
                  <p>
                    {(s.source === 'venue_manager' ? m.station_more_report_staff : m.station_more_report_walker)({
                      facilityName: facilityName(f),
                      when: when(s.updatedAt),
                    })}
                  </p>
                )}
                {repair && (
                  <p>
                    {m.station_more_repair_planned({
                      facilityName: facilityName(f),
                      fromDate: dayMonth(repair.from),
                      untilDate: dayMonth(repair.until),
                    })}
                  </p>
                )}
              </div>
            );
          })}
          <p>{m.station_more_facts_body()}</p>
          <p>{m.station_more_checked_body({ date: formatLongDate(new Date(`${data.checked}T00:00:00+08:00`)) })}</p>
          <h3 className="plc-h3">{m.station_more_sources_title()}</h3>
          <ul className="plc-sources">
            {sources.map((k) => {
              const src = data.sources[k];
              if (!src) return null;
              const d = sourceDate(src.date);
              return (
                <li key={k}>
                  <a href={src.url} target="_blank" rel="noopener noreferrer">
                    {src.title}
                  </a>
                  <span className="plc-quiet">
                    {' '}
                    {src.publisher}
                    {d ? `, ${d}` : ''}
                  </span>
                </li>
              );
            })}
          </ul>
        </Disclosure>
      </div>
    </section>
  );
}

function FacilityRow({
  station,
  facility,
  state,
  signedIn,
  onSaved,
}: {
  station: Station;
  facility: StationFacility;
  state: FacilityState;
  signedIn: boolean;
  onSaved: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const report = async (s: 'working' | 'out_of_order') => {
    setError(null);
    try {
      await api(
        'POST',
        `/api/stations/${encodeURIComponent(station.id)}/facilities/${encodeURIComponent(facility.id)}/report`,
        { status: s },
      );
      setDone(true);
      setOpen(false);
      await onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : m.app_error_server());
    }
  };
  const canReport = facility.kind === 'elevator' || facility.kind === 'escalator';
  return (
    <li className="plc-row plc-row-facility" data-facility={facility.id}>
      <Icon name={facility.kind === 'ramp' ? 'ramp' : facility.kind} size={24} />
      <span className="plc-row-main">
        <span>
          {facilityName(facility)}
          {facility.where && <span className="plc-quiet">{` · ${facility.where}`}</span>}
        </span>
        <span className={`plc-status plc-status-${stateClass(state)}`}>
          <Icon name={stateIcon(state)} size={16} />
          <span>{statusWords(state)}</span>
        </span>
        {done && (
          <span className="plc-quiet" role="status">
            {m.station_report_thanks()}
          </span>
        )}
        {error && (
          <span className="plc-error" role="alert">
            {error}
          </span>
        )}
      </span>
      {canReport && !done && (
        <span className="plc-row-action">
          {!open ? (
            <button
              type="button"
              className="btn btn-quiet plc-small"
              aria-expanded={false}
              onClick={() => setOpen(true)}
            >
              {m.station_report_button()}
            </button>
          ) : signedIn ? (
            <span className="plc-report" role="group" aria-label={m.station_report_button()}>
              <button type="button" className="btn btn-secondary plc-small" onClick={() => void report('working')}>
                {m.station_report_working_button()}
              </button>
              <button type="button" className="btn btn-secondary plc-small" onClick={() => void report('out_of_order')}>
                {m.station_report_not_working_button()}
              </button>
            </span>
          ) : (
            <span className="plc-report">
              <span>{m.station_report_signin_body()}</span>{' '}
              <Link to={`/signin?next=${encodeURIComponent(`/station/${station.id}`)}`}>
                {m.station_report_signin_link()}
              </Link>
            </span>
          )}
        </span>
      )}
    </li>
  );
}

export { needsCaution };
