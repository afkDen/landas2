import { sql } from 'drizzle-orm';
import type { Cell } from '../../src/modes/grid';
import type { OverrideBy, OverrideMode, ReportedFlood, WeatherOverrideInfo } from '../../src/modes/weather-types';
import type { Db } from '../db';

/** Reported floods within this margin of a cell are sent with it, so a walk across a cell edge still sees them. */
export const FLOOD_MARGIN_DEG = 0.05;
/** Report statuses that still count as "there". */
const GONE = ['closed', 'cleared', 'rejected', 'merged'];

/**
 * The newest active override covering any part of the cell: one drawn as an area, or one set for a city or barangay
 * whose boundary meets the cell.
 */
export async function activeOverride(db: Db, cell: Cell, now = new Date()): Promise<WeatherOverrideInfo | null> {
  const [w, s, e, n] = cell.bbox;
  const res = await db.execute<{ mode: OverrideMode; source: string; until: string | Date }>(sql`
    select o.mode, o.source, o.until
    from weather_overrides o
    left join jurisdictions j on j.psgc_code = o.psgc_code
    where o.until > ${now.toISOString()}
      and st_intersects(coalesce(o.geom, j.geom), st_makeenvelope(${w}, ${s}, ${e}, ${n}, 4326))
    order by o.created_at desc
    limit 1`);
  const row = res.rows[0];
  if (!row) return null;
  return { mode: row.mode, by: row.source === 'lgu' ? 'lgu' : 'moderator', until: new Date(row.until).toISOString() };
}

/** Active flood reports in and near the cell (community reports, category "flooding"). */
export async function activeFloods(db: Db, cell: Cell, now = new Date()): Promise<ReportedFlood[]> {
  const [w, s, e, n] = cell.bbox;
  const m = FLOOD_MARGIN_DEG;
  const res = await db.execute<{ lon: number; lat: number }>(sql`
    select st_x(geom) as lon, st_y(geom) as lat
    from reports
    where category = 'flooding'
      and closed_at is null and merged_into is null
      and status not in (${sql.join(GONE.map((g) => sql`${g}`), sql`, `)})
      and (expires_at is null or expires_at > ${now.toISOString()})
      and geom && st_makeenvelope(${w - m}, ${s - m}, ${e + m}, ${n + m}, 4326)
    limit 200`);
  return res.rows.map((r) => ({ lon: Math.round(Number(r.lon) * 1e5) / 1e5, lat: Math.round(Number(r.lat) * 1e5) / 1e5 }));
}

export interface OverrideRow {
  id: string;
  psgcCode: string | null;
  mode: OverrideMode;
  by: OverrideBy;
  until: string;
}
