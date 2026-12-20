import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GET, POST } from '../api/[...path].js';
import { auditLog, photos } from '../db/schema.js';
import config from '../vercel.json';
import { getDb, type Db } from './db.js';
import { RETENTION_RULES, runRetention } from './retention.js';

const { blobDelMock } = vi.hoisted(() => ({
  blobDelMock: vi.fn(async () => undefined),
}));
vi.mock('@vercel/blob', () => ({ del: blobDelMock }));

// Exercise the deployed entry point and real policies without constructing a Neon client.
vi.mock('./db.js', () => ({ getDb: vi.fn() }));

type StalePhotoStub = { id: string; privateKey: string | null; publicUrl: string | null };

const path = '/api/cron/retention';
const url = new URL(path, 'https://example.test');
const token = randomUUID();
const authorized = { authorization: `Bearer ${token}` };
const rules = Object.keys(RETENTION_RULES);
const counts = Object.fromEntries(rules.map((name, i) => [name, i + 1]));

function fakeDatabase(stalePhotos: StalePhotoStub[] = []) {
  const where = vi.fn(async () => stalePhotos);
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  const execute = vi.fn((query: unknown) => query);
  const values = vi.fn((row: unknown) => row);
  const insert = vi.fn(() => ({ values }));
  const batch = vi.fn(async (queries: unknown[]) => queries.map((_, i) => ({ rows: [{ n: String(i + 1) }] })));
  const db = { select, execute, insert, batch } as unknown as Db;
  vi.mocked(getDb).mockReturnValue(db);
  return { db, select, from, where, execute, insert, batch };
}

beforeEach(() => {
  vi.stubEnv('AUTH_SECRET', randomUUID());
  vi.stubEnv('CRON_SECRET', token);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.mocked(getDb).mockReset();
  blobDelMock.mockReset();
  blobDelMock.mockResolvedValue(undefined);
});

test('one daily retention invocation at 02:00 Manila bypasses the SPA fallback', () => {
  expect(config.crons.filter((job) => job.path === path)).toEqual([{ path, schedule: '0 18 * * *' }]);
  for (const rewrite of config.rewrites) {
    if (rewrite.destination === '/index.html') expect(path).not.toMatch(new RegExp(`^${rewrite.source}$`));
  }
});

test('retention rules include all expected rules with stalePhotos ordered before closedTemporaryReports', () => {
  expect(rules).toEqual([
    'expiredSessions',
    'usedRecoveryCodes',
    'expiredChallenges',
    'oldRateLimits',
    'expiredHatid',
    'endedHatidNotes',
    'oldWeatherOverrides',
    'stalePhotos',
    'closedTemporaryReports',
    'closedReportVotes',
    'permanentReportTimes',
    'oldSegmentChecks',
    'segmentCheckDedup',
    'oldMapathonAudits',
    'idleBackups',
    'oldBackupDeletionMarkers',
  ]);
  expect(rules.indexOf('stalePhotos')).toBeLessThan(rules.indexOf('closedTemporaryReports'));
});

test.each([
  ['missing header', ''],
  ['incorrect token', `Bearer ${randomUUID()}`],
  ['wrong scheme', `Basic ${token}`],
  ['extra suffix', `Bearer ${token}x`],
])('rejects %s before preparing cleanup', async (_, authorization) => {
  const db = fakeDatabase();
  const response = await GET(new Request(url, { headers: authorization ? { authorization } : {} }));
  expect(response.status).toBe(401);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(db.select).not.toHaveBeenCalled();
  expect(db.execute).not.toHaveBeenCalled();
  expect(db.batch).not.toHaveBeenCalled();
});

test.each([undefined, ''])('fails closed with an unset or empty cron configuration (%#)', async (secret) => {
  const db = fakeDatabase();
  vi.stubEnv('CRON_SECRET', secret);
  const authorization = secret === undefined ? 'Bearer undefined' : 'Bearer';
  const response = await GET(new Request(url, { headers: { authorization } }));
  expect(response.status).toBe(401);
  expect(db.select).not.toHaveBeenCalled();
  expect(db.execute).not.toHaveBeenCalled();
  expect(db.batch).not.toHaveBeenCalled();
});

test('even an authorized POST cannot trigger retention', async () => {
  const db = fakeDatabase();
  const response = await POST(new Request(url, { method: 'POST', headers: authorized }));
  expect(response.status).toBe(405);
  expect(db.select).not.toHaveBeenCalled();
  expect(db.batch).not.toHaveBeenCalled();
});

