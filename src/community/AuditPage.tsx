import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ApiError } from '../account/api';
import { useOnline } from '../app/offline/online';
import { m } from '../i18n';
import { MapTask } from '../reports/MapTask';
import { Icon } from '../ui/Icon';
import { Page, Row } from '../ui/Page';
import { EmptyPage, LoadingRows } from '../ui/States';
import { Turtle } from '../ui/Turtle';
import { getMapathon } from './api';
import { OPTIONS, questionsFor, type Answers, type QuestionId } from './questions';
import { flushChecks, getCheck, queueCheck, saveDraft } from './queue';
import type { QueuedCheck } from './queue-db';
import { KeyScroll } from './KeyScroll';
import { streetFor } from './streets';
import { StreetsMap, type StreetLine } from './StreetsMap';
import { ANSWER_TEXT, QUESTION_TEXT, answerLabel } from './words';
import './community.css';

type Load =
  | { s: 'loading' }
  | { s: 'missing' }
  | { s: 'offline' }
  | { s: 'ready'; check: QueuedCheck; outcome?: 'sent' | 'queued' | 'closed' | 'signin' };

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NO_STREETS: StreetLine[] = [];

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
  } catch (err) {
    // Only the server can say a street is gone. Anything else is a connection that failed.
    return { s: err instanceof ApiError && err.status === 404 ? 'missing' : 'offline' };
  }
}

