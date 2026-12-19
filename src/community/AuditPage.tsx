import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import { getMapathon } from './api';
import { AreaSketch } from './AreaSketch';
import { Civic, Path } from './Civic';
import { OPTIONS, questionsFor, type Answers, type QuestionId } from './questions';
import { flushChecks, getCheck, queueCheck, saveDraft } from './queue';
import type { QueuedCheck } from './queue-db';
import type { BBox } from './split';
import { streetFor } from './streets';
import { ANSWER_TEXT, QUESTION_TEXT, answerLabel } from './words';
import './community.css';

type Load =
  | { s: 'loading' }
  | { s: 'missing' }
  | { s: 'offline' }
  | { s: 'ready'; check: QueuedCheck; outcome?: 'sent' | 'queued' | 'closed' | 'signin' };

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The box around one street, with a margin, for the sketch. */
function boxOf(line: Array<[number, number]>): BBox {
  const xs = line.map((p) => p[0]);
  const ys = line.map((p) => p[1]);
  const pad = 0.0004;
  return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad];
}

async function prepare(taskId: string, mapathonId: string | null): Promise<Load> {
  if (!uuidRe.test(taskId)) return { s: 'missing' };
  const saved = await getCheck(taskId).catch(() => undefined);
  if (saved) return { s: 'ready', check: saved, outcome: saved.state === 'draft' ? undefined : saved.state === 'sent' ? 'sent' : saved.state };
  if (!mapathonId || !uuidRe.test(mapathonId)) return { s: 'missing' };
  if (!navigator.onLine) return { s: 'offline' };
  try {
    const mp = await getMapathon(mapathonId);
    const row = mp.tasks.find((t) => t.id === taskId);
    const street = row && (await streetFor(mp.bbox, row.key));
    if (!row || !street) return { s: 'missing' };
    const check = await saveDraft({
      taskId, mapathonId: mp.id, mapathonName: mp.name, clientId: crypto.randomUUID(),
      street: { name: street.name, kind: street.kind, lengthM: street.lengthM, line: street.line, questions: questionsFor(street.kind) },
      answers: {}, step: -1, state: 'draft', updatedAt: Date.now(),
    });
    return { s: 'ready', check };
  } catch {
    return navigator.onLine ? { s: 'missing' } : { s: 'offline' };
  }
}

/**
 * The guided street check (SPEC AC18): an introduction with the street drawn, then one question at a time, then a
 * summary to change or send. Every answer is saved on the phone at once; sending works without signal and finishes
 * later (src/community/queue.ts).
 */
export function Component() {
  const { taskId = '' } = useParams();
  const [params] = useSearchParams();
  const mapathonId = params.get('m');
  const [load, setLoad] = useState<Load>({ s: 'loading' });

  useEffect(() => {
    let alive = true;
    void prepare(taskId.toLowerCase(), mapathonId).then((l) => alive && setLoad(l));
    return () => {
      alive = false;
    };
  }, [taskId, mapathonId]);

  if (load.s === 'loading')
    return (
      <Civic title={m.community_title()} intro={m.community_audit_loading()}>
        <p className="cm-busy" aria-live="polite">
          <span className="cm-spinner" aria-hidden="true" />
          {m.community_audit_loading()}
        </p>
      </Civic>
    );
  if (load.s !== 'ready')
    return (
      <Civic
        title={m.community_title()}
        intro={load.s === 'offline' ? m.community_audit_offline() : m.community_audit_missing()}
        note={<Turtle state="empty" size={128} />}
      >
        <Path to={mapathonId && uuidRe.test(mapathonId) ? `/mapathon/${mapathonId}` : '/community'} icon="back">
          {m.community_audit_mapathon_link()}
        </Path>
      </Civic>
    );
  return <Checklist key={load.check.taskId} initial={load.check} outcome={load.outcome} />;
}

