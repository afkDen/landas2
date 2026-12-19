import { useId, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n';
import { hazardUi } from '../reports/hazards';
import { Icon } from '../ui/Icon';
import { repair, type AreaView, type Barrier, type Stage } from './api';
import { hazardName } from './Overview';

const GROUPS: { id: string; stages: Stage[]; title: () => string; empty: () => string }[] = [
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

const longDate = (d: string) =>
  new Date(`${d}T12:00:00+08:00`).toLocaleDateString('en-PH', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Manila' });

/**
 * Confirmed barriers in the area, grouped by where their repair is. An officer plans a repair and later says the work
 * is done; walkers near it are then asked, and only their answers move it to fixed (AC21).
 */
export function BarrierList({ view, changed, retry }: { view: AreaView | null | undefined; changed: () => void; retry: () => void }) {
  if (view === undefined) return <p role="status">{m.app_loading()}</p>;
  if (view === null)
    return (
      <div role="alert" className="console-fail">
        <p>{m.console_load_failed()}</p>
        <button type="button" className="btn btn-secondary" onClick={retry}>
          {m.console_retry_button()}
        </button>
      </div>
    );
  return (
    <div className="console-barriers">
      <section className="console-block" aria-labelledby="barriers-title">
        <h2 id="barriers-title">{m.console_barriers_title({ area: view.area.name })}</h2>
        <p>{m.console_barriers_intro()}</p>
        <details className="console-more" data-disclosure="more">
          <summary>{m.console_more_button()}</summary>
          <p>{m.console_barriers_more_steps()}</p>
          <p>{m.console_barriers_more_fixed()}</p>
          <p>{m.console_barriers_more_private()}</p>
        </details>
      </section>
      {GROUPS.map((g) => {
        const items = view.barriers.filter((b) => g.stages.includes(b.stage));
        return (
          <section key={g.id} className="console-block" aria-labelledby={`group-${g.id}`} data-group={g.id}>
            <h3 id={`group-${g.id}`}>
              {g.title()} <span className="console-count">{items.length}</span>
            </h3>
            {items.length === 0 ? (
              <p className="console-empty">{g.empty()}</p>
            ) : (
              <ul className="console-rows">
                {items.map((b) => (
                  <BarrierRow key={b.id} barrier={b} changed={changed} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function BarrierRow({ barrier: b, changed }: { barrier: Barrier; changed: () => void }) {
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
    <li className="console-row" data-stage={b.stage} aria-labelledby={titleId}>
      <Icon name={hazardUi(b.hazard)?.icon ?? 'report'} />
      <div className="console-row-body">
        <h4 id={titleId}>
          {hazardName(b.hazard)}
          <span>{b.place ?? m.console_barrier_no_place()}</span>
        </h4>
        <p className="console-stage">{STAGE[b.stage]()}</p>
        {b.confirmedOn && <p>{m.console_barrier_confirmed({ date: longDate(b.confirmedOn) })}</p>}
        {b.note && <p className="console-note">{m.console_barrier_note({ note: b.note })}</p>}
        <p>
          <Link to={`/report/${b.id}`}>{m.console_barrier_open_link()}</Link>
          {b.photo && (
            <>
              {' '}
              <a href={b.photo} target="_blank" rel="noopener noreferrer nofollow ugc">
                {m.console_barrier_photo_link()}
              </a>
            </>
          )}
        </p>

        {asking === 'schedule' && (
          <div className="console-ask" role="group" aria-labelledby={titleId}>
            <label htmlFor={noteId}>{m.console_plan_note_label()}</label>
            <textarea id={noteId} maxLength={200} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            <p className="console-hint">{m.console_plan_note_hint()}</p>
            <div className="console-actions">
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => act('schedule')}>
                {m.console_plan_save_button()}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setAsking(null)}>
                {m.console_cancel_button()}
              </button>
            </div>
          </div>
        )}
        {asking === 'done' && (
          <div className="console-ask" role="group" aria-labelledby={titleId}>
            <p>{m.console_done_ask()}</p>
            <div className="console-actions">
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => act('done')}>
                {m.console_done_yes_button()}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setAsking(null)}>
                {m.console_done_no_button()}
              </button>
            </div>
          </div>
        )}
        {asking === null && b.stage === 'open' && (
          <button type="button" className="btn btn-secondary" onClick={() => setAsking('schedule')}>
            {m.console_plan_button()}
          </button>
        )}
        {asking === null && (b.stage === 'scheduled' || b.stage === 'still_there') && (
          <button type="button" className="btn btn-secondary" onClick={() => setAsking('done')}>
            {m.console_done_button()}
          </button>
        )}
        {failed && <p role="alert">{m.console_save_failed()}</p>}
      </div>
    </li>
  );
}
