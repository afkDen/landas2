import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { HATID, expiryFor, plan, type Kind } from '../../src/hatid/rules.js';
import { hatidSecret, vapid } from '../config.js';
import { hmac, randomToken, safeEqual } from '../crypto.js';
import type { Db } from '../db.js';
import { HttpError, json } from '../http/problem.js';
import type { Ctx, Route } from '../http/router.js';
import { route } from '../http/router.js';
import { LIMITS } from '../ratelimit.js';
import { allowedEndpoint, fanOut, type Subscription } from './push.js';
import { wakeIfStill, wakeWhenDue } from './wake.js';
import { TIMING_COLUMNS, act, maybeSweep, sweep, tellNow, timingOf, type TimingRow } from './sweep.js';

/**
 * Hatid safe-walk sharing (SPEC AC20; ARCHITECTURE "Hatid crypto"; THREAT_MODEL §4.1).
 *
 * - The server stores one session row: ids, times, flags and the latest sealed position. It cannot read where
 *   anyone is: the key lives only in the link fragment.
 * - Writes need the owner's sign-in AND the per-share write token, kept only as an HMAC (H4).
 * - Nothing lists shares: every read names one share by its 128-bit id, and the walker's "stop all" answers with a
 *   count only. Unknown shares, and ended ones after their 24-hour note is gone, answer the same 404 (H2).
 * - Ending a share deletes the row; push sign-ups go with it (ON DELETE CASCADE). What is left is a note in
 *   hatid_ended (reason, time, the sealed name; no position), so the contact reads "Ana arrived at 6:42 pm".
 */

const b64 = (max: number) => z.string().regex(/^[A-Za-z0-9_-]+$/).max(max);
const SID = /^[A-Za-z0-9_-]{22}$/;
const iv = z.string().regex(/^[A-Za-z0-9_-]{16}$/);
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const stillS = z.number().int().min(0).max(3600).nullable();

/** How long a contact can still read how a share ended (docs/DECISIONS.md 2026-12-20; THREAT_MODEL H1, H8). */
export const ENDED_KEEP_S = 24 * 60 * 60;

type EndedReason = 'arrived' | 'stopped' | 'expired';

const tokenHash = (t: string) => hmac(hatidSecret(), `hatid-write:${t}`);
const viewerHash = (sid: string, viewer: string) => hmac(hatidSecret(), `hatid-viewer:${sid}:${viewer}`).slice(0, 12);

function sidOf(ctx: Ctx): string {
  const id = ctx.params.id ?? '';
  if (!SID.test(id)) throw new HttpError(404, 'not_found');
  return id;
}

/** The walker's stillness → still_since. Under two minutes, or unknown (no fresh fix), clears it. */
const stillSql = (s: number | null) =>
  s === null || s * 1000 < HATID.stillReportMs
    ? sql`null`
    : sql`coalesce(still_since, now() - make_interval(secs => ${s}))`;

/** What the walker's phone needs after every update: whether to ask "Are you OK?" and who has opened the link. */
function walkerView(row: TimingRow, now = Date.now()) {
  const p = plan(timingOf(row), now);
  return {
    ask: p.ask,
    tell_at: p.tellAt,
    told: p.alert !== null,
    viewers: Number(row.viewers),
    deadline_at: timingOf(row).deadlineAt,
    expires_at: Number(row.expires_ms),
    seq: Number(row.last_seq),
  };
}

/** The owner's own live share, checked against the write token; the same 404 for anything else. */
async function owned(ctx: Ctx, sid: string, writeToken: string): Promise<TimingRow> {
  const res = await ctx.db.execute<TimingRow & { write_token_hash: string }>(sql`select ${TIMING_COLUMNS}, write_token_hash
    from hatid_sessions where id = ${sid} and owner_id = ${ctx.auth!.user.id} and expires_at > now()`);
  const row = res.rows[0] as (TimingRow & { write_token_hash: string }) | undefined;
  if (!row || !safeEqual(row.write_token_hash, tokenHash(writeToken))) throw new HttpError(404, 'not_found');
  return row;
}

