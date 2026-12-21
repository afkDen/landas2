import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError, api } from '../account/api';
import { Disclosure } from '../account/Disclosure';
import { useDisplay } from '../app/display';
import { m } from '../i18n';
import { formatClock, formatDayMonth, formatLongDate, formatMonthYear } from '../i18n/format';
import { useMapLayers } from '../map/layers';
import { useBack, useMapShell, useTitleFocus } from '../map/shell';
import { Surface } from '../map/Surface';
import type { SearchResult } from '../search/engine';
import { Icon } from '../ui/Icon';
import { type RowProps, Rows, Section } from '../ui/Page';
import { EmptyState, LoadingRows } from '../ui/States';
import { loadStations } from './data';
import { clearMarks, drawMarks } from './door-layers';
import { Directions, PlaceActions } from './PlaceActions';
import { StaffPanel, facilityLabel } from './StaffPanel';
import { doorNames, stationDoor } from './station-facts';
import type { Known, Station, StationEntrance, StationFacility, StationsData } from './stations-types';
import { type FacilityState, type FacilityStatus, readStatus, upcomingRepair } from './status';
import './places.css';

interface StatusResponse {
  facilities: Record<string, FacilityStatus>;
  signedIn: boolean;
  canManage: boolean;
}

/** "20 December" in Manila time (dates on walker screens carry no year or clock). */
const dayMonth = (d: Date) => formatDayMonth(d);
const when = (iso: string) => {
  const d = new Date(iso);
  return `${formatLongDate(d)}, ${formatClock(d)}`;
};
const sourceDate = (iso: string | null) =>
  iso ? formatMonthYear(new Date(`${iso}T00:00:00+08:00`)) : null;

const facilityName = (f: StationFacility) => facilityLabel(f.kind);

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

type Headline = { text: string; state: 'yes' | 'no' | 'unknown'; next?: string };

/** The one thing to know first: can I reach the trains without stairs today (docs/VOICE.md §7.3), and what to do if not. */
function stationHeadline(station: Station, states: Map<string, FacilityState>, online: boolean): Headline {
  const lifts = station.facilities
    .filter((f) => f.kind === 'elevator')
    .map((f) => states.get(f.id) ?? { state: 'unknown' as const, stale: false });
  if (!lifts.length) {
    return station.stepFree === 'no'
      ? { text: m.find_lift_none_title(), state: 'no', next: m.find_lift_none_body() }
      : { text: m.find_lift_maybe_title(), state: 'unknown', next: m.find_lift_unknown_body() };
  }
  if (lifts.some((s) => s.state === 'working')) return { text: m.station_headline_working(), state: 'yes' };
  // Say there is a problem only when every elevator is known to be down; one closed among unknown ones is still unknown.
  const down = lifts.filter((s) => s.state === 'closed' || s.state === 'not_working');
  if (down.length === lifts.length) {
    const closed = down.find((s): s is Extract<FacilityState, { state: 'closed' }> => s.state === 'closed');
    const text = closed && down.every((s) => s.state === 'closed')
      ? m.station_headline_closed({ date: dayMonth(closed.until) })
      : m.station_headline_not_working();
    return { text, state: 'no', next: m.find_lift_out_body() };
  }
  const stale = lifts.some((s) => s.state === 'unknown' && s.stale);
  return {
    text: stale ? m.find_lift_stale_title() : m.find_lift_unknown_title(),
    state: 'unknown', next: online ? m.find_lift_unknown_body() : m.find_lift_offline_body(),
  };
}

const stepWord = (k: Known) => ({ yes: m.place_step_free_yes, no: m.place_step_free_no, unknown: m.place_step_free_unknown })[k]();

/** The ways in, one row per kind: how many, and their names when the names mean something on the street. */
function doorRows(entrances: StationEntrance[], avoidsSteps: boolean): Array<RowProps & { key: string }> {
  const KINDS: Array<[Known, string, RowProps['tone'], (i: { count: number }) => string]> = [
    ['yes', 'entrance-step-free', 'ok', m.find_door_free],
    ['unknown', 'entrance', undefined, m.find_door_unknown],
    ['no', 'entrance-steps', undefined, m.find_door_steps],
  ];
  return KINDS.flatMap(([step, icon, tone, title]) => {
    const some = entrances.filter((e) => e.stepFree === step);
    if (!some.length) return [];
    const names = doorNames(some).slice(0, 3).join(', ');
    return [{
      key: step, icon, tone, title: title({ count: some.length }),
      sub: names || (step === 'no' && avoidsSteps ? m.find_door_avoided() : m.find_door_shown()),
    }];
  });
}