test('authorized GET returns the same per-rule counts recorded in the audit batch', async () => {
  const db = fakeDatabase();
  const response = await GET(new Request(url, { headers: authorized }));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ ok: true, counts });
  expect(db.select).toHaveBeenCalledTimes(1);
  expect(db.from).toHaveBeenCalledWith(photos);
  expect(blobDelMock).not.toHaveBeenCalled();
  expect(db.batch).toHaveBeenCalledTimes(2);
  expect(db.batch.mock.calls[0]?.[0]).toHaveLength(rules.length);
  expect(db.insert).toHaveBeenCalledWith(auditLog);
  expect(db.batch).toHaveBeenNthCalledWith(2, [
    { action: 'retention.daily', actorId: null, role: 'system', target: null, details: counts },
  ]);
});

test('authorized GET deletes stale photo Blobs before running database cleanup batch', async () => {
  vi.stubEnv('BLOB_PRIVATE_READ_WRITE_TOKEN', 'priv-tok');
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'pub-tok');
  const db = fakeDatabase([
    { id: 'photo-1', privateKey: 'private/p1.webp', publicUrl: null },
    { id: 'photo-2', privateKey: null, publicUrl: 'https://store.public.blob.vercel-storage.com/p2.webp' },
    { id: 'photo-3', privateKey: null, publicUrl: null },
  ]);

  const response = await GET(new Request(url, { headers: authorized }));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, counts });
  expect(blobDelMock).toHaveBeenCalledTimes(2);
  expect(blobDelMock).toHaveBeenCalledWith(['https://store.public.blob.vercel-storage.com/p2.webp'], { token: 'pub-tok' });
  expect(blobDelMock).toHaveBeenCalledWith(['private/p1.webp'], { token: 'priv-tok' });
  const maxBlobCallOrder = Math.max(...blobDelMock.mock.invocationCallOrder);
  expect(maxBlobCallOrder).toBeLessThan(db.batch.mock.invocationCallOrder[0]!);
  expect(db.batch).toHaveBeenCalledTimes(2);
  expect(db.batch.mock.calls[0]?.[0]).toHaveLength(rules.length);
});

test('missing Blob token aborts retention before db.batch runs', async () => {
  vi.stubEnv('BLOB_PRIVATE_READ_WRITE_TOKEN', '');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const db = fakeDatabase([{ id: 'photo-1', privateKey: 'private/p1.webp', publicUrl: null }]);

  const response = await GET(new Request(url, { headers: authorized }));

  expect(response.status).toBe(500);
  expect(await response.json()).toMatchObject({ code: 'server' });
  expect(blobDelMock).not.toHaveBeenCalled();
  expect(db.batch).not.toHaveBeenCalled();
  expect(db.insert).not.toHaveBeenCalled();
});

test('Blob deletion error aborts retention before db.batch runs', async () => {
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'pub-tok');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  blobDelMock.mockRejectedValueOnce(new Error('blob API down'));
  const db = fakeDatabase([{ id: 'photo-2', privateKey: null, publicUrl: 'https://store.public.blob.vercel-storage.com/p2.webp' }]);

  const response = await GET(new Request(url, { headers: authorized }));

  expect(response.status).toBe(500);
  expect(await response.json()).toMatchObject({ code: 'server' });
  expect(db.batch).not.toHaveBeenCalled();
  expect(db.insert).not.toHaveBeenCalled();

  const directDb = fakeDatabase([{ id: 'photo-3', privateKey: 'private/p3.webp', publicUrl: null }]);
  await expect(
    runRetention(directDb.db, {
      deleteBlobs: async () => {
        throw new Error('injected blob failure');
      },
    }),
  ).rejects.toThrow('injected blob failure');
  expect(directDb.batch).not.toHaveBeenCalled();
});

test.each([1, 2])('failure in batch %i never reports success or retries cleanup', async (failedBatch) => {
  const db = fakeDatabase();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (failedBatch === 2) db.batch.mockResolvedValueOnce(rules.map(() => ({ rows: [{ n: '0' }] })));
  db.batch.mockRejectedValueOnce(new Error('simulated batch failure'));
  const response = await GET(new Request(url, { headers: authorized }));
  expect(response.status).toBe(500);
  expect(await response.json()).toMatchObject({ code: 'server' });
  expect(db.batch).toHaveBeenCalledTimes(failedBatch);
  expect(db.insert).toHaveBeenCalledTimes(failedBatch - 1);
});
