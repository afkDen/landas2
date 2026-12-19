import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthState } from '../auth/sessions.js';
import { auditInsert } from '../audit.js';
import type { Db } from '../db.js';
import { HttpError, json } from '../http/problem.js';
import type { Policy, Route } from '../http/router.js';
import { route } from '../http/router.js';
import { LIMITS } from '../ratelimit.js';
import { grantsFor } from '../rbac.js';
import { markChanged, tellReporters } from '../reports/notify.js';
import { photoStore } from '../reports/photos.js';
import { DUPLICATE_M, FLAG_REASONS, trustDelta, type Status } from '../../src/reports/rules.js';
import { mergeReports } from './merge.js';
import { reporterAlias, trustBand } from './alias.js';

/**
 * The moderation queue (AC14, AC15; THREAT_MODEL R4, R7, R10). Moderators see pending photos through this proxy
 * only, a per-report alias and a trust band, never a handle. Approving copies the photo to the public store under a
 * new random name and deletes the private copy; rejecting deletes the private copy at once. Every decision is
 * written to the audit log in the same transaction.
 *
 * A moderator's scope is their grants: a grant without a place covers every report, a place grant covers reports
 * inside that place's boundary.
 */

const policy: Policy = { kind: 'role', roles: ['moderator', 'admin'] };

/** SQL filter for the reports a moderator may act on. `alias` names the reports row in the query (a constant). */
function scopeFilter(auth: AuthState, alias: 'r' | 'a' | 'b' = 'r') {
  const grants = grantsFor(auth, 'moderator');
  if (grants.some((g) => g.psgcCode === null)) return sql`true`;
  const codes = grants.map((g) => g.psgcCode!);
  if (!codes.length) return sql`false`;
  return sql`exists (select 1 from jurisdictions j where j.psgc_code in ${codes} and st_contains(j.geom, ${sql.raw(alias)}.geom))`;
}

/** Live and not merged: the reports a moderator can still merge. */
const liveSql = (alias: 'a' | 'b') => sql.raw(`${alias}.merged_into is null and ${alias}.closed_at is null
  and ((${alias}.tier = 'temporary' and ${alias}.status in ('open', 'unconfirmed', 'verified', 'held') and ${alias}.expires_at > statement_timestamp())
    or (${alias}.tier = 'permanent' and ${alias}.status in ('pending', 'verified', 'held')))`);

type PairRow = {
  a_id: string; b_id: string; category: string; tier: string; apart: number;
  a_status: string; b_status: string; a_reporter: string | null; b_reporter: string | null;
  a_trust: number | null; b_trust: number | null; a_created: string | null; b_created: string | null;
  a_yes: number; b_yes: number; a_photo: boolean; b_photo: boolean;
};
type FlaggedRow = {
  id: string; report_id: string; category: string; public_url: string; width: number | null; height: number | null;
  hidden: boolean; people: number; reasons: string[];
};

type QueueRow = {
  id: string; report_id: string; category: string; tier: string; status: string; reporter_id: string | null;
  trust: number | null; user_created: string | null; lon: number; lat: number; yes: number; no: number;
  width?: number; height?: number;
};

function describe(row: QueueRow) {
  return {
    alias: reporterAlias(row.report_id, row.reporter_id),
    band: row.trust === null || !row.user_created ? 'new' : trustBand(row.trust, new Date(row.user_created)),
  };
}

function pairSide(
  id: string, status: string, reporter: string | null, trust: number | null, created: string | null, yes: number, photo: boolean,
) {
  return {
    id, alias: reporterAlias(id, reporter), confirmed: status === 'open' || status === 'verified', held: status === 'held',
    band: trust === null || !created ? 'new' : trustBand(trust, new Date(created)), yes: Number(yes), photo,
  };
}

async function inScope(db: Db, auth: AuthState, reportId: string) {
  const res = await db.execute<{ ok: boolean }>(sql`select ${scopeFilter(auth)} as ok from reports r where r.id = ${reportId}`);
  if (!res.rows[0]?.ok) throw new HttpError(404, 'not_found');
}

const role = (auth: AuthState) => (auth.grants.some((g) => g.role === 'admin') ? 'admin' : 'moderator');

