import { and, eq, gt, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import stationsJson from '../../data/stations/stations.json' with { type: 'json' };
import { facilities, stations, venues } from '../../db/schema.js';
import type { Station, StationsData } from '../../src/places/stations-types.js';
import { facilityKey } from '../../src/places/stations-types.js';
import type { FacilityStatus } from '../../src/places/status.js';
import { voteWeight } from '../../src/reports/rules.js';
import { auditInsert } from '../audit.js';
import type { AuthState } from '../auth/sessions.js';
import type { Db } from '../db.js';
import { HttpError, json } from '../http/problem.js';
import type { Route } from '../http/router.js';
import { route } from '../http/router.js';
import type { Limit } from '../ratelimit.js';
import { requireScope } from '../rbac.js';

/**
 * Station facility status and the venue manager (SPEC AC17, ARCHITECTURE §4.3 stations/facilities/venues).
 *
 * - Anyone reads a station's live status. The facts (which elevators exist, where the entrances are) are static
 *   data in data/stations/stations.json; only the status lives here.
 * - Signed-in walkers say "working" or "not working". Their rows keep no user id: a row would otherwise place a
 *   person at a station at a time. Abuse is held back by a per-account limit.
 * - Venue managers (the existing `venue_manager` role, jurisdiction-scoped) set the status and planned repairs for
 *   stations in their city. The scope comes from the curated dataset on the server, never from the request.
 *   Every manager change is written to the audit log in the same batch.
 */
const DATA = stationsJson as unknown as StationsData;
const BY_ID = new Map<string, Station>(DATA.stations.map((s) => [s.id, s]));

export const STATION_LIMITS = {
  walkerReport: { bucket: 'stations.report', limit: 30, windowS: 3600, by: 'user' },
  managerUpdate: { bucket: 'stations.manage', limit: 200, windowS: 3600, by: 'user' },
  venueUpdate: { bucket: 'venues.manage', limit: 100, windowS: 3600, by: 'user' },
} as const satisfies Record<string, Limit>;

/** How long a status set by station staff stands before a walker's answer can replace it. */
const STAFF_WORD_MS = 24 * 3600 * 1000;
const MAX_PLAN_MS = 366 * 24 * 3600 * 1000;

function stationAndFacility(slug: string, facilityId: string) {
  const station = BY_ID.get(slug);
  const facility = station?.facilities.find((f) => f.id === facilityId);
  if (!station || !facility) throw new HttpError(404, 'not_found');
  return { station, facility };
}

/** The station's row (created on the first update), keyed by its stable slug. */
async function stationRowId(db: Db, station: Station): Promise<string> {
  const [row] = await db
    .insert(stations)
    .values({ line: station.line, name: station.name, slug: station.id, psgcCode: station.psgc, geom: { x: station.lon, y: station.lat } })
    .onConflictDoUpdate({ target: stations.slug, set: { psgcCode: station.psgc, name: station.name } })
    .returning({ id: stations.id });
  return row!.id;
}

async function canManage(db: Db, auth: AuthState | null, psgc: string): Promise<boolean> {
  if (!auth || auth.recovery) return false;
  if (!auth.grants.some((g) => g.role === 'venue_manager' || g.role === 'admin')) return false;
  try {
    await requireScope(db, auth, 'venue_manager', psgc);
    return true;
  } catch {
    return false;
  }
}

const walkerBody = z.object({ status: z.enum(['working', 'out_of_order']) }).strict();

const isoTime = z.iso.datetime({ offset: true });
const managerBody = z
  .object({
    status: z.enum(['working', 'out_of_order']).optional(),
    /** Both set: planned repairs. Both null: clear them. Absent: leave them as they are. */
    plannedFrom: isoTime.nullable().optional(),
    plannedUntil: isoTime.nullable().optional(),
  })
  .strict()
  .refine((b) => b.status !== undefined || b.plannedFrom !== undefined || b.plannedUntil !== undefined, { message: 'empty' })
  .refine((b) => (b.plannedFrom === undefined) === (b.plannedUntil === undefined), { message: 'pair' })
  .refine((b) => (b.plannedFrom === null) === (b.plannedUntil === null), { message: 'pair' })
  .refine(
    (b) => {
      if (!b.plannedFrom || !b.plannedUntil) return true;
      const from = Date.parse(b.plannedFrom);
      const until = Date.parse(b.plannedUntil);
      return from < until && until - Date.now() < MAX_PLAN_MS && until > Date.now();
    },
    { message: 'window' },
  );

const venueBody = z
  .object({
    hoursOverride: z.string().trim().min(1).max(200).nullable(),
    accessibleEntrance: z.object({ lon: z.number().min(116).max(127), lat: z.number().min(4).max(22) }).strict(),
  })
  .strict();

export const placesRoutes: Route[] = [
  route({
    method: 'GET',
    path: '/api/stations/:slug/status',
    policy: { kind: 'public' },
    handler: async (ctx) => {
      const station = BY_ID.get(ctx.params.slug ?? '');
      if (!station) throw new HttpError(404, 'not_found');
      const rows = await ctx.db
        .select({
          key: facilities.key,
          status: facilities.status,
          updatedAt: facilities.updatedAt,
          plannedFrom: facilities.plannedFrom,
          plannedUntil: facilities.plannedUntil,
          source: facilities.source,
        })
        .from(facilities)
        .innerJoin(stations, eq(stations.id, facilities.stationId))
        .where(eq(stations.slug, station.id));
      const out: Record<string, FacilityStatus> = {};
      for (const r of rows) {
        if (!r.key) continue;
        const id = r.key.slice(station.id.length + 1);
        out[id] = {
          status: r.status === 'working' || r.status === 'out_of_order' ? r.status : 'unknown',
          updatedAt: r.updatedAt?.toISOString() ?? null,
          plannedFrom: r.plannedFrom?.toISOString() ?? null,
          plannedUntil: r.plannedUntil?.toISOString() ?? null,
          source: r.source === 'venue_manager' ? 'venue_manager' : 'walker',
        };
      }
      return json({
        facilities: out,
        signedIn: !!ctx.auth && !ctx.auth.recovery,
        canManage: await canManage(ctx.db, ctx.auth, station.psgc),
        now: new Date().toISOString(),
      });
    },
  }),
  route({
    method: 'POST',
    path: '/api/stations/:slug/facilities/:facility/report',
    policy: { kind: 'user' },
    limits: [STATION_LIMITS.walkerReport],
    body: walkerBody,
    handler: async (ctx) => {
      const { station, facility } = stationAndFacility(ctx.params.slug ?? '', ctx.params.facility ?? '');
      const now = new Date();
      // New and distrusted accounts get the same thanks as everyone; their answer changes nothing.
      if (voteWeight(ctx.auth!.user, now.getTime()) === 0) return json({ ok: true }, { status: 201 });
      const stationId = await stationRowId(ctx.db, station);
      await ctx.db
        .insert(facilities)
        .values({
          stationId, kind: facility.kind, label: facility.where ?? facility.kind, key: facilityKey(station.id, facility.id),
          status: ctx.body.status, source: 'walker', updatedBy: null, updatedAt: now,
        })
        .onConflictDoUpdate({
          target: facilities.key,
          set: { status: ctx.body.status, source: 'walker', updatedBy: null, updatedAt: now },
          // What station staff said today stands, and so does a repair they planned for now.
          setWhere: and(
            or(
              isNull(facilities.source),
              ne(facilities.source, 'venue_manager'),
              isNull(facilities.updatedAt),
              lt(facilities.updatedAt, new Date(now.getTime() - STAFF_WORD_MS)),
            ),
            or(isNull(facilities.plannedFrom), gt(facilities.plannedFrom, now), lte(facilities.plannedUntil, now)),
          ),
        });
      return json({ ok: true }, { status: 201 });
    },
  }),
  route({
    method: 'POST',
    path: '/api/stations/:slug/facilities/:facility/manage',
    policy: { kind: 'role', roles: ['venue_manager'] },
    limits: [STATION_LIMITS.managerUpdate],
    body: managerBody,
    handler: async (ctx) => {
      const { station, facility } = stationAndFacility(ctx.params.slug ?? '', ctx.params.facility ?? '');
      const auth = ctx.auth!;
      await requireScope(ctx.db, auth, 'venue_manager', station.psgc);
      const stationId = await stationRowId(ctx.db, station);
      const now = new Date();
      const b = ctx.body;
      const set: Partial<typeof facilities.$inferInsert> = {};
      if (b.status) Object.assign(set, { status: b.status, source: 'venue_manager', updatedBy: auth.user.id, updatedAt: now });
      if (b.plannedFrom !== undefined) {
        set.plannedFrom = b.plannedFrom ? new Date(b.plannedFrom) : null;
        set.plannedUntil = b.plannedUntil ? new Date(b.plannedUntil) : null;
      }
      const key = facilityKey(station.id, facility.id);
      const role = auth.grants.some((g) => g.role === 'venue_manager') ? 'venue_manager' : 'admin';
      await ctx.db.batch([
        ctx.db
          .insert(facilities)
          .values({
            stationId, kind: facility.kind, label: facility.where ?? facility.kind, key,
            status: b.status ?? 'unknown', source: 'venue_manager', updatedBy: auth.user.id,
            updatedAt: b.status ? now : new Date(0), plannedFrom: set.plannedFrom ?? null, plannedUntil: set.plannedUntil ?? null,
          })
          .onConflictDoUpdate({ target: facilities.key, set }),
        auditInsert(ctx.db, {
          actorId: auth.user.id, role, action: 'facility.update', target: `facility:${key}`,
          details: { status: b.status ?? null, plannedFrom: b.plannedFrom ?? null, plannedUntil: b.plannedUntil ?? null },
        }),
      ]);
      return json({ ok: true });
    },
  }),
  route({
    method: 'GET',
    path: '/api/venues/:ref',
    policy: { kind: 'public' },
    handler: async (ctx) => {
      const ref = ctx.params.ref ?? '';
      if (!/^[nwr]\d{1,15}$/.test(ref)) throw new HttpError(404, 'not_found');
      const [v] = await ctx.db
        .select({ hoursOverride: venues.hoursOverride, accessibleEntrance: venues.accessibleEntrance, updatedAt: venues.updatedAt })
        .from(venues)
        .where(eq(venues.osmRef, ref));
      if (!v) throw new HttpError(404, 'not_found');
      const e = v.accessibleEntrance;
      return json({
        hoursOverride: v.hoursOverride,
        accessibleEntrance: e ? { lon: e.x, lat: e.y } : null,
        updatedAt: v.updatedAt.toISOString(),
      });
    },
  }),
  route({
    method: 'POST',
    path: '/api/venues/:ref',
    policy: { kind: 'role', roles: ['venue_manager'] },
    limits: [STATION_LIMITS.venueUpdate],
    body: venueBody,
    handler: async (ctx) => {
      const ref = ctx.params.ref ?? '';
      if (!/^[nwr]\d{1,15}$/.test(ref)) throw new HttpError(404, 'not_found');
      const auth = ctx.auth!;
      const { lon, lat } = ctx.body.accessibleEntrance;
      // The scope is the smallest jurisdiction that covers the entrance; the request never names it.
      const found = await ctx.db.execute<{ psgc_code: string }>(sql`
        select psgc_code from jurisdictions
        where geom is not null and ST_Covers(geom, ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326))
        order by ST_Area(geom) asc limit 1`);
      const psgc = found.rows[0]?.psgc_code;
      if (!psgc) throw new HttpError(403, 'not_allowed');
      await requireScope(ctx.db, auth, 'venue_manager', psgc);
      const now = new Date();
      const values = {
        osmRef: ref, hoursOverride: ctx.body.hoursOverride, accessibleEntrance: { x: lon, y: lat }, psgcCode: psgc,
        updatedBy: auth.user.id, updatedAt: now,
      };
      await ctx.db.batch([
        ctx.db.insert(venues).values(values).onConflictDoUpdate({ target: venues.osmRef, set: values }),
        auditInsert(ctx.db, {
          actorId: auth.user.id, role: 'venue_manager', action: 'venue.update', target: `venue:${ref}`,
          details: { hours: ctx.body.hoursOverride !== null },
        }),
      ]);
      return json({ ok: true });
    },
  }),
];
