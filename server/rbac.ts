import { sql } from 'drizzle-orm';
import type { RoleName } from '../db/schema.js';
import type { AuthState, Grant } from './auth/sessions.js';
import type { Db } from './db.js';
import { HttpError } from './http/problem.js';

/**
 * Jurisdiction scope (THREAT_MODEL C4). A grant covers its psgc_code and every descendant; admin grants
 * (psgc_code null) cover everything. Scope is always derived on the server from `roles`; request parameters
 * may only narrow it.
 */
export function grantsFor(auth: AuthState, role: RoleName): Grant[] {
  return auth.grants.filter((g) => g.role === role || g.role === 'admin');
}

/** Pure check against a known ancestor chain (target first, then its parents up to the region). */
export function chainInScope(grants: Grant[], chain: string[]): boolean {
  return grants.some((g) => g.psgcCode === null || chain.includes(g.psgcCode));
}

/** The target code followed by all its ancestors, read from `jurisdictions.parent`. */
export async function ancestorChain(db: Db, psgcCode: string): Promise<string[]> {
  const res = await db.execute<{ psgc_code: string }>(sql`
    with recursive up as (
      select psgc_code, parent, 0 as depth from jurisdictions where psgc_code = ${psgcCode}
      union all
      select j.psgc_code, j.parent, up.depth + 1 from jurisdictions j join up on j.psgc_code = up.parent
      where up.depth < 8
    )
    select psgc_code from up order by depth`);
  return res.rows.map((r) => r.psgc_code);
}

/** Throws 403 unless `auth` holds `role` (or admin) over `psgcCode`. */
export async function requireScope(db: Db, auth: AuthState, role: RoleName, psgcCode: string): Promise<void> {
  const grants = grantsFor(auth, role);
  if (!grants.length) throw new HttpError(403, 'not_allowed');
  if (grants.some((g) => g.psgcCode === null)) return;
  const chain = await ancestorChain(db, psgcCode);
  if (!chain.length || !chainInScope(grants, chain)) throw new HttpError(403, 'not_allowed');
}
