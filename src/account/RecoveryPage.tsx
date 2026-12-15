import { AccountNote } from './AccountNote';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { m } from '../i18n/paraglide/messages.js';
import { ApiError, api, getMe } from './api';
import { PasskeyError, addPasskey } from './passkey';
import './account.css';

export function Component() {
  const navigate = useNavigate();
  const inputId = useId();
  const [step, setStep] = useState<'code' | 'passkey'>('code');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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

  if (step === 'passkey') {
    return (
      <div className="acct">
        <section className="folio" aria-labelledby="add-title">
          <header className="folio-heading">
            <h1 id="add-title" className="acct-title" tabIndex={-1} ref={heading}>
              {m.settings_recovery_passkey_title()}
            </h1>
            <p className="acct-body">{m.settings_recovery_passkey_body()}</p>
          </header>
          <div className="folio-body acct-card">
            {error ? (
              <p className="acct-error" role="alert">
                {error}
              </p>
            ) : null}
            <p role="status" className="acct-status">
              {busy ? m.settings_signin_working() : ''}
            </p>
            <div className="acct-actions">
              <button type="button" className="btn btn-primary" disabled={busy} onClick={finish}>
                {m.settings_recovery_passkey_button()}
              </button>
            </div>
          </div>
          <AccountNote />
        </section>
      </div>
    );
  }

  return (
    <div className="acct">
      <form className="folio" aria-labelledby="recovery-title" onSubmit={submit} noValidate>
        <header className="folio-heading">
          <h1 id="recovery-title" className="acct-title">
            {m.settings_recovery_title()}
          </h1>
          <p className="acct-body">{m.settings_recovery_body()}</p>
        </header>
        <div className="folio-body acct-card">
          <label className="field-label" htmlFor={inputId}>
            {m.settings_recovery_label()}
          </label>
          <input
            id={inputId}
            className="field"
            name="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="one-time-code"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            inputMode="text"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${inputId}-error` : undefined}
            required
          />
          {error ? (
            <p id={`${inputId}-error`} className="acct-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="acct-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {m.settings_recovery_button()}
            </button>
            <Link className="btn btn-text" to="/signin">
              {m.settings_recovery_back_button()}
            </Link>
          </div>
        </div>
        <AccountNote codes busy={busy} />
      </form>
    </div>
  );
}
