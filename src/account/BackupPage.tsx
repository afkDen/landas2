import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n/paraglide/messages.js';
import { useBackupStatus, isOn, start, turnOff, turnOn, dismissStopped, type Status } from '../sync/engine';
import { Icon } from '../ui/Icon';
import { Turtle } from '../ui/Turtle';
import { ApiError, api, getMe } from './api';
import { Disclosure } from './Disclosure';
import './account.css';

/**
 * Backup of needs and saved places (SPEC AC5). A separate yes, on its own screen, that names what is kept and how to
 * stop; signing in never turns it on. Turning it off deletes the copy in the account and says so.
 */
type View =
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  | { kind: 'ask'; handle: string; elsewhere: boolean }
  | { kind: 'on'; handle: string }
  | { kind: 'off-done' };

function errorText(err: unknown): string {
  return err instanceof ApiError ? err.detail : m.app_error_server();
}

function statusText(s: Status): string {
  switch (s.phase) {
    case 'working':
      return m.settings_backup_status_working();
    case 'waiting':
      return m.settings_backup_status_waiting();
    case 'signin':
      return m.settings_backup_status_signin();
    case 'error':
      return m.settings_backup_status_error();
    default:
      return m.settings_backup_status_done();
  }
}

export function Component() {
  const [shownView, setView] = useState<View>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = useBackupStatus();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const acted = useRef(false);

  useEffect(() => {
    start();
    let alive = true;
    (async () => {
      try {
        const me = await getMe();
        if (!alive) return;
        if (!me) return setView({ kind: 'signed-out' });
        if (isOn()) return setView({ kind: 'on', handle: me.handle });
        const remote = await api<{ on: boolean }>('GET', '/api/me/sync').catch(() => ({ on: false }));
        if (alive) setView({ kind: 'ask', handle: me.handle, elsewhere: remote.on });
      } catch (err) {
        if (alive) {
          setError(errorText(err));
          setView({ kind: 'signed-out' });
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Backup stopped while this screen was open (turned off on another phone): show the question again.
  const view: View =
    shownView.kind === 'on' && status.phase === 'off' && status.stopped
      ? { kind: 'ask', handle: shownView.handle, elsewhere: false }
      : shownView;

  // Move focus to the new heading when the screen changes after an action, so screen readers hear it.
  useEffect(() => {
    if (acted.current && (view.kind === 'on' || view.kind === 'off-done')) heading.current?.focus();
  }, [view.kind]);

  async function yes(handle: string) {
    setBusy(true);
    setError(null);
    try {
      await turnOn(handle);
      acted.current = true;
      setView({ kind: 'on', handle });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function off() {
    dialog.current?.close();
    setBusy(true);
    setError(null);
    try {
      await turnOff();
      acted.current = true;
      setView({ kind: 'off-done' });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const errorBox = error ? (
    <p className="acct-error" role="alert">
      {error}
    </p>
  ) : null;

  const note = (
    <aside className="folio-note">
      <Turtle state={busy || status.phase === 'working' ? 'thinking' : view.kind === 'on' ? 'success' : 'explaining'} size={140} />
      <div>
        <h2>{m.settings_backup_note_title()}</h2>
        <p>{m.settings_backup_note_body()}</p>
      </div>
    </aside>
  );

  if (view.kind === 'loading') {
    return (
      <div className="acct">
        <p role="status">{m.app_loading()}</p>
      </div>
    );
  }

  if (view.kind === 'signed-out') {
    return (
      <div className="acct">
        <section className="folio" aria-labelledby="backup-title">
          <header className="folio-heading">
            <h1 id="backup-title" className="acct-title">
              {m.settings_backup_label()}
            </h1>
            <p className="acct-body">{m.settings_backup_signed_out()}</p>
          </header>
          <div className="folio-body acct-card">
            {errorBox}
            <div className="acct-actions">
              <Link className="btn btn-primary" to="/signin?next=/account/backup">
                {m.settings_signin_title()}
              </Link>
            </div>
          </div>
          {note}
        </section>
      </div>
    );
  }

  if (view.kind === 'off-done') {
    return (
      <div className="acct">
        <section className="folio" aria-labelledby="backup-title">
          <header className="folio-heading">
            <h1 id="backup-title" className="acct-title" tabIndex={-1} ref={heading}>
              {m.settings_backup_off_done_title()}
            </h1>
          </header>
          <div className="folio-body acct-card">
            <p className="backup-done" role="status">
              <Icon name="state-ok" />
              <span>{m.settings_backup_off_done_body()}</span>
            </p>
            <div className="acct-actions">
              <Link className="btn btn-primary" to="/account">
                {m.settings_backup_back_button()}
              </Link>
            </div>
          </div>
          {note}
        </section>
      </div>
    );
  }

  if (view.kind === 'on') {
    return (
      <div className="acct">
        <section className="folio" aria-labelledby="backup-title">
          <header className="folio-heading">
            <h1 id="backup-title" className="acct-title" tabIndex={-1} ref={heading}>
              {m.settings_backup_on_title()}
            </h1>
            <p className="acct-body">{m.settings_backup_on_body()}</p>
          </header>
          <div className="folio-body acct-card">
            {errorBox}
            <p className="backup-state" role="status" data-phase={status.phase}>
              <Icon name={status.phase === 'waiting' || status.phase === 'error' ? 'state-unknown' : 'state-ok'} />
              <span>{statusText(status)}</span>
            </p>
            {status.copies > 0 && <p className="acct-notice-line">{m.settings_backup_copies()}</p>}
            {status.restored > 0 && <p className="acct-notice-line">{m.settings_backup_restored()}</p>}
            <Kept />
            <Disclosure label={m.settings_backup_more_button()}>
              <More />
            </Disclosure>
            <div className="acct-actions">
              <Link className="btn btn-secondary" to="/account">
                {m.settings_backup_back_button()}
              </Link>
              <button type="button" className="btn btn-quiet backup-off" disabled={busy} onClick={() => dialog.current?.showModal()}>
                {m.settings_backup_off_button()}
              </button>
            </div>
          </div>
          {note}
        </section>
        <dialog ref={dialog} className="acct-dialog" aria-labelledby="backup-off-title" aria-describedby="backup-off-body">
          <h2 id="backup-off-title" className="acct-subtitle">
            {m.settings_backup_off_title()}
          </h2>
          <p id="backup-off-body" className="acct-body">
            {m.settings_backup_off_body()}
          </p>
          <div className="acct-actions">
            <button type="button" className="btn btn-primary" onClick={() => dialog.current?.close()}>
              {m.settings_backup_off_keep_button()}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => void off()}>
              {m.settings_backup_off_confirm_button()}
            </button>
          </div>
        </dialog>
      </div>
    );
  }

  // The question: its own screen, its own yes.
  return (
    <div className="acct">
      <section className="folio" aria-labelledby="backup-title">
        <header className="folio-heading">
          <h1 id="backup-title" className="acct-title">
            {m.settings_backup_title()}
          </h1>
          <p className="acct-body">{m.settings_backup_ask_body()}</p>
        </header>
        <div className="folio-body acct-card">
          {status.stopped ? (
            <p className="acct-notice-line" role="status">
              {status.stopped === 'other_account' ? m.app_error_backup_other_account() : m.settings_backup_stopped()}
            </p>
          ) : null}
          {errorBox}
          <Kept />
          <p className="acct-hint">{m.settings_backup_ask_what()}</p>
          {view.elsewhere && <p className="acct-hint">{m.settings_backup_elsewhere()}</p>}
          <p className="acct-hint">{m.settings_backup_ask_stay()}</p>
          <p className="acct-hint">{m.settings_backup_ask_off()}</p>
          <Disclosure label={m.settings_backup_more_button()}>
            <More />
          </Disclosure>
          <div className="acct-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => {
                dismissStopped();
                void yes(view.handle);
              }}
            >
              {m.settings_backup_yes_button()}
            </button>
            <Link className="btn btn-secondary" to="/account">
              {m.settings_backup_no_button()}
            </Link>
          </div>
        </div>
        {note}
      </section>
    </div>
  );
}

/** Exactly what the copy holds, and what it never holds (the consent names it on the main screen). */
function Kept() {
  return (
    <div className="backup-kept-list">
      <p className="acct-label">{m.settings_backup_list_title()}</p>
      <ul>
        <li>
          <Icon name="profile-wheelchair" />
          <span>{m.settings_backup_list_needs()}</span>
        </li>
        <li>
          <Icon name="save" />
          <span>{m.settings_backup_list_places()}</span>
        </li>
        <li>
          <Icon name="home" />
          <span>{m.settings_backup_list_home()}</span>
        </li>
      </ul>
      <p className="backup-never">{m.settings_backup_list_never()}</p>
    </div>
  );
}

function More() {
  return (
    <>
      <p>{m.settings_backup_more_shared()}</p>
      <p>{m.settings_backup_more_not()}</p>
      <p>{m.settings_backup_more_who()}</p>
      <p>{m.settings_backup_more_lock()}</p>
      <p>{m.settings_backup_more_both()}</p>
      <p>{m.settings_backup_more_idle()}</p>
    </>
  );
}
