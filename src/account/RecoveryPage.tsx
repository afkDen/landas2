import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { m } from '../i18n/paraglide/messages.js';
import { Icon } from '../ui/Icon';
import { Card, Col, Notice, Page, PageGrid, Rows, Section } from '../ui/Page';
import { ApiError, api, getMe } from './api';
import { AccountGives, WithoutAccount } from './Benefits';
import { BrowserSignIn, usePasskeysHere } from './BrowserSignIn';
import { PasskeyError, addPasskey } from './passkey';
import './account.css';

export function Component() {
  const navigate = useNavigate();
  const inputId = useId();
  const [step, setStep] = useState<'code' | 'passkey'>('code');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const passkeys = usePasskeysHere();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    getMe()
      .then((me) => {
        if (me?.needsPasskey) setStep('passkey');
        else if (me) navigate('/account', { replace: true });
      })
      .catch(() => undefined);
  }, [navigate]);

  useEffect(() => {
    if (step === 'passkey') heading.current?.focus();
  }, [step]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (code.replace(/[\s-]/g, '').length < 20) {
      setError(m.settings_recovery_error_wrong());
      return;
    }
    setBusy(true);
    try {
      await api('POST', '/api/auth/recovery', { code: code.trim() });
      setStep('passkey');
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : m.app_error_server());
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    setError(null);
    setBusy(true);
    try {
      await addPasskey();
      navigate('/account', { replace: true });
    } catch (err) {
      setError(err instanceof PasskeyError ? err.detail : m.app_error_server());
    } finally {
      setBusy(false);
    }
  }

  // A code works once and the next step makes a passkey, so it is not taken where a passkey cannot be made.
  if (!passkeys) {
    return (
      <Page
        title={m.settings_recovery_title()}
        titleId="recovery-title"
        back={{ to: '/signin', label: m.settings_recovery_back_button() }}
      >
        <Card pad><BrowserSignIn only /></Card>
      </Page>
    );
  }

  if (step === 'passkey') {
    return (
      <section className="r2-page" aria-labelledby="add-title">
        <div className="r2-page-inner">
          <header className="r2-page-head">
            <div>
              <h1 id="add-title" tabIndex={-1} ref={heading}>{m.settings_recovery_passkey_title()}</h1>
              <p>{m.settings_recovery_passkey_body()}</p>
            </div>
          </header>
          <PageGrid>
            <Col>
              <Card pad>
                {error && <div role="alert"><Notice tone="problem" title={error} /></div>}
                <p role="status" className="acct-status">{busy ? m.settings_signin_working() : ''}</p>
                <p className="r2-sub">{m.settings_signin_hint()}</p>
                <div>
                  <button type="button" className="r2-btn r2-btn-primary" disabled={busy} onClick={finish}>
                    {m.settings_recovery_passkey_button()}
                  </button>
                </div>
                <BrowserSignIn only={false} />
              </Card>
              <AccountGives />
              <Section title={m.share_recovery_about()} id="recovery-about">
                <Rows rows={[{ key: 'used', icon: 'state-ok', tone: 'ok', title: m.share_recovery_used(), sub: m.share_recovery_used_sub() }]} />
              </Section>
            </Col>
            <Col>
              <Section title={m.settings_signin_more_what_title()} id="recovery-what">
                <Card pad><p className="r2-sub">{m.settings_signin_more_what_body()}</p></Card>
              </Section>
              <WithoutAccount />
            </Col>
          </PageGrid>
        </div>
      </section>
    );
  }

  return (
    <Page
      title={m.settings_recovery_title()}
      lead={m.settings_recovery_body()}
      titleId="recovery-title"
      back={{ to: '/signin', label: m.settings_recovery_back_button() }}
    >
      <PageGrid>
        <Col>
          <Card pad>
            <form className="acct-form" onSubmit={submit} noValidate>
              <label htmlFor={inputId}>{m.settings_recovery_label()}</label>
              <input
                id={inputId}
                className="acct-code"
                name="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                autoComplete="one-time-code"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                inputMode="text"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${inputId}-error` : `${inputId}-hint`}
                required
              />
              {error ? (
                <p id={`${inputId}-error`} className="acct-error" role="alert">{error}</p>
              ) : (
                <p id={`${inputId}-hint`} className="r2-sub">{m.share_recovery_hint()}</p>
              )}
              <button type="submit" className="r2-btn r2-btn-primary" disabled={busy}>
                {m.settings_recovery_button()}
              </button>
            </form>
          </Card>
          <Section title={m.share_recovery_none()} id="recovery-none">
            <Card pad>
              <p className="r2-sub">{m.share_recovery_none_sub()}</p>
              <div>
                <Link className="r2-btn r2-btn-secondary" to="/signin">
                  <Icon name="you" />
                  {m.settings_signin_new_button()}
                </Link>
              </div>
            </Card>
          </Section>
        </Col>
        <Col>
          <Section title={m.share_recovery_about()} id="recovery-about">
            <Rows rows={[
              { key: 'where', icon: 'save', tone: 'ok', title: m.share_recovery_where(), sub: m.share_recovery_where_sub() },
              { key: 'once', icon: 'state-ok', tone: 'ok', title: m.share_recovery_once(), sub: m.share_recovery_once_sub() },
              { key: 'next', icon: 'you', tone: 'ok', title: m.share_recovery_next(), sub: m.share_recovery_next_sub() },
            ]} />
          </Section>
          <WithoutAccount />
        </Col>
      </PageGrid>
    </Page>
  );
}
