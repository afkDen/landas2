import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { parseCell, PH_BOX } from '../../src/modes/grid.js';
import type { AuthState } from '../auth/sessions.js';
import { sha256Hex } from '../crypto.js';
import type { Db } from '../db.js';
import { HttpError, json } from '../http/problem.js';
import { route } from '../http/router.js';
import { activeFloods } from '../weather/data.js';
import { HAZARDS, MERGE_M, isPermanent, publicState, sendDeadline, type PublicState, type Status } from '../../src/reports/rules.js';
import { LIMITS } from '../ratelimit.js';
import { flagRoutes } from './flags.js';
import { notifyRoutes } from './notify.js';
import { photoRoutes } from './photos.js';
import { castVote } from './votes.js';

const pin = z.strictObject({
  client_id: z.uuid(),
  kind: z.literal('quick_pin'),
  hazard: z.enum(HAZARDS),
  lon: z.number().min(PH_BOX.west).max(PH_BOX.east),
  lat: z.number().min(PH_BOX.south).max(PH_BOX.north),
  created_at: z.iso.datetime({ precision: 3 }),
});

const day = 86_400_000;
const publisher = (id: string) => sha256Hex('outbox:' + id);

export async function submit(db: Db, user: AuthState['user'], body: z.infer<typeof pin>, now = Date.now()) {
  const { hazard, lon, lat, client_id } = body;
  const observed = Date.parse(body.created_at);
  if (!Number.isFinite(observed) || observed > now + 300_000) throw new HttpError(422, 'bad_request');
  const permanent = isPermanent(hazard);
  const deadline = sendDeadline(hazard, observed);
  const mergeM = permanent ? MERGE_M.permanent : MERGE_M.temporary;
  const key = sha256Hex(user.id + ':' + client_id.toLowerCase());
  const hash = sha256Hex(JSON.stringify([key, hazard, lon, lat, observed]));
  const young = now - user.createdAt.getTime() < day;
  const trusted = !young && user.trust > 0;
  const x = Math.floor(lon * 100), y = Math.floor(lat * 100);
  // Neon HTTP batches commit together. Take locks in a fixed order, then count on a
  // fresh READ COMMITTED snapshot so simultaneous tabs cannot spend the same slot.
  const [, , result] = await db.batch([
    db.execute(sql`select pg_advisory_xact_lock(1, hashtext(${user.id}))`),
    db.execute(sql`select pg_advisory_xact_lock(2, ${x * 10000 + y}::int)`),
    db.execute<{ outcome: string; id: string | null; target_reporter: string | null }>(sql`
      with prior as (
        select id, merged_into, submission_hash from reports where submission_key = ${key} and reporter_id = ${user.id}
      ), usage_counts as (
        select count(*) as daily, count(*) filter (where created_at > now() - interval '10 minutes') as recent
        from reports where reporter_id = ${user.id} and created_at > now() - interval '24 hours'
      ), target as (
        -- A live report of the same kind this close is the same problem: join it instead of adding a pin (AC15).
        select id, reporter_id from reports
        where category = ${hazard} and merged_into is null and closed_at is null
          and ((tier = 'temporary' and status in ('open', 'unconfirmed', 'verified') and expires_at > statement_timestamp())
            or (tier = 'permanent' and status in ('pending', 'verified')))
          and st_dwithin(geom::geography, st_setsrid(st_makepoint(${lon}, ${lat}), 4326)::geography, ${mergeM})
        order by geom <-> st_setsrid(st_makepoint(${lon}, ${lat}), 4326)
        limit 1
      ), decision as (
        select case
          when exists (select from prior where submission_hash = ${hash}) then 'replayed'
          when exists (select from prior) then 'conflict'
          when ${new Date(deadline).toISOString()}::timestamptz <= statement_timestamp() then 'expired'
          when daily >= ${young ? 5 : 20} then 'daily'
          when recent >= 5 then 'busy'
          when exists (select from target) then 'merged'
          when ${trusted}::boolean then ${permanent ? 'pending' : 'open'}::text
          when (select count(*) from reports where created_at > now() - interval '10 minutes'
            and status in ('unconfirmed','held')
            and geom && st_makeenvelope(${x / 100}, ${y / 100}, ${(x + 1) / 100}, ${(y + 1) / 100}, 4326)) >= 10 then 'held'
          else 'unconfirmed' end as outcome
        from usage_counts
      ), saved as (
        insert into reports (submission_key, submission_hash, reporter_id, category, tier, status, geom, expires_at,
          merged_into, trusted_origin)
        select ${key}, ${hash}, ${user.id}, ${hazard}, ${permanent ? 'permanent' : 'temporary'},
          outcome, st_setsrid(st_makepoint(${lon}, ${lat}),4326), ${permanent ? null : new Date(deadline).toISOString()}::timestamptz,
          (select id from target), outcome = 'open'
        from decision where outcome in ('held','pending','open','unconfirmed','merged')
        returning id, merged_into
      )
      select case when exists (select from saved) then (case when outcome = 'merged' then 'merged' else 'created' end)
          else outcome end as outcome,
        coalesce((select coalesce(merged_into, id) from saved), (select coalesce(merged_into, id) from prior)) as id,
        (select reporter_id from target) as target_reporter
      from decision`),
  ]);
  const outcome = result.rows[0]?.outcome;
  const id = result.rows[0]?.id ?? null;
  if (outcome === 'merged' && id) {
    // Joining someone else's report counts as saying it is still there, under the same rules as any vote.
    // Joining your own earlier report adds nothing (rules.eligibility refuses the reporter).
    await castVote(db, user, id, { answer: 'yes', lon, lat }, now).catch(() => undefined);
  }
  if (outcome === 'expired') throw new HttpError(422, 'bad_request');
  if (outcome === 'conflict') throw new HttpError(409, 'bad_request');
  if (outcome === 'daily' || outcome === 'busy') {
    throw new HttpError(429, 'too_many_tries', { 'Retry-After': outcome === 'daily' ? '86400' : '600' });
  }
  if (outcome !== 'created' && outcome !== 'replayed' && outcome !== 'merged') throw new HttpError(503, 'server');
  return json({ client_id, stored: true, id }, { status: outcome === 'replayed' ? 200 : 201 });
}

