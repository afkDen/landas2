import { sendNotification } from 'web-push';
import { sql } from 'drizzle-orm';
import { vapid } from '../config.js';
import type { Db } from '../db.js';

/**
 * Hatid Web Push (THREAT_MODEL H3, H6). Payloads are fixed templates: a kind, the session id and two times the
 * server already knows. Never a name, a place or a position. The contact's own browser fills in the walker's name
 * from what it decrypted itself (src/sw.ts), so no attacker text can reach anyone's lock screen.
 */

export type NoticeKind = 'checkin' | 'stop' | 'overdue' | 'arrived' | 'ended';
export type Notice = { v: 1; sid: string; kind: NoticeKind; beatAt: number | null; deadlineAt: number | null };

/** Push services a subscription may point at: https only, no other host (SSRF, H6). */
const HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];

export function allowedEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return url.protocol === 'https:' && !url.port && !url.username && !url.password && HOSTS.some((h) => h.test(url.hostname));
}

export type Subscription = { endpoint: string; p256dh: string; auth: string };
/** How long the push service may hold a message, and how urgently to deliver it. */
export type PushOptions = { ttl: number; urgency: 'high' | 'normal' | 'low' };
/** A late "has not arrived" is worse than none: the push service drops Hatid messages after 30 minutes. */
const HATID_PUSH: PushOptions = { ttl: 1800, urgency: 'high' };

/** Sends one message; resolves with the push service's status code. Tests pass their own. */
export type Sender = (sub: Subscription, payload: string, options?: PushOptions) => Promise<number>;

const webPushSender: Sender = async (sub, payload, options = HATID_PUSH) => {
  const keys = vapid();
  if (!keys) return 0;
  try {
    const res = await sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      payload,
      {
        vapidDetails: keys,
        TTL: options.ttl,
        urgency: options.urgency,
        timeout: 8000,
      },
    );
    return res.statusCode;
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    return typeof status === 'number' ? status : 0;
  }
};

let sender: Sender = webPushSender;
/** For tests: swap the sender and get the old one back. */
export function useSender(next: Sender | null): void {
  sender = next ?? webPushSender;
}

/** Sends through the current sender (Web Push, or a test's stand-in). Used by report messages too. */
export function pushTo(sub: Subscription, payload: string, options?: PushOptions): Promise<number> {
  return sender(sub, payload, options);
}

export function pushReady(): boolean {
  return sender !== webPushSender || vapid() !== null;
}

/**
 * Sends one notice to the session's subscriptions of one audience: contacts for stops, lateness, arrival and end;
 * the walker's own phone for check-ins. Subscriptions the push service no longer knows (404, 410) are removed.
 */
export async function fanOut(
  db: Db,
  notice: Notice,
  subs?: Array<Subscription & { role: string }>,
): Promise<number> {
  const role = notice.kind === 'checkin' ? 'walker' : 'contact';
  const list =
    subs ??
    ((
      await db.execute<Subscription & { role: string }>(
        sql`select endpoint, p256dh, auth, role from hatid_push where session_id = ${notice.sid}`,
      )
    ).rows as Array<Subscription & { role: string }>);
  const targets = list.filter((s) => s.role === role && allowedEndpoint(s.endpoint));
  if (!targets.length || !pushReady()) return 0;
  const payload = JSON.stringify(notice);
  const results = await Promise.all(targets.map((s) => sender(s, payload)));
  const gone = targets.filter((_, i) => results[i] === 404 || results[i] === 410).map((s) => s.endpoint);
  if (gone.length && !subs) {
    for (const endpoint of gone) {
      await db.execute(sql`delete from hatid_push where session_id = ${notice.sid} and endpoint = ${endpoint}`);
    }
  }
  return results.filter((s) => s >= 200 && s < 300).length;
}
