import { ApiError } from '../account/api';
import { m } from '../i18n';
import type { Box } from './crypto';
import type { Kind } from './rules';

/** What the walker's phone hears back after each update (server/hatid/routes.ts `walkerView`). */
export type WalkerView = {
  ask: Kind | null;
  tell_at: number | null;
  told: boolean;
  viewers: number;
  deadline_at: number;
  expires_at: number;
  seq: number;
  stale?: boolean;
};

/**
 * After a share ends, for 24 hours, the contact's browser reads only this: why and when it ended, and the walker's
 * name sealed with the link key (`iv.ct`, or null for older shares). No position, route or distance.
 */
export type EndedView = { ended: { reason: 'arrived' | 'stopped' | 'expired'; at: number; name: string | null } };

/** What a contact's browser reads: sealed boxes plus plain timing. */
export type ViewerView = {
  seq: number;
  pos: Box | null;
  route: string | null;
  deadline_at: number;
  grace_s: number;
  beat_at: number | null;
  alert: Kind | null;
  expires_at: number;
  push: boolean;
};

/** JSON call to the Hatid API. Failures carry the server's plain sentence; no signal is status 0. */
export async function call<T>(
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      // Never tell the server which page asked: the viewer's address holds nothing secret, but keep it quiet.
      referrerPolicy: 'no-referrer',
      headers: method === 'GET' ? headers : { 'Content-Type': 'application/json', ...headers },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    throw new ApiError(0, 'offline', m.app_error_offline());
  }
  if (res.ok || res.status === 409) {
    const data = (await res.json()) as T;
    if (res.ok) return data;
    throw Object.assign(new ApiError(409, 'stale', ''), { data });
  }
  let problem: { code?: string; detail?: string } = {};
  try {
    problem = (await res.json()) as typeof problem;
  } catch {
    /* not JSON */
  }
  throw new ApiError(res.status, problem.code ?? 'server', problem.detail ?? m.app_error_server());
}

export async function pushKey(): Promise<string | null> {
  try {
    return (await call<{ key: string | null }>('GET', '/api/hatid/push-key')).key;
  } catch {
    return null;
  }
}

function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const b64 = key.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (key.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export type PushOutcome = 'on' | 'refused' | 'unsupported' | 'unavailable' | 'failed';

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** iPhones and iPads deliver web messages only to pages added to the Home Screen. */
export function needsHomeScreen(): boolean {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone;
  return ios && !standalone;
}

/**
 * Asks for permission (only after a tap), subscribes this browser and signs it up for one share.
 * `token` marks the walker's own phone (check-in messages); without it this browser is a contact.
 */
export async function subscribe(sid: string, token?: string): Promise<{ outcome: PushOutcome; endpoint?: string }> {
  if (!pushSupported()) return { outcome: 'unsupported' };
  const key = await pushKey();
  if (!key) return { outcome: 'unavailable' };
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { outcome: 'refused' };
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
    const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    await call('POST', `/api/hatid/${sid}/push`, { endpoint: json.endpoint, keys: json.keys, ...(token ? { token } : {}) });
    return { outcome: 'on', endpoint: json.endpoint };
  } catch {
    return { outcome: 'failed' };
  }
}
