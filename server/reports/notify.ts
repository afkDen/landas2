import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db.js';
import { HttpError, json } from '../http/problem.js';
import { route } from '../http/router.js';
import { allowedEndpoint, pushReady, pushTo, type Subscription } from '../hatid/push.js';
import { hit, LIMITS } from '../ratelimit.js';

/**
 * Telling reporters that a report they sent changed (SPEC AC15, milestone exit bar). Two channels:
 *
 * 1. A calm "Updated" marker in My reports: `reports.update_unseen` is set on the report and on every pin merged into
 *    it whenever its state changes, and cleared when the reporter has seen My reports.
 * 2. An opt-in Web Push message, only to people who turned it on (`report_push` rows exist only after that explicit
 *    tap). The payload is a fixed template with no report id, place or words from anyone (THREAT_MODEL R7, H3): the
 *    phone's own saved sentence says "One of your reports changed" and opens My reports.
 */

export const REPORT_PUSH_PAYLOAD = JSON.stringify({ v: 1, type: 'report' });
/** A message about a report is still useful hours later, and is never urgent. */
const OPTIONS = { ttl: 43_200, urgency: 'normal' } as const;
/** At most this many sign-ups per account (phone, tablet, laptop...). */
export const REPORT_PUSH_MAX = 5;

/** For use inside db.batch: marks the report and every pin merged into it as changed for their reporters. */
export function markChanged(db: Db, reportId: string) {
  return db.execute(sql`update reports set update_unseen = true
    where (id = ${reportId} or merged_into = ${reportId}) and reporter_id is not null`);
}

/**
 * Sends the fixed "one of your reports changed" message to the opted-in reporters of a report and of the pins merged
 * into it. Never throws: a failed message must not undo or fail the change it reports. Returns how many were sent.
 */
export async function tellReporters(db: Db, reportId: string): Promise<number> {
  try {
    if (!pushReady()) return 0;
    const res = await db.execute<Subscription & { user_id: string }>(sql`
      select p.user_id, p.endpoint, p.p256dh, p.auth from report_push p
      where p.user_id in (select reporter_id from reports
        where (id = ${reportId} or merged_into = ${reportId}) and reporter_id is not null)`);
    let sent = 0;
    const allowed = new Map<string, boolean>();
    for (const sub of res.rows) {
      if (!allowedEndpoint(sub.endpoint)) continue;
      // A brigade of votes must not turn into a stream of messages: a few a day per person.
      if (!allowed.has(sub.user_id)) allowed.set(sub.user_id, (await hit(db, LIMITS.reportPushSend, sub.user_id)).ok);
      if (!allowed.get(sub.user_id)) continue;
      const status = await pushTo(sub, REPORT_PUSH_PAYLOAD, OPTIONS);
      if (status >= 200 && status < 300) sent++;
      if (status === 404 || status === 410) {
        await db.execute(sql`delete from report_push where user_id = ${sub.user_id} and endpoint = ${sub.endpoint}`);
      }
    }
    return sent;
  } catch {
    return 0;
  }
}

const signUp = z.strictObject({
  endpoint: z.string().max(1024),
  keys: z.strictObject({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});
const endpointOnly = z.strictObject({ endpoint: z.string().max(1024) });

export const notifyRoutes = [
  // Turning messages on: only ever called after the reporter taps "Tell me when my reports change".
  route({
    method: 'POST', path: '/api/me/report-push', policy: { kind: 'user' }, body: signUp,
    limits: [LIMITS.default, LIMITS.reportPushSignup],
    handler: async ({ db, auth, body }) => {
      if (!allowedEndpoint(body.endpoint)) throw new HttpError(422, 'bad_request');
      const user = auth!.user.id;
      const res = await db.execute(sql`
        insert into report_push (user_id, endpoint, p256dh, auth)
        select ${user}, ${body.endpoint}, ${body.keys.p256dh}, ${body.keys.auth}
        where (select count(*) from report_push where user_id = ${user} and endpoint <> ${body.endpoint}) < ${REPORT_PUSH_MAX}
        on conflict (user_id, endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth
        returning id`);
      if (!res.rows.length) throw new HttpError(429, 'too_many_tries');
      return json({ on: true, ready: pushReady() });
    },
  }),
  route({
    method: 'POST', path: '/api/me/report-push/check', policy: { kind: 'user' }, body: endpointOnly,
    handler: async ({ db, auth, body }) => {
      const res = await db.execute(sql`select 1 from report_push where user_id = ${auth!.user.id} and endpoint = ${body.endpoint}`);
      return json({ on: res.rows.length > 0 });
    },
  }),
  route({
    method: 'DELETE', path: '/api/me/report-push', policy: { kind: 'user' }, body: endpointOnly,
    handler: async ({ db, auth, body }) => {
      await db.execute(sql`delete from report_push where user_id = ${auth!.user.id} and endpoint = ${body.endpoint}`);
      return json({ on: false });
    },
  }),
  // My reports was shown: the "Updated" markers have been seen.
  route({
    method: 'POST', path: '/api/me/reports/seen', policy: { kind: 'user' }, body: z.strictObject({}),
    handler: async ({ db, auth }) => {
      await db.execute(sql`update reports set update_unseen = false where reporter_id = ${auth!.user.id} and update_unseen`);
      return json({ done: true });
    },
  }),
];