/**
 * /station/:id — an LRT-1, LRT-2 or MRT-3 station (SPEC AC17) over the map, with its doors and elevators marked. First:
 * can I reach the trains without stairs today? Then the ways in, the elevators with today's news (walkers can say if
 * one works) and Directions to the door that fits. Station staff get their own panel.
 */
export function Component() {
  const { id = '' } = useParams();
  const back = useBack();
  const { frame, profile, online } = useMapShell();
  const { resolved, highContrast } = useDisplay();
  const [data, setData] = useState<StationsData | null>(null);
  const [status, setStatus] = useState<StatusResponse | null>(null);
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
          setNow(new Date());
        },
        () => setNow(new Date()),
      ),
    [id],
  );
  // Asked again when the signal comes back.
  useEffect(() => {
    if (online) void refresh();
  }, [refresh, online]);

  const states = useMemo(() => {
    const out = new Map<string, FacilityState>();
    for (const f of station?.facilities ?? []) out.set(f.id, readStatus(status?.facilities[f.id], now));
    return out;
  }, [station, status, now]);

  // The whole station fits on the map: its doors, elevators and the station itself.
  useEffect(() => {
    if (!station) return;
    frame([station, ...station.entrances, ...station.facilities.filter((f): f is StationFacility & { lon: number; lat: number } => f.lon !== null && f.lat !== null)], 17.5);
  }, [station, frame]);
  useMapLayers('find-chosen', (map) => {
    if (station) drawMarks(map, { at: station, glyph: 'station', station }, { theme: resolved, highContrast });
  }, clearMarks, [station, resolved, highContrast]);

  useTitleFocus(!!station, 'plc-title');

  if (!station) {
    return (
      <Surface id="station-none" label={data ? m.place_not_found_title() : m.place_loading()} back={back}>
        <h1 className={data ? 'sr' : 'r2-title'}>{data ? m.place_not_found_title() : m.place_loading()}</h1>
        {data ? (
          <EmptyState headingLevel={2} turtle="thinking" title={m.place_not_found_title()} action={<Link className="r2-link" to="/?find=1">{m.place_search_link()}</Link>}>
            {m.place_not_found_body()}
          </EmptyState>
        ) : <LoadingRows count={3} />}
      </Surface>
    );
  }

  const head = stationHeadline(station, states, online);
  const avoidsSteps = !profile.limits.stairsAllowed.value;
  // Elevators first: they are what decides a step-free trip.
  const ORDER = { elevator: 0, ramp: 1, escalator: 2, toilet: 3 } as const;
  const lifts = station.facilities.filter((f) => f.kind !== 'toilet').sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  const toilets = station.facilities.filter((f) => f.kind === 'toilet');
  const line = data!.lines[station.line];
  const sources = [...new Set([...station.sources, ...station.facilities.flatMap((f) => f.sources), ...line.sources])];
  const door = stationDoor(station, avoidsSteps);
  const place: SearchResult = {
    id: station.id, name: station.name, area: station.city, kind: 'station', lon: station.lon, lat: station.lat, fromDevice: false, approx: false,
  };

  return (
    <Surface id={`station-${station.id}`} label={station.name} back={back} foot={<Directions to={{ ...place, lon: door.lon, lat: door.lat }} />}>
      <header data-station={station.id}>
        <p className="find-eyebrow">
          <span className="r2-badge">{line.name}</span> {m.find_station_kind({ city: station.city })}
        </p>
        <h1 className="r2-title" id="plc-title" tabIndex={-1}>{station.name}</h1>
      </header>
      <div className={head.state === 'no' ? 'r2-notice problem' : 'r2-notice'} data-state={head.state}>
        <Icon name={head.state === 'yes' ? 'state-ok' : head.state === 'no' ? 'state-problem' : 'state-unknown'} weight="bold" />
        <div>
          <b data-testid="station-headline">{head.text}</b>
          {head.next && <p data-testid="station-caution">{head.next}</p>}
        </div>
      </div>
      <PlaceActions place={place} path={`/station/${encodeURIComponent(station.id)}`} />
      <Section title={m.find_getting_in()} id="station-doors">
        {station.entrances.length ? <Rows rows={doorRows(station.entrances, avoidsSteps)} /> : <p className="r2-sub">{m.station_entrances_empty()}</p>}
      </Section>
      <Section title={m.station_section_lifts_title()} id="station-lifts">
        {lifts.length ? (
          <div className="r2-card">
            <ul className="r2-rows">
              {lifts.map((f) => (
                <FacilityRow key={f.id} station={station} facility={f} state={states.get(f.id)!} signedIn={!!status?.signedIn} onSaved={refresh} />
              ))}
            </ul>
          </div>
        ) : <p className="r2-sub">{m.station_lifts_empty()}</p>}
      </Section>
      {toilets.length > 0 && (
        <Section title={m.station_section_toilets_title()} id="station-toilets">
          <Rows rows={toilets.map((t) => ({ key: t.id, icon: 'toilet', title: t.where ?? m.station_facility_toilet(), sub: stepWord(t.stepFree ?? 'unknown') }))} />
        </Section>
      )}
      {status?.canManage && <StaffPanel station={station} onSaved={refresh} />}
      <Disclosure label={m.station_more_button()}>
        <p>{m.station_more_status_body()}</p>
        {station.facilities.map((f) => <FacilityNews key={f.id} facility={f} status={status?.facilities[f.id]} now={now} />)}
        <p>{m.station_more_facts_body()}</p>
        <p>{m.station_more_checked_body({ date: formatLongDate(new Date(`${data!.checked}T00:00:00+08:00`)) })}</p>
        <h3>{m.station_more_sources_title()}</h3>
        <ul className="plc-sources">
          {sources.map((k) => {
            const src = data!.sources[k];
            if (!src) return null;
            const d = sourceDate(src.date);
            return (
              <li key={k}>
                <a href={src.url} target="_blank" rel="noopener noreferrer">{src.title}</a>
                <span> {src.publisher}{d ? `, ${d}` : ''}</span>
              </li>
            );
          })}
        </ul>
      </Disclosure>
    </Surface>
  );
}

