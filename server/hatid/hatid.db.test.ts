import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { users } from '../../db/schema.js';
import { importKey, newKeyText, posLabel, randomText, seal } from '../../src/hatid/crypto.js';
import { createSession } from '../auth/sessions.js';
import { newHandle } from '../crypto.js';
import { dispatch } from '../http/router.js';
import { resetLocalCounters } from '../ratelimit.js';
import { routes } from '../routes.js';
import { apiRequest, appDb, hasDb, rawAs } from '../test/env.js';
import { useSender, type Subscription } from './push.js';
import { resetSweepClock, sweep } from './sweep.js';

/**
 * Hatid against the real dev database (AC20): what the server holds, expiry and revoke, deletion at the end,
 * check-ins with grace and snooze, and messages that reach only the people who turned them on.
 * Push services are replaced by a recorder; the real sender is the same interface (server/hatid/push.ts).
 */

process.env.HATID_SIGNING_SECRET ??= 'test-only-hatid-secret-0123456789abcdef';
process.env.CRON_SECRET ??= 'test-cron-secret';

const min = 60_000;
type Sent = { endpoint: string; kind: string; body: Record<string, unknown> };

describe.skipIf(!hasDb)('Hatid sessions (dev database)', () => {
  const db = hasDb ? appDb() : (undefined as never);
  const owner = hasDb ? rawAs('DATABASE_URL_UNPOOLED') : (undefined as never);
  const userIds: string[] = [];
  const sent: Sent[] = [];
  type Walker = { id: string; cookie: string };
  let ana: Walker, stranger: Walker;

  beforeAll(async () => {
    useSender(async (sub: Subscription, payload: string) => {
      const body = JSON.parse(payload) as Record<string, unknown>;
      sent.push({ endpoint: sub.endpoint, kind: String(body.kind), body });
      return 201;
    });
    ana = await walker();
    stranger = await walker();
  });
  afterEach(() => {
    sent.length = 0;
    resetLocalCounters();
    resetSweepClock();
  });
  afterAll(async () => {
    useSender(null);
    // Deleting the accounts deletes their shares and push sign-ups (ON DELETE CASCADE); check nothing is left.
    for (const id of userIds) await db.delete(users).where(eq(users.id, id));
    const left = await db.execute(sql`select count(*)::int as n from hatid_sessions where owner_id in ${userIds.length ? sql`(${sql.join(userIds.map((u) => sql`${u}::uuid`), sql`, `)})` : sql`(null)`}`);
    expect(Number((left.rows[0] as { n: number }).n)).toBe(0);
  });

  async function walker(): Promise<Walker> {
    const [u] = await db.insert(users).values({ handle: newHandle() }).returning();
    userIds.push(u!.id);
    const cookie = (await createSession(db, u!.id, { fresh: true })).cookie.split(';')[0]!;
    return { id: u!.id, cookie };
  }

  const call = (who: Walker | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    dispatch(apiRequest(method, path, { cookie: who?.cookie, body, headers }), routes, { db });

  async function share(who = ana, arriveIn = 30 * min) {
    const keyText = newKeyText();
    const key = await importKey(keyText);
    // As on the phone: pick the id, seal the route for it, then start the share.
    const id = randomText(16);
    const route = await seal(key, id, 'route', { name: 'Ana', to: 'Quiapo Church', line: [[120.98, 14.59]], arriveBy: 0, distanceM: 900 });
    const res = await call(who, 'POST', '/api/hatid', { id, arrive_by: Date.now() + arriveIn, route });
    expect(res.status).toBe(201);
    const { token } = (await res.json()) as { id: string; token: string };
    return { id, token, key, keyText };
  }

  async function row(id: string) {
    const res = await owner`select * from hatid_sessions where id = ${id}`;
    return res[0] as Record<string, unknown> | undefined;
  }

  async function send(s: { id: string; token: string; key: CryptoKey }, seq: number, stillS: number | null = 0) {
    const box = await seal(s.key, s.id, posLabel(seq), { seq, t: Date.now(), lon: 120.98, lat: 14.59, acc: 5, still: false });
    return call(ana, 'PUT', `/api/hatid/${s.id}/pos`, { token: s.token, seq, ...box, still_s: stillS });
  }

  test('starting needs a fresh screen-lock check, and a guest cannot start one', async () => {
    const stale = (await createSession(db, ana.id)).cookie.split(';')[0]!;
    const res = await dispatch(
      apiRequest('POST', '/api/hatid', { cookie: stale, body: { id: randomText(16), arrive_by: Date.now() + 20 * min, route: { iv: 'AAAAAAAAAAAAAAAA', ct: 'x' } } }),
      routes,
      { db },
    );
    expect(res.status).toBe(403);
    expect((await call(null, 'POST', '/api/hatid', { id: randomText(16), arrive_by: Date.now() + 20 * min, route: { iv: 'AAAAAAAAAAAAAAAA', ct: 'x' } })).status).toBe(401);
  });

  test('the server keeps only the latest sealed position and cannot read it', async () => {
    const s = await share();
    expect((await send(s, 1)).status).toBe(200);
    expect((await send(s, 2)).status).toBe(200);
    const r = await row(s.id);
    expect(r!.last_seq).toBe(2);
    // One row, one ciphertext: no history table, no plain coordinates anywhere in the row.
    expect(JSON.stringify(r)).not.toMatch(/120\.98|14\.59/);
    const seen = await call(null, 'GET', `/api/hatid/${s.id}`);
    const body = (await seen.json()) as { seq: number; pos: { iv: string; ct: string } };
    expect(body.seq).toBe(2);
    expect(JSON.stringify(body)).not.toMatch(/120\.98|14\.59/);
    // A replay of an older sequence is refused (H4).
    expect((await send(s, 2)).status).toBe(409);
  });

  test('writes need the owner and the write token', async () => {
    const s = await share();
    const box = await seal(s.key, s.id, posLabel(1), { seq: 1 });
    const asStranger = await call(stranger, 'PUT', `/api/hatid/${s.id}/pos`, { token: s.token, seq: 1, ...box, still_s: null });
    expect(asStranger.status).toBe(404);
    const wrongToken = await call(ana, 'PUT', `/api/hatid/${s.id}/pos`, { token: newKeyText(), seq: 1, ...box, still_s: null });
    expect(wrongToken.status).toBe(404);
    expect((await call(stranger, 'DELETE', `/api/hatid/${s.id}`, { reason: 'stopped' })).status).toBe(404);
  });

  test('unknown, revoked and expired shares answer exactly the same 404', async () => {
    const revoked = await share();
    const expired = await share();
    expect((await call(ana, 'DELETE', `/api/hatid/${revoked.id}`, { reason: 'stopped' })).status).toBe(200);
    expect(await row(revoked.id)).toBeUndefined();
    await owner`update hatid_sessions set expires_at = now() - interval '1 second' where id = ${expired.id}`;
    const bodies = [];
    for (const id of ['AAAAAAAAAAAAAAAAAAAAAA', revoked.id, expired.id, 'not-even-an-id']) {
      const res = await call(null, 'GET', `/api/hatid/${id}`);
      expect(res.status).toBe(404);
      bodies.push(await res.text());
    }
    expect(new Set(bodies).size).toBe(1);
    // The sweep deletes what has expired.
    await sweep(db);
    expect(await row(expired.id)).toBeUndefined();
  });

  test('arrival tells only contacts who turned on messages, then deletes everything', async () => {
    const s = await share();
    await send(s, 1);
    const contact = 'https://fcm.googleapis.com/fcm/send/contact-' + s.id;
    const walkerPhone = 'https://fcm.googleapis.com/fcm/send/walker-' + s.id;
    const keys = { p256dh: 'B'.repeat(87), auth: 'C'.repeat(22) };
    expect((await call(null, 'POST', `/api/hatid/${s.id}/push`, { endpoint: contact, keys })).status).toBe(201);
    expect((await call(ana, 'POST', `/api/hatid/${s.id}/push`, { endpoint: walkerPhone, keys, token: s.token })).status).toBe(201);
    // Not a push service: refused (H6).
    expect((await call(null, 'POST', `/api/hatid/${s.id}/push`, { endpoint: 'https://169.254.169.254/x', keys })).status).toBe(422);
    expect((await call(ana, 'DELETE', `/api/hatid/${s.id}`, { reason: 'arrived' })).status).toBe(200);
    expect(sent.map((x) => [x.endpoint, x.kind])).toEqual([[contact, 'arrived']]);
    // Fixed template: no name, no place, no position.
    expect(Object.keys(sent[0]!.body).sort()).toEqual(['beatAt', 'deadlineAt', 'kind', 'sid', 'v']);
    expect(await row(s.id)).toBeUndefined();
    expect((await owner`select count(*)::int as n from hatid_push where session_id = ${s.id}`)[0]!.n).toBe(0);
  });

  test('at most five contacts can sign up for one share', async () => {
    const s = await share();
    const keys = { p256dh: 'B'.repeat(87), auth: 'C'.repeat(22) };
    for (let i = 0; i < 5; i++) {
      resetLocalCounters();
      const r = await call(null, 'POST', `/api/hatid/${s.id}/push`, { endpoint: `https://fcm.googleapis.com/fcm/send/c${i}-${s.id}`, keys }, { 'x-real-ip': `10.1.2.${i + 1}` });
      expect(r.status).toBe(201);
    }
    const sixth = await call(null, 'POST', `/api/hatid/${s.id}/push`, { endpoint: `https://fcm.googleapis.com/fcm/send/c6-${s.id}`, keys });
    expect(sixth.status).toBe(429);
    await call(ana, 'DELETE', `/api/hatid/${s.id}`, { reason: 'stopped' });
  });

  test('overdue: the walker is asked first, contacts after five minutes, once; "I\'m OK" snoozes', async () => {
    const s = await share();
    const keys = { p256dh: 'B'.repeat(87), auth: 'C'.repeat(22) };
    const contact = 'https://fcm.googleapis.com/fcm/send/late-' + s.id;
    const mine = 'https://fcm.googleapis.com/fcm/send/mine-' + s.id;
    await call(null, 'POST', `/api/hatid/${s.id}/push`, { endpoint: contact, keys });
    await call(ana, 'POST', `/api/hatid/${s.id}/push`, { endpoint: mine, keys, token: s.token });
    // Arrival time 11 minutes ago, grace 10: the check-in is due now.
    await owner`update hatid_sessions set deadline_at = now() - interval '11 minutes' where id = ${s.id}`;
    const beat = await call(ana, 'POST', `/api/hatid/${s.id}/heartbeat`, { token: s.token, still_s: 0 });
    expect(((await beat.json()) as { ask: string }).ask).toBe('overdue');
    expect(sent.map((x) => [x.endpoint, x.kind])).toEqual([[mine, 'checkin']]);
    sent.length = 0;
    await sweep(db);
    expect(sent).toEqual([]); // nothing new yet, and the check-in is not sent twice
    // Five minutes later without an answer: contacts are told, once.
    await owner`update hatid_sessions set deadline_at = now() - interval '16 minutes', checkin_push_at = now() - interval '6 minutes' where id = ${s.id}`;
    await sweep(db);
    await sweep(db);
    expect(sent.map((x) => [x.endpoint, x.kind])).toEqual([[contact, 'overdue']]);
    const viewer = (await (await call(null, 'GET', `/api/hatid/${s.id}`)).json()) as { alert: string };
    expect(viewer.alert).toBe('overdue');
    // "I'm OK": quiet for 15 minutes, the contact's view clears.
    sent.length = 0;
    const ok = (await (await call(ana, 'POST', `/api/hatid/${s.id}/checkin`, { token: s.token, action: 'ok' })).json()) as { ask: string | null };
    expect(ok.ask).toBeNull();
    await sweep(db);
    expect(sent).toEqual([]);
    expect(((await (await call(null, 'GET', `/api/hatid/${s.id}`)).json()) as { alert: string | null }).alert).toBeNull();
    // "Add 15 minutes" moves the arrival time.
    const before = new Date((await row(s.id))!.deadline_at as string).getTime();
    await call(ana, 'POST', `/api/hatid/${s.id}/checkin`, { token: s.token, action: 'more' });
    const after = new Date((await row(s.id))!.deadline_at as string).getTime();
    expect(after).toBeGreaterThan(before + 14 * min);
    await call(ana, 'DELETE', `/api/hatid/${s.id}`, { reason: 'stopped' });
  });

  test('a stop is reported only after ten still minutes, never from a GPS gap', async () => {
    const s = await share();
    const keys = { p256dh: 'B'.repeat(87), auth: 'C'.repeat(22) };
    const contact = 'https://fcm.googleapis.com/fcm/send/stop-' + s.id;
    await call(null, 'POST', `/api/hatid/${s.id}/push`, { endpoint: contact, keys });
    // Three minutes at a red light: nothing.
    await send(s, 1, 180);
    await sweep(db);
    expect(sent).toEqual([]);
    // No fix (GPS gap): stillness is unknown and is cleared.
    await call(ana, 'POST', `/api/hatid/${s.id}/heartbeat`, { token: s.token, still_s: null });
    expect((await row(s.id))!.still_since).toBeNull();
    // Sixteen minutes still with fresh fixes and no answer: the contact is told.
    await send(s, 2, 960);
    await owner`update hatid_sessions set checkin_push_at = now() - interval '6 minutes' where id = ${s.id}`;
    await sweep(db);
    expect(sent.map((x) => [x.endpoint, x.kind])).toEqual([[contact, 'stop']]);
    // "Tell Ana now" from the walker reaches the contact at once.
    sent.length = 0;
    await call(ana, 'POST', `/api/hatid/${s.id}/checkin`, { token: s.token, action: 'tell' });
    expect(sent.map((x) => x.kind)).toEqual(['stop']);
    await call(ana, 'DELETE', `/api/hatid/${s.id}`, { reason: 'stopped' });
  });

  test('the walker sees how many people opened the link, counted without IPs', async () => {
    const s = await share();
    const v1 = 'v'.repeat(22);
    const v2 = 'w'.repeat(22);
    await call(null, 'GET', `/api/hatid/${s.id}`, undefined, { 'x-hatid-viewer': v1 });
    await call(null, 'GET', `/api/hatid/${s.id}`, undefined, { 'x-hatid-viewer': v1 });
    await call(null, 'GET', `/api/hatid/${s.id}`, undefined, { 'x-hatid-viewer': v2 });
    const view = (await (await call(ana, 'POST', `/api/hatid/${s.id}/heartbeat`, { token: s.token, still_s: 0 })).json()) as { viewers: number };
    expect(view.viewers).toBe(2);
    expect(JSON.stringify(await row(s.id))).not.toContain('10.');
    await call(ana, 'DELETE', `/api/hatid/${s.id}`, { reason: 'stopped' });
  });

  test('"stop all" ends every share and answers with a count, never a list', async () => {
    const mara = await walker();
    await share(mara);
    await share(mara);
    const res = await call(mara, 'DELETE', '/api/hatid', {});
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(['ended']);
    expect(body.ended).toBeGreaterThanOrEqual(2);
    expect((await owner`select count(*)::int as n from hatid_sessions where owner_id = ${mara.id}`)[0]!.n).toBe(0);
  });

  test('one person can start at most ten shares a day', async () => {
    const ben = await walker();
    for (let i = 0; i < 10; i++) await share(ben);
    const key = await importKey(newKeyText());
    const id = randomText(16);
    const route = await seal(key, id, 'route', {});
    const res = await call(ben, 'POST', '/api/hatid', { id, arrive_by: Date.now() + 20 * min, route });
    expect(res.status).toBe(429);
    await call(ben, 'DELETE', '/api/hatid', {});
  });

  test('the console and snapshot roles cannot read Hatid tables', async () => {
    for (const env of ['DATABASE_URL_CONSOLE', 'DATABASE_URL_SNAPSHOT'] as const) {
      await expect(rawAs(env)`select count(*) from hatid_sessions`).rejects.toThrow();
      await expect(rawAs(env)`select count(*) from hatid_push`).rejects.toThrow();
    }
  });

  test('the scheduled sweep needs the cron secret', async () => {
    expect((await dispatch(apiRequest('GET', '/api/cron/hatid', { headers: { authorization: 'Bearer nope' } }), routes, { db })).status).toBe(401);
    const ok = await dispatch(apiRequest('GET', '/api/cron/hatid', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }), routes, { db });
    expect(ok.status).toBe(200);
  });
});
