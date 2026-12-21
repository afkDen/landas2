import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import '../account/account.css';
import { ApiError, getMe } from '../account/api';
import { PasskeyError } from '../account/passkey';
import { m } from '../i18n';
import { formatClock } from '../i18n/format';
import { trip } from '../routing/trip';
import { MapTask } from '../reports/MapTask';
import { Icon } from '../ui/Icon';
import { Col, Page, PageGrid, Section } from '../ui/Page';
import { LoadingRows } from '../ui/States';
import { Turtle } from '../ui/Turtle';
import { resetStatus, useHatid, type ActiveShare } from './active';
import { WalkMap, WalkMark } from './WalkMap';
import './hatid.css';

/**
 * Hatid start sheet and the live share (rebuild plan 5a-3, SPEC AC20, docs/VOICE.md §9.3).
 * One task per state: sign in, plan a walk, start sharing, send the link, or the share has ended.
 */

const NAME_KEY = 'landas-hatid-name';
const STEP = 5 * 60_000;

/** Three arrival times: the walk's own time rounded up to five minutes, then 15 and 30 minutes more. */
function arrivalChoices(durationS: number, now = Date.now()): number[] {
  const base = Math.ceil((now + durationS * 1000 * 1.15 + 5 * 60_000) / STEP) * STEP;
  return [base, base + 15 * 60_000, base + 30 * 60_000];
}

export function Component() {
  const { share, status } = useHatid();
  const [me, setMe] = useState<'loading' | 'in' | 'out'>('loading');
  useEffect(() => {
    let alive = true;
    getMe()
      .then((who) => alive && setMe(who ? 'in' : 'out'))
      .catch(() => alive && setMe('out'));
    return () => {
      alive = false;
    };
  }, []);

  if (share) return <Live share={share} />;
  if (status.ended) return <Ended reason={status.ended} />;
  if (me === 'loading') return <div className="r2-page-inner"><LoadingRows count={2} /></div>;
  if (me === 'out')
    return (
      <Intro title={m.hatid_signin_title()} lead={m.hatid_signin_body()}>
        <Link className="r2-btn r2-btn-primary" to={`/signin?next=${encodeURIComponent('/hatid/new')}`}>
          {m.hatid_signin_button()}
        </Link>
      </Intro>
    );
  if (!trip.walk)
    return (
      <Intro title={m.hatid_plan_title()} lead={m.hatid_plan_body()}>
        <Link className="r2-btn r2-btn-primary" to="/plan">
          {m.hatid_plan_button()}
        </Link>
      </Intro>
    );
  return <Start />;
}

/** Before there is a walk to share: the one next step, what the other person will see, and how Hatid works. */
function Intro({ title, lead, children }: { title: string; lead: string; children: React.ReactNode }) {
  return (
    <Page title={title} lead={lead} back={{ to: '/', label: m.report_done_map() }}>
      <PageGrid>
        <Col>
          <section className="r2-hero">
            <div>
              <h2 className="r2-hero-title">{m.hatid_start_note_title()}</h2>
              <p>{m.hatid_start_note_body()}</p>
              <div className="r2-actions">{children}</div>
            </div>
            <Turtle state="explaining" size={132} />
          </section>
          <How />
        </Col>
        <Col>
          <TheySee />
          <Limits />
          <MoreInfo />
        </Col>
      </PageGrid>
    </Page>
  );
}

