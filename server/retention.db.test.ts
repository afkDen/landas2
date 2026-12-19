import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, describe, expect, test } from 'vitest';
import {
  audits,
  auditTasks,
  authChallenges,
  hatidSessions,
  mapathons,
  photos,
  rateLimits,
  recoveryCodes,
  reportVotes,
  reports,
  segmentChecks,
  sessions,
  users,
  weatherOverrides,
} from '../db/schema.js';
import { newHandle, randomToken } from './crypto.js';
import { runRetention } from './retention.js';
import { appDb, hasDb } from './test/env.js';

describe.skipIf(!hasDb)('daily retention job (THREAT_MODEL §5.2)', () => {
  const db = hasDb ? appDb() : (undefined as never);
  const cleanup: (() => Promise<unknown>)[] = [];
  afterAll(async () => {
    for (const fn of cleanup.reverse()) await fn().catch(() => undefined);
  });

  test('app_rw holds DELETE and UPDATE privileges on all retention tables', async () => {
    const tables = ['photos', 'report_votes', 'audits', 'audit_tasks', 'mapathons', 'reports'] as const;
    for (const table of tables) {
      const res = await db.execute<{ canDelete: boolean; canUpdate: boolean }>(
        sql`select
          has_table_privilege(current_user, ${table}, 'DELETE') as "canDelete",
          has_table_privilege(current_user, ${table}, 'UPDATE') as "canUpdate"`,
      );
      expect(res.rows[0], table).toEqual({ canDelete: true, canUpdate: true });
    }
  });

  test('aborts cleanly on Blob failure, recovers on retry, enforces all retention boundaries, and logs counts', async () => {
    const runId = randomUUID();
    const now = new Date();
    const daysAgoUtc = (days: number, hour = 14) =>
      new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days, hour, 25, 30));

    const past400d = daysAgoUtc(400);
    const past100d = daysAgoUtc(100);
    const past95d = daysAgoUtc(95);
    const past40d = daysAgoUtc(40);
    const past20d = daysAgoUtc(20);
    const past5d = daysAgoUtc(5);
    const future = new Date(Date.now() + 86400_000);
    const areaWkt = 'SRID=4326;MULTIPOLYGON(((120.9 14.5,121 14.5,121 14.6,120.9 14.5)))';

    const [reporter] = await db.insert(users).values({ handle: newHandle() }).returning();
    const [voter] = await db.insert(users).values({ handle: newHandle() }).returning();
    const [organiser] = await db.insert(users).values({ handle: newHandle() }).returning();
    cleanup.push(
      () => db.delete(users).where(eq(users.id, reporter!.id)),
      () => db.delete(users).where(eq(users.id, voter!.id)),
      () => db.delete(users).where(eq(users.id, organiser!.id)),
    );

    const expiredSessId = `expired-${runId}`;
    const liveSessId = `live-${runId}`;
    await db.insert(sessions).values([
      { idHash: expiredSessId, userId: reporter!.id, expiresAt: past40d, createdAt: past40d, lastSeenAt: past40d },
      { idHash: liveSessId, userId: reporter!.id, expiresAt: future },
    ]);

    const [usedCode] = await db
      .insert(recoveryCodes)
      .values({ userId: reporter!.id, codeHash: `used-${runId}`, usedAt: past40d })
      .returning();
    const [unusedCode] = await db
      .insert(recoveryCodes)
      .values({ userId: reporter!.id, codeHash: `unused-${runId}`, usedAt: null })
      .returning();

    const [expiredChallenge] = await db
      .insert(authChallenges)
      .values({ purpose: 'login', challenge: `chal-${runId}`, expiresAt: past40d })
      .returning();
    cleanup.push(() => db.delete(authChallenges).where(eq(authChallenges.id, expiredChallenge!.id)));

    const rateKey = `test:${runId}`;
    await db.insert(rateLimits).values({ key: rateKey, windowStart: past40d, count: 3 });
    cleanup.push(() => db.delete(rateLimits).where(eq(rateLimits.key, rateKey)));

    const expiredHatidId = randomToken(16).slice(0, 22);
    await db.insert(hatidSessions).values({
      id: expiredHatidId,
      ownerId: reporter!.id,
      writeTokenHash: 'hash',
      createdAt: past40d,
      expiresAt: new Date(past40d.getTime() + 3600_000),
    });

    const [oldOverride] = await db
      .insert(weatherOverrides)
      .values({ mode: 'rain', source: `test-${runId}`, geom: areaWkt, until: past40d })
      .returning();
    cleanup.push(() => db.delete(weatherOverrides).where(eq(weatherOverrides.id, oldOverride!.id)));

    const [segOld, segMid, segFresh] = await db
      .insert(segmentChecks)
      .values([
        { segmentKey: `seg-${runId}`, dedupHash: `dedup-old-${runId}`, question: 'q', answer: 'yes', createdAt: past95d },
        { segmentKey: `seg-${runId}`, dedupHash: `dedup-mid-${runId}`, question: 'q', answer: 'yes', createdAt: past40d },
        { segmentKey: `seg-${runId}`, dedupHash: `dedup-fresh-${runId}`, question: 'q', answer: 'yes', createdAt: past5d },
      ])
      .returning();
    cleanup.push(() =>
      db.delete(segmentChecks).where(inArray(segmentChecks.id, [segOld!.id, segMid!.id, segFresh!.id])),
    );

    const [tempOld, tempExpired, tempActive, permOld, permRecent] = await db
      .insert(reports)
      .values([
        {
          reporterId: reporter!.id,
          category: 'blocked_sidewalk',
          tier: 'temporary',
          geom: { x: 121, y: 14.6 },
          closedAt: past40d,
          createdAt: past40d,
        },
        {
          reporterId: reporter!.id,
          category: 'construction',
          tier: 'temporary',
          geom: { x: 121, y: 14.6 },
          closedAt: null,
          expiresAt: past40d,
          createdAt: past40d,
        },
        {
          reporterId: reporter!.id,
          category: 'flooding',
          tier: 'temporary',
          geom: { x: 121, y: 14.6 },
          expiresAt: future,
          createdAt: past40d,
        },
        {
          reporterId: reporter!.id,
          category: 'no_curb_ramp',
          tier: 'permanent',
          geom: { x: 121, y: 14.6 },
          closedAt: past40d,
          createdAt: past40d,
        },
        {
          reporterId: reporter!.id,
          category: 'broken_surface',
          tier: 'permanent',
          geom: { x: 121, y: 14.6 },
          closedAt: past5d,
          createdAt: past5d,
        },
      ])
      .returning();
    cleanup.push(() =>
      db
        .delete(reports)
        .where(inArray(reports.id, [tempOld!.id, tempExpired!.id, tempActive!.id, permOld!.id, permRecent!.id])),
    );

    // A report holds at most one photo that is not rejected (photos_one_per_report), so the pending photos sit on
    // their own live reports.
    const [pendingHostA, pendingHostB] = await db
      .insert(reports)
      .values([0, 1].map(() => ({ reporterId: reporter!.id, category: 'flooding', tier: 'temporary', geom: { x: 121, y: 14.6 }, expiresAt: future })))
      .returning();
    cleanup.push(() => db.delete(reports).where(inArray(reports.id, [pendingHostA!.id, pendingHostB!.id])));

    const staleTempOldPriv = `private/${runId}-temp-old.webp`;
    const staleTempOldPub = `https://public.blob.test/${runId}-temp-old.webp`;
    const stalePendingOldPriv = `private/${runId}-pending-old.webp`;
    const freshPendingPriv = `private/${runId}-pending-fresh.webp`;
    const staleRejectedPriv = `private/${runId}-rejected.webp`;
    const keptTempActivePub = `https://public.blob.test/${runId}-temp-active.webp`;
    const keptPermApprovedPub = `https://public.blob.test/${runId}-perm-approved.webp`;

    const [tempOldPhoto, pendingOldPhoto, pendingFreshPhoto, rejectedPhoto, tempActivePhoto, permApprovedPhoto] = await db
      .insert(photos)
      .values([
        {
          reportId: tempOld!.id,
          status: 'approved',
          privateKey: staleTempOldPriv,
          publicUrl: staleTempOldPub,
          createdAt: past40d,
        },
        { reportId: pendingHostA!.id, status: 'pending', privateKey: stalePendingOldPriv, createdAt: past20d },
        { reportId: pendingHostB!.id, status: 'pending', privateKey: freshPendingPriv, createdAt: past5d },
        { reportId: tempActive!.id, status: 'rejected', privateKey: staleRejectedPriv, createdAt: now },
        { reportId: tempActive!.id, status: 'approved', publicUrl: keptTempActivePub, createdAt: past20d },
        { reportId: permOld!.id, status: 'approved', publicUrl: keptPermApprovedPub, createdAt: past40d },
      ])
      .returning();

    await db.insert(reportVotes).values([
      { reportId: permOld!.id, userId: voter!.id, kind: 'confirm' },
      { reportId: permRecent!.id, userId: voter!.id, kind: 'confirm' },
      { reportId: tempActive!.id, userId: voter!.id, kind: 'still_there' },
    ]);

    const [oldMapathon, recentMapathon] = await db
      .insert(mapathons)
      .values([
        { name: `Old mapathon ${runId}`, area: areaWkt, organiserId: organiser!.id, endsAt: past400d },
        { name: `Recent mapathon ${runId}`, area: areaWkt, organiserId: organiser!.id, endsAt: past100d },
      ])
      .returning();
    cleanup.push(() => db.delete(mapathons).where(inArray(mapathons.id, [oldMapathon!.id, recentMapathon!.id])));

    const [oldTask, recentTask] = await db
      .insert(auditTasks)
      .values([
        { mapathonId: oldMapathon!.id, segmentKey: `task-old-${runId}` },
        { mapathonId: recentMapathon!.id, segmentKey: `task-recent-${runId}` },
      ])
      .returning();

    const oldAnswers = { curb: 'lowered', width: 'wide' };
    const recentAnswers = { curb: 'raised' };
    const [oldAudit, recentAudit] = await db
      .insert(audits)
      .values([
        { taskId: oldTask!.id, auditorId: voter!.id, answers: oldAnswers },
        { taskId: recentTask!.id, auditorId: voter!.id, answers: recentAnswers },
      ])
      .returning();

    // 1) Failure gate: failing Blob deletion must abort before any Postgres writes.
    await expect(
      runRetention(db, {
        deleteBlobs: async () => {
          throw new Error('simulated blob outage');
        },
      }),
    ).rejects.toThrow('simulated blob outage');

    expect(
      await db.select().from(photos).where(inArray(photos.id, [tempOldPhoto!.id, pendingOldPhoto!.id, rejectedPhoto!.id])),
    ).toHaveLength(3);
    expect(await db.select().from(reports).where(eq(reports.id, tempOld!.id))).toHaveLength(1);
    expect(await db.select().from(sessions).where(eq(sessions.idHash, expiredSessId))).toHaveLength(1);
    expect(await db.select().from(reportVotes).where(eq(reportVotes.reportId, permOld!.id))).toHaveLength(1);
    const [unmodifiedAudit] = await db.select().from(audits).where(eq(audits.id, oldAudit!.id));
    expect(unmodifiedAudit?.auditorId).toBe(voter!.id);

    // 2) Retry with recording Blob deleter: succeeds and deletes/updates every boundary cleanly.
    const removedRefs: string[] = [];
    const counts = await runRetention(db, {
      deleteBlobs: async (refs) => {
        removedRefs.push(...refs);
      },
    });

    // Blob references passed to deleteBlobs include only stale/rejected/expired-temp photos.
    expect(removedRefs).toEqual(
      expect.arrayContaining([staleTempOldPriv, staleTempOldPub, stalePendingOldPriv, staleRejectedPriv]),
    );
    expect(removedRefs).not.toContain(freshPendingPriv);
    expect(removedRefs).not.toContain(keptTempActivePub);
    expect(removedRefs).not.toContain(keptPermApprovedPub);

    // Sessions, recovery codes, challenges, rate limits, Hatid, weather overrides, segment checks.
    expect(await db.select().from(sessions).where(eq(sessions.idHash, expiredSessId))).toHaveLength(0);
    expect(await db.select().from(sessions).where(eq(sessions.idHash, liveSessId))).toHaveLength(1);
    expect(await db.select().from(recoveryCodes).where(eq(recoveryCodes.id, usedCode!.id))).toHaveLength(0);
    expect(await db.select().from(recoveryCodes).where(eq(recoveryCodes.id, unusedCode!.id))).toHaveLength(1);
    expect(await db.select().from(authChallenges).where(eq(authChallenges.id, expiredChallenge!.id))).toHaveLength(0);
    expect(await db.select().from(rateLimits).where(eq(rateLimits.key, rateKey))).toHaveLength(0);
    expect(await db.select().from(hatidSessions).where(eq(hatidSessions.id, expiredHatidId))).toHaveLength(0);
    expect(await db.select().from(weatherOverrides).where(eq(weatherOverrides.id, oldOverride!.id))).toHaveLength(0);

    expect(await db.select().from(segmentChecks).where(eq(segmentChecks.id, segOld!.id))).toHaveLength(0);
    const [midCheck] = await db.select().from(segmentChecks).where(eq(segmentChecks.id, segMid!.id));
    expect(midCheck?.dedupHash).toBeNull();
    const [freshCheck] = await db.select().from(segmentChecks).where(eq(segmentChecks.id, segFresh!.id));
    expect(freshCheck?.dedupHash).toBe(`dedup-fresh-${runId}`);

    // Photos and temporary vs permanent reports.
    expect(
      await db.select().from(photos).where(inArray(photos.id, [tempOldPhoto!.id, pendingOldPhoto!.id, rejectedPhoto!.id])),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(photos)
        .where(inArray(photos.id, [pendingFreshPhoto!.id, tempActivePhoto!.id, permApprovedPhoto!.id])),
    ).toHaveLength(3);

    expect(await db.select().from(reports).where(inArray(reports.id, [tempOld!.id, tempExpired!.id]))).toHaveLength(0);
    const [keptTempActive] = await db.select().from(reports).where(eq(reports.id, tempActive!.id));
    expect(keptTempActive?.createdAt.getTime()).toBe(past40d.getTime());
    expect(keptTempActive?.createdAt.getUTCHours()).toBe(14);

    const [keptPermOld] = await db.select().from(reports).where(eq(reports.id, permOld!.id));
    expect(keptPermOld?.createdAt.getUTCHours()).toBe(0);
    expect(keptPermOld?.createdAt.getUTCMinutes()).toBe(0);
    expect(keptPermOld?.createdAt.getUTCSeconds()).toBe(0);
    const [keptPermRecent] = await db.select().from(reports).where(eq(reports.id, permRecent!.id));
    expect(keptPermRecent?.createdAt.getTime()).toBe(past5d.getTime());

    // Report votes deleted 30 days after close; recent/open report votes kept.
    expect(await db.select().from(reportVotes).where(eq(reportVotes.reportId, permOld!.id))).toHaveLength(0);
    expect(await db.select().from(reportVotes).where(eq(reportVotes.reportId, permRecent!.id))).toHaveLength(1);
    expect(await db.select().from(reportVotes).where(eq(reportVotes.reportId, tempActive!.id))).toHaveLength(1);

    // Mapathon audits > 1 year unlinked while keeping answers; < 1 year kept intact.
    const [unlinkedAudit] = await db.select().from(audits).where(eq(audits.id, oldAudit!.id));
    expect(unlinkedAudit?.auditorId).toBeNull();
    expect(unlinkedAudit?.answers).toEqual(oldAnswers);
    const [keptAudit] = await db.select().from(audits).where(eq(audits.id, recentAudit!.id));
    expect(keptAudit?.auditorId).toBe(voter!.id);
    expect(keptAudit?.answers).toEqual(recentAnswers);

    // Counts and audit_log entry.
    expect(counts.expiredSessions).toBeGreaterThanOrEqual(1);
    expect(counts.usedRecoveryCodes).toBeGreaterThanOrEqual(1);
    expect(counts.expiredChallenges).toBeGreaterThanOrEqual(1);
    expect(counts.oldRateLimits).toBeGreaterThanOrEqual(1);
    // Hatid's own sweep (every Hatid request, other test files running at once) may delete the expired share
    // first; the row check above proves it is gone either way.
    expect(counts.expiredHatid).toBeGreaterThanOrEqual(0);
    expect(counts.oldWeatherOverrides).toBeGreaterThanOrEqual(1);
    expect(counts.stalePhotos).toBeGreaterThanOrEqual(3);
    expect(counts.closedTemporaryReports).toBeGreaterThanOrEqual(2);
    expect(counts.closedReportVotes).toBeGreaterThanOrEqual(1);
    expect(counts.permanentReportTimes).toBeGreaterThanOrEqual(1);
    expect(counts.oldSegmentChecks).toBeGreaterThanOrEqual(1);
    expect(counts.segmentCheckDedup).toBeGreaterThanOrEqual(1);
    expect(counts.oldMapathonAudits).toBeGreaterThanOrEqual(1);

    const logged = await db.execute<{ details: Record<string, number> }>(
      sql`select details from audit_log_page(null, 5) where action = 'retention.daily' limit 1`,
    );
    expect(logged.rows.length).toBe(1);
    expect(logged.rows[0]?.details).toEqual(counts);
  });
});
