import { sql, type SQL } from 'drizzle-orm';
import type { AuthState } from '../auth/sessions.js';
import type { Db } from '../db.js';
import { grantsFor } from '../rbac.js';
import { isHazard } from '../../src/reports/rules.js';
import type { Barrier } from './export.js';
import { publishCells, stageOf, type Cell, type RawCell } from './rules.js';

/**
 * Console reads (SPEC AC21; THREAT_MODEL C1-C5). Every function here takes the console connection (`console_ro`,
 * server/db.ts), which can read only jurisdiction boundaries, `console_barriers_v` and `console_heatmap()` (migration
 * 0009). The 5-people rule, rounding and the fixed window run inside the database, and each barrier or grid read is
 * limited there to the officer's areas, named per transaction in `app.psgc_scope`. Nothing here can select a
 * reporter, vote, walker note, exact time, trip or Hatid row: the role has no grant on them.
 */

/** The areas an officer's grants cover, as the database reads them: '*' for every area, or area numbers. */
export function consoleScope(auth: AuthState): string | null {
  const grants = grantsFor(auth, 'lgu_officer');
  if (grants.some((g) => g.psgcCode === null)) return '*';
  const codes = grants.map((g) => g.psgcCode).filter((c): c is string => c !== null && /^\d{9,10}$/.test(c));
  return codes.length ? codes.join(',') : null;
}

/** Runs one query in a transaction whose `app.psgc_scope` is the officer's scope (Neon runs a batch as one). */
async function scoped<T extends Record<string, unknown>>(db: Db, scope: string, query: SQL) {
  const [, res] = await db.batch([db.execute(sql`select set_config('app.psgc_scope', ${scope}, true)`), db.execute<T>(query)]);
  return res.rows;
}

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
 * Grid squares for one area (C1, C2), from `console_heatmap()`: squares with at least 5 different people (reporters
 * above the trust floor plus people whose "still there" or "confirm" answer counted), rounded to 5, and the number
 * held back. The database fixes the window and refuses an area outside the scope; `publishCells` re-applies the
 * same rule as a second check and shapes the squares for the response.
 */
export async function areaCells(db: Db, scope: string, code: string, category: string | null): Promise<{ cells: Cell[]; hidden: number }> {
  const [row] = await scoped<{ grid: { hidden: number; cells: RawCell[] } }>(
    db, scope, sql`select console_heatmap(${code}, ${category}::text) as grid`,
  );
  const grid = row?.grid ?? { hidden: 0, cells: [] };
  const raw: RawCell[] = grid.cells.map((r) => ({ x: Number(r.x), y: Number(r.y), people: Number(r.people), top: r.top, place: r.place }));
  const published = publishCells(raw);
  return { cells: published.cells, hidden: published.hidden + Number(grid.hidden) };
}

type BarrierRow = {
  id: string; kind: string; report_status: string; revision: number; lon: number; lat: number; confirmed_on: string | null;
  repair_status: string | null; repair_note: string | null; still_there: number; photo: string | null; place: string | null;
  area_code: string | null;
};

/**
 * Verified barriers inside the area (C5): lasting problems walkers confirmed, plus the ones with a repair under way
 * and those resolved in the last 90 days, from `console_barriers_v`. Only infrastructure facts; the repair stage is
 * derived from the report's state and the latest repair row.
 */
export async function areaBarriers(db: Db, scope: string, code: string): Promise<Barrier[]> {
  const rows = await scoped<BarrierRow>(db, scope, sql`
    select b.id, b.kind, b.report_status, b.lon, b.lat, b.confirmed_on, b.repair_status, b.repair_note, b.still_there,
      b.photo, b.place
    from console_barriers_v b
    join jurisdictions a on a.psgc_code = ${code} and a.geom is not null and st_contains(a.geom, b.geom)
    order by case when b.repair_status is null then 0 when b.repair_status = 'scheduled' then 1 else 2 end, b.recency
    limit 200`);
  const out: Barrier[] = [];
  for (const r of rows) {
    const stage = stageOf({ reportStatus: r.report_status, repairStatus: r.repair_status, stillThereSince: Number(r.still_there) });
    if (!stage || !isHazard(r.kind)) continue;
    out.push({
      id: r.id, hazard: r.kind, place: r.place, lon: Number(r.lon), lat: Number(r.lat), confirmedOn: r.confirmed_on,
      stage, note: r.repair_note, photo: r.photo,
    });
  }
  return out;
}

/** The barrier an officer is acting on, if it lies inside one of the areas they hold (the view enforces the scope). */
export async function barrierInScope(db: Db, scope: string, reportId: string) {
  const [row] = await scoped<BarrierRow>(db, scope, sql`
    select id, report_status, revision, repair_status, still_there, area_code from console_barriers_v where id = ${reportId}`);
  if (!row) return null;
  return {
    id: row.id, revision: Number(row.revision), code: row.area_code,
    stage: stageOf({ reportStatus: row.report_status, repairStatus: row.repair_status, stillThereSince: Number(row.still_there) }),
  };
}
