import { AccountNote } from './AccountNote';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { m } from '../i18n/paraglide/messages.js';
import type { Me } from './api';
import { ApiError, api, getMe } from './api';
import { Disclosure } from './Disclosure';
import { saveFile } from './download';
import { PasskeyError, confirmItsYou } from './passkey';
import { RecoveryCodes } from './RecoveryCodes';
import { isOn, useBackupStatus } from '../sync/engine';
import './account.css';

type Load = { state: 'loading' } | { state: 'signed-out' } | { state: 'ready'; me: Me };

function message(err: unknown): string {
  if (err instanceof PasskeyError || err instanceof ApiError) return err.detail;
  return m.app_error_server();
}

export function Component() {
  const navigate = useNavigate();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const backup = useBackupStatus();

  useEffect(() => {
    getMe()
      .then((me) => {
        if (!me) setLoad({ state: 'signed-out' });
        else if (me.needsPasskey) navigate('/signin/recovery', { replace: true });
        else setLoad({ state: 'ready', me });
      })
      .catch((err) => {
        setError(message(err));
        setLoad({ state: 'signed-out' });
      });
  }, [navigate]);

  /** Runs an action that may first need the screen lock (export, delete, new codes). */
  async function act(name: string, action: () => Promise<void>, needsConfirm = false) {
    setError(null);
    setStatus(needsConfirm ? m.settings_account_confirming() : '');
    setBusy(name);
    try {
      if (needsConfirm) await confirmItsYou();
      setStatus('');
      await action();
    } catch (err) {
      setStatus('');
      setError(message(err));
    } finally {
      setBusy(null);
    }
  }

  if (load.state === 'loading') {
    return (
      <div className="acct">
        <p role="status">{m.app_loading()}</p>
      </div>
    );
  }

  if (load.state === 'signed-out') {
    return (
      <div className="acct">
        <section className="folio" aria-labelledby="acct-title">
          <header className="folio-heading">
            <h1 id="acct-title" className="acct-title">
              {m.settings_account_title()}
            </h1>
            <p className="acct-body">{m.settings_account_signed_out_body()}</p>
          </header>
          <div className="folio-body acct-card">
            {error ? (
              <p className="acct-error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="acct-actions">
              <Link className="btn btn-primary" to="/signin?next=/account">
                {m.settings_signin_title()}
              </Link>
            </div>
          </div>
          <AccountNote />
        </section>
      </div>
    );
  }

  if (codes) {
    return (
      <div className="acct">
        <RecoveryCodes
          codes={codes}
          note={m.settings_account_codes_replaced()}
          onDone={() => {
            setCodes(null);
            setLoad({ state: 'ready', me: { ...load.me, recoveryCodesLeft: codes.length } });
          }}
        />
      </div>
    );
  }

  const { me } = load;
  const disabled = busy !== null;
  return (
    <div className="acct">
      <section className="folio" aria-labelledby="acct-title">
        <header className="folio-heading">
          <h1 id="acct-title" className="acct-title">
            {m.settings_account_title()}
          </h1>

          <p className="acct-label">{m.settings_account_name_label()}</p>
          <p className="acct-handle" translate="no" data-testid="handle">
            {me.handle}
          </p>
          <Disclosure label={m.settings_account_more_button()}>
            <p>{m.settings_account_more_name()}</p>
          </Disclosure>
        </header>
        <div className="folio-body acct-card">
          {error ? (
            <p className="acct-error" role="alert">
              {error}
            </p>
          ) : null}
          <p role="status" className="acct-status">
            {status}
          </p>

          <div className="acct-section acct-safe">
            <h2 className="acct-subtitle">{m.settings_account_codes_label()}</h2>
            <p className="acct-hint">{m.settings_account_codes_left({ count: me.recoveryCodesLeft })}</p>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={disabled}
              onClick={() =>
                act(
                  'codes',
                  async () => {
                    const res = await api<{ codes: string[] }>('POST', '/api/auth/recovery-codes');
                    setCodes(res.codes);
                  },
                  true,
                )
              }
            >
              {m.settings_account_codes_button()}
            </button>
          </div>

          <div className="acct-section">
            <h2 className="acct-subtitle">{m.settings_backup_label()}</h2>
            <p className="acct-hint" data-testid="backup-state">
              {isOn() ? m.settings_backup_state_on() : m.settings_backup_state_off()}
            </p>
            {backup.stopped ? (
              <p className="acct-hint">
                {backup.stopped === 'other_account' ? m.app_error_backup_other_account() : m.settings_backup_stopped()}
              </p>
            ) : null}
            <Link className="btn btn-secondary backup-link" to="/account/backup">
              {isOn() ? m.settings_backup_manage_button() : m.settings_backup_start_button()}
            </Link>
          </div>

          <div className="acct-section">
            <h2 className="acct-subtitle">{m.settings_account_data_label()}</h2>
            <p className="acct-hint">{m.settings_account_data_body()}</p>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={disabled}
              onClick={() =>
                act(
                  'export',
                  async () => {
                    const data = await api<unknown>('GET', '/api/me/export');
                    saveFile('landas-my-data.json', JSON.stringify(data, null, 2), 'application/json');
                    setStatus(m.settings_account_data_done());
                  },
                  true,
                )
              }
            >
              {m.settings_account_data_button()}
            </button>
          </div>

          <div className="acct-section">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={disabled}
              onClick={() =>
                act('signout', async () => {
                  await api('POST', '/api/auth/logout');
                  navigate('/signin', { replace: true });
                })
              }
            >
              {m.settings_account_signout_button()}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={disabled}
              aria-describedby="signout-all-hint"
              onClick={() =>
                act('signout-all', async () => {
                  await api('POST', '/api/auth/logout-all');
                  navigate('/signin', { replace: true });
                })
              }
            >
              {m.settings_account_signout_all_button()}
            </button>
            <p id="signout-all-hint" className="acct-hint">
              {m.settings_account_signout_all_body()}
            </p>
          </div>

          <div className="acct-section">
            <button
              type="button"
              className="btn btn-quiet"
              disabled={disabled}
              onClick={() => dialog.current?.showModal()}
            >
              {m.settings_account_delete_button()}
            </button>
          </div>
        </div>
        <AccountNote codes busy={disabled} />
      </section>

      <dialog ref={dialog} className="acct-dialog" aria-labelledby="delete-title" aria-describedby="delete-body">
        <h2 id="delete-title" className="acct-subtitle">
          {m.settings_account_delete_title()}
        </h2>
        <p id="delete-body" className="acct-body">
          {m.settings_account_delete_body()}
        </p>
        <div className="acct-actions">
          <button type="button" className="btn btn-primary" onClick={() => dialog.current?.close()}>
            {m.settings_account_delete_keep_button()}
          </button>
          <button
            type="button"
            className="btn btn-quiet"
            disabled={disabled}
            onClick={() => {
              dialog.current?.close();
              void act(
                'delete',
                async () => {
                  await api('DELETE', '/api/me');
                  navigate('/signin?deleted=1', { replace: true });
                },
                true,
              );
            }}
          >
            {m.settings_account_delete_confirm_button()}
          </button>
        </div>
      </dialog>
    </div>
  );
}
