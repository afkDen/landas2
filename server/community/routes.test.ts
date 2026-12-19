import { beforeAll, beforeEach, expect, test } from 'vitest';
import type { Db } from '../db.js';
import { dispatch } from '../http/router.js';
import { resetLocalCounters } from '../ratelimit.js';
import { communityRoutes } from './routes.js';

// A stand-in database: rate-limit upserts return `count`; nothing else is reached in these tests.
let count = 0;
const stubDb = { execute: async () => ({ rows: [{ count }] }) } as unknown as Db;
const browser = { origin: 'http://localhost:4173', 'content-type': 'application/json', 'x-real-ip': '10.0.0.9' };
const req = (method: string, path: string, body?: unknown) =>
  new Request(`http://localhost:4173${path}`, { method, headers: browser, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });

beforeAll(() => {
  process.env.AUTH_SECRET ??= 'test-only-auth-secret-0123456789abcdef';
  process.env.APP_ORIGINS = 'http://localhost:4173';
});
beforeEach(() => {
  count = 1;
  resetLocalCounters();
});

test('who may do what: organisers start mapathons, signed-in people send checks, moderators decide', () => {
  const policy = Object.fromEntries(communityRoutes.map((r) => [`${r.method} ${r.path}`, r.policy]));
  expect(policy).toEqual({
    'GET /api/mapathons': { kind: 'public' },
    'POST /api/mapathons': { kind: 'role', roles: ['organiser', 'admin'] },
    'GET /api/mapathons/:id': { kind: 'public' },
    'POST /api/audits': { kind: 'user' },
    'GET /api/mapathons/:id/results': { kind: 'role', roles: ['organiser', 'admin'] },
    'GET /api/moderation/audits': { kind: 'role', roles: ['moderator', 'admin'] },
    'POST /api/moderation/audits/:taskId': { kind: 'role', roles: ['moderator', 'admin'] },
  });
});

test('every route has its own rate limit; writes are counted per person', () => {
  for (const r of communityRoutes) {
    expect(r.limits?.length, `${r.method} ${r.path}`).toBeGreaterThan(0);
    if (r.method !== 'GET') {
      expect(r.limits!.every((l) => l.by === 'user')).toBe(true);
      expect(r.body).toBeDefined();
    }
  }
  const create = communityRoutes.find((r) => r.method === 'POST' && r.path === '/api/mapathons')!;
  expect(create.limits![0]!.limit).toBeLessThanOrEqual(10);
});

test('anonymous writes are refused before anything is read or written', async () => {
  for (const [method, path] of [
    ['POST', '/api/mapathons'], ['POST', '/api/audits'], ['GET', '/api/mapathons/00000000-0000-4000-8000-000000000000/results'],
    ['GET', '/api/moderation/audits'], ['POST', '/api/moderation/audits/00000000-0000-4000-8000-000000000000'],
  ] as const) {
    const res = await dispatch(req(method, path, {}), communityRoutes, { db: stubDb });
    expect(res.status, `${method} ${path}`).toBe(401);
  }
});

test('public reads stop with 429 once over the limit', async () => {
  count = 121;
  const res = await dispatch(req('GET', '/api/mapathons/not-a-uuid'), communityRoutes, { db: stubDb });
  expect(res.status).toBe(429);
  expect(res.headers.get('retry-after')).toMatch(/^\d+$/);
});