function Checklist({ initial, outcome: firstOutcome }: { initial: QueuedCheck; outcome?: 'sent' | 'queued' | 'closed' | 'signin' }) {
  const [check, setCheck] = useState(initial);
  const [outcome, setOutcome] = useState(firstOutcome);
  const [sending, setSending] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const { street, answers, step } = check;
  const questions = street.questions;
  const name = street.name ?? m.community_audit_unnamed();
  const back = `/mapathon/${check.mapathonId}`;

  // Move focus to the new step's heading, so a screen reader starts reading the next question.
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.focus({ preventScroll: false });
  }, [step, outcome]);

  // Answers sent from another page or tab arrive here too.
  useEffect(() => {
    if (outcome !== 'queued') return;
    const again = async () => {
      const res = await flushChecks().catch(() => null);
      const now = await getCheck(check.taskId).catch(() => undefined);
      if (now?.state === 'sent') setOutcome('sent');
      else if (now?.state === 'closed') setOutcome('closed');
      else if (res?.needsSignIn) setOutcome('signin');
    };
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [outcome, check.taskId]);

  function update(next: Partial<Pick<QueuedCheck, 'answers' | 'step'>>) {
    const merged = { ...check, ...next };
    setCheck(merged);
    void saveDraft(merged).catch(() => undefined);
  }

  async function send() {
    setSending(true);
    try {
      await saveDraft(check);
      await queueCheck(check.taskId);
      const res = await flushChecks();
      const now = await getCheck(check.taskId);
      if (now?.state === 'sent') setOutcome('sent');
      else if (now?.state === 'closed') setOutcome('closed');
      else setOutcome(res.needsSignIn ? 'signin' : 'queued');
    } catch {
      setOutcome('queued');
    } finally {
      setSending(false);
    }
  }

  if (outcome) {
    const title =
      outcome === 'sent' ? m.community_audit_sent_title()
      : outcome === 'closed' ? m.community_audit_closed()
      : outcome === 'signin' ? m.community_audit_signin()
      : m.community_audit_queued_title();
    return (
      <Civic
        className="community"
        title={name}
        intro={m.community_audit_where({ mapathon: check.mapathonName, meters: Math.round(street.lengthM / 10) * 10 })}
        note={<Turtle state={outcome === 'sent' || outcome === 'closed' ? 'success' : 'idle'} size={128} />}
      >
        <div className="cm-done">
          <Icon name={outcome === 'sent' || outcome === 'closed' ? 'state-ok' : 'save'} size={32} />
          <h2 ref={heading} tabIndex={-1}>{title}</h2>
          {outcome === 'sent' && <p>{m.community_audit_sent_body()}</p>}
          {outcome === 'queued' && <p>{m.community_audit_queued_body()}</p>}
        </div>
        {outcome === 'signin' ? (
          <Link className="btn btn-primary" to={`/signin?next=${encodeURIComponent(`/audit/${check.taskId}`)}`}>
            {m.community_audit_signin_button()}
          </Link>
        ) : (
          <Link className="btn btn-primary" to={back}>
            <Icon name="navigate" />
            {m.community_audit_another_button()}
          </Link>
        )}
        {answers.obstacles === 'moving' && (
          <Path to="/report/new" icon="report">
            {m.community_audit_moving_tip()}
          </Path>
        )}
      </Civic>
    );
  }

  const where = m.community_audit_where({ mapathon: check.mapathonName, meters: Math.round(street.lengthM / 10) * 10 });

  if (step < 0)
    return (
      <Civic
        className="community"
        title={name}
        intro={where}
        note={
          <>
            <Turtle state="explaining" size={128} />
            <p>{m.community_audit_tip()}</p>
          </>
        }
      >
        <figure className="cm-figure cm-figure-street">
          <AreaSketch bbox={boxOf(street.line)} lines={[]} current={street.line} label={m.community_audit_sketch_aria()} />
          <figcaption className="cm-quiet">{m.community_audit_sketch_caption()}</figcaption>
        </figure>
        <button type="button" className="btn btn-primary" onClick={() => update({ step: 0 })}>
          {m.community_audit_begin_button()}
        </button>
        <p className="cm-quiet cm-saved">
          <Icon name="save" size={20} />
          {m.community_audit_saved()}
        </p>
        <Path to={back} icon="back">
          {m.community_audit_mapathon_link()}
        </Path>
      </Civic>
    );

  if (step >= questions.length)
    return (
      <Civic className="community" title={name} intro={where}>
        <h2 ref={heading} tabIndex={-1} className="cm-step-title">{m.community_audit_review_title()}</h2>
        <dl className="cm-summary">
          {questions.map((q, i) => (
            <div key={q}>
              <dt>
                <Icon name={QUESTION_TEXT[q].icon} size={20} />
                {QUESTION_TEXT[q].label()}
              </dt>
              <dd>
                <span>{answerLabel(q, answers[q])}</span>
                <button
                  type="button"
                  className="btn btn-quiet"
                  aria-label={m.community_audit_change_aria({ topic: QUESTION_TEXT[q].label() })}
                  onClick={() => update({ step: i })}
                >
                  {m.community_audit_change_button()}
                </button>
              </dd>
            </div>
          ))}
        </dl>
        <button type="button" className="btn btn-primary" onClick={send} disabled={sending}>
          {m.community_audit_send_button()}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => update({ step: questions.length - 1 })}>
          {m.community_audit_back_button()}
        </button>
      </Civic>
    );

  const q = questions[step]!;
  return (
    <Civic className="community" title={name} intro={where}>
      <Question
        key={q}
        q={q}
        number={step + 1}
        total={questions.length}
        value={answers[q]}
        heading={heading}
        onPick={(a) => update({ answers: { ...answers, [q]: a } as Answers })}
      />
      <div className="cm-step-actions">
        <button type="button" className="btn btn-primary" disabled={!answers[q]} onClick={() => update({ step: step + 1 })}>
          {m.community_audit_next_button()}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => update({ step: step - 1 })}>
          {m.community_audit_back_button()}
        </button>
      </div>
      <p className="cm-quiet cm-saved">
        <Icon name="save" size={20} />
        {m.community_audit_saved()}
      </p>
    </Civic>
  );
}

function Question({
  q, number, total, value, heading, onPick,
}: {
  q: QuestionId; number: number; total: number; value: string | undefined;
  heading: RefObject<HTMLHeadingElement | null>; onPick: (a: string) => void;
}) {
  const id = useId();
  const text = QUESTION_TEXT[q];
  return (
    <fieldset className="cm-question">
      <legend className="cm-legend">
        <span className="cm-step">{m.community_audit_step({ number, total })}</span>
        <h2 ref={heading} tabIndex={-1}>
          <Icon name={text.icon} size={32} />
          {text.ask()}
        </h2>
      </legend>
      <progress className="cm-progress" max={total} value={number - 1} aria-hidden="true" />
      <div className="cm-choices">
        {(OPTIONS[q] as readonly string[]).map((a) => {
          const choice = (ANSWER_TEXT[q] as Record<string, { label: () => string; hint: () => string }>)[a]!;
          return (
            <label key={a} className={a === 'unsure' ? 'cm-choice cm-choice-unsure' : 'cm-choice'}>
              <input
                type="radio"
                name={`${id}-${q}`}
                value={a}
                checked={value === a}
                onChange={() => onPick(a)}
                aria-labelledby={`${id}-${q}-${a}`}
                aria-describedby={`${id}-${q}-${a}-hint`}
              />
              <span>
                <span className="cm-choice-label" id={`${id}-${q}-${a}`}>{choice.label()}</span>
                <small id={`${id}-${q}-${a}-hint`}>{choice.hint()}</small>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
