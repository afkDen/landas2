import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../account/api';
import { m } from '../i18n';
import { MapTask } from '../reports/MapTask';
import { Icon } from '../ui/Icon';
import { Page } from '../ui/Page';
import { EmptyPage, ErrorState, LoadingRows } from '../ui/States';
import { decide, listDisputed, type Disputed } from './api';
import { UNSURE, type Answers, type QuestionId } from './questions';
import type { StreetTask } from './split';
import { streetFor } from './streets';
import { StreetsMap, type StreetLine } from './StreetsMap';
import { QUESTION_TEXT, answerLabel } from './words';
import './community.css';

type Load = { s: 'loading' } | { s: 'error' | 'signin' | 'denied' } | { s: 'ready'; items: Disputed[]; moved: boolean };

const NO_STREETS: StreetLine[] = [];

/**
 * Answers that differ (SPEC AC18): when two people gave different answers about the same street, a moderator sees the
 * street on the map and picks one of the two, or leaves it unchecked. One street at a time. People appear only as
 * "first" and "second"; no names or handles.
 */
export function Component() {
  const [load, setLoad] = useState<Load>({ s: 'loading' });
  const fetchIt = useCallback(() => {
    listDisputed().then(
      (items) => setLoad({ s: 'ready', items, moved: false }),
      (err) => setLoad({ s: err instanceof ApiError && err.status === 401 ? 'signin' : err instanceof ApiError && err.status === 403 ? 'denied' : 'error' }),
    );
  }, []);
  useEffect(fetchIt, [fetchIt]);

  const item = load.s === 'ready' ? load.items[0] : undefined;
  if (load.s === 'ready' && item)
    return (
      <div data-scope="console" className="cm-settle">
        <Item
          key={item.taskId}
          item={item}
          left={load.items.length}
          focus={load.moved}
          done={() => setLoad({ s: 'ready', items: load.items.slice(1), moved: true })}
          later={load.items.length > 1 ? () => setLoad({ s: 'ready', items: [...load.items.slice(1), item], moved: true }) : undefined}
        />
      </div>
    );
  return (
    <div data-scope="console">
      <Page title={m.console_check_review_title()} lead={m.console_check_review_intro()} back={{ to: '/community', label: m.community_mapathon_back_link() }}>
        {load.s === 'loading' && <LoadingRows count={3} label={m.console_check_review_loading()} />}
        {load.s === 'error' && (
          <ErrorState
            title={m.console_check_review_error()}
            retryLabel={m.community_retry_button()}
            onRetry={() => {
              setLoad({ s: 'loading' });
              fetchIt();
            }}
          />
        )}
        {load.s === 'signin' && (
          <EmptyPage title={m.console_settle_signin()} turtle="explaining" actions={
            <Link className="r2-btn r2-btn-primary" to="/signin?next=/community/review">{m.route_signin()}</Link>
          } />
        )}
        {(load.s === 'denied' || load.s === 'ready') && (
          <EmptyPage
            title={load.s === 'ready' ? m.console_check_review_empty() : m.console_settle_denied()}
            turtle={load.s === 'ready' ? 'success' : 'explaining'}
            actions={<Link className="r2-btn r2-btn-primary" to="/community">{m.console_new_see()}</Link>}
          />
        )}
      </Page>
    </div>
  );
}

function Item({ item, left, focus, done, later }: {
  item: Disputed;
  left: number;
  /** The reader came here from the street before: start reading at the new title. */
  focus: boolean;
  done: () => void;
  later?: () => void;
}) {
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) title.current?.focus();
  }, [focus]);
  const [street, setStreet] = useState<StreetTask | null>(null);
  const [lost, setLost] = useState(false);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');

  useEffect(() => {
    let live = true;
    const show = (s: StreetTask | null) => {
      if (!live) return;
      setStreet(s);
      setLost(!s);
    };
    streetFor(item.bbox, item.key).then(show, () => show(null));
    return () => {
      live = false;
    };
  }, [item.bbox, item.key]);

  const ready = item.conflicts.every((c) => picks[c.question]);
  async function save() {
    setState('busy');
    try {
      await decide(item.taskId, picks as Answers);
      done();
    } catch {
      setState('failed');
    }
  }

  const name = street?.name ?? m.community_audit_unnamed();
  return (
    <MapTask
      label={m.console_check_review_title()}
      back={{ to: '/community', label: m.community_mapathon_back_link() }}
      className="cm-audit"
      map={<StreetsMap lines={NO_STREETS} current={street?.line} area={item.bbox} label={m.community_audit_sketch_aria()} />}
      foot={
        <>
          {later && <button type="button" className="r2-btn r2-btn-secondary" disabled={state === 'busy'} onClick={later}>{m.console_settle_later()}</button>}
          <button type="button" className="r2-btn r2-btn-primary" disabled={!ready || state === 'busy'} onClick={() => void save()}>
            {m.console_check_review_save_button()}
          </button>
        </>
      }
    >
      <div className="cm-settle-item" data-task-id={item.taskId}>
        <header className="cm-head">
          <p className="r2-sub">{m.console_settle_count({ count: left })}</p>
          <h1 ref={title} tabIndex={-1}>{name}</h1>
          <p className="r2-sub">{m.console_check_review_in({ mapathon: item.mapathon })}</p>
        </header>
        <p>{m.console_check_review_intro()}</p>
        {lost && <p role="status" className="r2-sub">{m.civic_street_lost()}</p>}
        {item.conflicts.map((c) => {
          const q = c.question as QuestionId;
          const options = [
            { value: c.first, text: m.console_check_review_first({ answer: answerLabel(q, c.first) }) },
            { value: c.second, text: m.console_check_review_second({ answer: answerLabel(q, c.second) }) },
            { value: UNSURE, text: m.console_check_review_leave() },
          ];
          return (
            <fieldset key={q} className="cm-question">
              <legend>
                <h2>
                  <Icon name={QUESTION_TEXT[q].icon} size={32} variant="tint" />
                  {QUESTION_TEXT[q].ask()}
                </h2>
              </legend>
              <div className="cm-choices">
                {options.map((o) => (
                  <label key={o.value} className="cm-choice">
                    <input
                      type="radio"
                      name={`${id}-${q}`}
                      value={o.value}
                      checked={picks[q] === o.value}
                      onChange={() => setPicks((p) => ({ ...p, [q]: o.value }))}
                    />
                    <span><b>{o.text}</b></span>
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
        <p className="r2-sub">{m.console_check_review_tip()}</p>
        <p role="alert" className="cm-field-error">{state === 'failed' ? m.console_check_review_failed() : ''}</p>
      </div>
    </MapTask>
  );
}
