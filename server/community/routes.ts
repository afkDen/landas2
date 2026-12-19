import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthState } from '../auth/sessions.js';
import type { Db } from '../db.js';
import { HttpError, json } from '../http/problem.js';
import type { Policy, Route } from '../http/router.js';
import { route } from '../http/router.js';
import type { Limit } from '../ratelimit.js';
import { grantsFor, requireScope } from '../rbac.js';
import { compare, decisionFits, DONE, finalAnswers, statusAfter, type TaskStatus } from '../../src/community/agree.js';
import { cleanAnswers, type Answers } from '../../src/community/questions.js';
import { bboxOk, MAX_TASKS, parseKey, type BBox } from '../../src/community/split.js';

/**
 * Mapathons and street checks (SPEC AC18, AC19; ARCHITECTURE.md "Community").
 *
 * - An organiser draws a box; the browser splits it into street stretches from the published graph tiles
 *   (src/community/split.ts) and sends their keys. The server checks the box, the keys and the organiser's scope.
 * - Every stretch is checked by two different people. Answers are stored in `audits.answers` as
 *   `{kind: 'check', client_id, answers}`; a moderator's decision is a row with `{kind: 'decision', answers}`.
 *   `audit_tasks.status` is open → one → agreed | disputed → resolved (src/community/agree.ts).
 * - Results go to the organiser as plain answers; the browser builds the MapRoulette files. Nothing here, or
 *   anywhere in LANDAS, writes to OpenStreetMap (tests/unit/no-osm-writes.test.ts).
 */

const LIMITS = {
  create: { bucket: 'mapathon.create', limit: 10, windowS: 86400, by: 'user' },
  check: { bucket: 'audits.check', limit: 200, windowS: 86400, by: 'user' },
  results: { bucket: 'mapathon.results', limit: 60, windowS: 3600, by: 'user' },
  decide: { bucket: 'audits.decide', limit: 600, windowS: 3600, by: 'user' },
  read: { bucket: 'mapathon.read', limit: 120, windowS: 60, by: 'ip' },
} as const satisfies Record<string, Limit>;

const organiser: Policy = { kind: 'role', roles: ['organiser', 'admin'] };
const moderator: Policy = { kind: 'role', roles: ['moderator', 'admin'] };
const DAY = 86_400_000;

/** NFC, no control or bidi-override characters, single spaces (THREAT_MODEL R6). */
const plainText = (min: number, max: number) =>
  z
    .string()
    .max(max * 4)
    .transform((s) => s.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(min).max(max));

const answersSchema = z.record(z.string().max(20), z.string().max(20)).refine((raw) => {
  const clean = cleanAnswers(raw);
  return Object.keys(clean).length === Object.keys(raw).length;
});

const lon = z.number().min(116.9).max(126.7);
const lat = z.number().min(4.5).max(21.2);
const newMapathon = z.strictObject({
  name: plainText(3, 80),
  bbox: z.tuple([lon, lat, lon, lat]).refine((b) => bboxOk(b as BBox)),
  ends_at: z.iso.datetime().optional(),
  tasks: z
    .array(z.string().max(40).refine((k) => parseKey(k) !== null))
    .min(1)
    .max(MAX_TASKS)
    .refine((keys) => new Set(keys).size === keys.length),
});

const check = z.strictObject({ client_id: z.uuid(), task_id: z.uuid(), answers: answersSchema });
const decision = z.strictObject({ answers: answersSchema });

const bboxSql = sql`array[st_xmin(m.area), st_ymin(m.area), st_xmax(m.area), st_ymax(m.area)]`;
const active = sql`(m.ends_at is null or m.ends_at > now())`;

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function idParam(id: string | undefined): string {
  if (!id || !uuidRe.test(id)) throw new HttpError(404, 'not_found');
  return id.toLowerCase();
}

const isAdmin = (auth: AuthState) => auth.grants.some((g) => g.role === 'admin');

/** An organiser may run a mapathon where they have the role: anywhere for an unscoped grant, else in their place. */
async function requireAreaScope(db: Db, auth: AuthState, bbox: BBox) {
  const grants = grantsFor(auth, 'organiser');
  if (grants.some((g) => g.psgcCode === null)) return;
  const cx = (bbox[0] + bbox[2]) / 2;
  const cy = (bbox[1] + bbox[3]) / 2;
  const res = await db.execute<{ psgc_code: string }>(sql`
    select psgc_code from jurisdictions where geom is not null and st_covers(geom, st_setsrid(st_makepoint(${cx}, ${cy}), 4326))
    order by st_area(geom) limit 1`);
  const code = res.rows[0]?.psgc_code;
  if (!code) throw new HttpError(403, 'not_allowed');
  await requireScope(db, auth, 'organiser', code);
}

