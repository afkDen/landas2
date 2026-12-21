import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { m } from '../i18n/paraglide/messages.js';
import { isNativeAndroid } from '../platform';
import { Col, Notice, Page, PageGrid } from '../ui/Page';
import { getMe, safeNext } from './api';
import { AccountGives, WithoutAccount } from './Benefits';
import { BrowserSignIn, usePasskeysHere } from './BrowserSignIn';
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
  const passkeys = usePasskeysHere();
  const [error, setError] = useState<string | null>(passkeysSupported() || isNativeAndroid() ? null : m.settings_signin_error_unsupported());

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
      <RecoveryCodes codes={state.codes} onDone={() => navigate(next, { replace: true })} />
    );
  }

  const working = state.step === 'working';
  return (
    <Page title={m.settings_signin_title()} lead={m.settings_signin_body_no_account()} titleId="signin-title">
      <PageGrid>
        <Col>
          <div className="r2-card acct-task">
            {deleted && (
              <div role="status">
                <Notice icon="state-ok" title={m.settings_signin_deleted()}>{m.share_signin_deleted_kept()}</Notice>
              </div>
            )}
            {error && <div role="alert"><Notice tone="problem" title={error} /></div>}
            <p role="status" className="acct-status">{working ? m.settings_signin_working() : ''}</p>
            {passkeys && (
              <>
                <div className="acct-choice">
                  <h2>{m.share_signin_have()}</h2>
                  <p className="r2-sub">{m.settings_signin_hint()}</p>
                  <button
                    type="button"
                    className="r2-btn r2-btn-primary"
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
                  <Link className="r2-link" to="/signin/recovery">{m.settings_signin_recovery_button()}</Link>
                </div>
                <div className="acct-choice">
                  <h2>{m.share_signin_new()}</h2>
                  <p className="r2-sub">{m.share_signin_new_sub()}</p>
                  <button
                    type="button"
                    className="r2-btn r2-btn-secondary"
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
                </div>
              </>
            )}
            <BrowserSignIn only={!passkeys} />
            <Disclosure label={m.settings_signin_more_button()}>
              <h2>{m.settings_signin_more_what_title()}</h2>
              <p>{m.settings_signin_more_what_body()}</p>
              <p>{m.settings_signin_more_no_password()}</p>
              <p>{m.settings_signin_more_private()}</p>
              {deleted && <p>{m.settings_signin_deleted_more_kept()}</p>}
            </Disclosure>
          </div>
        </Col>
        <Col><AccountGives /><WithoutAccount /></Col>
      </PageGrid>
    </Page>
  );
}
