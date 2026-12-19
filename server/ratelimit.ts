import { sql } from 'drizzle-orm';
import type { Db } from './db.js';

/**
 * Rate limits (THREAT_MODEL §6.4) in Postgres: one fixed-window counter row per key and window, incremented with
 * a single atomic upsert. Keys are HMAC(IP, daily salt) or a user id, never a raw IP. A small per-instance
 * counter in front rejects obvious floods without a database round trip (A7). Why Postgres and not Vercel WAF:
 * docs/DECISIONS.md.
 */
export type Limit = { bucket: string; limit: number; windowS: number; by: 'ip' | 'user' | 'credential' };

export const LIMITS = {
  register: { bucket: 'auth.register', limit: 5, windowS: 3600, by: 'ip' },
  loginIp: { bucket: 'auth.login', limit: 10, windowS: 900, by: 'ip' },
  loginCredential: { bucket: 'auth.login.cred', limit: 10, windowS: 900, by: 'credential' },
  recoveryIp: { bucket: 'auth.recovery', limit: 10, windowS: 3600, by: 'ip' },
  recoveryAccount: { bucket: 'auth.recovery.acct', limit: 5, windowS: 3600, by: 'user' },
  reauth: { bucket: 'auth.reauth', limit: 20, windowS: 3600, by: 'user' },
  nativeCode: { bucket: 'auth.native', limit: 10, windowS: 3600, by: 'ip' },
  recoveryCodes: { bucket: 'auth.codes', limit: 5, windowS: 86400, by: 'user' },
  export: { bucket: 'me.export', limit: 3, windowS: 86400, by: 'user' },
  // Backup of needs and saved places: a device asks after each change and every few minutes while open.
  sync: { bucket: 'me.sync', limit: 240, windowS: 3600, by: 'user' },
  adminRoles: { bucket: 'admin.roles', limit: 20, windowS: 86400, by: 'user' },
  consoleRead: { bucket: 'console.read', limit: 120, windowS: 60, by: 'user' },
  // Reports (THREAT_MODEL §6.4): one vote per report per person is the unique index; 100 votes a day per person.
  vote: { bucket: 'reports.vote', limit: 100, windowS: 86400, by: 'user' },
  photoUpload: { bucket: 'photos.upload', limit: 10, windowS: 86400, by: 'user' },
  // A reporter's trust rises by at most this many confirmations a day (R2).
  trustGain: { bucket: 'trust.gain', limit: 5, windowS: 86400, by: 'user' },
  moderation: { bucket: 'moderation', limit: 600, windowS: 3600, by: 'user' },
  // The report loop (THREAT_MODEL R12, R13): photo flags per browser and per account, report message sign-ups, and
  // how many "your report changed" messages one person can get in a day.
  flagIp: { bucket: 'photos.flag.ip', limit: 20, windowS: 86400, by: 'ip' },
  flagUser: { bucket: 'photos.flag.user', limit: 20, windowS: 86400, by: 'user' },
  reportPushSignup: { bucket: 'reports.push', limit: 10, windowS: 3600, by: 'user' },
  reportPushSend: { bucket: 'reports.push.send', limit: 6, windowS: 86400, by: 'user' },
  // Hatid (THREAT_MODEL H2, H6): starting shares, the walker's updates, viewer polls and push sign-ups.
  hatidStart: { bucket: 'hatid.start', limit: 10, windowS: 86400, by: 'user' },
  hatidWrite: { bucket: 'hatid.write', limit: 900, windowS: 3600, by: 'user' },
  hatidView: { bucket: 'hatid.view', limit: 60, windowS: 60, by: 'ip' },
  hatidPush: { bucket: 'hatid.push', limit: 10, windowS: 3600, by: 'ip' },
  default: { bucket: 'default', limit: 300, windowS: 60, by: 'ip' },
} as const satisfies Record<string, Limit>;

export function windowStart(now: Date, windowS: number): Date {
  const ms = windowS * 1000;
  return new Date(Math.floor(now.getTime() / ms) * ms);
}

export function retryAfterS(now: Date, windowS: number): number {
  return Math.max(1, Math.ceil((windowStart(now, windowS).getTime() + windowS * 1000 - now.getTime()) / 1000));
}

const local = new Map<string, { start: number; count: number }>();
const LOCAL_MAX_KEYS = 10_000;

/** Per-instance pre-filter. True when this instance alone has already seen more than the limit. */
export function localOverLimit(key: string, limit: number, windowS: number, now: Date): boolean {
  const start = windowStart(now, windowS).getTime();
  const entry = local.get(key);
  if (!entry || entry.start !== start) {
    if (local.size >= LOCAL_MAX_KEYS) local.clear();
    local.set(key, { start, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}

export function resetLocalCounters(): void {
  local.clear();
}

/** Counts one hit; returns whether it is allowed and, if not, how long to wait. */
export async function hit(
  db: Db,
  limit: Limit,
  subject: string,
  now = new Date(),
): Promise<{ ok: boolean; retryAfterS: number }> {
  const key = `${limit.bucket}:${subject}`;
  const wait = retryAfterS(now, limit.windowS);
  if (localOverLimit(key, limit.limit, limit.windowS, now)) return { ok: false, retryAfterS: wait };
  const start = windowStart(now, limit.windowS);
  const rows = await db.execute<{ count: number }>(sql`
    insert into rate_limits (key, window_start, count) values (${key}, ${start.toISOString()}, 1)
    on conflict (key, window_start) do update set count = rate_limits.count + 1
    returning count`);
  const count = Number(rows.rows[0]?.count ?? 0);
  return { ok: count <= limit.limit, retryAfterS: wait };
}