/** SQL filter for the mapathons a moderator may decide on (alias m). */
function moderatorScope(auth: AuthState) {
  const grants = grantsFor(auth, 'moderator');
  if (grants.some((g) => g.psgcCode === null)) return sql`true`;
  const codes = grants.map((g) => g.psgcCode!);
  if (!codes.length) return sql`false`;
  return sql`exists (select 1 from jurisdictions j where j.psgc_code in ${codes} and st_intersects(j.geom, m.area))`;
}

type Counts = { total: number; open: number; one: number; agreed: number; disputed: number; resolved: number };

async function checksOf(db: Db, taskId: string): Promise<{ checks: Answers[]; decision?: Answers }> {
  const res = await db.execute<{ answers: { kind?: string; answers?: unknown } }>(sql`
    select answers from audits where task_id = ${taskId} order by created_at, id`);
  const checks: Answers[] = [];
  let decided: Answers | undefined;
  for (const r of res.rows) {
    if (r.answers?.kind === 'check') checks.push(cleanAnswers(r.answers.answers));
    if (r.answers?.kind === 'decision') decided = cleanAnswers(r.answers.answers);
  }
  return { checks, decision: decided };
}

export const communityRoutes: Route[] = [
  route({
    method: 'GET',
    path: '/api/mapathons',
    policy: { kind: 'public' },
    limits: [LIMITS.read],
    handler: async (ctx) => {
      const res = await ctx.db.execute<{ id: string; name: string; bbox: number[]; ends_at: string | null; counts: Counts }>(sql`
        select m.id, m.name, ${bboxSql} as bbox, m.ends_at,
          (select json_build_object(
            'total', count(*), 'open', count(*) filter (where t.status = 'open'), 'one', count(*) filter (where t.status = 'one'),
            'agreed', count(*) filter (where t.status = 'agreed'), 'disputed', count(*) filter (where t.status = 'disputed'),
            'resolved', count(*) filter (where t.status = 'resolved'))
           from audit_tasks t where t.mapathon_id = m.id) as counts
        from mapathons m where ${active} order by m.created_at desc limit 50`);
      return json({ mapathons: res.rows.map((r) => ({ id: r.id, name: r.name, bbox: r.bbox.map(Number), endsAt: r.ends_at, counts: r.counts })) });
    },
  }),

  route({
    method: 'POST',
    path: '/api/mapathons',
    policy: organiser,
    limits: [LIMITS.create],
    body: newMapathon,
    handler: async (ctx) => {
      const auth = ctx.auth!;
      const { name, tasks } = ctx.body;
      const bbox = ctx.body.bbox as BBox;
      const now = Date.now();
      const ends = ctx.body.ends_at ? Date.parse(ctx.body.ends_at) : now + 30 * DAY;
      if (!(ends > now && ends <= now + 90 * DAY)) throw new HttpError(422, 'bad_request');
      await requireAreaScope(ctx.db, auth, bbox);
      const [w, s, e, n] = bbox;
      const area = `SRID=4326;MULTIPOLYGON(((${w} ${s},${e} ${s},${e} ${n},${w} ${n},${w} ${s})))`;
      const [, created] = await ctx.db.batch([
        ctx.db.execute(sql`select pg_advisory_xact_lock(4, hashtext(${auth.user.id}))`),
        ctx.db.execute<{ id: string }>(sql`
          with m as (
            insert into mapathons (name, area, organiser_id, starts_at, ends_at)
            values (${name}, st_geomfromewkt(${area}), ${auth.user.id}, now(), ${new Date(ends).toISOString()}::timestamptz)
            returning id
          ), t as (
            insert into audit_tasks (mapathon_id, segment_key, status)
            select m.id, k, 'open' from m, unnest(string_to_array(${tasks.join(',')}, ',')) as k
          ), log as (
            insert into audit_log (actor_id, role, action, target, details)
            select ${auth.user.id}::uuid, 'organiser', 'mapathon.create', m.id::text,
              json_build_object('streets', ${tasks.length}::int)::jsonb from m
          )
          select id from m`),
      ]);
      return json({ id: created.rows[0]!.id }, { status: 201 });
    },
  }),

  route({
    method: 'GET',
    path: '/api/mapathons/:id',
    policy: { kind: 'public' },
    limits: [LIMITS.read],
    handler: async (ctx) => {
      const id = idParam(ctx.params.id);
      const res = await ctx.db.execute<{ id: string; name: string; bbox: number[]; ends_at: string | null; ended: boolean; organiser_id: string | null }>(sql`
        select m.id, m.name, ${bboxSql} as bbox, m.ends_at, not ${active} as ended, m.organiser_id from mapathons m where m.id = ${id}`);
      const m = res.rows[0];
      if (!m) throw new HttpError(404, 'not_found');
      const me = ctx.auth?.user.id ?? null;
      const tasks = await ctx.db.execute<{ id: string; key: string; status: TaskStatus; mine: boolean }>(sql`
        select t.id, t.segment_key as key, t.status,
          exists (select 1 from audits a where a.task_id = t.id and a.auditor_id = ${me}::uuid and a.answers->>'kind' = 'check') as mine
        from audit_tasks t where t.mapathon_id = ${id} order by t.segment_key`);
      const organiserView = !!ctx.auth && (m.organiser_id === me || isAdmin(ctx.auth));
      return json({
        id: m.id,
        name: m.name,
        bbox: m.bbox.map(Number),
        endsAt: m.ends_at,
        ended: m.ended,
        organiser: organiserView,
        signedIn: !!ctx.auth,
        tasks: tasks.rows.map((t) => ({ id: t.id, key: t.key, status: t.status, mine: !!t.mine })),
      });
    },
  }),

  route({
    method: 'POST',
    path: '/api/audits',
    policy: { kind: 'user' },
    limits: [LIMITS.check],
    body: check,
    handler: async (ctx) => {
      const user = ctx.auth!.user;
      const taskId = ctx.body.task_id.toLowerCase();
      const clientId = ctx.body.client_id.toLowerCase();
      const answers = cleanAnswers(ctx.body.answers);
      if (!Object.keys(answers).length) throw new HttpError(422, 'bad_request');
      const found = await ctx.db.execute<{ ended: boolean }>(sql`
        select not ${active} as ended from audit_tasks t join mapathons m on m.id = t.mapathon_id where t.id = ${taskId}`);
      if (!found.rows[0]) throw new HttpError(404, 'not_found');
      if (found.rows[0].ended) throw new HttpError(409, 'bad_request');

      const body = JSON.stringify({ kind: 'check', client_id: clientId, answers });
      const [, saved] = await ctx.db.batch([
        ctx.db.execute(sql`select pg_advisory_xact_lock(3, hashtext(${taskId}))`),
        ctx.db.execute<{ id: string | null; prior_client: string | null }>(sql`
          with prior as (
            select answers->>'client_id' as client_id from audits
            where task_id = ${taskId} and auditor_id = ${user.id} and answers->>'kind' = 'check'
          ), n as (
            select count(*) as c from audits where task_id = ${taskId} and answers->>'kind' = 'check'
          ), ins as (
            insert into audits (task_id, auditor_id, answers)
            select ${taskId}, ${user.id}, ${body}::jsonb
            where not exists (select 1 from prior) and (select c from n) < 2
            returning id
          )
          select (select id from ins) as id, (select client_id from prior limit 1) as prior_client`),
      ]);
      const row = saved.rows[0]!;
      if (!row.id) {
        // The same check sent again after a lost reply: the same answer as before.
        if (row.prior_client === clientId) return json({ stored: true, replayed: true });
        // This person already checked the street, or two people already have.
        throw new HttpError(409, 'bad_request');
      }
      const { checks } = await checksOf(ctx.db, taskId);
      const status = statusAfter(checks.slice(0, 2));
      await ctx.db.batch([
        ctx.db.execute(sql`select pg_advisory_xact_lock(3, hashtext(${taskId}))`),
        ctx.db.execute(sql`update audit_tasks set status = ${status} where id = ${taskId} and status <> 'resolved'`),
      ]);
      return json({ stored: true, status }, { status: 201 });
    },
  }),

  route({
    method: 'GET',
    path: '/api/mapathons/:id/results',
    policy: organiser,
    limits: [LIMITS.results],
    handler: async (ctx) => {
      const id = idParam(ctx.params.id);
      const auth = ctx.auth!;
      const res = await ctx.db.execute<{ name: string; bbox: number[]; organiser_id: string | null }>(sql`
        select m.name, ${bboxSql} as bbox, m.organiser_id from mapathons m where m.id = ${id}`);
      const m = res.rows[0];
      if (!m || (m.organiser_id !== auth.user.id && !isAdmin(auth))) throw new HttpError(404, 'not_found');
      const rows = await ctx.db.execute<{ key: string; status: TaskStatus; answers: Array<{ kind?: string; answers?: unknown }> | null }>(sql`
        select t.segment_key as key, t.status,
          (select json_agg(a.answers order by a.created_at, a.id) from audits a where a.task_id = t.id) as answers
        from audit_tasks t where t.mapathon_id = ${id} order by t.segment_key`);
      return json({
        name: m.name,
        bbox: m.bbox.map(Number),
        tasks: rows.rows.map((t) => {
          const list = t.answers ?? [];
          const checks = list.filter((a) => a.kind === 'check').map((a) => cleanAnswers(a.answers));
          const decided = list.find((a) => a.kind === 'decision');
          const done = DONE.has(t.status);
          return { key: t.key, status: t.status, answers: done ? finalAnswers(checks, decided ? cleanAnswers(decided.answers) : undefined) : {} };
        }),
      });
    },
  }),

  route({
    method: 'GET',
    path: '/api/moderation/audits',
    policy: moderator,
    limits: [LIMITS.decide],
    handler: async (ctx) => {
      const rows = await ctx.db.execute<{
        task_id: string; key: string; mapathon_id: string; mapathon: string; bbox: number[];
        answers: Array<{ kind?: string; answers?: unknown }>;
      }>(sql`
        select t.id as task_id, t.segment_key as key, m.id as mapathon_id, m.name as mapathon, ${bboxSql} as bbox,
          (select json_agg(a.answers order by a.created_at, a.id) from audits a where a.task_id = t.id) as answers
        from audit_tasks t join mapathons m on m.id = t.mapathon_id
        where t.status = 'disputed' and ${moderatorScope(ctx.auth!)}
        order by m.created_at, t.segment_key limit 50`);
      return json({
        items: rows.rows.map((r) => {
          const checks = (r.answers ?? []).filter((a) => a.kind === 'check').map((a) => cleanAnswers(a.answers));
          const [a, b] = checks;
          const conflicts = a && b ? compare(a, b).conflicts : [];
          return {
            taskId: r.task_id, key: r.key, mapathonId: r.mapathon_id, mapathon: r.mapathon, bbox: r.bbox.map(Number),
            // No auditor ids or handles: only "the first person" and "the second person" (THREAT_MODEL R4).
            conflicts: conflicts.map((q) => ({ question: q, first: a![q], second: b![q] })),
          };
        }),
      });
    },
  }),

  route({
    method: 'POST',
    path: '/api/moderation/audits/:taskId',
    policy: moderator,
    limits: [LIMITS.decide],
    body: decision,
    handler: async (ctx) => {
      const taskId = idParam(ctx.params.taskId);
      const auth = ctx.auth!;
      const scoped = await ctx.db.execute<{ status: TaskStatus }>(sql`
        select t.status from audit_tasks t join mapathons m on m.id = t.mapathon_id
        where t.id = ${taskId} and ${moderatorScope(auth)}`);
      if (!scoped.rows[0]) throw new HttpError(404, 'not_found');
      if (scoped.rows[0].status !== 'disputed') throw new HttpError(409, 'bad_request');
      const { checks } = await checksOf(ctx.db, taskId);
      const picks = cleanAnswers(ctx.body.answers);
      if (!decisionFits(checks.slice(0, 2), picks)) throw new HttpError(422, 'bad_request');
      const body = JSON.stringify({ kind: 'decision', answers: picks });
      const [, done] = await ctx.db.batch([
        ctx.db.execute(sql`select pg_advisory_xact_lock(3, hashtext(${taskId}))`),
        ctx.db.execute<{ n: number }>(sql`
          with upd as (
            update audit_tasks set status = 'resolved' where id = ${taskId} and status = 'disputed' returning id
          ), ins as (
            insert into audits (task_id, auditor_id, answers) select id, ${auth.user.id}, ${body}::jsonb from upd returning id
          ), log as (
            insert into audit_log (actor_id, role, action, target, details)
            select ${auth.user.id}::uuid, 'moderator', 'audit.resolve', id::text,
              json_build_object('questions', ${Object.keys(picks).length}::int)::jsonb from upd
          )
          select count(*)::int as n from ins`),
      ]);
      if (!Number(done.rows[0]?.n)) throw new HttpError(409, 'bad_request');
      return json({ ok: true });
    },
  }),
];
