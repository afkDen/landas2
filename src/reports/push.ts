import { m } from '../i18n';
import { needsHomeScreen, pushKey, pushSupported, type PushOutcome } from '../hatid/api';

/**
 * Opt-in messages when a report you sent changes (server/reports/notify.ts). Nothing is asked or sent until the
 * reporter taps "Tell me when my reports change". The message itself carries no words from the server: the sentence,
 * in the reporter's language, is saved on this phone now and read by the service worker (src/sw.ts) when a message
 * arrives, so the lock screen never shows a place or anything someone else wrote.
 */

export const REPORT_TEXT_CACHE = 'landas-texts';
export const REPORT_TEXT_KEY = '/__landas/report-message';

export type ReportPushState = PushOutcome | 'off' | 'home-screen' | 'checking';

const request: RequestInit = { credentials: 'same-origin', cache: 'no-store', redirect: 'error' };

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const b64 = key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (key.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function post(method: 'POST' | 'DELETE', path: string, body: unknown): Promise<Response | null> {
  return fetch(path, { ...request, method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(
    () => null,
  );
}

async function current(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** Whether this browser is signed up for report messages (asks nothing, shows no prompt). */
export async function reportPushState(): Promise<ReportPushState> {
  if (!pushSupported()) return 'unsupported';
  if (needsHomeScreen()) return 'home-screen';
  if (Notification.permission === 'denied') return 'refused';
  const sub = await current().catch(() => null);
  if (!sub || Notification.permission !== 'granted') return 'off';
  const res = await post('POST', '/api/me/report-push/check', { endpoint: sub.endpoint });
  if (!res?.ok) return 'off';
  return ((await res.json()) as { on: boolean }).on ? 'on' : 'off';
}

/** Only after the reporter's tap: ask for permission, subscribe and sign up. */
export async function turnOnReportPush(): Promise<ReportPushState> {
  if (!pushSupported()) return 'unsupported';
  if (needsHomeScreen()) return 'home-screen';
  const key = await pushKey();
  if (!key) return 'unavailable';
  if ((await Notification.requestPermission()) !== 'granted') return 'refused';
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
    const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    const cache = await caches.open(REPORT_TEXT_CACHE);
    await cache.put(
      REPORT_TEXT_KEY,
      new Response(JSON.stringify({ title: m.report_push_title(), body: m.report_push_body() }), {
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const res = await post('POST', '/api/me/report-push', { endpoint: json.endpoint, keys: json.keys });
    return res?.ok ? 'on' : 'failed';
  } catch {
    return 'failed';
  }
}

/** Stops report messages for this browser. The browser subscription stays if Hatid still uses it. */
export async function turnOffReportPush(): Promise<ReportPushState> {
  const sub = await current().catch(() => null);
  if (sub) {
    const res = await post('DELETE', '/api/me/report-push', { endpoint: sub.endpoint });
    if (!res?.ok) return 'failed';
  }
  return 'off';
}