async function endShare(db: Db, sid: string, ownerId: string, reason: 'arrived' | 'stopped'): Promise<boolean> {
  // Read the contacts' sign-ups first, delete the row (the viewer sees the end at once), then tell them.
  const subs = (
    await db.execute<Subscription & { role: string }>(sql`select endpoint, p256dh, auth, role from hatid_push
      where session_id = ${sid} and exists (select 1 from hatid_sessions s where s.id = ${sid} and s.owner_id = ${ownerId})`)
  ).rows as Array<Subscription & { role: string }>;
  // One statement: the row goes (position, route, push sign-ups) and the note of how it ended takes its place.
  const gone = await db.execute(sql`with gone as (
      delete from hatid_sessions where id = ${sid} and owner_id = ${ownerId} returning id, name_ciphertext
    ), noted as (
      insert into hatid_ended (id, reason, ended_at, name_ciphertext, purge_at)
      select id, ${reason}, now(), name_ciphertext, now() + make_interval(secs => ${ENDED_KEEP_S}) from gone
      on conflict (id) do nothing
    )
    select id from gone`);
  if (gone.rows.length !== 1) return false;
  await fanOut(db, { v: 1, sid, kind: reason === 'arrived' ? 'arrived' : 'ended', beatAt: null, deadlineAt: null }, subs);
  return true;
}

/** How a share ended, while its note is kept: from hatid_ended, or a row past its time the sweep has not reached yet. */
async function endedNote(db: Db, sid: string): Promise<{ reason: EndedReason; at: number; name: string | null } | null> {
  const res = await db.execute<{ reason: EndedReason; at_ms: number; name_ciphertext: string | null }>(sql`
    select reason, (extract(epoch from ended_at) * 1000)::float8 as at_ms, name_ciphertext
      from hatid_ended where id = ${sid} and purge_at > now()
    union all
    select 'expired', (extract(epoch from expires_at) * 1000)::float8, name_ciphertext
      from hatid_sessions where id = ${sid} and expires_at <= now()
    limit 1`);
  const row = res.rows[0] as { reason: EndedReason; at_ms: number; name_ciphertext: string | null } | undefined;
  return row ? { reason: row.reason, at: Number(row.at_ms), name: row.name_ciphertext } : null;
}

