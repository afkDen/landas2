import { useEffect, useState } from 'react';
import { m } from '../i18n/paraglide/messages.js';
import { isNativeAndroid, nativePasskeys, openInBrowser } from '../platform';
import { Notice } from '../ui/Page';

/** False only in the Android app on a phone whose WebView cannot use passkeys. */
export function usePasskeysHere(): boolean {
  const [works, setWorks] = useState(true);
  useEffect(() => {
    if (!isNativeAndroid()) return;
    let live = true;
    void nativePasskeys().then((available) => live && setWorks(available));
    return () => {
      live = false;
    };
  }, []);
  return works;
}

/** The Android app only: the same account on the website, in the phone's browser. `only`: the app cannot do it itself. */
export function BrowserSignIn({ only }: { only: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!isNativeAndroid()) return null;
  return (
    <div className="acct-choice" data-testid="browser-sign-in">
      {only && <h2>{m.settings_signin_browser_title()}</h2>}
      <p className="r2-sub">{only ? m.settings_signin_browser_only() : m.settings_signin_browser_else()}</p>
      {failed && <div role="alert"><Notice tone="problem" title={m.settings_signin_browser_failed()} /></div>}
      <button
        type="button"
        className={only ? 'r2-btn r2-btn-primary' : 'r2-btn r2-btn-secondary'}
        onClick={() => void openInBrowser().then((opened) => setFailed(!opened))}
      >
        {m.settings_signin_browser_button()}
      </button>
    </div>
  );
}
