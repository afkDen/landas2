import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { m } from '../i18n/paraglide/messages.js';
import { useBackupStatus, isOn, start, turnOff, turnOn, dismissStopped, type Status } from '../sync/engine';
import { Icon } from '../ui/Icon';
import { Card, Col, Notice, Page, PageGrid, Rows, Section } from '../ui/Page';
import { EmptyArt, LoadingRows } from '../ui/States';
import { ApiError, api, getMe } from './api';
import { AccountGives } from './Benefits';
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

  const errorBox = error && <div role="alert"><Notice tone="problem" title={error} /></div>;
  const back = { to: '/account', label: m.settings_account_title() };

  if (view.kind === 'loading') {
    return (
      <Page title={m.settings_backup_label()} back={back}>
        <LoadingRows label={m.app_loading()} />
      </Page>
    );
  }

  if (view.kind === 'signed-out') {
    return (
      <Page
        title={m.settings_backup_label()}
        back={back}
      >
        <section className="r2-hero r2-decal" aria-labelledby="backup-hero">
          <div>
            <h2 id="backup-hero" className="t-brand r2-hero-title">{m.settings_backup_note_title()}</h2>
            <p>{m.settings_backup_signed_out()}</p>
            <div className="r2-actions">
              <Link className="r2-btn r2-btn-primary" to="/signin?next=/account/backup">{m.settings_signin_title()}</Link>
            </div>
          </div>
          <EmptyArt object="saved" turtle="explaining" size={150} />
        </section>
        {errorBox}
        <PageGrid>
          <Col><Kept /><Private /></Col>
          <Col><Works /></Col>
        </PageGrid>
      </Page>
    );
  }

  if (view.kind === 'off-done') {
    return (
      <section className="r2-page" aria-labelledby="backup-title">
        <div className="r2-page-inner">
          <header className="r2-page-head">
            <h1 id="backup-title" tabIndex={-1} ref={heading}>{m.settings_backup_off_done_title()}</h1>
          </header>
          <PageGrid>
            <Col>
              <p className="backup-state" role="status">
                <Icon name="state-ok" />
                <span>{m.settings_backup_off_done_body()}</span>
              </p>
              <div>
                <Link className="r2-btn r2-btn-primary" to="/account">{m.settings_backup_back_button()}</Link>
              </div>
              <AccountGives />
            </Col>
            <Col><Works /></Col>
          </PageGrid>
        </div>
      </section>
    );
  }

  if (view.kind === 'on') {
    return (
      <section className="r2-page" aria-labelledby="backup-title">
        <div className="r2-page-inner">
          <header className="r2-page-head">
            <div>
              <Link className="r2-back" to="/account">
                <Icon name="back" weight="bold" />
                {back.label}
              </Link>
              <h1 id="backup-title" tabIndex={-1} ref={heading}>{m.settings_backup_on_title()}</h1>
              <p>{m.settings_backup_on_body()}</p>
            </div>
          </header>
          {errorBox}
          <PageGrid>
            <Col>
              <p className="backup-state" role="status" data-phase={status.phase}>
                <Icon name={status.phase === 'waiting' || status.phase === 'error' ? 'state-unknown' : 'state-ok'} />
                <span>{statusText(status)}</span>
              </p>
              {status.copies > 0 && <Notice title={m.settings_backup_copies()} />}
              {status.restored > 0 && <Notice title={m.settings_backup_restored()} />}
              <Kept />
              <Private />
            </Col>
            <Col>
              <Section title={m.share_backup_stop()} id="backup-stop">
                <Card pad>
                  <p className="r2-sub">{m.share_backup_stop_sub()}</p>
                  <div className="r2-actions">
                    <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => dialog.current?.showModal()}>
                      {m.settings_backup_off_button()}
                    </button>
                  </div>
                </Card>
              </Section>
              <Card>
                <Disclosure label={m.settings_backup_more_button()}>
                  <More />
                </Disclosure>
              </Card>
            </Col>
          </PageGrid>
        </div>
        <dialog ref={dialog} className="acct-dialog" aria-labelledby="backup-off-title" aria-describedby="backup-off-body">
          <h2 id="backup-off-title">{m.settings_backup_off_title()}</h2>
          <p id="backup-off-body">{m.settings_backup_off_body()}</p>
          <div className="acct-actions">
            <button type="button" className="r2-btn r2-btn-primary" onClick={() => dialog.current?.close()}>
              {m.settings_backup_off_keep_button()}
            </button>
            <button type="button" className="r2-btn r2-btn-tonal" onClick={() => void off()}>
              {m.settings_backup_off_confirm_button()}
            </button>
          </div>
        </dialog>
      </section>
    );
  }

  // The question: its own screen, its own yes.
  return (
    <Page title={m.settings_backup_title()} lead={m.settings_backup_ask_body()} back={back}>
      {status.stopped && (
        <div role="status">
          <Notice title={status.stopped === 'other_account' ? m.app_error_backup_other_account() : m.settings_backup_stopped()} />
        </div>
      )}
      {errorBox}
      <PageGrid>
        <Col>
          <Kept />
          <div className="acct-actions">
            <button
              type="button"
              className="r2-btn r2-btn-primary"
              disabled={busy}
              onClick={() => {
                dismissStopped();
                void yes(view.handle);
              }}
            >
              {m.settings_backup_yes_button()}
            </button>
            <Link className="r2-btn r2-btn-secondary" to="/account">{m.settings_backup_no_button()}</Link>
          </div>
          <Private />
        </Col>
        <Col>
          {view.elsewhere && <Notice title={m.settings_backup_elsewhere()} />}
          <Works />
          <Card>
            <Disclosure label={m.settings_backup_more_button()}>
              <More />
            </Disclosure>
          </Card>
        </Col>
      </PageGrid>
    </Page>
  );
}

