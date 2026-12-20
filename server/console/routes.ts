import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { repairs } from '../../db/schema.js';
import { auditInsert, writeAudit } from '../audit.js';
import type { AuthState } from '../auth/sessions.js';
import { HttpError, json } from '../http/problem.js';
import type { Ctx, Policy, Route } from '../http/router.js';
import { route } from '../http/router.js';
import { LIMITS, type Limit } from '../ratelimit.js';
import { requireScope } from '../rbac.js';
import { markChanged } from '../reports/notify.js';
import { areaBarriers, areaCells, areaInfo, areasFor, barrierInScope, consoleScope } from './data.js';
import { evidenceCsv, evidencePdf, type Evidence } from './export.js';
import { CATEGORIES, MIN_PEOPLE, canAct, windowFor } from './rules.js';

/**
 * The LGU/PDAO console API (SPEC AC21; THREAT_MODEL C1-C6). Officers hold `lgu_officer` grants on a jurisdiction;
 * admins see everything. Scope always comes from the officer's grants on the server: a requested area must sit
 * inside one of them (C4). Every view, repair change and export is written to the audit log (C3, C8).
 *
 * Reads run on the console connection (`ctx.consoleDb()`, role console_ro), which the database limits to the
 * officer's areas as well; sessions, rate limits, audit rows and repair changes stay on the API connection.
 */

const policy: Policy = { kind: 'role', roles: ['lgu_officer', 'admin'] };
/** THREAT_MODEL §6.4: exports 10 a day per person. Kept here so the console owns its own budget. */
export const EXPORT_LIMIT: Limit = { bucket: 'console.export', limit: 10, windowS: 86400, by: 'user' };

const areaCode = z.string().regex(/^\d{9,10}$/);
const role = (auth: AuthState) => (auth.grants.some((g) => g.role === 'lgu_officer') ? 'lgu_officer' : 'admin');

function scopeOf(ctx: Ctx): string {
  const scope = consoleScope(ctx.auth!);
  if (!scope) throw new HttpError(403, 'not_allowed');
  return scope;
}

async function openArea(ctx: Ctx) {
  const parsed = areaCode.safeParse(ctx.params.code);
  if (!parsed.success) throw new HttpError(404, 'not_found');
  await requireScope(ctx.consoleDb(), ctx.auth!, 'lgu_officer', parsed.data);
  const area = await areaInfo(ctx.consoleDb(), parsed.data);
  if (!area) throw new HttpError(404, 'not_found');
  return { ...area, scope: scopeOf(ctx) };
}

function categoryOf(ctx: Ctx): string | null {
  const c = ctx.url.searchParams.get('category');
  if (!c || c === 'all') return null;
  if (!(CATEGORIES as readonly string[]).includes(c)) throw new HttpError(422, 'bad_request');
  return c;
}

async function evidence(ctx: Ctx, exportId: string): Promise<Evidence> {
  const area = await openArea(ctx);
  const window = windowFor(new Date());
  const [grid, barriers] = await Promise.all([
    area.mapped ? areaCells(ctx.consoleDb(), area.scope, area.code, null) : Promise.resolve({ cells: [], hidden: 0 }),
    area.mapped ? areaBarriers(ctx.consoleDb(), area.scope, area.code) : Promise.resolve([]),
  ]);
  return {
    area: { name: area.name, demo: area.demo }, exportId, generatedAt: new Date(), ...window,
    barriers, cells: grid.cells, hidden: grid.hidden,
  };
}

const repairBody = z
  .object({
    id: z.string().uuid(),
    action: z.enum(['schedule', 'done']),
    note: z
      .string()
      .max(200)
      .transform((s) => s.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim())
      .optional(),
  })
  .strict();

