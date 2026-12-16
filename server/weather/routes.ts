import { and, eq, gt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { jurisdictions, weatherOverrides } from '../../db/schema.js';
import { parseCell } from '../../src/modes/grid.js';
import type { OverrideBy, OverrideMode, ReportedFlood, WeatherOverrideInfo, WeatherReport } from '../../src/modes/weather-types.js';
import { auditInsert } from '../audit.js';
import type { AuthState } from '../auth/sessions.js';
import type { Db } from '../db.js';
import { HttpError, json } from '../http/problem.js';
import type { Route } from '../http/router.js';
import { route } from '../http/router.js';
import type { Limit } from '../ratelimit.js';
import { LIMITS, hit } from '../ratelimit.js';
import { ancestorChain, chainInScope, grantsFor, requireScope } from '../rbac.js';
import { activeFloods, activeOverride } from './data.js';
import { type Reading, readingFor } from './open-meteo.js';

/**
 * Rain mode's server side (SPEC AC9, ARCHITECTURE §2 "Weather"):
 * - GET /api/weather?cell=145_1209 — public. Rain for one coarse cell (the browser snaps its position first), an
 *   active moderator/LGU override for the area, and the active reported floods near it. No position, no account.
 * - POST/GET/DELETE /api/weather/overrides — moderators and LGU officers turn rain mode on for a city or barangay in
 *   their jurisdiction, for 1–72 hours, or end it early. Fresh passkey, scope checked, audited.
 */

export const WEATHER_LIMITS = {
  /** Per address: a walker's phone asks at most every few minutes; this leaves room for a shared connection. */
  read: { bucket: 'weather.read', limit: 60, windowS: 60, by: 'ip' },
  /** Every call to the weather service, all users together: under Open-Meteo's free 10,000 a day. */
  upstream: { bucket: 'weather.upstream', limit: 8000, windowS: 86_400, by: 'ip' },
  override: { bucket: 'weather.override', limit: 30, windowS: 3600, by: 'user' },
} as const satisfies Record<string, Limit>;

/** Combine the reading, the override and the floods into the walker-facing answer. An override wins. */
export function buildReport(cell: string, reading: Reading | null, override: WeatherOverrideInfo | null, floods: ReportedFlood[]): WeatherReport {
  const observedAt = reading ? new Date(reading.observedAt).toISOString() : null;
  if (override) {
    return { cell, rain: true, heavy: override.mode !== 'rain' || !!reading?.heavy, source: 'override', observedAt, override, floods };
  }
  if (reading) return { cell, rain: reading.rain, heavy: reading.heavy, source: 'weather', observedAt, override: null, floods };
  return { cell, rain: null, heavy: false, source: 'none', observedAt: null, override: null, floods };
}

const overrideBody = z
  .object({
    psgcCode: z.string().regex(/^\d{10}$/),
    mode: z.enum(['rain', 'typhoon', 'flood']),
    hours: z.number().int().min(1).max(72),
  })
  .strict();

/** Which of the caller's roles covers the area: an LGU officer's own area first, then a moderator's. */
async function scopedAs(db: Db, auth: AuthState, psgcCode: string): Promise<OverrideBy> {
  for (const [role, by] of [['lgu_officer', 'lgu'], ['moderator', 'moderator']] as const) {
    try {
      await requireScope(db, auth, role, psgcCode);
      return by;
    } catch {
      /* try the next role */
    }
  }
  throw new HttpError(403, 'not_allowed');
}

export const weatherRoutes: Route[] = [
  route({
    method: 'GET',
    path: '/api/weather',
    policy: { kind: 'public' },
    limits: [WEATHER_LIMITS.read],
    handler: async (ctx) => {
      const cell = parseCell(ctx.url.searchParams.get('cell'));
      if (!cell) throw new HttpError(422, 'bad_request');
      const budget = async () => (await hit(ctx.db, WEATHER_LIMITS.upstream, 'all')).ok;
      const [reading, override, floods] = await Promise.all([
        readingFor(cell, { budget }),
        activeOverride(ctx.db, cell),
        activeFloods(ctx.db, cell),
      ]);
      return json(buildReport(cell.id, reading, override, floods));
    },
  }),
  route({
    method: 'GET',
    path: '/api/weather/overrides',
    policy: { kind: 'role', roles: ['moderator', 'lgu_officer'] },
    limits: [LIMITS.consoleRead],
    handler: async (ctx) => {
      const rows = await ctx.db
        .select({ id: weatherOverrides.id, psgcCode: weatherOverrides.psgcCode, mode: weatherOverrides.mode, source: weatherOverrides.source, until: weatherOverrides.until })
        .from(weatherOverrides)
        .where(gt(weatherOverrides.until, new Date()))
        .orderBy(sql`${weatherOverrides.createdAt} desc`)
        .limit(200);
      const grants = [...grantsFor(ctx.auth!, 'moderator'), ...grantsFor(ctx.auth!, 'lgu_officer')];
      const visible = [];
      for (const r of rows) {
        if (!r.psgcCode) continue;
        if (grants.some((g) => g.psgcCode === null) || chainInScope(grants, await ancestorChain(ctx.db, r.psgcCode))) {
          visible.push({ id: r.id, psgcCode: r.psgcCode, mode: r.mode as OverrideMode, by: r.source === 'lgu' ? 'lgu' : 'moderator', until: r.until.toISOString() });
        }
      }
      return json({ overrides: visible });
    },
  }),
  route({
    method: 'POST',
    path: '/api/weather/overrides',
    policy: { kind: 'role', roles: ['moderator', 'lgu_officer'], fresh: true },
    limits: [WEATHER_LIMITS.override],
    body: overrideBody,
    handler: async (ctx) => {
      const { psgcCode, mode, hours } = ctx.body;
      const [place] = await ctx.db.select({ code: jurisdictions.psgcCode }).from(jurisdictions).where(eq(jurisdictions.psgcCode, psgcCode));
      if (!place) throw new HttpError(404, 'not_found');
      const by = await scopedAs(ctx.db, ctx.auth!, psgcCode);
      const until = new Date(Date.now() + hours * 3600_000);
      const actor = ctx.auth!.user.id;
      const [inserted] = await ctx.db.batch([
        ctx.db.insert(weatherOverrides).values({ psgcCode, mode, source: by, setBy: actor, until }).returning({ id: weatherOverrides.id }),
        auditInsert(ctx.db, { actorId: actor, role: by === 'lgu' ? 'lgu_officer' : 'moderator', action: 'weather.override.set', target: `psgc:${psgcCode}`, details: { mode, hours } }),
      ]);
      return json({ id: inserted[0]!.id, psgcCode, mode, by, until: until.toISOString() }, { status: 201 });
    },
  }),
  route({
    method: 'DELETE',
    path: '/api/weather/overrides/:id',
    policy: { kind: 'role', roles: ['moderator', 'lgu_officer'], fresh: true },
    limits: [WEATHER_LIMITS.override],
    body: z.object({}).strict(),
    handler: async (ctx) => {
      const id = ctx.params.id ?? '';
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, 'not_found');
      const [row] = await ctx.db
        .select({ psgcCode: weatherOverrides.psgcCode })
        .from(weatherOverrides)
        .where(and(eq(weatherOverrides.id, id), gt(weatherOverrides.until, new Date())));
      if (!row?.psgcCode) throw new HttpError(404, 'not_found');
      const by = await scopedAs(ctx.db, ctx.auth!, row.psgcCode);
      const actor = ctx.auth!.user.id;
      await ctx.db.batch([
        ctx.db.update(weatherOverrides).set({ until: new Date() }).where(eq(weatherOverrides.id, id)),
        auditInsert(ctx.db, { actorId: actor, role: by === 'lgu' ? 'lgu_officer' : 'moderator', action: 'weather.override.end', target: `psgc:${row.psgcCode}`, details: { id } }),
      ]);
      return json({ ok: true });
    },
  }),
];