const vote = z.strictObject({
  answer: z.enum(['yes', 'no']),
  lon: z.number().min(PH_BOX.west).max(PH_BOX.east),
  lat: z.number().min(PH_BOX.south).max(PH_BOX.north),
});

/** What anyone may see of a live report: no reporter, no times, the place snapped to a fixed grid (R7). */
export type PublicReport = { id: string; hazard: string; lasting: boolean; confirmed: boolean; lon: number; lat: number };

export async function liveReports(db: Db, bbox: [number, number, number, number]): Promise<PublicReport[]> {
  const [w, s, e, n] = bbox;
  const m = 0.005;
  const res = await db.execute<{ id: string; category: string; tier: string; status: string; lon: number; lat: number }>(sql`
    select id, category, tier, status,
      st_x(st_snaptogrid(geom, 0.0002)) as lon, st_y(st_snaptogrid(geom, 0.0002)) as lat
    from reports
    where merged_into is null and closed_at is null
      and ((tier = 'temporary' and status in ('open', 'unconfirmed', 'verified') and expires_at > statement_timestamp())
        or (tier = 'permanent' and status in ('pending', 'verified')))
      and geom && st_makeenvelope(${w - m}, ${s - m}, ${e + m}, ${n + m}, 4326)
    limit 300`);
  return res.rows.map((r) => ({
    id: r.id,
    hazard: r.category,
    lasting: r.tier === 'permanent',
    confirmed: r.status === 'open' || r.status === 'verified',
    lon: Math.round(Number(r.lon) * 1e5) / 1e5,
    lat: Math.round(Number(r.lat) * 1e5) / 1e5,
  }));
}

/** One report as anyone may read it: plain state, the approved photo if shown, a snapped place. No reporter, no times. */
export type ReportView =
  | { moved_to: string }
  | {
      id: string; hazard: string; lasting: boolean; state: PublicState; lon: number; lat: number;
      photo: { id: string; url: string; width: number | null; height: number | null } | null;
      /** The person asking sent this report, or a pin that joined it: they cannot answer for it. */
      yours: boolean;
    };

export async function reportView(db: Db, id: string, viewer: string | null, now = Date.now()): Promise<ReportView | null> {
  const res = await db.execute<{
    id: string; category: string; tier: 'temporary' | 'permanent'; status: Status; expires_at: string | null;
    merged_into: string | null; closed_at: string | null; lon: number; lat: number; yours: boolean;
    photo_id: string | null; photo_url: string | null; width: number | null; height: number | null;
  }>(sql`
    select r.id, r.category, r.tier, r.status, r.expires_at, r.merged_into, r.closed_at,
      st_x(st_snaptogrid(r.geom, 0.0002)) as lon, st_y(st_snaptogrid(r.geom, 0.0002)) as lat,
      (${viewer}::uuid is not null and (r.reporter_id = ${viewer}::uuid
        or exists (select 1 from reports j where j.merged_into = r.id and j.reporter_id = ${viewer}::uuid))) as yours,
      p.id as photo_id, p.public_url as photo_url, p.width, p.height
    from reports r
    left join photos p on p.report_id = r.id and p.status = 'approved' and p.public_url is not null and p.hidden_at is null
    where r.id = ${id}`);
  const r = res.rows[0];
  if (!r) return null;
  if (r.merged_into) return { moved_to: r.merged_into };
  const state = publicState(
    { status: r.status, tier: r.tier, expiresAt: r.expires_at ? new Date(r.expires_at).getTime() : null },
    now,
  );
  if (!state) return null;
  const ended = state === 'ended';
  return {
    id: r.id, hazard: r.category, lasting: r.tier === 'permanent', state,
    lon: Math.round(Number(r.lon) * 1e5) / 1e5, lat: Math.round(Number(r.lat) * 1e5) / 1e5,
    photo: !ended && r.photo_id && r.photo_url ? { id: r.photo_id, url: r.photo_url, width: r.width, height: r.height } : null,
    yours: !!r.yours,
  };
}