function How() {
  const steps = [
    { icon: 'arrive', title: m.share_hatid_how_plan(), body: m.share_hatid_how_plan_body() },
    { icon: 'share', title: m.share_hatid_how_send(), body: m.share_hatid_how_send_body() },
    { icon: 'map', title: m.share_hatid_how_follow(), body: m.share_hatid_how_follow_body() },
    { icon: 'state-ok', title: m.share_hatid_how_end(), body: m.share_hatid_how_end_body() },
  ];
  return (
    <Section title={m.share_hatid_how_title()} id="hatid-how">
      <ol className="r2-card r2-rows">
        {steps.map((s) => (
          <li key={s.icon} className="r2-row">
            <span className="lead" aria-hidden="true"><Icon name={s.icon} variant="tint" /></span>
            <span className="text"><b>{s.title}</b><span>{s.body}</span></span>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/** The marks on the other person's map, with the same shapes they will see. */
function TheySee() {
  const marks = [
    { kind: 'you', title: m.share_hatid_you(), body: m.share_hatid_you_sub() },
    { kind: 'goal', title: m.share_hatid_goal(), body: m.share_hatid_goal_sub() },
    { kind: 'start', title: m.share_hatid_start(), body: m.share_hatid_begin_sub() },
  ] as const;
  return (
    <Section title={m.share_hatid_see_title()} id="hatid-see">
      <ul className="r2-card r2-rows hatid-marks">
        {marks.map((s) => (
          <li key={s.kind} className="r2-row">
            <WalkMark kind={s.kind} />
            <span className="text"><b>{s.title}</b><span>{s.body}</span></span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function MoreInfo() {
  const [stopped, setStopped] = useState<number | null>(null);
  const [error, setError] = useState('');
  return (
    <Disclosure label={m.hatid_more_button()}>
      <p>{m.hatid_start_more_private()}</p>
      <p>{m.hatid_start_more_kept()}</p>
      <p>{m.hatid_start_more_checkin()}</p>
      <p>{m.hatid_start_more_everywhere()}</p>
      <button
        type="button"
        className="r2-link"
        onClick={async () => {
          setError('');
          try {
            const { stopEverywhere } = await import('./share');
            setStopped(await stopEverywhere());
          } catch {
            setError(m.hatid_stop_error());
          }
        }}
      >
        {m.hatid_stopall_button()}
      </button>
      <p role="status">{stopped !== null ? m.hatid_stopall_done({ count: stopped }) : ''}</p>
      {error && <p role="alert">{error}</p>}
    </Disclosure>
  );
}

function Start() {
  const walk = trip.walk!;
  const [choices] = useState(() => arrivalChoices(walk.route.durationS));
  const [arriveBy, setArriveBy] = useState(choices[0]!);
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [nameError, setNameError] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const ids = useId();

  async function start(event: React.FormEvent) {
    event.preventDefault();
    const clean = name.trim().slice(0, 40);
    if (!clean) {
      setNameError(true);
      nameRef.current?.focus();
      return;
    }
    setNameError(false);
    setError('');
    setBusy(true);
    try {
      localStorage.setItem(NAME_KEY, clean);
    } catch {
      /* not saved: the share still starts */
    }
    try {
      const { startShare } = await import('./share');
      await startShare({
        name: clean,
        to: walk.to.name,
        line: walk.route.geometry,
        arriveBy,
        distanceM: walk.route.distanceM,
      });
      window.scrollTo(0, 0);
    } catch (err) {
      setError(err instanceof PasskeyError ? err.detail : err instanceof ApiError && err.status !== 0 && err.detail ? err.detail : m.hatid_start_error());
    } finally {
      setBusy(false);
    }
  }

  return (
    <MapTask
      label={m.route_hatid_new()}
      back={{ to: '/go', label: m.hatid_active_back_button() }}
      map={
        <WalkMap
          route={walk.route.geometry}
          walker={name || m.share_hatid_you()}
          to={walk.to.name}
          label={m.hatid_start_to({ placeName: walk.to.name })}
        />
      }
      foot={
        <button type="submit" form={`${ids}-form`} className="r2-btn r2-btn-primary" disabled={busy} aria-describedby={`${ids}-lock`}>
          <Icon name="share" />
          {m.hatid_start_button()}
        </button>
      }
    >
      <header className="hatid-head">
        <h1 tabIndex={-1}>{m.hatid_start_title()}</h1>
        <p>{m.hatid_start_to({ placeName: walk.to.name })}</p>
      </header>
      {error && (
        <p className="hatid-error" role="alert">
          <Icon name="state-problem" />
          {error}
        </p>
      )}
      <form id={`${ids}-form`} className="hatid-form" onSubmit={(e) => void start(e)} noValidate>
        <ul className="r2-card hatid-terms">
          <li>
            <Icon name="share" />
            <span>{m.hatid_start_shared()}</span>
          </li>
          <li>
            <Icon name="arrive" />
            <span>{m.hatid_start_ends()}</span>
          </li>
        </ul>
        <div className="hatid-field">
          <label htmlFor={`${ids}-name`}>{m.hatid_start_name_label()}</label>
          <input
            ref={nameRef}
            id={`${ids}-name`}
            className="hatid-input"
            value={name}
            maxLength={40}
            autoComplete="given-name"
            spellCheck={false}
            aria-describedby={`${ids}-name-hint${nameError ? ` ${ids}-name-error` : ''}`}
            aria-invalid={nameError || undefined}
            onChange={(e) => setName(e.target.value)}
          />
          <p id={`${ids}-name-hint`} className="r2-sub">
            {m.hatid_start_name_hint()}
          </p>
          {nameError && (
            <p id={`${ids}-name-error`} className="hatid-error">
              <Icon name="state-problem" />
              {m.hatid_start_name_error()}
            </p>
          )}
        </div>
        <fieldset className="hatid-field" aria-describedby={`${ids}-arrive-hint`}>
          <legend>{m.hatid_start_arrive_label()}</legend>
          <div className="hatid-choices">
            {choices.map((at, i) => (
              <label key={at}>
                <input type="radio" name="arrive" checked={arriveBy === at} onChange={() => setArriveBy(at)} />
                <span>
                  {i === 0
                    ? m.hatid_start_arrive_option({ time: formatClock(new Date(at)) })
                    : m.hatid_start_arrive_extra({ time: formatClock(new Date(at)) })}
                </span>
              </label>
            ))}
          </div>
          <p id={`${ids}-arrive-hint`} className="r2-sub">
            {m.hatid_start_arrive_hint()}
          </p>
        </fieldset>
        <p id={`${ids}-lock`} className="r2-sub">
          {m.hatid_start_lock_hint()}
        </p>
      </form>
      <Limits />
      <MoreInfo />
    </MapTask>
  );
}

function Limits() {
  return (
    <div className="r2-notice hatid-limits">
      <Icon name="info" weight="bold" />
      <div>
        <p>{m.hatid_start_limits()}</p>
        <p>{m.hatid_start_aid()}</p>
      </div>
    </div>
  );
}

function Live({ share }: { share: ActiveShare }) {
  const { status } = useHatid();
  const [link, setLink] = useState('');
  const [notice, setNotice] = useState('');
  const [stopError, setStopError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const ids = useId();

  useEffect(() => {
    let alive = true;
    void import('./share').then((mod) => alive && setLink(mod.linkFor(share)));
    return () => {
      alive = false;
    };
  }, [share]);

  async function send() {
    setNotice('');
    if (navigator.share) {
      try {
        await navigator.share({ text: m.hatid_active_share_text(), url: link });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      setNotice(m.hatid_active_copied());
    } catch {
      setNotice(m.hatid_active_manual());
    }
  }

  async function stop() {
    setStopError('');
    try {
      const { stopShare } = await import('./share');
      await stopShare('stopped');
      dialog.current?.close();
      window.scrollTo(0, 0);
    } catch {
      setStopError(m.hatid_stop_error());
    }
  }

  const where = status.located === 'denied' ? m.hatid_active_location_off() : status.located === 'finding' ? m.hatid_active_finding() : null;
  const line = trip.walk?.to.name === share.to ? trip.walk.route.geometry : null;
  const head = (
    <header className="hatid-head">
      <h1 tabIndex={-1}>{m.hatid_active_title()}</h1>
      <p>{m.hatid_active_body({ placeName: share.to })}</p>
    </header>
  );
  const sendButton = (
    <button type="button" className="r2-btn r2-btn-primary" disabled={!link} onClick={() => void send()}>
      <Icon name="share" />
      {m.hatid_active_send_button()}
    </button>
  );
  const linkField = (
    <div className="hatid-link">
      <label htmlFor={`${ids}-link`}>{m.hatid_active_link_label()}</label>
      <input id={`${ids}-link`} className="hatid-input" readOnly translate="no" spellCheck={false} value={link} onFocus={(e) => e.target.select()} />
      <p role="status" className="r2-sub">
        {notice}
      </p>
    </div>
  );
  const state = (
    <ul className="r2-card hatid-ledger" aria-live="polite">
      <li data-tone={status.paused ? 'warn' : undefined}>
        <span className="hatid-ledger-mark" aria-hidden="true" />
        {status.paused ? m.hatid_active_paused() : (where ?? m.hatid_active_viewers({ count: status.viewers }))}
      </li>
      {!status.paused && where && <li>{m.hatid_active_viewers({ count: status.viewers })}</li>}
    </ul>
  );
  const actions = (
    <div className="hatid-actions">
      <Link className="r2-btn r2-btn-secondary" to={trip.walk ? '/go' : '/'}>
        {m.hatid_active_back_button()}
      </Link>
      <button type="button" className="r2-btn r2-btn-secondary" onClick={() => dialog.current?.showModal()}>
        {m.hatid_active_stop_button()}
      </button>
    </div>
  );
  const asking = (
    <dialog ref={dialog} className="hatid-dialog" aria-labelledby={`${ids}-stop`} aria-describedby={`${ids}-stop-body`}>
      <h2 id={`${ids}-stop`}>{m.hatid_stop_title()}</h2>
      <p id={`${ids}-stop-body`}>{m.hatid_stop_body()}</p>
      {stopError && <p role="alert">{stopError}</p>}
      <div className="hatid-actions">
        <button type="button" className="r2-btn r2-btn-secondary" autoFocus onClick={() => dialog.current?.close()}>
          {m.hatid_stop_keep_button()}
        </button>
        <button type="button" className="r2-btn r2-btn-secondary" onClick={() => void stop()}>
          {m.hatid_active_stop_button()}
        </button>
      </div>
    </dialog>
  );
  // The walk is known on this phone: show the way the other person sees. After a reload only the share itself is left.
  if (line)
    return (
      <>
        <MapTask
          label={m.hatid_active_title()}
          map={<WalkMap route={line} walker={share.name} to={share.to} label={m.hatid_start_to({ placeName: share.to })} />}
          foot={sendButton}
        >
          {head}
          {state}
          {linkField}
          {actions}
          <CheckinMessages />
          <Limits />
          <MoreInfo />
        </MapTask>
        {asking}
      </>
    );
  return (
    <section className="r2-page">
      <div className="r2-page-inner">
        {head}
        <PageGrid>
          <Col>
            <div className="r2-card r2-card-pad">
              {linkField}
              <div className="hatid-actions">{sendButton}</div>
            </div>
            {state}
            {actions}
            <CheckinMessages />
          </Col>
          <Col>
            <TheySee />
            <Limits />
            <MoreInfo />
          </Col>
        </PageGrid>
      </div>
      {asking}
    </section>
  );
}

function CheckinMessages() {
  const { status } = useHatid();
  const [busy, setBusy] = useState(false);
  if (status.push === 'on') return <p className="r2-sub">{m.hatid_active_push_on()}</p>;
  if (status.push === 'refused') return <p className="r2-sub">{m.hatid_active_push_off()}</p>;
  if (status.push === 'unavailable') return <p className="r2-sub">{m.hatid_push_unavailable()}</p>;
  return (
    <div className="r2-card r2-card-pad hatid-push">
      <p>{m.hatid_active_push_body()}</p>
      <button
        type="button"
        className="r2-btn r2-btn-secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const { enableCheckinMessages } = await import('./share');
          await enableCheckinMessages().finally(() => setBusy(false));
        }}
      >
        {m.hatid_active_push_button()}
      </button>
    </div>
  );
}

function Ended({ reason }: { reason: 'arrived' | 'stopped' }) {
  // Shown once: leaving the page clears it, so the next visit offers a new share.
  useEffect(() => () => resetStatus(), []);
  return (
    <section className="r2-page">
      <div className="r2-page-inner">
        <section className="r2-hero">
          <div>
            <h1 tabIndex={-1}>{m.hatid_ended_title()}</h1>
            <p role="status">{reason === 'arrived' ? m.hatid_ended_arrived_body() : m.hatid_ended_body()}</p>
            <div className="r2-actions">
              <Link className="r2-btn r2-btn-primary" to={reason === 'arrived' || !trip.walk ? '/' : '/go'}>
                {reason === 'arrived' || !trip.walk ? m.route_home() : m.hatid_active_back_button()}
              </Link>
            </div>
          </div>
          <Turtle state={reason === 'arrived' ? 'success' : 'idle'} size={160} />
        </section>
        <PageGrid>
          <Col><How /></Col>
          <Col><TheySee /></Col>
        </PageGrid>
      </div>
    </section>
  );
}
