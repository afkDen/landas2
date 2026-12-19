import { randomUUID } from 'node:crypto';
import { beforeEach, expect, test, vi } from 'vitest';
import { sha256Hex } from '../crypto.js';
import type * as crypto from '../crypto.js';
import type { Db } from '../db.js';
import { dispatch } from '../http/router.js';
import { reportRoutes } from './routes.js';

const session = vi.hoisted(() => vi.fn());
vi.mock('../auth/sessions.js', () => ({
  tokenFrom: (req: Request) => req.headers.has('authorization') ? { bearer: true, token: 'local' } : null,
  resolveSession: session,
}));
vi.mock('../crypto.js', async (original) => ({ ...await original<typeof crypto>(), ipKey: () => 'local' }));

const batch = vi.fn();
const db = { execute: vi.fn(async () => ({ rows: [{ count: 1 }] })), batch } as unknown as Db;
const user = { id: randomUUID(), trust: 1, createdAt: new Date(0) };
const body = { client_id: randomUUID(), kind: 'quick_pin', hazard: 'flooding', lon: 121, lat: 14, created_at: new Date().toISOString() };
const send = (pin = {}, headers: Record<string, string> = { authorization: 'Bearer local', 'x-report-publisher': sha256Hex('outbox:' + user.id) }) =>
  dispatch(new Request('http://localhost/api/reports', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ ...body, ...pin }),
  }), reportRoutes, { db });

beforeEach(() => {
  batch.mockReset();
  session.mockResolvedValue({ user, recovery: false });
});

test('a missing, recovery-only or switched session cannot publish', async () => {
  session.mockResolvedValueOnce(null).mockResolvedValueOnce({ user, recovery: true });
  expect((await send()).status).toBe(401);
  expect((await send()).status).toBe(403);
  expect((await send({}, { authorization: 'Bearer local' })).status).toBe(403);
  expect((await send({}, { authorization: 'Bearer local', 'x-report-publisher': 'different' })).status).toBe(403);
  expect(batch).not.toHaveBeenCalled();
});

test('refuses invalid coordinates, timestamps, categories, extra fields and client-chosen moderation', async () => {
  for (const invalid of [
    { lat: 22 }, { lon: 0 }, { lat: '14' }, { client_id: 'bad' }, { kind: 'full' }, { hazard: 'unknown' },
    { created_at: 'bad' }, { created_at: new Date(Date.now() + 3600000).toISOString() },
    { note: 'private' }, { reporter_id: user.id }, { status: 'open' }, { tier: 'permanent' },
  ]) expect((await send(invalid)).status).toBe(422);
  expect(batch).not.toHaveBeenCalled();
});

test('only a committed write or matching replay returns a receipt', async () => {
  batch.mockRejectedValueOnce(new Error('private query')).mockResolvedValueOnce([{}, {}, { rows: [] }]);
  expect((await send()).status).toBe(503);
  expect((await send()).status).toBe(503);
  for (const [outcome, status] of Object.entries({ created: 201, replayed: 200, conflict: 409, expired: 422, daily: 429, busy: 429 })) {
    batch.mockResolvedValueOnce([{}, {}, { rows: [{ outcome, id: 'r1', target_reporter: user.id }] }]);
    const response = await send();
    expect(response.status).toBe(status);
    expect(response.headers.get('cache-control')).toBe('no-store');
    if (status === 429) expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
    if (response.ok) expect(await response.json()).toEqual({ stored: true, client_id: body.client_id, id: 'r1' });
  }
});

test('public closures require a coarse cell and expose only coarse coordinates, never who or what was written', async () => {
  const get = (query: string) => dispatch(new Request('http://localhost/api/reports?' + query), reportRoutes, { db });
  expect((await get('lat=14&lon=121')).status).toBe(422);
  vi.mocked(db.execute).mockResolvedValueOnce({ rows: [{ count: 1 }] } as never)
    .mockResolvedValueOnce({ rows: [{ lon: 121, lat: 14, reporter_id: user.id, note: 'private' }] } as never)
    .mockResolvedValueOnce({ rows: [{ id: 'r2', category: 'light_out', tier: 'temporary', status: 'unconfirmed', lon: 121.000123456, lat: 14.0004, reporter_id: user.id, note: 'private' }] } as never);
  expect(await (await get('cell=140_1210')).json()).toEqual({
    cell: '140_1210',
    floods: [{ lon: 121, lat: 14 }],
    reports: [{ id: 'r2', hazard: 'light_out', lasting: false, confirmed: false, lon: 121.00012, lat: 14.0004 }],
  });
});

test('votes and photo uploads carry their own daily limits per account', async () => {
  const { LIMITS } = await import('../ratelimit.js');
  const votes = reportRoutes.find((r) => r.method === 'POST' && r.path === '/api/reports/:id/votes')!;
  const photo = reportRoutes.find((r) => r.method === 'PUT' && r.path === '/api/reports/:clientId/photo')!;
  expect(votes.limits).toContain(LIMITS.vote);
  expect(photo.limits).toContain(LIMITS.photoUpload);
  expect(photo.raw?.maxBytes).toBe(300 * 1024);
});

test('nothing in the report loop lists reports, photos or flags', () => {
  const gets = reportRoutes.filter((r) => r.method === 'GET').map((r) => r.path);
  // Only exact-id reads, the coarse map cell read, the reporter's own list and the publisher check.
  expect(gets.sort()).toEqual(['/api/me/reports', '/api/reports', '/api/reports/:id', '/api/reports/publisher']);
  expect(reportRoutes.some((r) => r.path.startsWith('/api/photos') && r.method === 'GET')).toBe(false);
});

test('a photo flag gets the same answer whatever it hits, and stores nothing for a bad id', async () => {
  session.mockResolvedValue(null);
  const flag = (id: string, reason = 'person') =>
    dispatch(new Request(`http://localhost/api/photos/${id}/flags`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer local' }, body: JSON.stringify({ reason }),
    }), reportRoutes, { db });
  batch.mockRejectedValueOnce(new Error('unknown photo'));
  const answers = [await flag(randomUUID()), await flag(randomUUID()), await flag('not-a-uuid')];
  expect(answers.map((r) => r.status)).toEqual([202, 202, 202]);
  expect(await Promise.all(answers.map((r) => r.json()))).toEqual(Array(3).fill({ received: true }));
  expect(batch).toHaveBeenCalledTimes(2);
  expect((await flag(randomUUID(), 'anything')).status).toBe(422);
});