export const hatidRoutes: Route[] = [
  // The public half of the push keys, so a contact's browser can sign up. null = messages are not set up here.
  route({
    method: 'GET',
    path: '/api/hatid/push-key',
    policy: { kind: 'public' },
    handler: () => json({ key: vapid()?.publicKey ?? null }),
  }),

  // Start sharing. A fresh screen-lock check every time (H5: nobody can quietly start a share from your phone).
  route({
    method: 'POST',
    path: '/api/hatid',
    policy: { kind: 'user', fresh: true },
    limits: [LIMITS.hatidStart],
    body: z.strictObject({
      // The phone picks the 128-bit id (crypto.getRandomValues) so it can seal the route for it before sending.
      id: z.string().regex(SID),
      arrive_by: z.number().int(),
      grace_s: z.number().int().min(300).max(3600).optional(),
      route: z.strictObject({ iv, ct: b64(43_900) }),
      // The display name alone, sealed under label `name`, so a contact still sees it after the route is deleted.
      name: z.strictObject({ iv, ct: b64(560) }).optional(),
    }),
    handler: async (ctx) => {
      const now = Date.now();
      const { arrive_by, route: box, name } = ctx.body;
      if (arrive_by < now + 60_000 || arrive_by > now + HATID.maxShareMs - 30 * 60_000) throw new HttpError(422, 'bad_request');
      const graceS = ctx.body.grace_s ?? HATID.graceS;
      const id = ctx.body.id;
      const writeToken = randomToken(32);
      const expires = expiryFor(now, arrive_by, graceS);
      // An id that ended in the last 24 hours is not reused: its contacts are still reading how it ended.
      await ctx.db.execute(sql`insert into hatid_sessions
        (id, owner_id, write_token_hash, route_ciphertext, name_ciphertext, deadline_at, grace_s, beat_at, created_at,
          updated_at, expires_at)
        select ${id}, ${ctx.auth!.user.id}::uuid, ${tokenHash(writeToken)}, ${`${box.iv}.${box.ct}`},
          ${name ? `${name.iv}.${name.ct}` : null}::text,
          ${new Date(arrive_by).toISOString()}::timestamptz, ${graceS}::int, ${new Date(now).toISOString()}::timestamptz,
          ${new Date(now).toISOString()}::timestamptz, ${new Date(now).toISOString()}::timestamptz,
          ${new Date(expires).toISOString()}::timestamptz
        where not exists (select 1 from hatid_ended where id = ${id})
        on conflict (id) do nothing`);
      const mine = await ctx.db.execute<TimingRow>(sql`select ${TIMING_COLUMNS} from hatid_sessions where id = ${id}
        and owner_id = ${ctx.auth!.user.id} and write_token_hash = ${tokenHash(writeToken)}`);
      if (mine.rows.length !== 1) throw new HttpError(409, 'bad_request');
      await wakeWhenDue(mine.rows[0] as TimingRow, now);
      return json({ id, token: writeToken, expires_at: expires, grace_s: graceS }, { status: 201 });
    },
  }),

  // The latest sealed position; overwrites the last one (no history). Sequence numbers only go up (H4).
  route({
    method: 'PUT',
    path: '/api/hatid/:id/pos',
    policy: { kind: 'user' },
    limits: [LIMITS.hatidWrite],
    body: z.strictObject({ token, seq: z.number().int().min(1).max(2 ** 31 - 1), iv, ct: b64(2800), still_s: stillS }),
    handler: async (ctx) => {
      const sid = sidOf(ctx);
      const b = ctx.body;
      const res = await ctx.db.execute<TimingRow>(sql`update hatid_sessions set
          ciphertext = ${b.ct}, iv = ${b.iv}, last_seq = ${b.seq}, beat_at = now(), updated_at = now(),
          still_since = ${stillSql(b.still_s)}
        where id = ${sid} and owner_id = ${ctx.auth!.user.id} and expires_at > now()
          and write_token_hash = ${tokenHash(b.token)} and last_seq < ${b.seq}
        returning ${TIMING_COLUMNS}`);
      const row = res.rows[0] as TimingRow | undefined;
      if (!row) {
        const current = await owned(ctx, sid, b.token);
        // A repeated or older sequence number: say which one is current so the phone can carry on.
        return json({ ...walkerView(current), stale: true }, { status: 409 });
      }
      await act(ctx.db, row);
      await wakeIfStill(row);
      await maybeSweep(ctx.db);
      return json(walkerView(row));
    },
  }),

  // A small sign of life when there is no new position (screen off, no fix). About 80 bytes.
  route({
    method: 'POST',
    path: '/api/hatid/:id/heartbeat',
    policy: { kind: 'user' },
    limits: [LIMITS.hatidWrite],
    body: z.strictObject({ token, still_s: stillS }),
    handler: async (ctx) => {
      const sid = sidOf(ctx);
      const res = await ctx.db.execute<TimingRow>(sql`update hatid_sessions set beat_at = now(),
          still_since = ${stillSql(ctx.body.still_s)}
        where id = ${sid} and owner_id = ${ctx.auth!.user.id} and expires_at > now()
          and write_token_hash = ${tokenHash(ctx.body.token)}
        returning ${TIMING_COLUMNS}`);
      const row = res.rows[0] as TimingRow | undefined;
      if (!row) throw new HttpError(404, 'not_found');
      await act(ctx.db, row);
      await wakeIfStill(row);
      await maybeSweep(ctx.db);
      return json(walkerView(row));
    },
  }),

  // The walker answers a check-in: "I'm OK", "Add 15 minutes" or "Tell Ana now".
  route({
    method: 'POST',
    path: '/api/hatid/:id/checkin',
    policy: { kind: 'user' },
    limits: [LIMITS.hatidWrite],
    body: z.strictObject({ token, action: z.enum(['ok', 'more', 'tell']) }),
    handler: async (ctx) => {
      const sid = sidOf(ctx);
      const row = await owned(ctx, sid, ctx.body.token);
      const snooze = HATID.snoozeMs / 1000;
      if (ctx.body.action === 'tell') {
        const p = plan(timingOf(row), Date.now());
        const kind: Kind = p.ask ?? 'overdue';
        await tellNow(ctx.db, row, kind);
        const fresh = await owned(ctx, sid, ctx.body.token);
        return json(walkerView(fresh));
      }
      const more = ctx.body.action === 'more';
      const res = await ctx.db.execute<TimingRow>(sql`update hatid_sessions set
          snooze_until = now() + make_interval(secs => ${snooze}),
          still_since = null,
          deadline_at = case when ${more} then greatest(deadline_at, now()) + make_interval(secs => ${snooze}) else deadline_at end,
          expires_at = case when ${more} then least(created_at + make_interval(secs => ${HATID.maxShareMs / 1000}),
            greatest(expires_at, greatest(deadline_at, now()) + make_interval(secs => ${snooze} + grace_s + ${HATID.afterArrivalMs / 1000})))
            else expires_at end
        where id = ${sid} and owner_id = ${ctx.auth!.user.id} and expires_at > now()
        returning ${TIMING_COLUMNS}`);
      const updated = res.rows[0] as TimingRow | undefined;
      if (!updated) throw new HttpError(404, 'not_found');
      await wakeWhenDue(updated);
      return json(walkerView(updated));
    },
  }),

  // End one share: arrived or stopped. Only the owner's sign-in is needed, so a lost phone's share can be ended
  // from another device (H9). The row and every push sign-up are deleted.
  route({
    method: 'DELETE',
    path: '/api/hatid/:id',
    policy: { kind: 'user' },
    limits: [LIMITS.hatidWrite],
    body: z.strictObject({ reason: z.enum(['arrived', 'stopped']) }),
    handler: async (ctx) => {
      const sid = sidOf(ctx);
      const ok = await endShare(ctx.db, sid, ctx.auth!.user.id, ctx.body.reason);
      if (!ok) throw new HttpError(404, 'not_found');
      return json({ ended: true });
    },
  }),

  // End every share of this account (another phone, a lost phone). Answers with a count only: never a list.
  route({
    method: 'DELETE',
    path: '/api/hatid',
    policy: { kind: 'user' },
    limits: [LIMITS.hatidWrite],
    body: z.strictObject({}),
    handler: async (ctx) => {
      const ids = (
        await ctx.db.execute<{ id: string }>(sql`select id from hatid_sessions where owner_id = ${ctx.auth!.user.id}`)
      ).rows as Array<{ id: string }>;
      let ended = 0;
      for (const { id } of ids) if (await endShare(ctx.db, id, ctx.auth!.user.id, 'stopped')) ended++;
      return json({ ended });
    },
  }),

  // The contact's view: sealed position and route plus plain timing. No account; the link is the permission.
  // After the end, for 24 hours: only how and when it ended, and the sealed name (no position, route or distance).
  route({
    method: 'GET',
    path: '/api/hatid/:id',
    policy: { kind: 'public' },
    limits: [LIMITS.hatidView],
    handler: async (ctx) => {
      const sid = sidOf(ctx);
      const viewer = ctx.req.headers.get('x-hatid-viewer') ?? '';
      const res = await ctx.db.execute<TimingRow & { ciphertext: string | null; iv: string | null; route_ciphertext: string | null }>(
        /^[A-Za-z0-9_-]{22}$/.test(viewer)
          ? sql`update hatid_sessions set viewers = case
                when ${viewerHash(sid, viewer)} = any(viewers) or cardinality(viewers) >= 20 then viewers
                else array_append(viewers, ${viewerHash(sid, viewer)}) end,
              viewer_count = least(20, cardinality(viewers) + case when ${viewerHash(sid, viewer)} = any(viewers) then 0 else 1 end)
              where id = ${sid} and expires_at > now()
              returning ${TIMING_COLUMNS}, ciphertext, iv, route_ciphertext`
          : sql`select ${TIMING_COLUMNS}, ciphertext, iv, route_ciphertext from hatid_sessions
              where id = ${sid} and expires_at > now()`,
      );
      const row = res.rows[0] as (TimingRow & { ciphertext: string | null; iv: string | null; route_ciphertext: string | null }) | undefined;
      if (!row) {
        const ended = await endedNote(ctx.db, sid);
        if (!ended) throw new HttpError(404, 'not_found');
        return json({ ended });
      }
      await act(ctx.db, row);
      await maybeSweep(ctx.db);
      const timing = timingOf(row);
      const p = plan(timing, Date.now());
      return json({
        seq: Number(row.last_seq),
        pos: row.ciphertext && row.iv ? { iv: row.iv, ct: row.ciphertext } : null,
        route: row.route_ciphertext,
        deadline_at: timing.deadlineAt,
        grace_s: timing.graceS,
        beat_at: row.beat_ms === null ? null : Number(row.beat_ms),
        alert: p.alert,
        expires_at: Number(row.expires_ms),
        push: vapid() !== null,
      });
    },
  }),

  // Sign up for messages about one share: contacts, or (with the write token) the walker's own phone.
  route({
    method: 'POST',
    path: '/api/hatid/:id/push',
    policy: { kind: 'public' },
    limits: [LIMITS.hatidPush],
    body: z.strictObject({
      endpoint: z.string().max(1024),
      keys: z.strictObject({ p256dh: b64(120), auth: b64(40) }),
      token: token.optional(),
    }),
    handler: async (ctx) => {
      const sid = sidOf(ctx);
      if (!allowedEndpoint(ctx.body.endpoint)) throw new HttpError(422, 'bad_request');
      let role: 'contact' | 'walker' = 'contact';
      if (ctx.body.token) {
        if (!ctx.auth) throw new HttpError(401, 'sign_in_needed');
        await owned(ctx, sid, ctx.body.token);
        role = 'walker';
      }
      const cap = role === 'walker' ? 2 : 5;
      const res = await ctx.db.execute(sql`insert into hatid_push (session_id, endpoint, p256dh, auth, role)
        select ${sid}, ${ctx.body.endpoint}, ${ctx.body.keys.p256dh}, ${ctx.body.keys.auth}, ${role}
        where exists (select 1 from hatid_sessions where id = ${sid} and expires_at > now())
          and (select count(*) from hatid_push where session_id = ${sid} and role = ${role} and endpoint <> ${ctx.body.endpoint}) < ${cap}
        on conflict (session_id, endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, role = excluded.role
        returning 1`);
      if (res.rows.length !== 1) {
        const exists = await ctx.db.execute(sql`select 1 from hatid_sessions where id = ${sid} and expires_at > now()`);
        if (!exists.rows.length) throw new HttpError(404, 'not_found');
        throw new HttpError(429, 'too_many_tries');
      }
      return json({ ok: true }, { status: 201 });
    },
  }),

  route({
    method: 'DELETE',
    path: '/api/hatid/:id/push',
    policy: { kind: 'public' },
    limits: [LIMITS.hatidPush],
    body: z.strictObject({ endpoint: z.string().max(1024) }),
    handler: async (ctx) => {
      const sid = sidOf(ctx);
      await ctx.db.execute(sql`delete from hatid_push where session_id = ${sid} and endpoint = ${ctx.body.endpoint}`);
      return json({ ok: true });
    },
  }),

  // The last safety net, called by a GitHub Actions schedule. Shares normally wake themselves (wake.ts).
  route({
    method: 'GET',
    path: '/api/cron/hatid',
    policy: { kind: 'cron' },
    limits: [],
    handler: async (ctx) => json({ ok: true, ...(await sweep(ctx.db)) }),
  }),
];
