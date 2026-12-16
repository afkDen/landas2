import { eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, test } from 'vitest';
import { authChallenges, rateLimits, recoveryCodes, reportVotes, reports, sessions, users } from '../db/schema.js';
import { newHandle } from './crypto.js';
import { runRetention } from './retention.js';
import { appDb, hasDb } from './test/env.js';

describe.skipIf(!hasDb)('daily retention job (THREAT_MODEL §5.2)', () => {
  const db = hasDb ? appDb() : (undefined as never);
  const ids: string[] = [];
  afterAll(async () => {
    for (const id of ids) await db.delete(users).where(eq(users.id, id));
  });

  test('deletes and trims what the retention table says, and logs a count summary', async () => {
    const [u] = await db.insert(users).values({ handle: newHandle() }).returning();
    ids.push(u!.id);
    const past = new Date(Date.now() - 40 * 86400_000);
    await db.insert(sessions).values({ idHash: `expired-${u!.id}`, userId: u!.id, expiresAt: past, createdAt: past, lastSeenAt: past });
    await db.insert(sessions).values({ idHash: `live-${u!.id}`, userId: u!.id, expiresAt: new Date(Date.now() + 86400_000) });
    await db.insert(recoveryCodes).values({ userId: u!.id, codeHash: `used-${u!.id}`, usedAt: past });
    await db.insert(authChallenges).values({ purpose: 'login', challenge: 'c', expiresAt: past });
    await db.insert(rateLimits).values({ key: `test:${u!.id}`, windowStart: past, count: 3 });
    const [old] = await db
      .insert(reports)
      .values({ reporterId: u!.id, category: 'blocked_sidewalk', tier: 'temporary', geom: { x: 121, y: 14.6 }, closedAt: past, createdAt: past })
      .returning();
    const [closedPermanent] = await db
      .insert(reports)
      .values({ reporterId: u!.id, category: 'no_curb_ramp', tier: 'permanent', geom: { x: 121, y: 14.6 }, closedAt: past, createdAt: new Date(past.getTime() + 3723_000) })
      .returning();
    const [voter] = await db.insert(users).values({ handle: newHandle() }).returning();
    ids.push(voter!.id);
    await db.insert(reportVotes).values({ reportId: closedPermanent!.id, userId: voter!.id, kind: 'confirm' });

    const counts = await runRetention(db);

    expect(await db.select().from(sessions).where(eq(sessions.idHash, `expired-${u!.id}`))).toHaveLength(0);
    expect(await db.select().from(sessions).where(eq(sessions.idHash, `live-${u!.id}`))).toHaveLength(1);
    expect(await db.select().from(recoveryCodes).where(eq(recoveryCodes.userId, u!.id))).toHaveLength(0);
    expect(await db.select().from(rateLimits).where(eq(rateLimits.key, `test:${u!.id}`))).toHaveLength(0);
    expect(await db.select().from(reports).where(eq(reports.id, old!.id))).toHaveLength(0);
    const [vote] = await db.select().from(reportVotes).where(eq(reportVotes.reportId, closedPermanent!.id));
    expect(vote?.userId).toBeNull();
    const [perm] = await db.select().from(reports).where(eq(reports.id, closedPermanent!.id));
    expect(perm?.createdAt.getUTCHours()).toBe(0);
    expect(counts.expiredSessions).toBeGreaterThanOrEqual(1);
    expect(counts.closedTemporaryReports).toBeGreaterThanOrEqual(1);

    const logged = await db.execute(sql`select details from audit_log_page(null, 20) where action = 'retention.daily' limit 1`);
    expect(logged.rows.length).toBe(1);
    await db.delete(reports).where(eq(reports.id, closedPermanent!.id));
  });
});
