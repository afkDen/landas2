import { AccountNote } from './AccountNote';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { m } from '../i18n/paraglide/messages.js';
import { getMe, safeNext } from './api';
import { Disclosure } from './Disclosure';
import { PasskeyError, makeAccount, passkeysSupported, signInWithPasskey } from './passkey';
import { RecoveryCodes } from './RecoveryCodes';
import './account.css';

type State = { step: 'start' } | { step: 'working' } | { step: 'codes'; codes: string[] };

export function Component() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const deleted = params.get('deleted') === '1';
  const [state, setState] = useState<State>({ step: 'start' });
  const [error, setError] = useState<string | null>(passkeysSupported() ? null : m.settings_signin_error_unsupported());

  // Already signed in: go on. Half-way through a recovery: finish adding a passkey.
  useEffect(() => {
    let live = true;
    getMe()
      .then((me) => {
        if (!live || !me) return;
        navigate(me.needsPasskey ? '/signin/recovery' : next, { replace: true });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [navigate, next]);

  async function run(action: () => Promise<void>) {
    setError(null);
    setState({ step: 'working' });
    try {
      await action();
    } catch (err) {
      setError(err instanceof PasskeyError ? err.detail : m.app_error_server());
      setState({ step: 'start' });
    }
  }

  if (state.step === 'codes') {
    return (
      <div className="acct">
        <RecoveryCodes codes={state.codes} onDone={() => navigate(next, { replace: true })} />
      </div>
    );
  }

  const working = state.step === 'working';
  return (
    <div className="acct">
      <section className="folio" aria-labelledby="signin-title">
        <header className="folio-heading">
          <h1 id="signin-title" className="acct-title">
            {m.settings_signin_title()}
          </h1>
          <p className="acct-body">{m.settings_signin_body()}</p>
          <p className="acct-hint">{m.settings_signin_body_no_account()}</p>
        </header>
        <div className="folio-body acct-card">
          {deleted ? (
            <div className="acct-notice" role="status">
              <p>{m.settings_signin_deleted()}</p>
              <Disclosure label={m.settings_signin_more_button()}>
                <p>{m.settings_signin_deleted_more_kept()}</p>
              </Disclosure>
            </div>
          ) : null}

          {error ? (
            <p className="acct-error" role="alert">
              {error}
            </p>
          ) : null}
          <p role="status" className="acct-status">
            {working ? m.settings_signin_working() : ''}
          </p>

          <div className="acct-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={working}
              onClick={() =>
                run(async () => {
                  await signInWithPasskey();
                  navigate(next, { replace: true });
                })
              }
            >
              {m.settings_signin_button()}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={working}
              onClick={() =>
                run(async () => {
                  const { codes } = await makeAccount();
                  setState({ step: 'codes', codes });
                })
              }
            >
              {m.settings_signin_new_button()}
            </button>
            <Link className="btn btn-text" to="/signin/recovery">
              {m.settings_signin_recovery_button()}
            </Link>
          </div>
          <Disclosure label={m.settings_signin_more_button()}>
            <h2 className="acct-subtitle">{m.settings_signin_more_what_title()}</h2>
            <p>{m.settings_signin_more_what_body()}</p>
            <p>{m.settings_signin_more_no_password()}</p>
            <p>{m.settings_signin_more_private()}</p>
          </Disclosure>
        </div>
        <AccountNote busy={working} />
      </section>
    </div>
  );
}
