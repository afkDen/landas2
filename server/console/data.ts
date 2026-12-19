import { sql } from 'drizzle-orm';
import type { AuthState } from '../auth/sessions.js';
import type { Db } from '../db.js';
import { grantsFor } from '../rbac.js';
import { isHazard } from '../../src/reports/rules.js';
import type { Barrier } from './export.js';
import { CELL_DEG, publishCells, stageOf, type Cell, type RawCell } from './rules.js';

/**
 * Console reads (SPEC AC21; THREAT_MODEL C1-C5). Every query here selects aggregates or infrastructure facts only:
 * no reporter id, handle, alias, vote, note from a walker, exact time, trip or Hatid column is ever selected, so none
 * can reach a response. Each query is bounded by the jurisdiction's own boundary.
 *
 * These run on the API connection until the console views exist (docs/DECISIONS.md, "Console reads before the
 * console views"); the shapes below are what those views will return, so the switch changes no caller.
 */

export type Area = { code: string; name: string; level: string; demo: boolean; parent: string | null; mapped: boolean };
/** [west, south, east, north] of the area's boundary, rounded; null when the boundary is not loaded. */
export type Box = [number, number, number, number];

/** The areas an officer may open: each granted area and the areas directly inside it. Admins see top-level and demo areas. */
export async function areasFor(db: Db, auth: AuthState): Promise<Area[]> {
  const grants = grantsFor(auth, 'lgu_officer');
  const all = grants.some((g) => g.psgcCode === null);
  const codes = grants.map((g) => g.psgcCode).filter((c): c is string => c !== null);
  if (!all && !codes.length) return [];
  const where = all
    ? sql`j.is_demo or j.parent is null`
    : sql`j.psgc_code in ${codes} or j.parent in ${codes}`;
  const res = await db.execute<{ code: string; name: string; level: string; demo: boolean; parent: string | null; mapped: boolean }>(sql`
    select j.psgc_code as code, j.name, j.level, j.is_demo as demo, j.parent, j.geom is not null as mapped
    from jurisdictions j where ${where}
    order by j.parent nulls first, j.name limit 300`);
  return res.rows;
}

export async function areaInfo(db: Db, code: string): Promise<(Area & { box: Box | null; outline: unknown }) | null> {
  const res = await db.execute<Area & { w: number | null; s: number | null; e: number | null; n: number | null; outline: string | null }>(sql`
    select psgc_code as code, name, level, is_demo as demo, parent, geom is not null as mapped,
      st_xmin(geom) as w, st_ymin(geom) as s, st_xmax(geom) as e, st_ymax(geom) as n,
      st_asgeojson(st_simplifypreservetopology(geom, 0.0002), 5) as outline
    from jurisdictions where psgc_code = ${code}`);
  const r = res.rows[0];
  if (!r) return null;
  const { w, s, e, n, outline, ...area } = r;
  const round = (v: number | null) => Math.round(Number(v) * 1e4) / 1e4;
  // The public boundary, simplified to about 20 m, so the officer sees where their area ends.
  return { ...area, box: w === null ? null : [round(w), round(s), round(e), round(n)], outline: outline ? JSON.parse(outline) : null };
}

/**
 * Grid squares for one area (C1, C2). People are distinct reporters above the trust floor (trust not negative) plus
 * distinct people whose "still there" or "confirm" answer counted, over live and closed reports alike, inside the
 * fixed window. A square belongs to the area its centre falls in, so neighbouring areas never share a square.
 */
export async function areaCells(
  db: Db,
  code: string,
  window: { since: Date; until: Date },
  category: string | null,
): Promise<{ cells: Cell[]; hidden: number }> {
  const res = await db.execute<{ x: number; y: number; people: number; top: string; place: string | null }>(sql`
    with area as (select geom from jurisdictions where psgc_code = ${code} and geom is not null),
    pts as (
      select r.id, r.category, r.reporter_id,
        floor(st_x(r.geom) / ${CELL_DEG})::int as x, floor(st_y(r.geom) / ${CELL_DEG})::int as y
      from reports r, area
      where r.geom && st_expand(area.geom, ${CELL_DEG})
        and r.created_at >= ${window.since.toISOString()}::timestamptz and r.created_at < ${window.until.toISOString()}::timestamptz
        and r.merged_into is null and r.status not in ('rejected', 'merged', 'held')
        and (${category}::text is null or r.category = ${category}::text)
    ),
    squares as (
      select x, y, st_setsrid(st_makepoint((x + 0.5) * ${CELL_DEG}, (y + 0.5) * ${CELL_DEG}), 4326) as centre
      from (select distinct x, y from pts) s
    ),
    inside as (select s.* from squares s, area where st_contains(area.geom, s.centre)),
    people as (
      select p.x, p.y, p.reporter_id as person from pts p join users u on u.id = p.reporter_id
      where u.trust >= 0 and u.deleted_at is null
      union
      select p.x, p.y, v.user_id from pts p join report_votes v on v.report_id = p.id
      where v.user_id is not null and v.kind <> 'cleared' and v.weight > 0
    )
    select i.x, i.y,
      (select count(distinct person) from people q where q.x = i.x and q.y = i.y)::int as people,
      (select category from pts p where p.x = i.x and p.y = i.y group by category order by count(*) desc, category limit 1) as top,
      (select j.name from jurisdictions j where j.level = 'bgy' and j.geom is not null and st_contains(j.geom, i.centre) limit 1) as place
    from inside i`);
  const raw: RawCell[] = res.rows.map((r) => ({ x: Number(r.x), y: Number(r.y), people: Number(r.people), top: r.top, place: r.place }));
  return publishCells(raw);
}

