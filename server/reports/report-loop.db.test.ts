import { randomUUID } from 'node:crypto';
import { eq, inArray, or } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { photoFlags, photos, reportPush, reportVotes, reports, roles, users } from '../../db/schema.js';
import { createSession } from '../auth/sessions.js';
import { newHandle, sha256Hex } from '../crypto.js';
import { useSender, type Subscription } from '../hatid/push.js';
import { dispatch } from '../http/router.js';
import { resetLocalCounters } from '../ratelimit.js';
import { routes } from '../routes.js';
import { apiRequest, appDb, hasDb, rawAs } from '../test/env.js';
import { sentVote } from '../test/votes.js';
import { jpeg } from './photo-bytes.test-util.js';
import { REPORT_PUSH_PAYLOAD } from './notify.js';
import { type PhotoStore, usePhotoStore, vercelPhotoStore } from './photos.js';

/**
 * Closing the report loop against the real database: the public report page and its votes, the reporter being told
 * (the "Updated" marker and opt-in messages, never to anyone who did not opt in), photo flags that hide a photo only
 * with enough independent weight, and a moderator's merge (votes and photos follow, audit row, no loops).
 */

const day = 24 * 3600_000;
const base = { lon: 121.04 + Math.random() * 0.02, lat: 14.6 + Math.random() * 0.02 };
const offset = (metersNorth: number, metersEast = 0) => ({
  lon: base.lon + metersEast / (111_320 * Math.cos((base.lat * Math.PI) / 180)),
  lat: base.lat + metersNorth / 111_320,
});