/**
 * The guided street check (SPEC AC18): the street on the map with its start and end, then one question at a time beside
 * it, then a summary to change or send. Every answer is saved on the phone at once; sending works without signal and
 * finishes later (src/community/queue.ts).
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

  const back = { to: mapathonId && uuidRe.test(mapathonId) ? `/mapathon/${mapathonId}` : '/community', label: m.community_audit_mapathon_link() };
  if (load.s === 'loading')
    return (
      <Page title={m.community_title()} back={back}>
        <LoadingRows count={3} label={m.community_audit_loading()} />
      </Page>
    );
  if (load.s !== 'ready')
    return (
      <Page title={m.community_title()} back={back}>
        <EmptyPage
          title={load.s === 'offline' ? m.community_audit_offline() : m.community_audit_missing()}
          object="check-street"
          actions={<Link className="r2-btn r2-btn-primary" to={back.to}>{back.label}</Link>}
        />
      </Page>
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
  const online = useOnline();
  const back = `/mapathon/${check.mapathonId}`;
  const line = useMemo(() => street.line, [street]);

  // Move focus to the new step's heading, so a screen reader starts reading the next question.
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    heading.current?.closest('.r2-sheet-body, .r2-panel-body')?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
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

  const where = m.community_audit_where({ mapathon: check.mapathonName, meters: Math.max(10, Math.round(street.lengthM / 10) * 10) });
  const saved = (
    <p className="cm-saved" role="status">
      <Icon name={online ? 'save' : 'download'} />
      {online ? m.community_audit_saved() : m.civic_offline_answer()}
    </p>
  );
  const screen = (children: ReactNode, foot: ReactNode) => (
    <MapTask
      label={name}
      back={{ to: back, label: m.community_audit_mapathon_link() }}
      className="cm-audit"
      foot={foot}
      map={<StreetsMap lines={NO_STREETS} current={line} label={m.community_audit_sketch_aria()} />}
    >
      {children}
    </MapTask>
  );

  if (outcome) {
    const done = outcome === 'sent' || outcome === 'closed';
    const title =
      outcome === 'sent' ? m.community_audit_sent_title()
      : outcome === 'closed' ? m.community_audit_closed()
      : outcome === 'signin' ? m.community_audit_signin()
      : m.community_audit_queued_title();
    return screen(
      <>
        <p className="r2-sub cm-place"><b>{name}</b></p>
        <div className="cm-done">
          <Turtle state={done ? 'success' : 'idle'} size={120} />
          <h1 ref={heading} tabIndex={-1}>{title}</h1>
          {outcome === 'sent' && <p>{m.community_audit_sent_body()}</p>}
          {outcome === 'queued' && <p>{m.community_audit_queued_body()}</p>}
        </div>
        <KeyScroll key={outcome} />
        {answers.obstacles === 'moving' && (
          <div className="r2-card"><Row icon="report" tone="warn" title={m.community_audit_moving_tip()} to="/report/new" /></div>
        )}
      </>,
      outcome === 'signin' ? (
        <Link className="r2-btn r2-btn-primary" to={`/signin?next=${encodeURIComponent(`/audit/${check.taskId}`)}`}>{m.community_audit_signin_button()}</Link>
      ) : (
        <Link className="r2-btn r2-btn-primary" to={back}>
          <Icon name="navigate" />
          {m.community_audit_another_button()}
        </Link>
      ),
    );
  }

  if (step < 0)
    return screen(
      <>
        <header className="cm-head">
          <h1>{name}</h1>
          <p className="r2-sub">{where}</p>
        </header>
        <p className="cm-say">{m.civic_audit_start_body()}</p>
        <p className="r2-notice cm-tip">
          <Icon name="info" weight="bold" />
          <span>{m.community_audit_tip()}</span>
        </p>
        <section className="r2-section" aria-labelledby="cm-look">
          <h2 className="r2-section-title" id="cm-look">{m.civic_audit_look()}</h2>
          <ul className="cm-look">
            {questions.map((q) => <li key={q}><Icon name={QUESTION_TEXT[q].icon} variant="tint" />{QUESTION_TEXT[q].label()}</li>)}
          </ul>
        </section>
        {saved}
        <KeyScroll />
      </>,
      <button type="button" className="r2-btn r2-btn-primary" onClick={() => update({ step: 0 })}>{m.community_audit_begin_button()}</button>,
    );

  if (step >= questions.length)
    return screen(
      <>
        <header className="cm-head">
          <h1 ref={heading} tabIndex={-1}>{m.community_audit_review_title()}</h1>
          <p className="r2-sub">{name}</p>
        </header>
        <dl className="r2-card cm-summary">
          {questions.map((q, i) => (
            <div key={q}>
              <Icon name={QUESTION_TEXT[q].icon} variant="tint" />
              <dt>{QUESTION_TEXT[q].label()}</dt>
              <dd>{answerLabel(q, answers[q])}</dd>
              <dd>
                <button
                  type="button"
                  className="r2-link"
                  aria-label={m.community_audit_change_aria({ topic: QUESTION_TEXT[q].label() })}
                  onClick={() => update({ step: i })}
                >
                  {m.community_audit_change_button()}
                </button>
              </dd>
            </div>
          ))}
        </dl>
        {saved}
      </>,
      <>
        <button type="button" className="r2-btn r2-btn-secondary" onClick={() => update({ step: questions.length - 1 })}>{m.community_audit_back_button()}</button>
        <button type="button" className="r2-btn r2-btn-primary" onClick={() => void send()} disabled={sending}>{m.community_audit_send_button()}</button>
      </>,
    );

  const q = questions[step]!;
  return screen(
    <>
      <div className="cm-step">
        <h1>{name}</h1>
        <p>{m.community_audit_step({ number: step + 1, total: questions.length })}</p>
        <progress className="cm-bar" max={questions.length} value={step + 1} aria-hidden="true" />
      </div>
      <Question key={q} q={q} value={answers[q]} heading={heading} onPick={(a) => update({ answers: { ...answers, [q]: a } as Answers })} />
      {saved}
    </>,
    <>
      <button type="button" className="r2-btn r2-btn-secondary" onClick={() => update({ step: step - 1 })}>{m.community_audit_back_button()}</button>
      <button type="button" className="r2-btn r2-btn-primary" disabled={!answers[q]} onClick={() => update({ step: step + 1 })}>{m.community_audit_next_button()}</button>
    </>,
  );
}

function Question({ q, value, heading, onPick }: {
  q: QuestionId; value: string | undefined; heading: RefObject<HTMLHeadingElement | null>; onPick: (a: string) => void;
}) {
  const id = useId();
  const text = QUESTION_TEXT[q];
  return (
    <fieldset className="cm-question">
      <legend>
        <h2 ref={heading} tabIndex={-1}>
          <Icon name={text.icon} size={32} variant="tint" />
          {text.ask()}
        </h2>
      </legend>
      <div className="cm-choices">
        {(OPTIONS[q] as readonly string[]).map((a) => {
          const choice = (ANSWER_TEXT[q] as Record<string, { label: () => string; hint: () => string }>)[a]!;
          return (
            <label key={a} className="cm-choice">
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
                <b id={`${id}-${q}-${a}`}>{choice.label()}</b>
                <small id={`${id}-${q}-${a}-hint`}>{choice.hint()}</small>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
