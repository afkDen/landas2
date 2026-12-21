import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';
import {
  audits,
  auditTasks,
  hatidSessions,
  mapathons,
  passkeys,
  photos,
  recoveryCodes,
  reportVotes,
  reports,
  sessions,
  users,
} from '../../db/schema.js';
import { createSession } from '../auth/sessions.js';
import { hashRecoveryCode, newHandle, newRecoveryCode, randomToken } from '../crypto.js';
import { HttpError } from '../http/problem.js';
import { dispatch } from '../http/router.js';
import { routes } from '../routes.js';
import { apiRequest, appDb, hasDb } from '../test/env.js';
import { deleteAccount, exportAccount } from './data.js';

const { blobDelMock } = vi.hoisted(() => ({
  blobDelMock: vi.fn(async () => undefined),
}));
vi.mock('@vercel/blob', () => ({ del: blobDelMock }));

describe.skipIf(!hasDb)('self-service export and deletion (AC25)', () => {
  const db = hasDb ? appDb() : (undefined as never);
  const cleanup: (() => Promise<unknown>)[] = [];
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    blobDelMock.mockReset();
    blobDelMock.mockResolvedValue(undefined);
  });
  afterAll(async () => {
    for (const fn of cleanup.reverse()) await fn().catch(() => undefined);
  });

  /** A walker with one of everything the server can hold about them. */
  async function seedWalker() {
    const [u] = await db.insert(users).values({ handle: newHandle() }).returning();
    const [other] = await db.insert(users).values({ handle: newHandle() }).returning();
    cleanup.push(() => db.delete(users).where(eq(users.id, other!.id)), () => db.delete(users).where(eq(users.id, u!.id)));
    await db.insert(passkeys).values({ userId: u!.id, credentialId: randomToken(), publicKey: new Uint8Array([1, 2, 3]) });
    await db.insert(recoveryCodes).values([newRecoveryCode(), newRecoveryCode()].map((c) => ({ userId: u!.id, codeHash: hashRecoveryCode(c) })));
    const [open] = await db
      .insert(reports)
      .values({ reporterId: u!.id, category: 'blocked_sidewalk', tier: 'temporary', geom: { x: 120.98, y: 14.58 }, note: 'Cart on the sidewalk' })
      .returning();
    // Deletion keeps reports anonymised, so remove this one too or every run leaves a pending photo row behind.
    cleanup.push(() => db.delete(reports).where(eq(reports.id, open!.id)));
    const [verified] = await db
      .insert(reports)
      .values({ reporterId: u!.id, category: 'no_curb_ramp', tier: 'permanent', geom: { x: 120.99, y: 14.57 }, note: 'No ramp', verifiedAt: new Date() })
      .returning();
    cleanup.push(() => db.delete(reports).where(eq(reports.id, verified!.id)));
    const [othersReport] = await db
      .insert(reports)
      .values({ reporterId: other!.id, category: 'broken_surface', tier: 'temporary', geom: { x: 121, y: 14.6 } })
      .returning();
    cleanup.push(() => db.delete(reports).where(eq(reports.id, othersReport!.id)));
    await db.insert(reportVotes).values({ reportId: othersReport!.id, userId: u!.id, kind: 'confirm', distanceM: 20 });
    await db.insert(photos).values({ reportId: open!.id, privateKey: 'private/abc.webp', status: 'pending' });
    const [mp] = await db
      .insert(mapathons)
      .values({ name: 'Test mapathon', area: 'SRID=4326;MULTIPOLYGON(((120.9 14.5,121 14.5,121 14.6,120.9 14.5)))' })
      .returning();
    cleanup.push(() => db.delete(mapathons).where(eq(mapathons.id, mp!.id)));
    const [task] = await db.insert(auditTasks).values({ mapathonId: mp!.id, segmentKey: 'w123:0' }).returning();
    await db.insert(audits).values({ taskId: task!.id, auditorId: u!.id, answers: { curb: 'lowered' } });
    await db.insert(hatidSessions).values({
      id: randomToken(16).slice(0, 22),
      ownerId: u!.id,
      writeTokenHash: 'x',
      ciphertext: 'ciphertext-never-exported',
      expiresAt: new Date(Date.now() + 3600_000),
    });
    return { user: u!, open: open!, verified: verified!, othersReport: othersReport! };
  }

  test('export returns every kind of data the server holds, and no key material', async () => {
    const { user } = await seedWalker();
    await createSession(db, user.id);
    const data = (await exportAccount(db, user.id))!;
    expect(data.account.handle).toBe(user.handle);
    expect(data.passkeys).toHaveLength(1);
    expect(data.sessions).toHaveLength(1);
    expect(data.recoveryCodes).toEqual({ unused: 2, used: 0 });
    expect(data.reports).toHaveLength(2);
    expect(data.reports[0]).toHaveProperty('lat');
    expect(data.votes).toHaveLength(1);
    expect(data.photos).toHaveLength(1);
    expect(data.mapathonAudits).toHaveLength(1);
    expect(data.activeHatidShares).toHaveLength(1);
    const text = JSON.stringify(data);
    for (const secret of ['public_key', 'publicKey', 'code_hash', 'codeHash', 'id_hash', 'idHash', 'ciphertext', 'writeTokenHash']) {
      expect(text).not.toContain(secret);
    }
  });

  test('the export endpoint works after a passkey confirmation and is limited to 3 a day', async () => {
    const { user } = await seedWalker();
    const cookie = (await createSession(db, user.id, { fresh: true })).cookie.split(';')[0]!;
    const res = await dispatch(apiRequest('GET', '/api/me/export', { cookie }), routes, { db });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('attachment');
    expect((await res.json()).account.handle).toBe(user.handle);
    await dispatch(apiRequest('GET', '/api/me/export', { cookie }), routes, { db });
    await dispatch(apiRequest('GET', '/api/me/export', { cookie }), routes, { db });
    expect((await dispatch(apiRequest('GET', '/api/me/export', { cookie }), routes, { db })).status).toBe(429);
  });

  test('deletion removes the account and anonymises what must stay', async () => {
    const { user, open, verified, othersReport } = await seedWalker();
    const removedBlobs: string[] = [];
    const summary = await deleteAccount(db, user.id, async (refs) => {
      removedBlobs.push(...refs);
    });

    expect(await db.select().from(users).where(eq(users.id, user.id))).toHaveLength(0);
    expect(await db.select().from(passkeys).where(eq(passkeys.userId, user.id))).toHaveLength(0);
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(0);
    expect(await db.select().from(recoveryCodes).where(eq(recoveryCodes.userId, user.id))).toHaveLength(0);
    expect(await db.select().from(hatidSessions).where(eq(hatidSessions.ownerId, user.id))).toHaveLength(0);
    expect(await db.select().from(reportVotes).where(eq(reportVotes.reportId, othersReport.id))).toHaveLength(0);
    expect(await db.select().from(reports).where(eq(reports.id, open.id))).toHaveLength(0);
    expect(await db.select().from(photos).where(eq(photos.reportId, open.id))).toHaveLength(0);
    expect(removedBlobs).toEqual(['private/abc.webp']);

    const [kept] = await db.select().from(reports).where(eq(reports.id, verified.id));
    expect(kept?.reporterId).toBeNull();
    expect(kept?.note).toBeNull();
    const auditorLinks = await db.execute(sql`select count(*)::int as n from audits where auditor_id = ${user.id}`);
    expect(auditorLinks.rows[0]?.n).toBe(0);

    expect(summary.deleted.account).toBe(1);
    expect(summary.deleted.unverifiedReports).toBe(1);
    expect(summary.kept.some((k) => k.what.includes('verified barrier'))).toBe(true);
    expect(summary.kept.every((k) => k.why.length > 0)).toBe(true);
  });

  test('DELETE /api/me fails closed when a photo exists and BLOB_PRIVATE_READ_WRITE_TOKEN is missing', async () => {
    vi.stubEnv('BLOB_PRIVATE_READ_WRITE_TOKEN', '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { user, open } = await seedWalker();
    const cookie = (await createSession(db, user.id, { fresh: true })).cookie.split(';')[0]!;

    const res = await dispatch(apiRequest('DELETE', '/api/me', { cookie }), routes, { db });

    expect(res.status).toBe(500);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(blobDelMock).not.toHaveBeenCalled();
    expect(await db.select().from(users).where(eq(users.id, user.id))).toHaveLength(1);
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(1);
    expect(await db.select().from(photos).where(eq(photos.reportId, open.id))).toHaveLength(1);
  });

  test('deleteAccount leaves all database records intact when deleteBlobs throws', async () => {
    const { user, open, verified, othersReport } = await seedWalker();
    await createSession(db, user.id, { fresh: true });

    await expect(
      deleteAccount(db, user.id, async () => {
        throw new Error('blob delete failed');
      }),
    ).rejects.toThrow('blob delete failed');

    expect(await db.select().from(users).where(eq(users.id, user.id))).toHaveLength(1);
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(1);
    expect(await db.select().from(reports).where(eq(reports.id, open.id))).toHaveLength(1);
    expect(await db.select().from(photos).where(eq(photos.reportId, open.id))).toHaveLength(1);
    expect(await db.select().from(reportVotes).where(eq(reportVotes.reportId, othersReport.id))).toHaveLength(1);
    const [kept] = await db.select().from(reports).where(eq(reports.id, verified.id));
    expect(kept?.reporterId).toBe(user.id);
  });

  test('deleteAccount throws 404 before calling deleteBlobs for nonexistent or already-deleted user', async () => {
    const deleteBlobs = vi.fn(async () => undefined);

    await expect(deleteAccount(db, randomUUID(), deleteBlobs)).rejects.toMatchObject({
      status: 404,
      code: 'not_found',
    });

    const [softDeleted] = await db.insert(users).values({ handle: newHandle(), deletedAt: new Date() }).returning();
    cleanup.push(() => db.delete(users).where(eq(users.id, softDeleted!.id)));
    const [rep] = await db
      .insert(reports)
      .values({ reporterId: softDeleted!.id, category: 'blocked_sidewalk', tier: 'temporary', geom: { x: 120.98, y: 14.58 } })
      .returning();
    cleanup.push(() => db.delete(reports).where(eq(reports.id, rep!.id)));
    await db.insert(photos).values({ reportId: rep!.id, privateKey: 'private/soft-deleted.webp', status: 'pending' });

    const err = await deleteAccount(db, softDeleted!.id, deleteBlobs).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect(err).toMatchObject({ status: 404, code: 'not_found' });
    expect(deleteBlobs).not.toHaveBeenCalled();
  });

  test('a photo that a merge moved to another report still goes with the person who sent it', async () => {
    const { user: u, othersReport } = await seedWalker();
    const publicUrl = 'https://blob.example/moved.webp';
    await db.insert(photos).values({ reportId: othersReport.id, uploaderId: u.id, publicUrl, status: 'approved' });
    expect((await exportAccount(db, u.id))!.photos.map((p) => p.publicUrl)).toContain(publicUrl);
    const deleted: string[] = [];
    await deleteAccount(db, u.id, async (refs) => void deleted.push(...refs));
    expect(deleted).toContain(publicUrl);
    expect(await db.select().from(photos).where(eq(photos.reportId, othersReport.id))).toHaveLength(0);
    expect(await db.select().from(reports).where(eq(reports.id, othersReport.id))).toHaveLength(1);
  });

  test('DELETE /api/me works with zero photos and without Blob tokens', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
    vi.stubEnv('BLOB_PRIVATE_READ_WRITE_TOKEN', '');
    const [user] = await db.insert(users).values({ handle: newHandle() }).returning();
    cleanup.push(() => db.delete(users).where(eq(users.id, user!.id)));
    const cookie = (await createSession(db, user!.id, { fresh: true })).cookie.split(';')[0]!;

    const res = await dispatch(apiRequest('DELETE', '/api/me', { cookie }), routes, { db });

    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(blobDelMock).not.toHaveBeenCalled();
    expect(await db.select().from(users).where(eq(users.id, user!.id))).toHaveLength(0);
    expect((await dispatch(apiRequest('GET', '/api/me', { cookie }), routes, { db })).status).toBe(401);
  });

  test('DELETE /api/me deletes mixed private and public photos via Blob tokens, clears cookie and removes account', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'pub-test-token');
    vi.stubEnv('BLOB_PRIVATE_READ_WRITE_TOKEN', 'priv-test-token');
    const { user, open, verified } = await seedWalker();
    const publicUrl = 'https://store.public.blob.vercel-storage.com/approved-123.webp';
    await db.insert(photos).values({ reportId: verified.id, publicUrl, status: 'approved' });
    const cookie = (await createSession(db, user.id, { fresh: true })).cookie.split(';')[0]!;

    const res = await dispatch(apiRequest('DELETE', '/api/me', { cookie }), routes, { db });

    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(blobDelMock).toHaveBeenCalledTimes(2);
    expect(blobDelMock).toHaveBeenCalledWith([publicUrl], { token: 'pub-test-token' });
    expect(blobDelMock).toHaveBeenCalledWith(['private/abc.webp'], { token: 'priv-test-token' });
    expect(await db.select().from(users).where(eq(users.id, user.id))).toHaveLength(0);
    expect(await db.select().from(photos).where(eq(photos.reportId, open.id))).toHaveLength(0);
    expect(await db.select().from(photos).where(eq(photos.reportId, verified.id))).toHaveLength(0);
    expect((await dispatch(apiRequest('GET', '/api/me', { cookie }), routes, { db })).status).toBe(401);
  });
});