describe.skipIf(!hasDb)('report loop (dev database)', () => {
  const db = hasDb ? appDb() : (undefined as never);
  const cleanup: (() => Promise<unknown>)[] = [];
  const priv = new Map<string, Uint8Array>();
  const pub = new Map<string, Uint8Array>();
  const store: PhotoStore = {
    putPrivate: async (path, bytes) => (priv.set(path, bytes), path),
    readPrivate: async (path) => priv.get(path) ?? null,
    putPublic: async (path, bytes) => (pub.set(path, bytes), `https://public.blob.test/${path}`),
    deletePrivate: async (path) => void priv.delete(path),
    deletePublic: async (url) => void pub.delete(url.replace('https://public.blob.test/', '')),
  };
  const pushed: { sub: Subscription; payload: string }[] = [];
  type Walker = { id: string; cookie: string };
  let reporter: Walker, neighbour: Walker, passer: Walker, stranger: Walker, moderator: Walker;
  const reportIds: string[] = [];

  async function walker(opts: { trust?: number; ageMs?: number; role?: 'moderator' } = {}): Promise<Walker> {
    const [u] = await db
      .insert(users)
      .values({ handle: newHandle(), trust: opts.trust ?? 0, createdAt: new Date(Date.now() - (opts.ageMs ?? 2 * day)) })
      .returning();
    cleanup.push(() => db.delete(users).where(eq(users.id, u!.id)));
    if (opts.role) await db.insert(roles).values({ userId: u!.id, role: opts.role });
    return { id: u!.id, cookie: (await createSession(db, u!.id)).cookie.split(';')[0]! };
  }
  const call = (who: Walker | null, method: string, path: string, body?: unknown, extra: { headers?: Record<string, string>; ip?: string } = {}) =>
    dispatch(apiRequest(method, path, { cookie: who?.cookie, body, headers: extra.headers, ip: extra.ip }), routes, { db });

  async function pin(who: Walker, hazard: string, at: { lon: number; lat: number }) {
    const clientId = randomUUID();
    const res = await call(who, 'POST', '/api/reports',
      { client_id: clientId, kind: 'quick_pin', hazard, ...at, created_at: new Date().toISOString() },
      { headers: { 'x-report-publisher': sha256Hex('outbox:' + who.id) } });
    const json = (await res.json()) as { id: string };
    reportIds.push(json.id);
    return { clientId, id: json.id };
  }
  const view = async (who: Walker | null, id: string) => {
    const res = await call(who, 'GET', `/api/reports/${id}`);
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  const vote = (who: Walker, id: string, answer: 'yes' | 'no', at: { lon: number; lat: number }) =>
    sentVote(id, who.id, () => call(who, 'POST', `/api/reports/${id}/votes`, { answer, ...at }));
  const row = async (id: string) => (await db.select().from(reports).where(eq(reports.id, id)))[0]!;
  const audit = async (target: string) =>
    (await rawAs('DATABASE_URL_APP')`select * from audit_log_page(null, 100)`).filter((r) => r.target === target);
  const sub = (n: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/test-${n}-${randomUUID()}`, keys: { p256dh: 'BPk' + n, auth: 'au' + n } });

  beforeAll(async () => {
    usePhotoStore(store);
    useSender(async (s, payload) => (pushed.push({ sub: s, payload }), 201));
    reporter = await walker({ trust: 0 });
    neighbour = await walker({ trust: 10, ageMs: 30 * day });
    passer = await walker({ trust: 10, ageMs: 30 * day });
    stranger = await walker({ trust: 10, ageMs: 30 * day });
    moderator = await walker({ role: 'moderator', ageMs: 30 * day });
  });
  afterAll(async () => {
    usePhotoStore(vercelPhotoStore);
    useSender(null);
    // Pins merged into another report are deleted with their own ids; the users' cascade removes push sign-ups.
    const ids = reportIds.filter(Boolean);
    if (ids.length) await db.delete(reports).where(or(inArray(reports.id, ids), inArray(reports.mergedInto, ids))).catch(() => undefined);
    for (const fn of cleanup.reverse()) await fn().catch(() => undefined);
  });

  test('the report page shows plain facts only, and the same vote rules apply from it', async () => {
    const { id } = await pin(reporter, 'blocked_sidewalk', base);
    const anon = await view(null, id);
    expect(anon.status).toBe(200);
    expect(Object.keys(anon.body).sort()).toEqual(['hazard', 'id', 'lasting', 'lat', 'lon', 'photo', 'state', 'yours']);
    expect(anon.body).toMatchObject({ state: 'reported', yours: false, photo: null });
    expect(JSON.stringify(anon.body)).not.toContain(reporter.id);
    expect((await view(reporter, id)).body.yours).toBe(true);
    // Only exact ids answer; anything else is "not found", never a list.
    expect((await call(null, 'GET', '/api/reports/not-an-id')).status).toBe(404);
    expect((await call(null, 'GET', `/api/reports/${randomUUID()}`)).status).toBe(404);

    // Own vote and a far vote are ignored; a nearby established account confirms it.
    expect(await vote(reporter, id, 'yes', base)).toMatchObject({ counted: false });
    expect(await vote(passer, id, 'yes', offset(300))).toMatchObject({ counted: false });
    expect(await vote(passer, id, 'yes', offset(10))).toMatchObject({ counted: true });
    expect((await view(null, id)).body.state).toBe('confirmed');

    // The reporter sees "Updated" once, until My reports has been shown.
    const mine = async () =>
      ((await (await call(reporter, 'GET', '/api/me/reports')).json()) as { reports: { id: string; changed: boolean }[] }).reports.find((r) => r.id === id)!;
    expect((await mine()).changed).toBe(true);
    expect((await call(reporter, 'POST', '/api/me/reports/seen', {})).status).toBe(200);
    expect((await mine()).changed).toBe(false);

    // Cleared by someone nearby: the page says it is over and offers nothing to answer.
    expect(await vote(passer, id, 'no', offset(5))).toMatchObject({ counted: true });
    expect((await view(null, id)).body.state).toBe('ended');
  });

  test('messages go only to reporters who turned them on, with a fixed payload', async () => {
    expect((await call(reporter, 'POST', '/api/me/report-push', { endpoint: 'https://evil.example/x', keys: { p256dh: 'a', auth: 'b' } })).status).toBe(422);
    const mineSub = sub('reporter');
    expect((await call(reporter, 'POST', '/api/me/report-push', mineSub)).status).toBe(200);
    expect(await (await call(reporter, 'POST', '/api/me/report-push/check', { endpoint: mineSub.endpoint })).json()).toEqual({ on: true });
    // Someone who opted in but did not send this report hears nothing about it.
    expect((await call(stranger, 'POST', '/api/me/report-push', sub('stranger'))).status).toBe(200);

    const silent = await pin(neighbour, 'construction', offset(800)); // neighbour never opted in
    const told = await pin(reporter, 'no_curb_ramp', offset(1100)); // lasting: waits for a check
    pushed.length = 0;
    expect(await vote(passer, silent.id, 'no', offset(805))).toMatchObject({ counted: true }); // needs 2 clears: no change
    expect(await vote(stranger, silent.id, 'no', offset(805))).toMatchObject({ counted: true }); // cleared
    expect(pushed).toHaveLength(0);
    expect(await vote(passer, told.id, 'yes', offset(1105))).toMatchObject({ counted: true }); // not enough yet: no change
    expect(pushed).toHaveLength(0);
    expect((await call(moderator, 'POST', `/api/moderation/reports/${told.id}`, { decision: 'verify' })).status).toBe(200);
    expect(pushed.map((p) => p.sub.endpoint)).toEqual([mineSub.endpoint]);
    expect(pushed[0]!.payload).toBe(REPORT_PUSH_PAYLOAD);
    expect(pushed[0]!.payload).not.toContain(told.id);

    expect((await call(reporter, 'DELETE', '/api/me/report-push', { endpoint: mineSub.endpoint })).status).toBe(200);
    expect(await db.select().from(reportPush).where(eq(reportPush.userId, reporter.id))).toHaveLength(0);
  });

  test('flags hide a public photo only with enough weight from different people, and say nothing back', async () => {
    const { id } = await pin(reporter, 'broken_surface', offset(1400));
    pub.set('photos/flag-test.jpg', jpeg());
    const [photo] = await db.insert(photos)
      .values({ reportId: id, status: 'approved', publicUrl: 'https://public.blob.test/photos/flag-test.jpg', width: 800, height: 600 })
      .returning();
    expect(((await view(null, id)).body.photo as { id: string }).id).toBe(photo!.id);
    // A fresh address block per run: the per-browser daily flag limit is kept in the shared dev database.
    const net = `10.77.${Math.floor(Math.random() * 250)}.`;
    const flag = (who: Walker | null, host: string, target = photo!.id) => call(who, 'POST', `/api/photos/${target}/flags`, { reason: 'person' }, { ip: net + host });

    // Unknown photos, pending photos and repeats get the same answer as a real flag.
    const unknown = await flag(null, '1', randomUUID());
    expect([unknown.status, await unknown.json()]).toEqual([202, { received: true }]);
    expect((await flag(null, '2')).status).toBe(202);
    expect((await flag(null, '2')).status).toBe(202); // same browser again: one flag
    expect((await flag(null, '3')).status).toBe(202); // 0.5 + 0.5: not enough
    expect((await db.select().from(photos).where(eq(photos.id, photo!.id)))[0]!.hiddenAt).toBeNull();
    expect(await db.select().from(photoFlags).where(eq(photoFlags.photoId, photo!.id))).toHaveLength(2);
    expect((await flag(neighbour, '4')).status).toBe(202); // an established account: 1 more
    expect((await db.select().from(photos).where(eq(photos.id, photo!.id)))[0]!.hiddenAt).not.toBeNull();
    expect((await view(null, id)).body.photo).toBeNull();
    expect(await audit(`photo:${photo!.id}`)).toEqual([expect.objectContaining({ action: 'photo.hidden_by_flags' })]);

    // The queue shows it; keeping it clears the flags, taking it down deletes the public file.
    const queue = (await (await call(moderator, 'GET', '/api/moderation/queue')).json()) as { flagged: { id: string; hidden: boolean; people: number }[] };
    expect(queue.flagged.find((f) => f.id === photo!.id)).toMatchObject({ hidden: true, people: 3 });
    expect((await call(neighbour, 'POST', `/api/moderation/photos/${photo!.id}/flags`, { decision: 'keep' })).status).toBe(403);
    expect((await call(moderator, 'POST', `/api/moderation/photos/${photo!.id}/flags`, { decision: 'keep' })).status).toBe(200);
    expect((await view(null, id)).body.photo).not.toBeNull();
    await flag(passer, '5');
    expect((await call(moderator, 'POST', `/api/moderation/photos/${photo!.id}/flags`, { decision: 'remove' })).status).toBe(200);
    expect((await db.select().from(photos).where(eq(photos.id, photo!.id)))[0]).toMatchObject({ status: 'rejected', publicUrl: null });
    expect(pub.has('photos/flag-test.jpg')).toBe(false);
    expect((await audit(`photo:${photo!.id}`)).map((r) => r.action).sort()).toEqual(
      ['moderation.photo_flags_clear', 'moderation.photo_takedown', 'photo.hidden_by_flags'],
    );
  });

  test('flagging is rate limited per browser', async () => {
    resetLocalCounters();
    const ip = `10.78.${Math.floor(Math.random() * 250)}.9`;
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await call(null, 'POST', `/api/photos/${randomUUID()}/flags`, { reason: 'private' }, { ip })).status;
    expect(last).toBe(429);
  });

  test('a moderator merges a duplicate: votes and photos follow, the audit log records it, no loops', async () => {
    const keep = await pin(neighbour, 'flooding', offset(2000)); // trusted: open
    const dup = await pin(reporter, 'flooding', offset(2040)); // 40 m away: not merged automatically
    expect(dup.id).not.toBe(keep.id);
    // On the duplicate: a passer said "still there", and the kept report's own reporter answered too.
    expect(await vote(passer, dup.id, 'yes', offset(2040))).toMatchObject({ counted: true });
    expect(await vote(neighbour, dup.id, 'yes', offset(2040))).toMatchObject({ counted: true });
    expect((await row(dup.id)).status).toBe('open');
    const sent = await dispatch(new Request(`http://localhost:4173/api/reports/${dup.clientId}/photo`, {
      method: 'PUT', headers: { origin: 'http://localhost:4173', 'content-type': 'image/jpeg', cookie: reporter.cookie, 'x-real-ip': '10.9.8.6' },
      body: jpeg() as BodyInit,
    }), routes, { db });
    expect(sent.status).toBe(201);

    const queue = (await (await call(moderator, 'GET', '/api/moderation/queue')).json()) as {
      pairs: { a: { id: string }; b: { id: string }; apart: number }[];
    };
    const pair = queue.pairs.find((p) => [p.a.id, p.b.id].sort().join() === [keep.id, dup.id].sort().join())!;
    expect(pair.apart).toBeGreaterThan(30);
    expect(JSON.stringify(pair)).not.toContain(reporter.id);

    const merge = (who: Walker, from: string, into: string) => call(who, 'POST', `/api/moderation/reports/${from}/merge`, { into });
    expect((await merge(neighbour, dup.id, keep.id)).status).toBe(403);
    expect((await merge(moderator, dup.id, dup.id)).status).toBe(422);
    const other = await pin(passer, 'construction', offset(2010));
    expect((await merge(moderator, other.id, keep.id)).status).toBe(422); // a different kind of problem
    const res = await merge(moderator, dup.id, keep.id);
    expect(res.status).toBe(200);

    expect(await row(dup.id)).toMatchObject({ status: 'merged', mergedInto: keep.id });
    const votes = await db.select().from(reportVotes).where(inArray(reportVotes.reportId, [keep.id, dup.id]));
    // The passer's vote moved, the duplicate's reporter counts once, the kept report's reporter gets none.
    expect(votes.every((v) => v.reportId === keep.id)).toBe(true);
    expect(votes.map((v) => v.userId).sort()).toEqual([passer.id, reporter.id].sort());
    expect(votes.find((v) => v.userId === reporter.id)).toMatchObject({ kind: 'still_there', weight: 0.5 });
    const [moved] = await db.select().from(photos).where(eq(photos.reportId, keep.id));
    expect(moved).toMatchObject({ status: 'pending' });
    expect(await audit(`report:${dup.id}`)).toEqual([
      expect.objectContaining({ action: 'moderation.report_merge', details: expect.objectContaining({ into: keep.id, photo: 'moved' }) }),
    ]);
    // The duplicate's page now points at the kept report; merging again, or into the merged one, is refused.
    expect((await view(null, dup.id)).body).toEqual({ moved_to: keep.id });
    expect((await merge(moderator, dup.id, keep.id)).status).toBe(409);
    expect((await merge(moderator, keep.id, dup.id)).status).toBe(409);
    // The duplicate's reporter is told: their pin now shows "Updated" on the kept report.
    const mine = ((await (await call(reporter, 'GET', '/api/me/reports')).json()) as { reports: { id: string; changed: boolean; joined: boolean }[] }).reports;
    expect(mine.find((r) => r.id === keep.id)).toMatchObject({ changed: true, joined: true });
  });
});