/** Who last said how an elevator is doing, and repairs still to come (More info). */
function FacilityNews({ facility, status, now }: { facility: StationFacility; status?: FacilityStatus; now: Date }) {
  const repair = upcomingRepair(status, now);
  const name = facilityName(facility);
  return (
    <>
      {status?.updatedAt && status.status !== 'unknown' && (
        <p>{(status.source === 'venue_manager' ? m.station_more_report_staff : m.station_more_report_walker)({ facilityName: name, when: when(status.updatedAt) })}</p>
      )}
      {repair && <p>{m.station_more_repair_planned({ facilityName: name, fromDate: dayMonth(repair.from), untilDate: dayMonth(repair.until) })}</p>}
    </>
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
    <li className="find-lift" data-facility={facility.id}>
      <div className="r2-row">
        <span className={state.state === 'working' ? 'lead ok' : 'lead'} aria-hidden="true"><Icon name={facility.kind} variant="tint" /></span>
        <span className="text">
          <b>{facilityName(facility)}{facility.where && ` · ${facility.where}`}</b>
          {/* A ramp has no news to give: it is there or it is not. */}
          {canReport && <span className="find-state" data-state={state.state}><Icon name={stateIcon(state)} weight="bold" />{statusWords(state)}</span>}
        </span>
        {canReport && !done && !open && (
          <button type="button" className="r2-link" aria-expanded={false} onClick={() => setOpen(true)}>{m.station_report_button()}</button>
        )}
      </div>
      {open && !done && (signedIn ? (
        <div className="find-lift-ask" role="group" aria-label={m.station_report_button()}>
          <button type="button" className="r2-btn r2-btn-secondary" onClick={() => void report('working')}>{m.station_report_working_button()}</button>
          <button type="button" className="r2-btn r2-btn-secondary" onClick={() => void report('out_of_order')}>{m.station_report_not_working_button()}</button>
        </div>
      ) : (
        <p className="find-lift-ask">
          {m.station_report_signin_body()} <Link to={`/signin?next=${encodeURIComponent(`/station/${station.id}`)}`}>{m.station_report_signin_link()}</Link>
        </p>
      ))}
      {done && <p className="find-lift-ask" role="status">{m.station_report_thanks()}</p>}
      {error && <p className="find-lift-ask plc-error" role="alert">{error}</p>}
    </li>
  );
}