export type MyReportState = 'review' | 'live' | 'checking' | 'confirmed' | 'ended' | 'declined';
export type PhotoState = 'none' | 'review' | 'shown' | 'declined';

/** A reporter's own reports in plain states. Only the reporter sees these (R7). */
export function myState(r: { status: string; tier: string; expires_at: string | Date | null }, now = Date.now()): MyReportState {
  if (r.status === 'held') return 'review';
  if (r.status === 'rejected') return 'declined';
  if (r.status === 'cleared') return 'ended';
  if (r.tier === 'permanent') return r.status === 'verified' ? 'confirmed' : 'checking';
  return r.expires_at && new Date(r.expires_at).getTime() > now ? 'live' : 'ended';
}

export const reportRoutes = [
  route({
    method: 'GET', path: '/api/reports/publisher', policy: { kind: 'user' },
    handler: ({ auth }) => json({ publisher: publisher(auth!.user.id) }),
  }),
  route({
    method: 'POST', path: '/api/reports', policy: { kind: 'user' }, body: pin,
    handler: async ({ db, req, auth, body }) => {
      const expected = req.headers.get('x-report-publisher');
      // Older clients auto-posted every draft on sign-in. Require the new account binding.
      if (expected !== publisher(auth!.user.id)) throw new HttpError(403, 'not_allowed');
      try {
        return await submit(db, auth!.user, body);
      } catch (error) {
        // Drizzle errors can include the SQL parameters, including a private location.
        throw error instanceof HttpError ? error : new HttpError(503, 'server');
      }
    },
  }),
  route({
    method: 'GET', path: '/api/reports', policy: { kind: 'public' },
    handler: async ({ db, url }) => {
      const cell = parseCell(url.searchParams.get('cell'));
      if (!cell) throw new HttpError(422, 'bad_request');
      const [floods, reports] = await Promise.all([activeFloods(db, cell), liveReports(db, cell.bbox)]);
      return json({ cell: cell.id, floods, reports });
    },
  }),
  // One report by its id (the map's marker links here). Only an exact id answers: nothing here lists reports.
  route({
    method: 'GET', path: '/api/reports/:id', policy: { kind: 'public' },
    handler: async ({ db, auth, params }) => {
      if (!z.uuid().safeParse(params.id).success) throw new HttpError(404, 'not_found');
      let view: ReportView | null;
      try {
        view = await reportView(db, params.id!, auth?.user.id ?? null);
      } catch {
        throw new HttpError(503, 'server');
      }
      if (!view) throw new HttpError(404, 'not_found');
      return json(view, { headers: { 'Cache-Control': 'no-store' } });
    },
  }),
  route({
    method: 'POST', path: '/api/reports/:id/votes', policy: { kind: 'user' }, body: vote,
    limits: [LIMITS.default, LIMITS.vote],
    handler: async ({ db, auth, params, body }) => {
      if (!z.uuid().safeParse(params.id).success) throw new HttpError(404, 'not_found');
      try {
        // Ignored answers get the same thanks: telling an abuser which rule caught them helps them.
        // Saying whether it counted would also let someone probe where a report is by moving a made-up position.
        await castVote(db, auth!.user, params.id!, body);
        return json({ received: true });
      } catch (error) {
        throw error instanceof HttpError ? error : new HttpError(503, 'server');
      }
    },
  }),
  route({
    method: 'GET', path: '/api/me/reports', policy: { kind: 'user' },
    handler: async ({ db, auth }) => {
      const res = await db.execute<{
        id: string; category: string; tier: string; status: string; expires_at: string | null; day: string;
        merged: boolean; photo: string | null; changed: boolean;
      }>(sql`
        select coalesce(t.id, r.id) as id, r.category, coalesce(t.tier, r.tier) as tier, coalesce(t.status, r.status) as status,
          coalesce(t.expires_at, r.expires_at) as expires_at,
          to_char(r.created_at at time zone 'Asia/Manila', 'YYYY-MM-DD') as day,
          r.merged_into is not null as merged, r.update_unseen as changed,
          (select p.status from photos p where p.report_id = coalesce(r.merged_into, r.id) order by p.created_at desc limit 1) as photo
        from reports r left join reports t on t.id = r.merged_into
        where r.reporter_id = ${auth!.user.id} and r.created_at > now() - interval '60 days'
        order by r.created_at desc limit 50`);
      const photo = (p: string | null): PhotoState =>
        p === 'pending' ? 'review' : p === 'approved' ? 'shown' : p === 'rejected' ? 'declined' : 'none';
      return json({
        reports: res.rows.map((r) => ({
          id: r.id, hazard: r.category, state: myState(r), joined: r.merged, photo: photo(r.photo),
          day: r.day, changed: !!r.changed,
        })),
      });
    },
  }),
  ...photoRoutes,
  ...flagRoutes,
  ...notifyRoutes,
];
