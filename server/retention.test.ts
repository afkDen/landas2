import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GET, POST } from '../api/[...path].js';
import { auditLog } from '../db/schema.js';
import config from '../vercel.json';
import { getDb, type Db } from './db.js';
import { RETENTION_RULES } from './retention.js';

// Exercise the deployed entry point and real policies without constructing a Neon client.
vi.mock('./db.js', () => ({ getDb: vi.fn() }));

const path = '/api/cron/retention';
const url = new URL(path, 'https://example.test');
const token = randomUUID();
const authorized = { authorization: `Bearer ${token}` };
const rules = Object.keys(RETENTION_RULES);
const counts = Object.fromEntries(rules.map((name, i) => [name, i + 1]));

function fakeDatabase() {
  const execute = vi.fn((query: unknown) => query);
  const values = vi.fn((row: unknown) => row);
  const insert = vi.fn(() => ({ values }));
  const batch = vi.fn(async (queries: unknown[]) => queries.map((_, i) => ({ rows: [{ n: String(i + 1) }] })));
  vi.mocked(getDb).mockReturnValue({ execute, insert, batch } as unknown as Db);
  return { execute, insert, batch };
}

beforeEach(() => {
  vi.stubEnv('AUTH_SECRET', randomUUID());
  vi.stubEnv('CRON_SECRET', token);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.mocked(getDb).mockReset();
});

test('one daily retention invocation at 02:00 Manila bypasses the SPA fallback', () => {
  expect(config.crons.filter((job) => job.path === path)).toEqual([{ path, schedule: '0 18 * * *' }]);
  for (const rewrite of config.rewrites) {
    if (rewrite.destination === '/index.html') expect(path).not.toMatch(new RegExp(`^${rewrite.source}$`));
  }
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
  expect(db.execute).not.toHaveBeenCalled();
  expect(db.batch).not.toHaveBeenCalled();
});

test.each([undefined, ''])('fails closed with an unset or empty cron configuration (%#)', async (secret) => {
  const db = fakeDatabase();
  vi.stubEnv('CRON_SECRET', secret);
  const authorization = secret === undefined ? 'Bearer undefined' : 'Bearer';
  const response = await GET(new Request(url, { headers: { authorization } }));
  expect(response.status).toBe(401);
  expect(db.execute).not.toHaveBeenCalled();
  expect(db.batch).not.toHaveBeenCalled();
});

test('even an authorized POST cannot trigger retention', async () => {
  const db = fakeDatabase();
  const response = await POST(new Request(url, { method: 'POST', headers: authorized }));
  expect(response.status).toBe(405);
  expect(db.batch).not.toHaveBeenCalled();
});

test('authorized GET returns the same per-rule counts recorded in the audit batch', async () => {
  const db = fakeDatabase();
  const response = await GET(new Request(url, { headers: authorized }));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ ok: true, counts });
  expect(db.batch).toHaveBeenCalledTimes(2);
  expect(db.batch.mock.calls[0]?.[0]).toHaveLength(rules.length);
  expect(db.insert).toHaveBeenCalledWith(auditLog);
  expect(db.batch).toHaveBeenNthCalledWith(2, [
    { action: 'retention.daily', actorId: null, role: 'system', target: null, details: counts },
  ]);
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
