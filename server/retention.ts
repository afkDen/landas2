import { sql } from 'drizzle-orm';
import { auditInsert } from './audit.js';
import type { Db } from './db.js';

/**
 * The daily retention job (ARCHITECTURE §11.11, THREAT_MODEL §5.2). Each rule is one statement; the cleanup runs in one batch.
 * A separate audit batch records counts and can fail after cleanup has committed. Runs as app_rw.
 * Not here, on purpose: photo files (reports deletes the Blob objects with their rows), audit-log pruning (needs
 * the owner role; due in 2028), and console aggregates.
 */
export const RETENTION_RULES = {
  expiredSessions: sql`delete from sessions where expires_at < now()`,
  usedRecoveryCodes: sql`delete from recovery_codes where used_at is not null`,
  expiredChallenges: sql`delete from auth_challenges where expires_at < now()`,
  oldRateLimits: sql`delete from rate_limits where window_start < now() - interval '24 hours'`,
  expiredHatid: sql`delete from hatid_sessions where expires_at < now()`,
  oldWeatherOverrides: sql`delete from weather_overrides where until < now() - interval '30 days'`,
  closedTemporaryReports: sql`delete from reports where tier = 'temporary'
    and coalesce(closed_at, expires_at) < now() - interval '30 days'`,
  voteUserLinks: sql`update report_votes v set user_id = null from reports r
    where v.report_id = r.id and v.user_id is not null and r.closed_at < now() - interval '30 days'`,
  permanentReportTimes: sql`update reports set created_at = date_trunc('day', created_at)
    where created_at < now() - interval '30 days' and created_at <> date_trunc('day', created_at)`,
  oldSegmentChecks: sql`delete from segment_checks where created_at < now() - interval '90 days'`,
  segmentCheckDedup: sql`update segment_checks set dedup_hash = null
    where dedup_hash is not null and created_at < now() - interval '30 days'`,
} as const;

export type RetentionCounts = Record<keyof typeof RETENTION_RULES, number>;

export async function runRetention(db: Db): Promise<RetentionCounts> {
  const names = Object.keys(RETENTION_RULES) as (keyof typeof RETENTION_RULES)[];
  const statements = names.map((n) => db.execute(sql`with gone as (${RETENTION_RULES[n]} returning 1) select count(*)::int as n from gone`));
  const results = await db.batch(statements as unknown as [ReturnType<Db['execute']>, ...ReturnType<Db['execute']>[]]);
  const counts = Object.fromEntries(
    names.map((n, i) => [n, Number((results[i] as unknown as { rows: { n: number }[] }).rows[0]?.n ?? 0)]),
  ) as RetentionCounts;
  await db.batch([auditInsert(db, { actorId: null, role: 'system', action: 'retention.daily', details: counts })]);
  return counts;
}
