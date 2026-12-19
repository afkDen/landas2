import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import type { Db } from '../db.js';
import { dispatch } from '../http/router.js';
import { resetLocalCounters } from '../ratelimit.js';
import { routes } from '../routes.js';
import { allowedEndpoint, fanOut, useSender } from './push.js';

beforeAll(() => {
  process.env.AUTH_SECRET ??= 'test-only-auth-secret-0123456789abcdef';
  process.env.HATID_SIGNING_SECRET ??= 'test-only-hatid-secret-0123456789abcdef';
  process.env.APP_ORIGINS = 'http://localhost:4173';
});
afterEach(() => {
  resetLocalCounters();
  useSender(null);
});

const get = (path: string, db: Db) =>
  dispatch(new Request(`http://localhost:4173${path}`, { headers: { 'x-real-ip': '10.0.0.9' } }), routes, { db });

describe('no endpoint lists or browses Hatid shares (AC20, H2)', () => {
  const hatid = routes.filter((r) => r.path.startsWith('/api/hatid') || r.path === '/api/cron/hatid');

  test('every read names one share by its id, except the public push key', () => {
    const reads = hatid.filter((r) => r.method === 'GET').map((r) => r.path);
    expect(reads.sort()).toEqual(['/api/cron/hatid', '/api/hatid/:id', '/api/hatid/push-key']);
  });

  test('asking for a list gets nothing', async () => {
    const db = { execute: async () => ({ rows: [{ count: 1 }] }) } as unknown as Db;
    for (const path of ['/api/hatid', '/api/hatid/', '/api/hatid?owner=me', '/api/hatid/all', '/api/hatid/sessions/list']) {
      const res = await get(path, db);
      expect([404, 405], path).toContain(res.status);
      expect(await res.text()).not.toMatch(/"id"\s*:/);
    }
  });

  test('a malformed id is the same 404 as an unknown one, before any database read', async () => {
    let reads = 0;
    const db = {
      execute: async (q: unknown) => {
        reads++;
        return { rows: String(JSON.stringify(q)).includes('rate_limits') ? [{ count: 1 }] : [] };
      },
    } as unknown as Db;
    const bad = await get('/api/hatid/not-an-id', db);
    const unknown = await get('/api/hatid/AAAAAAAAAAAAAAAAAAAAAA', db);
    expect(bad.status).toBe(404);
    expect(unknown.status).toBe(404);
    expect(await bad.text()).toBe(await unknown.text());
    expect(reads).toBeGreaterThan(0);
  });

  test('viewer polls are rate limited per address', async () => {
    const db = { execute: async () => ({ rows: [{ count: 61 }] }) } as unknown as Db;
    const res = await get('/api/hatid/AAAAAAAAAAAAAAAAAAAAAA', db);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
  });
});

describe('push messages', () => {
  test('only push services are allowed as endpoints (H6)', () => {
    expect(allowedEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(allowedEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    expect(allowedEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(allowedEndpoint('https://wns2-sg2p.notify.windows.com/w/?token=abc')).toBe(true);
    for (const bad of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com.evil.example/x',
      'https://169.254.169.254/latest/meta-data',
      'https://localhost/x',
      'https://user:pass@fcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'not a url',
    ])
      expect(allowedEndpoint(bad), bad).toBe(false);
  });

  test('messages go only to the people who turned them on, for their audience', async () => {
    const got: string[] = [];
    useSender(async (sub) => (got.push(sub.endpoint), 201));
    const subs = [
      { endpoint: 'https://fcm.googleapis.com/fcm/send/contact-a', p256dh: 'x', auth: 'y', role: 'contact' },
      { endpoint: 'https://fcm.googleapis.com/fcm/send/contact-b', p256dh: 'x', auth: 'y', role: 'contact' },
      { endpoint: 'https://fcm.googleapis.com/fcm/send/walker', p256dh: 'x', auth: 'y', role: 'walker' },
      { endpoint: 'https://evil.example/contact', p256dh: 'x', auth: 'y', role: 'contact' },
    ];
    const db = {} as Db;
    const base = { v: 1 as const, sid: 'AAAAAAAAAAAAAAAAAAAAAA', beatAt: null, deadlineAt: null };
    expect(await fanOut(db, { ...base, kind: 'overdue' }, subs)).toBe(2);
    expect(got).toEqual(['https://fcm.googleapis.com/fcm/send/contact-a', 'https://fcm.googleapis.com/fcm/send/contact-b']);
    got.length = 0;
    expect(await fanOut(db, { ...base, kind: 'checkin' }, subs)).toBe(1);
    expect(got).toEqual(['https://fcm.googleapis.com/fcm/send/walker']);
    got.length = 0;
    expect(await fanOut(db, { ...base, kind: 'arrived' }, [])).toBe(0);
    expect(got).toEqual([]);
  });

  test('the payload is a fixed template without names, places or positions', async () => {
    let payload = '';
    useSender(async (_sub, p) => ((payload = p), 201));
    await fanOut({} as Db, { v: 1, sid: 'AAAAAAAAAAAAAAAAAAAAAA', kind: 'stop', beatAt: 1, deadlineAt: 2 }, [
      { endpoint: 'https://fcm.googleapis.com/fcm/send/c', p256dh: 'x', auth: 'y', role: 'contact' },
    ]);
    expect(Object.keys(JSON.parse(payload)).sort()).toEqual(['beatAt', 'deadlineAt', 'kind', 'sid', 'v']);
  });
});