function download(ctx: Ctx, kind: 'csv' | 'pdf') {
  return async () => {
    await ctx.limit(EXPORT_LIMIT);
    const exportId = randomUUID().slice(0, 8);
    const e = await evidence(ctx, exportId);
    await writeAudit(ctx.db, {
      actorId: ctx.auth!.user.id, role: role(ctx.auth!), action: `console.export.${kind}`,
      target: `psgc:${ctx.params.code}`, details: { exportId, barriers: e.barriers.length, squares: e.cells.length },
    });
    const name = `landas-evidence-${ctx.params.code}-${e.generatedAt.toISOString().slice(0, 10)}-${exportId}.${kind}`;
    const headers = {
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    if (kind === 'csv') {
      return new Response(evidenceCsv(e), { headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8' } });
    }
    return new Response(evidencePdf(e) as BodyInit, { headers: { ...headers, 'Content-Type': 'application/pdf' } });
  };
}

export const consoleRoutes: Route[] = [
  route({
    method: 'GET', path: '/api/console/areas', policy, limits: [LIMITS.consoleRead],
    handler: async (ctx) => json({ areas: await areasFor(ctx.consoleDb(), ctx.auth!), minPeople: MIN_PEOPLE, categories: CATEGORIES }),
  }),
  route({
    method: 'GET', path: '/api/console/areas/:code', policy, limits: [LIMITS.consoleRead],
    handler: async (ctx) => {
      const area = await openArea(ctx);
      const category = categoryOf(ctx);
      const window = windowFor(new Date());
      const [grid, barriers] = await Promise.all([
        area.mapped ? areaCells(ctx.consoleDb(), area.scope, area.code, category) : Promise.resolve({ cells: [], hidden: 0 }),
        area.mapped ? areaBarriers(ctx.consoleDb(), area.scope, area.code) : Promise.resolve([]),
      ]);
      await writeAudit(ctx.db, {
        actorId: ctx.auth!.user.id, role: role(ctx.auth!), action: 'console.view',
        target: `psgc:${area.code}`, details: { category },
      });
      return json({
        area: { code: area.code, name: area.name, demo: area.demo, mapped: area.mapped, box: area.box, outline: area.outline },
        since: window.since.toISOString(), until: window.until.toISOString(),
        cells: grid.cells, hidden: grid.hidden, barriers,
      });
    },
  }),
  route({
    method: 'POST', path: '/api/console/repairs', policy, limits: [LIMITS.consoleRead], body: repairBody,
    handler: async (ctx) => {
      const { id, action, note } = ctx.body;
      const barrier = await barrierInScope(ctx.consoleDb(), scopeOf(ctx), id);
      if (!barrier) throw new HttpError(404, 'not_found');
      if (!canAct(barrier.stage, action)) throw new HttpError(409, 'bad_request');
      const actor = ctx.auth!.user.id;
      const audit = auditInsert(ctx.db, {
        actorId: actor, role: role(ctx.auth!), action: `console.repair.${action}`, target: `report:${id}`,
        details: { psgcCode: barrier.code },
      });
      if (action === 'schedule') {
        await ctx.db.batch([
          ctx.db.insert(repairs).values({ reportId: id, psgcCode: barrier.code, status: 'scheduled', officerId: actor, note: note || null }),
          audit,
        ]);
      } else {
        // The work is done: walkers near it are asked again. Only their "It's fixed" answers count from now on
        // (server/reports/votes.ts reads votes newer than this repair row), and only they can resolve it.
        try {
          await ctx.db.batch([
            ctx.db.execute(sql`select pg_advisory_xact_lock(3, hashtext(${id}))`),
            ctx.db.execute(sql`
              with changed as (
                update reports set status = 'pending', revision = revision + 1
                where id = ${id} and revision = ${barrier.revision} and status = 'verified' returning id)
              select 1 / (select count(*)::int from changed) as ok`),
            ctx.db.execute(sql`update repairs set updated_at = statement_timestamp(), officer_id = ${actor},
              note = coalesce(${note || null}::text, note) where report_id = ${id} and status = 'scheduled'`),
            markChanged(ctx.db, id),
            audit,
          ]);
        } catch {
          throw new HttpError(409, 'bad_request');
        }
      }
      return json({ ok: true });
    },
  }),
  route({
    method: 'GET', path: '/api/console/areas/:code/export.csv', policy, limits: [LIMITS.consoleRead],
    handler: (ctx) => download(ctx, 'csv')(),
  }),
  route({
    method: 'GET', path: '/api/console/areas/:code/export.pdf', policy, limits: [LIMITS.consoleRead],
    handler: (ctx) => download(ctx, 'pdf')(),
  }),
];
