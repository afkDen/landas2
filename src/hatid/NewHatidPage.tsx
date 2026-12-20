import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Disclosure } from '../account/Disclosure';
import '../account/account.css';
import { ApiError, getMe } from '../account/api';
import { PasskeyError } from '../account/passkey';
import { m } from '../i18n';
import { formatClock } from '../i18n/format';
import { trip } from '../routing/trip';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import { resetStatus, useHatid, type ActiveShare } from './active';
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
  if (me === 'loading') return <section className="folio hatid" aria-busy="true" />;
  if (me === 'out')
    return (
      <Shell title={m.hatid_signin_title()} intro={m.hatid_signin_body()}>
        <Link className="btn btn-primary" to={`/signin?next=${encodeURIComponent('/hatid/new')}`}>
          {m.hatid_signin_button()}
        </Link>
      </Shell>
    );
  if (!trip.walk)
    return (
      <Shell title={m.hatid_plan_title()} intro={m.hatid_plan_body()}>
        <Link className="btn btn-primary" to="/plan">
          {m.hatid_plan_button()}
        </Link>
      </Shell>
    );
  return <Start />;
}

function Shell({ title, intro, children, turtle = true }: { title: string; intro: string; children: React.ReactNode; turtle?: boolean }) {
  return (
    <section className="folio hatid">
      <header className="folio-heading">
        <h1>{title}</h1>
        <p>{intro}</p>
      </header>
      <div className="folio-body hatid-sheet">{children}</div>
      <aside className="folio-note folio-tip">
        {turtle && <Turtle state="explaining" />}
        <div>
          <h2>{m.hatid_start_note_title()}</h2>
          <p>{m.hatid_start_note_body()}</p>
        </div>
      </aside>
    </section>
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
        className="btn btn-quiet"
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
    <Shell title={m.hatid_start_title()} intro={m.hatid_start_to({ placeName: walk.to.name })}>
      <form className="hatid-form" onSubmit={(e) => void start(e)} noValidate>
        <ul className="hatid-terms">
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
          <p id={`${ids}-name-hint`} className="hatid-hint">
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
          <p id={`${ids}-arrive-hint`} className="hatid-hint">
            {m.hatid_start_arrive_hint()}
          </p>
        </fieldset>
        <div className="hatid-go">
          <button type="submit" className="btn btn-primary" disabled={busy} aria-describedby={`${ids}-lock`}>
            <Icon name="share" />
            {m.hatid_start_button()}
          </button>
          <p id={`${ids}-lock`} className="hatid-hint">
            {m.hatid_start_lock_hint()}
          </p>
          {error && (
            <p className="hatid-error" role="alert">
              <Icon name="state-problem" />
              {error}
            </p>
          )}
        </div>
      </form>
      <Limits />
      <MoreInfo />
    </Shell>
  );
}

function Limits() {
  return (
    <div className="hatid-limits">
      <Icon name="info" />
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
  return (
    <Shell title={m.hatid_active_title()} intro={m.hatid_active_body({ placeName: share.to })} turtle={!status.ask}>
      <div className="hatid-link">
        <label htmlFor={`${ids}-link`}>{m.hatid_active_link_label()}</label>
        <input id={`${ids}-link`} className="hatid-input" readOnly translate="no" spellCheck={false} value={link} onFocus={(e) => e.target.select()} />
        <button type="button" className="btn btn-primary" disabled={!link} onClick={() => void send()}>
          <Icon name="share" />
          {m.hatid_active_send_button()}
        </button>
        <p role="status" className="hatid-hint">
          {notice}
        </p>
      </div>
      <ul className="hatid-ledger" aria-live="polite">
        <li data-tone={status.paused ? 'warn' : undefined}>
          <span className="hatid-ledger-mark" aria-hidden="true" />
          {status.paused ? m.hatid_active_paused() : (where ?? m.hatid_active_viewers({ count: status.viewers }))}
        </li>
        {!status.paused && where && <li>{m.hatid_active_viewers({ count: status.viewers })}</li>}
      </ul>
      <CheckinMessages />
      <div className="hatid-actions">
        <Link className="btn btn-secondary" to={trip.walk ? '/go' : '/'}>
          {m.hatid_active_back_button()}
        </Link>
        <button type="button" className="btn btn-secondary" onClick={() => dialog.current?.showModal()}>
          {m.hatid_active_stop_button()}
        </button>
      </div>
      <dialog ref={dialog} className="hatid-dialog" aria-labelledby={`${ids}-stop`} aria-describedby={`${ids}-stop-body`}>
        <h2 id={`${ids}-stop`}>{m.hatid_stop_title()}</h2>
        <p id={`${ids}-stop-body`}>{m.hatid_stop_body()}</p>
        {stopError && <p role="alert">{stopError}</p>}
        <div className="hatid-actions">
          <button type="button" className="btn btn-secondary" autoFocus onClick={() => dialog.current?.close()}>
            {m.hatid_stop_keep_button()}
          </button>
          <button type="button" className="btn btn-secondary hatid-stop" onClick={() => void stop()}>
            {m.hatid_active_stop_button()}
          </button>
        </div>
      </dialog>
      <Limits />
      <MoreInfo />
    </Shell>
  );
}

function CheckinMessages() {
  const { status } = useHatid();
  const [busy, setBusy] = useState(false);
  if (status.push === 'on') return <p className="hatid-hint">{m.hatid_active_push_on()}</p>;
  if (status.push === 'refused') return <p className="hatid-hint">{m.hatid_active_push_off()}</p>;
  if (status.push === 'unavailable') return <p className="hatid-hint">{m.hatid_push_unavailable()}</p>;
  return (
    <div className="hatid-push">
      <p>{m.hatid_active_push_body()}</p>
      <button
        type="button"
        className="btn btn-secondary"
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
    <section className="folio hatid">
      <header className="folio-heading">
        <h1>{m.hatid_ended_title()}</h1>
        <p role="status">{reason === 'arrived' ? m.hatid_ended_arrived_body() : m.hatid_ended_body()}</p>
      </header>
      <div className="folio-body hatid-sheet">
        <Link className="btn btn-primary" to={reason === 'arrived' || !trip.walk ? '/' : '/go'}>
          {reason === 'arrived' || !trip.walk ? m.route_home() : m.hatid_active_back_button()}
        </Link>
      </div>
      <aside className="folio-note folio-tip">
        <Turtle state={reason === 'arrived' ? 'success' : 'idle'} />
        <div>
          <h2>{m.hatid_start_note_title()}</h2>
          <p>{m.hatid_start_note_body()}</p>
        </div>
      </aside>
    </section>
  );
}
