import { Suspense, lazy, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import { m } from '../i18n';
import { formatLongDate } from '../i18n/format';
import { hazardUi } from '../reports/hazards';
import { Icon } from '../ui/Icon';
import { ErrorState, LoadingRows } from '../ui/States';
import { repair, type AreaView, type Barrier, type Stage } from './api';
import { GroupMark, type Group } from './marks';
import { hazardName } from './Overview';

const ConsoleMap = lazy(() => import('./ConsoleMap').then((mod) => ({ default: mod.ConsoleMap })));

const GROUPS: { id: Group; stages: Stage[]; title: () => string; empty: () => string }[] = [
  { id: 'open', stages: ['open'], title: m.console_group_open, empty: m.console_group_open_empty },
  { id: 'planned', stages: ['scheduled', 'still_there'], title: m.console_group_planned, empty: m.console_group_planned_empty },
  { id: 'checking', stages: ['checking'], title: m.console_group_checking, empty: m.console_group_checking_empty },
  { id: 'fixed', stages: ['resolved'], title: m.console_group_fixed, empty: m.console_group_fixed_empty },
];

const STAGE: Record<Stage, () => string> = {
  open: m.console_stage_open,
  scheduled: m.console_stage_scheduled,
  checking: m.console_stage_checking,
  still_there: m.console_stage_still_there,
  resolved: m.console_stage_resolved,
};

const groupOf = (stage: Stage): Group => GROUPS.find((g) => g.stages.includes(stage))!.id;
const longDate = (d: string) => formatLongDate(new Date(`${d}T12:00:00+08:00`));

/**
 * Confirmed barriers in the area, grouped by where their repair is. An officer plans a repair and later says the work
 * is done; walkers near it are then asked, and only their answers move it to fixed (AC21). The same barriers are pinned
 * on the map beside the list; the filter, kept in the address, narrows both.
 */
export function BarrierList({ view, changed, retry }: { view: AreaView | null | undefined; changed: () => void; retry: () => void }) {
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  const [mapOff, setMapOff] = useState(false);
  const beside = useRef<HTMLDivElement>(null);
  const show = GROUPS.find((g) => g.id === params.get('show'))?.id ?? null;
  const barriers = view?.barriers;
  const pins = useMemo(() => (barriers ?? [])
    .map((b) => ({ id: b.id, lon: b.lon, lat: b.lat, group: groupOf(b.stage) }))
    .filter((p) => !show || p.group === show), [barriers, show]);
  if (view === undefined) return <LoadingRows count={4} label={m.app_loading()} />;
  if (view === null) return <ErrorState title={m.console_load_failed()} onRetry={retry} retryLabel={m.console_retry_button()} />;
  const setShow = (next: Group | null) => {
    const to = new URLSearchParams(params);
    if (next) to.set('show', next);
    else to.delete('show');
    setSelected(null);
    setParams(to, { replace: true });
  };
  // From the map: bring the barrier's row into view beside it.
  const fromMap = (id: string) => {
    setSelected(id);
    document.getElementById(`barrier-${id}`)?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <section className="r2-section" aria-labelledby="barriers-title">
      <div>
        <h2 className="r2-section-title" id="barriers-title">{m.console_barriers_title({ area: view.area.name })}</h2>
        <p className="r2-sub">{m.console_barriers_intro()}</p>
      </div>
      <div className="console-filter console-work-filter" role="group" aria-label={m.console_show_label()}>
        <button type="button" className={show ? 'r2-chip' : 'r2-chip is-on'} aria-pressed={!show} onClick={() => setShow(null)}>{m.console_show_all()}</button>
        {GROUPS.map((g) => (
          <button key={g.id} type="button" className={show === g.id ? 'r2-chip is-on' : 'r2-chip'} aria-pressed={show === g.id} onClick={() => setShow(g.id)}>
            <GroupMark group={g.id} />
            <span>{g.title()}</span>
          </button>
        ))}
      </div>
      <div className="console-work">
        <div className="console-groups">
          {GROUPS.filter((g) => !show || g.id === show).map((g) => {
            const items = view.barriers.filter((b) => g.stages.includes(b.stage));
            return (
              <section key={g.id} className="r2-card" aria-labelledby={`group-${g.id}`} data-group={g.id}>
                <h3 id={`group-${g.id}`}>
                  <GroupMark group={g.id} />
                  {g.title()} <span className="console-count">{items.length}</span>
                </h3>
                {items.length === 0 ? (
                  <p className="console-empty">{g.empty()}</p>
                ) : (
                  <ul className="console-rows">
                    {items.map((b) => (
                      <BarrierRow key={b.id} barrier={b} changed={changed} on={selected === b.id} find={mapOff ? undefined : () => {
                        setSelected(selected === b.id ? null : b.id);
                        beside.current?.scrollIntoView({ block: 'nearest' });
                      }} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          <Disclosure label={m.console_more_button()}>
            <p>{m.console_barriers_more_steps()}</p>
            <p>{m.console_barriers_more_fixed()}</p>
            <p>{m.console_barriers_more_private()}</p>
          </Disclosure>
        </div>
        <div ref={beside} className="r2-card console-beside">
          <Suspense fallback={<div className="console-map" />}>
            <ConsoleMap pins={pins} label={m.console_barriers_map()} box={view.area.box} outline={view.area.outline} selected={selected} onSelect={fromMap} onOff={() => setMapOff(true)} />
          </Suspense>
        </div>
      </div>
    </section>
  );
}

function BarrierRow({ barrier: b, changed, on, find }: {
  barrier: Barrier;
  changed: () => void;
  /** Picked, here or on the map. */
  on: boolean;
  /** Shows it on the map; missing when this device cannot draw one. */
  find: (() => void) | undefined;
}) {
  const [asking, setAsking] = useState<'schedule' | 'done' | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const noteId = useId();
  const titleId = useId();

  const act = async (action: 'schedule' | 'done') => {
    setBusy(true);
    setFailed(false);
    try {
      await repair(b.id, action, note.trim() || undefined);
      setAsking(null);
      setNote('');
      changed();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="console-row" id={`barrier-${b.id}`} data-on={on || undefined} aria-labelledby={titleId}>
      <span className="console-row-icon"><Icon name={hazardUi(b.hazard)?.icon ?? 'report'} variant="tint" /></span>
      <div className="console-row-body">
        <h4 id={titleId}>
          {hazardName(b.hazard)}
          <span>{b.place ?? m.console_barrier_no_place()}</span>
        </h4>
        <p className="console-stage">{STAGE[b.stage]()}</p>
        {b.confirmedOn && <p>{m.console_barrier_confirmed({ date: longDate(b.confirmedOn) })}</p>}
        {b.note && <p className="console-note">{m.console_barrier_note({ note: b.note })}</p>}
        <p className="console-links">
          {find && <button type="button" className="r2-link" aria-pressed={on} onClick={find}>{m.console_barrier_find()}</button>}
          <Link className="r2-link" to={`/report/${b.id}`}>{m.console_barrier_open_link()}</Link>
          {b.photo && (
            <a className="r2-link" href={b.photo} target="_blank" rel="noopener noreferrer nofollow ugc">
              {m.console_barrier_photo_link()}
            </a>
          )}
        </p>

        {asking === 'schedule' && (
          <div className="console-ask" role="group" aria-labelledby={titleId}>
            <label htmlFor={noteId}>{m.console_plan_note_label()}</label>
            <textarea id={noteId} maxLength={200} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            <p className="console-hint">{m.console_plan_note_hint()}</p>
            <div className="console-actions">
              <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => act('schedule')}>
                {m.console_plan_save_button()}
              </button>
              <button type="button" className="r2-btn r2-btn-tonal" onClick={() => setAsking(null)}>
                {m.console_cancel_button()}
              </button>
            </div>
          </div>
        )}
        {asking === 'done' && (
          <div className="console-ask" role="group" aria-labelledby={titleId}>
            <p>{m.console_done_ask()}</p>
            <div className="console-actions">
              <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => act('done')}>
                {m.console_done_yes_button()}
              </button>
              <button type="button" className="r2-btn r2-btn-tonal" onClick={() => setAsking(null)}>
                {m.console_done_no_button()}
              </button>
            </div>
          </div>
        )}
        {asking === null && b.stage === 'open' && (
          <button type="button" className="r2-btn r2-btn-secondary" onClick={() => setAsking('schedule')}>
            {m.console_plan_button()}
          </button>
        )}
        {asking === null && (b.stage === 'scheduled' || b.stage === 'still_there') && (
          <button type="button" className="r2-btn r2-btn-secondary" onClick={() => setAsking('done')}>
            {m.console_done_button()}
          </button>
        )}
        {failed && <p role="alert" className="console-error">{m.console_save_failed()}</p>}
      </div>
    </li>
  );
}