/**
 * Verified barriers inside the area (C5): lasting problems walkers confirmed, plus the ones with a repair under way
 * and those resolved in the last 90 days. Only infrastructure facts; the repair stage is derived from the report's
 * state and the officer's own repair row.
 */
export async function areaBarriers(db: Db, code: string): Promise<Barrier[]> {
  const res = await db.execute<{
    id: string; category: string; status: string; lon: number; lat: number; confirmed_on: string | null;
    repair: string | null; note: string | null; still_there: number; photo: string | null; place: string | null;
  }>(sql`
    with area as (select geom from jurisdictions where psgc_code = ${code} and geom is not null)
    select r.id, r.category, r.status, round(st_x(r.geom)::numeric, 5)::float8 as lon, round(st_y(r.geom)::numeric, 5)::float8 as lat,
      to_char(r.verified_at at time zone 'Asia/Manila', 'YYYY-MM-DD') as confirmed_on,
      rp.status as repair, rp.note,
      (select count(*) from report_votes v where v.report_id = r.id and v.kind <> 'cleared' and v.created_at > rp.updated_at)::int as still_there,
      (select p.public_url from photos p where p.report_id = r.id and p.status = 'approved' and p.hidden_at is null and p.public_url is not null limit 1) as photo,
      (select j.name from jurisdictions j where j.level = 'bgy' and j.geom is not null and st_contains(j.geom, r.geom) limit 1) as place
    from reports r cross join area
    left join lateral (select status, note, updated_at from repairs where report_id = r.id order by updated_at desc limit 1) rp on true
    where st_contains(area.geom, r.geom) and r.tier = 'permanent' and r.merged_into is null
      and (r.status = 'verified'
        or (r.status = 'pending' and rp.status = 'scheduled')
        or (rp.status is not null and r.status = 'cleared' and r.closed_at > statement_timestamp() - interval '90 days'))
    order by case when rp.status is null then 0 when rp.status = 'scheduled' then 1 else 2 end, r.verified_at desc nulls last
    limit 200`);
  const out: Barrier[] = [];
  for (const r of res.rows) {
    const stage = stageOf({ reportStatus: r.status, repairStatus: r.repair, stillThereSince: Number(r.still_there) });
    if (!stage || !isHazard(r.category)) continue;
    out.push({
      id: r.id, hazard: r.category, place: r.place, lon: Number(r.lon), lat: Number(r.lat), confirmedOn: r.confirmed_on,
      stage, note: r.note, photo: r.photo,
    });
  }
  return out;
}

/** The barrier an officer is acting on, if it lies inside one of the areas they hold. */
export async function barrierInScope(db: Db, auth: AuthState, reportId: string) {
  const grants = grantsFor(auth, 'lgu_officer');
  const all = grants.some((g) => g.psgcCode === null);
  const codes = grants.map((g) => g.psgcCode).filter((c): c is string => c !== null);
  if (!all && !codes.length) return null;
  const scope = all
    ? sql`true`
    : sql`exists (select 1 from jurisdictions j where j.psgc_code in ${codes} and st_contains(j.geom, r.geom))`;
  const res = await db.execute<{
    id: string; status: string; tier: string; revision: number; repair: string | null; still_there: number; code: string | null;
  }>(sql`
    select r.id, r.status, r.tier, r.revision, rp.status as repair,
      (select count(*) from report_votes v where v.report_id = r.id and v.kind <> 'cleared' and v.created_at > rp.updated_at)::int as still_there,
      (select j.psgc_code from jurisdictions j where j.geom is not null and st_contains(j.geom, r.geom)
        order by case j.level when 'bgy' then 0 when 'submun' then 1 when 'mun' then 2 when 'city' then 2 when 'prov' then 3 else 4 end limit 1) as code
    from reports r
    left join lateral (select status, updated_at from repairs where report_id = r.id order by updated_at desc limit 1) rp on true
    where r.id = ${reportId} and r.merged_into is null and ${scope}`);
  const row = res.rows[0];
  if (!row || row.tier !== 'permanent') return null;
  return {
    id: row.id, revision: row.revision, code: row.code,
    stage: stageOf({ reportStatus: row.status, repairStatus: row.repair, stillThereSince: Number(row.still_there) }),
  };
}
