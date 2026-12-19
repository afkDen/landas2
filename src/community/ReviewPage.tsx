import { useCallback, useEffect, useId, useState } from 'react';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import { decide, listDisputed, type Disputed } from './api';
import { Civic, Path } from './Civic';
import { UNSURE, type Answers, type QuestionId } from './questions';
import { streetFor } from './streets';
import { QUESTION_TEXT, answerLabel } from './words';
import './community.css';

type Load = { s: 'loading' } | { s: 'error' } | { s: 'ready'; items: Disputed[] };

/**
 * Answers that differ (SPEC AC18): when two people gave different answers about the same street, a moderator picks
 * one of the two, or leaves it unchecked. People appear only as "first" and "second"; no names or handles.
 */
export function Component() {
  const [load, setLoad] = useState<Load>({ s: 'loading' });
  const fetchIt = useCallback(() => {
    listDisputed().then((items) => setLoad({ s: 'ready', items }), () => setLoad({ s: 'error' }));
  }, []);
  useEffect(fetchIt, [fetchIt]);
  const retry = () => {
    setLoad({ s: 'loading' });
    fetchIt();
  };

  return (
    <div data-scope="console">
      <Civic
        className="community"
        title={m.console_check_review_title()}
        intro={m.console_check_review_intro()}
        note={
          <>
            <Turtle state="thinking" size={128} />
            <p>{m.console_check_review_tip()}</p>
          </>
        }
      >
        {load.s === 'loading' && (
          <p className="cm-busy" aria-live="polite">
            <span className="cm-spinner" aria-hidden="true" />
            {m.console_check_review_loading()}
          </p>
        )}
        {load.s === 'error' && (
          <div className="cm-error">
            <p>{m.console_check_review_error()}</p>
            <button type="button" className="btn btn-secondary" onClick={retry}>
              {m.community_retry_button()}
            </button>
          </div>
        )}
        {load.s === 'ready' && !load.items.length && <p className="cm-lead">{m.console_check_review_empty()}</p>}
        {load.s === 'ready' && load.items.length > 0 && (
          <ul className="cm-review">
            {load.items.map((item) => (
              <Item
                key={item.taskId}
                item={item}
                done={() => setLoad((l) => (l.s === 'ready' ? { s: 'ready', items: l.items.filter((i) => i.taskId !== item.taskId) } : l))}
              />
            ))}
          </ul>
        )}
        <Path to="/community" icon="back">
          {m.community_mapathon_back_link()}
        </Path>
      </Civic>
    </div>
  );
}

function Item({ item, done }: { item: Disputed; done: () => void }) {
  const id = useId();
  const [street, setStreet] = useState<string | null>(null);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');

  useEffect(() => {
    const c = new AbortController();
    streetFor(item.bbox, item.key, c.signal).then((s) => setStreet(s?.name ?? m.community_audit_unnamed()), () => setStreet(m.community_audit_unnamed()));
    return () => c.abort();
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

  return (
    <li className="cm-review-item" data-task-id={item.taskId}>
      <h2>{street ?? m.community_audit_unnamed()}</h2>
      <p className="cm-quiet">{m.console_check_review_in({ mapathon: item.mapathon })}</p>
      {item.conflicts.map((c) => {
        const q = c.question as QuestionId;
        const options = [
          { value: c.first, text: m.console_check_review_first({ answer: answerLabel(q, c.first) }) },
          { value: c.second, text: m.console_check_review_second({ answer: answerLabel(q, c.second) }) },
          { value: UNSURE, text: m.console_check_review_leave() },
        ];
        return (
          <fieldset key={q} className="cm-question">
            <legend className="cm-legend">
              <span className="cm-review-q">
                <Icon name={QUESTION_TEXT[q].icon} />
                {QUESTION_TEXT[q].ask()}
              </span>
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
                  <span className="cm-choice-label">{o.text}</span>
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
      <button type="button" className="btn btn-secondary" disabled={!ready || state === 'busy'} onClick={save}>
        {m.console_check_review_save_button()}
      </button>
      <p role="status" className="cm-status">{state === 'failed' ? m.console_check_review_failed() : ''}</p>
    </li>
  );
}