export const moderationRoutes: Route[] = [
  route({
    method: 'GET', path: '/api/moderation/queue', policy, limits: [LIMITS.moderation],
    handler: async ({ db, auth }) => {
      const scope = scopeFilter(auth!);
      const [photos, reports, pairs, flagged] = await db.batch([
        db.execute<QueueRow>(sql`
          select p.id, r.id as report_id, r.category, r.tier, r.status, r.reporter_id, u.trust, u.created_at as user_created,
            st_x(r.geom) as lon, st_y(r.geom) as lat, p.width, p.height, 0 as yes, 0 as no
          from photos p join reports r on r.id = p.report_id left join users u on u.id = r.reporter_id
          where p.status = 'pending' and p.private_key is not null and ${scope}
          order by coalesce(u.trust, 0) desc, p.created_at limit 30`),
        db.execute<QueueRow>(sql`
          select r.id, r.id as report_id, r.category, r.tier, r.status, r.reporter_id, u.trust, u.created_at as user_created,
            st_x(r.geom) as lon, st_y(r.geom) as lat,
            coalesce((select sum(weight) from report_votes v where v.report_id = r.id and v.kind <> 'cleared'), 0) as yes,
            coalesce((select sum(weight) from report_votes v where v.report_id = r.id and v.kind = 'cleared'), 0) as no
          from reports r left join users u on u.id = r.reporter_id
          where r.merged_into is null and r.closed_at is null
            and (r.status = 'held' or (r.tier = 'permanent' and r.status = 'pending')) and ${scope}
          order by coalesce(u.trust, 0) desc, r.created_at limit 30`),
        // Maybe the same problem: live reports of one kind close together that the automatic merge did not join.
        db.execute<PairRow>(sql`
          select a.id as a_id, b.id as b_id, a.category, a.tier,
            round(st_distance(a.geom::geography, b.geom::geography))::int as apart,
            a.status as a_status, b.status as b_status, a.reporter_id as a_reporter, b.reporter_id as b_reporter,
            ua.trust as a_trust, ub.trust as b_trust, ua.created_at as a_created, ub.created_at as b_created,
            coalesce((select sum(weight) from report_votes v where v.report_id = a.id and v.kind <> 'cleared'), 0) as a_yes,
            coalesce((select sum(weight) from report_votes v where v.report_id = b.id and v.kind <> 'cleared'), 0) as b_yes,
            exists (select 1 from photos p where p.report_id = a.id and p.status <> 'rejected') as a_photo,
            exists (select 1 from photos p where p.report_id = b.id and p.status <> 'rejected') as b_photo
          from reports a
          join reports b on b.category = a.category and b.id > a.id
            and st_dwithin(a.geom::geography, b.geom::geography, ${DUPLICATE_M})
          left join users ua on ua.id = a.reporter_id left join users ub on ub.id = b.reporter_id
          where ${liveSql('a')} and ${liveSql('b')} and ${scopeFilter(auth!, 'a')} and ${scopeFilter(auth!, 'b')}
          order by greatest(a.created_at, b.created_at) desc limit 30`),
        // Public photos people flagged: hidden ones first.
        db.execute<FlaggedRow>(sql`
          select p.id, r.id as report_id, r.category, p.public_url, p.width, p.height, p.hidden_at is not null as hidden,
            count(f.id)::int as people, array_agg(distinct f.reason) as reasons
          from photos p join reports r on r.id = p.report_id join photo_flags f on f.photo_id = p.id
          where p.status = 'approved' and p.public_url is not null and ${scope}
          group by p.id, r.id
          order by (p.hidden_at is not null) desc, count(f.id) desc limit 30`),
      ]);
      return json({
        photos: photos.rows.map((p) => ({
          id: p.id, hazard: p.category, width: p.width, height: p.height, ...describe(p),
        })),
        reports: reports.rows.map((r) => ({
          id: r.id, hazard: r.category, lasting: r.tier === 'permanent', held: r.status === 'held',
          lon: Number(r.lon), lat: Number(r.lat), yes: Number(r.yes), no: Number(r.no), ...describe(r),
        })),
        pairs: pairs.rows.map((p) => ({
          hazard: p.category, lasting: p.tier === 'permanent', apart: Number(p.apart),
          a: pairSide(p.a_id, p.a_status, p.a_reporter, p.a_trust, p.a_created, p.a_yes, p.a_photo),
          b: pairSide(p.b_id, p.b_status, p.b_reporter, p.b_trust, p.b_created, p.b_yes, p.b_photo),
        })),
        flagged: flagged.rows.map((f) => ({
          id: f.id, hazard: f.category, url: f.public_url, width: f.width, height: f.height, hidden: f.hidden,
          people: Number(f.people), reasons: (f.reasons ?? []).filter((x) => (FLAG_REASONS as readonly string[]).includes(x)),
        })),
      });
    },
  }),
  route({
    method: 'GET', path: '/api/moderation/photos/:id', policy, limits: [LIMITS.moderation],
    handler: async ({ db, auth, params }) => {
      if (!z.uuid().safeParse(params.id).success) throw new HttpError(404, 'not_found');
      const res = await db.execute<{ private_key: string; content_type: string; report_id: string }>(sql`
        select p.private_key, p.content_type, p.report_id from photos p join reports r on r.id = p.report_id
        where p.id = ${params.id} and p.status = 'pending' and p.private_key is not null and ${scopeFilter(auth!)}`);
      const row = res.rows[0];
      if (!row) throw new HttpError(404, 'not_found');
      const bytes = await photoStore().readPrivate(row.private_key);
      if (!bytes) throw new HttpError(404, 'not_found');
      return new Response(bytes as BodyInit, {
        headers: {
          'Content-Type': row.content_type === 'image/webp' ? 'image/webp' : 'image/jpeg',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'",
          'Content-Disposition': 'inline',
        },
      });
    },
  }),
  route({
    method: 'POST', path: '/api/moderation/photos/:id', policy, limits: [LIMITS.moderation],
    // Approving needs the moderator's statement that no face or plate shows (the screen also re-runs detection).
    body: z.discriminatedUnion('decision', [
      z.strictObject({ decision: z.literal('approve'), checked: z.literal(true) }),
      z.strictObject({ decision: z.literal('reject') }),
    ]),
    handler: async ({ db, auth, params, body }) => {
      if (!z.uuid().safeParse(params.id).success) throw new HttpError(404, 'not_found');
      const res = await db.execute<{ private_key: string; content_type: string; report_id: string }>(sql`
        select p.private_key, p.content_type, p.report_id from photos p join reports r on r.id = p.report_id
        where p.id = ${params.id} and p.status = 'pending' and p.private_key is not null and ${scopeFilter(auth!)}`);
      const row = res.rows[0];
      if (!row) throw new HttpError(404, 'not_found');
      const store = photoStore();
      const audit = {
        actorId: auth!.user.id, role: role(auth!), target: `photo:${params.id}`,
        action: body.decision === 'approve' ? 'moderation.photo_approve' : 'moderation.photo_reject',
      };
      if (body.decision === 'reject') {
        await store.deletePrivate(row.private_key);
        await db.batch([
          db.execute(sql`update photos set status = 'rejected', private_key = null where id = ${params.id}`),
          markChanged(db, row.report_id),
          auditInsert(db, audit),
        ]);
        await tellReporters(db, row.report_id);
        return json({ done: true });
      }
      const bytes = await store.readPrivate(row.private_key);
      if (!bytes) throw new HttpError(404, 'not_found');
      const type = row.content_type === 'image/webp' ? 'image/webp' : 'image/jpeg';
      const url = await store.putPublic(`photos/${randomUUID()}.${type === 'image/webp' ? 'webp' : 'jpg'}`, bytes, type);
      await db.batch([
        db.execute(sql`update photos set status = 'approved', public_url = ${url}, private_key = null where id = ${params.id}`),
        markChanged(db, row.report_id),
        auditInsert(db, audit),
      ]);
      await store.deletePrivate(row.private_key);
      await tellReporters(db, row.report_id);
      return json({ done: true });
    },
  }),
  route({
    method: 'POST', path: '/api/moderation/reports/:id', policy, limits: [LIMITS.moderation],
    body: z.strictObject({ decision: z.enum(['verify', 'reject']) }),
    handler: async ({ db, auth, params, body }) => {
      if (!z.uuid().safeParse(params.id).success) throw new HttpError(404, 'not_found');
      await inScope(db, auth!, params.id!);
      const res = await db.execute<{ status: Status; tier: string; reporter_id: string | null; revision: number }>(sql`
        select status, tier, reporter_id, revision from reports
        where id = ${params.id} and merged_into is null and closed_at is null`);
      const row = res.rows[0];
      if (!row) throw new HttpError(404, 'not_found');
      const to: Status = body.decision === 'reject' ? 'rejected' : row.tier === 'permanent' ? 'verified' : 'open';
      const delta = row.reporter_id ? trustDelta(row.status, to, 'moderator') : 0;
      await db.batch([
        db.execute(sql`
          with changed as (
            update reports set status = ${to}, revision = revision + 1,
              verified_at = case when ${to !== 'rejected'}::boolean then statement_timestamp() else verified_at end,
              closed_at = case when ${to === 'rejected'}::boolean then statement_timestamp() else closed_at end,
              -- Unmoderated free text never survives a decision (THREAT_MODEL §5.2).
              note = null
            where id = ${params.id} and revision = ${row.revision} returning id)
          select 1 / (select count(*)::int from changed) as ok`),
        db.execute(sql`update users set trust = trust + ${delta} where id = ${row.reporter_id} and ${delta !== 0}::boolean`),
        markChanged(db, params.id!),
        auditInsert(db, {
          actorId: auth!.user.id, role: role(auth!), target: `report:${params.id}`,
          action: body.decision === 'verify' ? 'moderation.report_verify' : 'moderation.report_reject',
        }),
      ]);
      await tellReporters(db, params.id!);
      return json({ done: true, status: to });
    },
  }),
  // Merge a duplicate into the report the moderator keeps (server/moderation/merge.ts has the rules).
  route({
    method: 'POST', path: '/api/moderation/reports/:id/merge', policy, limits: [LIMITS.moderation],
    body: z.strictObject({ into: z.uuid() }),
    handler: async ({ db, auth, params, body }) => {
      if (!z.uuid().safeParse(params.id).success) throw new HttpError(404, 'not_found');
      await inScope(db, auth!, params.id!);
      await inScope(db, auth!, body.into);
      const result = await mergeReports(db, { id: auth!.user.id, role: role(auth!) }, params.id!, body.into);
      if (result.dropped) await dropFile(db, result.dropped);
      await tellReporters(db, body.into);
      return json({ done: true, into: body.into, status: result.status });
    },
  }),
  // Flagged public photos: keep showing it (the flags are cleared) or take it down (the public file is deleted).
  route({
    method: 'POST', path: '/api/moderation/photos/:id/flags', policy, limits: [LIMITS.moderation],
    body: z.strictObject({ decision: z.enum(['keep', 'remove']) }),
    handler: async ({ db, auth, params, body }) => {
      if (!z.uuid().safeParse(params.id).success) throw new HttpError(404, 'not_found');
      const res = await db.execute<{ id: string; report_id: string; public_url: string; private_key: string | null; status: 'approved' }>(sql`
        select p.id, p.report_id, p.public_url, p.private_key, p.status from photos p join reports r on r.id = p.report_id
        where p.id = ${params.id} and p.status = 'approved' and p.public_url is not null and ${scopeFilter(auth!)}
          and exists (select 1 from photo_flags f where f.photo_id = p.id)`);
      const row = res.rows[0];
      if (!row) throw new HttpError(404, 'not_found');
      const audit = {
        actorId: auth!.user.id, role: role(auth!), target: `photo:${params.id}`,
        action: body.decision === 'keep' ? 'moderation.photo_flags_clear' : 'moderation.photo_takedown',
      };
      if (body.decision === 'keep') {
        await db.batch([
          db.execute(sql`delete from photo_flags where photo_id = ${params.id}`),
          db.execute(sql`update photos set hidden_at = null where id = ${params.id}`),
          auditInsert(db, audit),
        ]);
        return json({ done: true });
      }
      await db.batch([
        db.execute(sql`update photos set status = 'rejected', hidden_at = coalesce(hidden_at, now()) where id = ${params.id}`),
        db.execute(sql`delete from photo_flags where photo_id = ${params.id}`),
        markChanged(db, row.report_id),
        auditInsert(db, audit),
      ]);
      await dropFile(db, row);
      await tellReporters(db, row.report_id);
      return json({ done: true });
    },
  }),
];

/**
 * Deletes the file of a photo that is no longer kept (already marked rejected). A failed delete leaves the reference
 * in place; the daily retention job deletes rejected photos' files and rows, fail-closed.
 */
async function dropFile(db: Db, photo: { id: string; private_key: string | null; public_url: string | null }) {
  const store = photoStore();
  try {
    if (photo.public_url) {
      await store.deletePublic(photo.public_url);
      await db.execute(sql`update photos set public_url = null where id = ${photo.id}`);
    }
    if (photo.private_key) {
      await store.deletePrivate(photo.private_key);
      await db.execute(sql`update photos set private_key = null where id = ${photo.id}`);
    }
  } catch {
    /* retention retries */
  }
}
