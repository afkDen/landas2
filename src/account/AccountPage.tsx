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
import { Icon } from '../ui/Icon';
import { Card, Col, Notice, Page, PageGrid, Section } from '../ui/Page';
import { LoadingRows } from '../ui/States';
import { Turtle } from '../ui/Turtle';
import { AccountGives, WithoutAccount } from './Benefits';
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
      <Page title={m.settings_account_title()}>
        <LoadingRows label={m.app_loading()} />
      </Page>
    );
  }

  if (load.state === 'signed-out') {
    return (
      <Page
        title={m.settings_account_title()}
        back={{ to: '/you', label: m.shell_you_title() }}
      >
        <section className="r2-hero r2-decal" aria-labelledby="acct-hero">
          <div>
            <h2 id="acct-hero" className="t-brand r2-hero-title">{m.share_account_hero()}</h2>
            <p>{m.share_account_lead()}</p>
            <div className="r2-actions">
              <Link className="r2-btn r2-btn-primary" to="/signin?next=/account">
                <Icon name="you" weight="bold" />
                {m.settings_signin_title()}
              </Link>
            </div>
          </div>
          <Turtle state="explaining" size={150} moving={false} />
        </section>
        {error && <div role="alert"><Notice tone="problem" title={error} /></div>}
        <PageGrid>
          <Col><AccountGives /></Col>
          <Col>
            <WithoutAccount />
            <Notice icon="info" title={m.share_account_private()}>{m.share_account_private_sub()}</Notice>
          </Col>
        </PageGrid>
      </Page>
    );
  }

  if (codes) {
    return (
      <RecoveryCodes
        codes={codes}
        note={m.settings_account_codes_replaced()}
        onDone={() => {
          setCodes(null);
          setLoad({ state: 'ready', me: { ...load.me, recoveryCodesLeft: codes.length } });
        }}
      />
    );
  }

  const { me } = load;
  const disabled = busy !== null;
  return (
    <Page
      title={m.settings_account_title()}
      lead={m.share_account_in_lead()}
      back={{ to: '/you', label: m.shell_you_title() }}
    >
      {error && <div role="alert"><Notice tone="problem" title={error} /></div>}
      <p role="status" className="acct-status">{status}</p>
      <PageGrid>
        <Col>
          <section className="r2-card" aria-labelledby="acct-name">
            <div className="acct-id">
              <span className="acct-face" aria-hidden="true"><Icon name="you" variant="duo" /></span>
              <div>
                <h2 id="acct-name">{m.settings_account_name_label()}</h2>
                <p className="acct-handle" translate="no" data-testid="handle">{me.handle}</p>
              </div>
            </div>
            <Disclosure label={m.settings_account_more_button()}>
              <p>{m.settings_account_more_name()}</p>
            </Disclosure>
          </section>
          <Section title={m.settings_backup_label()} id="acct-backup">
            <Card pad>
              <p data-testid="backup-state" className="acct-lead">
                {isOn() ? m.settings_backup_state_on() : m.settings_backup_state_off()}
              </p>
              {backup.stopped && (
                <p className="r2-sub">
                  {backup.stopped === 'other_account' ? m.app_error_backup_other_account() : m.settings_backup_stopped()}
                </p>
              )}
              <p className="r2-sub">{m.settings_backup_note_body()}</p>
              <div className="r2-actions">
                <Link className="r2-btn r2-btn-secondary" to="/account/backup">
                  {isOn() ? m.settings_backup_manage_button() : m.settings_backup_start_button()}
                </Link>
              </div>
            </Card>
          </Section>
          <Section title={m.settings_account_codes_label()} id="acct-codes">
            <Card pad>
              <p className="acct-lead">{m.settings_account_codes_left({ count: me.recoveryCodesLeft })}</p>
              <p className="r2-sub">{m.share_account_codes_why()}</p>
              <div className="r2-actions">
                <button
                  type="button"
                  className="r2-btn r2-btn-secondary"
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
            </Card>
          </Section>
        </Col>
        <Col>
          <Section title={m.settings_account_data_label()} id="acct-data">
            <Card pad>
              <div className="acct-out">
                <button
                  type="button"
                  className="r2-btn r2-btn-secondary"
                  disabled={disabled}
                  aria-describedby="export-hint"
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
                <p id="export-hint" className="r2-sub">{m.settings_account_data_body()}</p>
              </div>
            </Card>
          </Section>
          <Section title={m.share_account_leave()} id="acct-leave">
            <Card pad>
              <div className="acct-out">
                <button
                  type="button"
                  className="r2-btn r2-btn-secondary"
                  disabled={disabled}
                  aria-describedby="signout-hint"
                  onClick={() =>
                    act('signout', async () => {
                      await api('POST', '/api/auth/logout');
                      navigate('/signin', { replace: true });
                    })
                  }
                >
                  {m.settings_account_signout_button()}
                </button>
                <p id="signout-hint" className="r2-sub">{m.share_account_signout_hint()}</p>
              </div>
              <div className="acct-out">
                <button
                  type="button"
                  className="r2-btn r2-btn-secondary"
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
                <p id="signout-all-hint" className="r2-sub">{m.settings_account_signout_all_body()}</p>
              </div>
              <div className="acct-out">
                <button
                  type="button"
                  className="r2-btn r2-btn-tonal acct-delete"
                  disabled={disabled}
                  aria-describedby="delete-hint"
                  onClick={() => dialog.current?.showModal()}
                >
                  {m.settings_account_delete_button()}
                </button>
                <p id="delete-hint" className="r2-sub">{m.share_account_delete_hint()}</p>
              </div>
            </Card>
          </Section>
        </Col>
      </PageGrid>

      <dialog ref={dialog} className="acct-dialog" aria-labelledby="delete-title" aria-describedby="delete-body">
        <h2 id="delete-title">
          {m.settings_account_delete_title()}
        </h2>
        <p id="delete-body">
          {m.settings_account_delete_body()}
        </p>
        <div className="acct-actions">
          <button type="button" className="r2-btn r2-btn-primary" onClick={() => dialog.current?.close()}>
            {m.settings_account_delete_keep_button()}
          </button>
          <button
            type="button"
            className="r2-btn r2-btn-tonal"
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
    </Page>
  );
}