/** Exactly what the copy holds, and what it never holds (the consent names it on the main screen). */
function Kept() {
  return (
    <Section title={m.settings_backup_list_title()} id="backup-kept">
      <Rows rows={[
        { key: 'needs', icon: 'profile-wheelchair', tone: 'ok', title: m.settings_backup_list_needs() },
        { key: 'places', icon: 'save', tone: 'ok', title: m.settings_backup_list_places() },
        { key: 'home', icon: 'home', tone: 'ok', title: m.settings_backup_list_home() },
      ]} />
      <p className="acct-never">
        <Icon name="info" size={20} />
        <span>{m.settings_backup_list_never()}</span>
      </p>
    </Section>
  );
}

/** How the backup behaves: where it goes, that it waits for a yes, and how it ends. */
function Works() {
  return (
    <Section title={m.share_backup_how()} id="backup-how">
      <Rows rows={[
        { key: 'every', icon: 'pocket', title: m.share_backup_where(), sub: m.settings_backup_ask_what() },
        { key: 'yes', icon: 'state-ok', title: m.share_backup_your_call(), sub: m.settings_backup_ask_stay() },
        { key: 'stop', icon: 'close', title: m.share_backup_stop(), sub: m.settings_backup_ask_off() },
      ]} />
    </Section>
  );
}

/** Who can read the copy, in the open: this is health information. */
function Private() {
  return (
    <Section title={m.share_backup_who()} id="backup-who">
      <Rows rows={[
        { key: 'you', icon: 'you', title: m.settings_backup_more_who() },
        { key: 'lock', icon: 'state-ok', title: m.settings_backup_more_lock() },
      ]} />
    </Section>
  );
}

function More() {
  return (
    <>
      <p>{m.settings_backup_more_shared()}</p>
      <p>{m.settings_backup_more_not()}</p>
      <p>{m.settings_backup_more_both()}</p>
      <p>{m.settings_backup_more_idle()}</p>
    </>
  );
}
