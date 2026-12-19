import { beforeAll, beforeEach, expect, test } from 'vitest';
import type { Db } from './db.js';
import { dispatch } from './http/router.js';
import { resetLocalCounters } from './ratelimit.js';
import { routes } from './routes.js';

// A stand-in database: rate-limit upserts return a count; nothing else should be reached without a session.
let counter = 0;
const stubDb = { execute: async () => ({ rows: [{ count: ++counter }] }) } as unknown as Db;

beforeAll(() => {
  process.env.AUTH_SECRET ??= 'test-only-auth-secret-0123456789abcdef';
  process.env.APP_ORIGINS = 'http://localhost:4173';
  process.env.CRON_SECRET = 'test-cron-secret';
});
beforeEach(() => {
  counter = 0;
  resetLocalCounters();
});

const req = (method: string, path: string, headers: Record<string, string> = {}, body?: unknown) =>
  new Request(`http://localhost:4173${path}`, {
    method,
    headers: { 'x-real-ip': '10.0.0.1', ...headers },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
const browser = { origin: 'http://localhost:4173', 'content-type': 'application/json' };

test('every route declares a policy and paths are unique per method', () => {
  const seen = new Set<string>();
  for (const r of routes) {
    expect(['public', 'user', 'role', 'cron']).toContain(r.policy.kind);
    expect(r.path.startsWith('/api/')).toBe(true);
    const key = `${r.method} ${r.path}`;
    expect(seen.has(key)).toBe(false);
    seen.add(key);
    if (r.method !== 'GET') expect(r.body ?? r.raw, `${key} validates its body`).toBeDefined();
  }
});

test('every non-public route refuses an anonymous request', async () => {
  for (const r of routes.filter((x) => x.policy.kind !== 'public')) {
    const headers = r.raw ? { ...browser, 'content-type': r.raw.types[0]! } : browser;
    const res = await dispatch(req(r.method, r.path, headers), routes, { db: stubDb });
    expect(res.status, `${r.method} ${r.path}`).toBe(401);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
  }
});

test('privileged routes demand a fresh passkey confirmation', () => {
  const fresh = routes.filter((r) => 'fresh' in r.policy && r.policy.fresh).map((r) => `${r.method} ${r.path}`);
  expect(fresh).toEqual(
    expect.arrayContaining(['GET /api/me/export', 'DELETE /api/me', 'POST /api/admin/roles', 'DELETE /api/admin/roles']),
  );
});

test('a state-changing request from another site is stopped (CSRF)', async () => {
  const res = await dispatch(
    req('POST', '/api/auth/login/options', { origin: 'https://evil.example', 'content-type': 'application/json' }),
    routes,
    { db: stubDb },
  );
  expect(res.status).toBe(403);
  expect((await res.json()).code).toBe('other_site');
  const noOrigin = await dispatch(req('POST', '/api/auth/login/options', { 'content-type': 'application/json' }), routes, { db: stubDb });
  expect(noOrigin.status).toBe(403);
});

test('a form post (not JSON) is refused', async () => {
  const res = await dispatch(
    req('POST', '/api/auth/login/options', { origin: 'http://localhost:4173', 'content-type': 'application/x-www-form-urlencoded' }),
    routes,
    { db: stubDb },
  );
  expect(res.status).toBe(415);
});

test('unknown fields are rejected (strict schemas)', async () => {
  const res = await dispatch(req('POST', '/api/auth/recovery', browser, { code: 'x'.repeat(26), admin: true }), routes, { db: stubDb });
  expect(res.status).toBe(422);
});

test('oversized bodies are refused', async () => {
  const res = await dispatch(req('POST', '/api/auth/recovery', browser, { code: 'x'.repeat(20_000) }), routes, { db: stubDb });
  expect(res.status).toBe(413);
});

test('cron needs the secret', async () => {
  expect((await dispatch(req('GET', '/api/cron/retention', { authorization: 'Bearer wrong' }), routes, { db: stubDb })).status).toBe(401);
});

test('over the limit returns 429 with a plain message and Retry-After', async () => {
  let res: Response | undefined;
  for (let i = 0; i < 6; i++) {
    res = await dispatch(req('POST', '/api/auth/register/options', browser), routes, {
      db: { execute: async () => ({ rows: [{ count: 6 }] }) } as unknown as Db,
    });
  }
  expect(res!.status).toBe(429);
  expect(Number(res!.headers.get('retry-after'))).toBeGreaterThan(0);
  const body = await res!.json();
  expect(body.detail).toBe('Too many tries. Wait a few minutes, then try again.');
  expect(body.detail).not.toMatch(/429|rate|limit/i);
});

test('unknown API paths give a plain 404', async () => {
  const res = await dispatch(req('GET', '/api/nothing-here'), routes, { db: stubDb });
  expect(res.status).toBe(404);
});
