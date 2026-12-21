import { getShare } from '../hatid/active';
import { canReload } from './update-rules';

/**
 * Moving this browser to a new version of LANDAS. The new version downloads in the background and then waits. It takes
 * over when the app opens, before anything is drawn, or when a person comes back after a while to a screen where
 * nothing can be lost. The new service worker has the last word: it also looks at the other open tabs (src/sw.ts).
 */
const AWAY_MS = 60_000;
const CHECK_EVERY_MS = 30 * 60_000;
const ANSWER_MS = 1000;
const TAKE_OVER_MS = 5000;

/** Asks the waiting version to take over. True when it did: the page is then reloading. */
export async function switchToNewVersion(): Promise<boolean> {
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller || getShare()) return false;
  const waiting = (await navigator.serviceWorker.getRegistration().catch(() => undefined))?.waiting;
  if (!waiting) return false;

  const tookOver = new Promise<boolean>((resolve) => {
    navigator.serviceWorker.addEventListener('controllerchange', () => resolve(true), { once: true });
    setTimeout(() => resolve(false), TAKE_OVER_MS);
  });
  const agreed = await new Promise<boolean>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (event) => resolve(event.data === true);
    setTimeout(() => resolve(false), ANSWER_MS);
    waiting.postMessage({ type: 'USE_NEW_VERSION' }, [port2]);
  });
  if (!agreed || !(await tookOver)) return false;
  location.reload();
  return true;
}

/** Looks for a new version now and then, and moves to it when a person returns to the app. */
export function watchForNewVersion(): void {
  let leftAt = 0;
  let checkedAt = Date.now();
  document.addEventListener('visibilitychange', () => {
    const now = Date.now();
    if (document.visibilityState === 'hidden') {
      leftAt = now;
      return;
    }
    if (now - checkedAt > CHECK_EVERY_MS) {
      checkedAt = now;
      void navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => undefined);
    }
    if (now - leftAt > AWAY_MS && canReload(location.pathname)) void switchToNewVersion();
  });
}
