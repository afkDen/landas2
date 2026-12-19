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
import { photoStore } from '../reports/photos.js';
import { trustDelta, type Status } from '../../src/reports/rules.js';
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

/** SQL filter for the reports a moderator may act on. */
function scopeFilter(auth: AuthState) {
  const grants = grantsFor(auth, 'moderator');
  if (grants.some((g) => g.psgcCode === null)) return sql`true`;
  const codes = grants.map((g) => g.psgcCode!);
  if (!codes.length) return sql`false`;
  return sql`exists (select 1 from jurisdictions j where j.psgc_code in ${codes} and st_contains(j.geom, r.geom))`;
}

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
      const [photos, reports] = await db.batch([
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
      ]);
      return json({
        photos: photos.rows.map((p) => ({
          id: p.id, hazard: p.category, width: p.width, height: p.height, ...describe(p),
        })),
        reports: reports.rows.map((r) => ({
          id: r.id, hazard: r.category, lasting: r.tier === 'permanent', held: r.status === 'held',
          lon: Number(r.lon), lat: Number(r.lat), yes: Number(r.yes), no: Number(r.no), ...describe(r),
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
          auditInsert(db, audit),
        ]);
        return json({ done: true });
      }
      const bytes = await store.readPrivate(row.private_key);
      if (!bytes) throw new HttpError(404, 'not_found');
      const type = row.content_type === 'image/webp' ? 'image/webp' : 'image/jpeg';
      const url = await store.putPublic(`photos/${randomUUID()}.${type === 'image/webp' ? 'webp' : 'jpg'}`, bytes, type);
      await db.batch([
        db.execute(sql`update photos set status = 'approved', public_url = ${url}, private_key = null where id = ${params.id}`),
        auditInsert(db, audit),
      ]);
      await store.deletePrivate(row.private_key);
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
        auditInsert(db, {
          actorId: auth!.user.id, role: role(auth!), target: `report:${params.id}`,
          action: body.decision === 'verify' ? 'moderation.report_verify' : 'moderation.report_reject',
        }),
      ]);
      return json({ done: true, status: to });
    },
  }),
];
