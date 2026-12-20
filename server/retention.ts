import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { photos } from '../db/schema.js';
import { auditInsert } from './audit.js';
import type { Db } from './db.js';
import { deletePhotoBlobs, type BlobDeleter } from './photos/blobs.js';

/**
 * The daily retention job (ARCHITECTURE §11.11, THREAT_MODEL §5.2). Candidate stale photos have their Blob
 * objects removed first (fail-closed across both stores), then the database cleanup runs in one batch.
 * A separate audit batch records counts and propagates errors cleanly. Runs as app_rw.
 * Not here, on purpose: audit-log pruning (needs the migration role; due in 2028) and console aggregates.
 */
export const RETENTION_RULES = {
  expiredSessions: sql`delete from sessions where expires_at < now()`,
  usedRecoveryCodes: sql`delete from recovery_codes where used_at is not null`,
  expiredChallenges: sql`delete from auth_challenges where expires_at < now()`,
  oldRateLimits: sql`delete from rate_limits where window_start < now() - interval '24 hours'`,
  expiredHatid: sql`delete from hatid_sessions where expires_at < now()`,
  // How a share ended, kept 24 hours for its contacts (the Hatid sweep also removes these every 5 minutes).
  endedHatidNotes: sql`delete from hatid_ended where purge_at <= now()`,
  oldWeatherOverrides: sql`delete from weather_overrides where until < now() - interval '30 days'`,
  stalePhotos: (ids: readonly string[]) =>
    ids.length > 0 ? sql`delete from photos where ${inArray(photos.id, [...ids])}` : sql`delete from photos where false`,
  closedTemporaryReports: sql`delete from reports where tier = 'temporary'
    and coalesce(closed_at, expires_at) < now() - interval '30 days'
    and not exists (select 1 from photos p where p.report_id = reports.id)`,
  closedReportVotes: sql`delete from report_votes v using reports r
    where v.report_id = r.id and r.closed_at < now() - interval '30 days'`,
  permanentReportTimes: sql`update reports set created_at = date_trunc('day', created_at)
    where tier = 'permanent' and created_at < now() - interval '30 days' and created_at <> date_trunc('day', created_at)`,
  oldSegmentChecks: sql`delete from segment_checks where created_at < now() - interval '90 days'`,
  segmentCheckDedup: sql`update segment_checks set dedup_hash = null
    where dedup_hash is not null and created_at < now() - interval '30 days'`,
  oldMapathonAudits: sql`update audits a set auditor_id = null
    from audit_tasks t
    join mapathons m on m.id = t.mapathon_id
    where a.task_id = t.id and a.auditor_id is not null and m.ends_at < now() - interval '1 year'`,
  // Backup of needs and places (SPEC AC5): a backup no device has used for 13 months is deleted with its consent
  // (the items go by cascade; every device keeps its own copy). Deletion markers go after 90 days.
  idleBackups: sql`delete from sync_consents where last_sync_at < now() - interval '13 months'`,
  oldBackupDeletionMarkers: sql`delete from synced_items where body is null and updated_at < now() - interval '90 days'`,
} as const;

export type RetentionCounts = Record<keyof typeof RETENTION_RULES, number>;

export async function runRetention(db: Db, opts?: { deleteBlobs?: BlobDeleter }): Promise<RetentionCounts> {
  const stalePhotoRows = await db
    .select({ id: photos.id, privateKey: photos.privateKey, publicUrl: photos.publicUrl })
    .from(photos)
    .where(
      or(
        and(eq(photos.status, 'pending'), sql`${photos.createdAt} < now() - interval '14 days'`),
        eq(photos.status, 'rejected'),
        sql`exists (select 1 from reports r where r.id = ${photos.reportId} and r.tier = 'temporary' and coalesce(r.closed_at, r.expires_at) < now() - interval '30 days')`,
      ),
    );

  const stalePhotoIds = stalePhotoRows.map((p) => p.id);
  const blobRefs = [
    ...new Set(stalePhotoRows.flatMap((p) => [p.privateKey, p.publicUrl]).filter((ref): ref is string => Boolean(ref))),
  ];
  if (blobRefs.length > 0) {
    const deleteBlobs = opts?.deleteBlobs ?? deletePhotoBlobs;
    await deleteBlobs(blobRefs);
  }

  const names = Object.keys(RETENTION_RULES) as (keyof typeof RETENTION_RULES)[];
  const statements = names.map((n) => {
    const rule = RETENTION_RULES[n];
    const stmt = typeof rule === 'function' ? rule(stalePhotoIds) : rule;
    return db.execute(sql`with gone as (${stmt} returning 1) select count(*)::int as n from gone`);
  });
  const results = await db.batch(statements as unknown as [ReturnType<Db['execute']>, ...ReturnType<Db['execute']>[]]);
  const counts = Object.fromEntries(
    names.map((n, i) => [n, Number((results[i] as unknown as { rows: { n: number }[] }).rows[0]?.n ?? 0)]),
  ) as RetentionCounts;
  await db.batch([auditInsert(db, { actorId: null, role: 'system', action: 'retention.daily', details: counts })]);
  return counts;
}
