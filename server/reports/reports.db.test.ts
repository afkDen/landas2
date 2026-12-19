import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { photos, reportVotes, reports, roles, users } from '../../db/schema.js';
import { LIFESPAN_H } from '../../src/reports/rules.js';
import { createSession } from '../auth/sessions.js';
import { newHandle, sha256Hex } from '../crypto.js';
import { dispatch } from '../http/router.js';
import { routes } from '../routes.js';
import { apiRequest, appDb, hasDb, rawAs } from '../test/env.js';
import { exifSegment, jpeg } from './photo-bytes.test-util.js';
import { type PhotoStore, usePhotoStore, vercelPhotoStore } from './photos.js';

/**
 * The report lifecycle against the real database (AC14, AC15): merge, votes that count and votes that are ignored,
 * the self-vote ban in the database itself, private-until-approved photos and the moderator's decision.
 * Blob storage is an in-memory store here; the real store is only reached through the same interface.
 */

const day = 24 * 3600_000;
// Each run uses its own spot so parallel or repeated runs never merge into each other's reports.
const base = { lon: 121.02 + Math.random() * 0.02, lat: 14.55 + Math.random() * 0.02 };
const offset = (metersNorth: number) => ({ lon: base.lon, lat: base.lat + metersNorth / 111_320 });

function memoryStore() {
  const priv = new Map<string, Uint8Array>();
  const pub = new Map<string, Uint8Array>();
  const store: PhotoStore = {
    putPrivate: async (path, bytes) => (priv.set(path, bytes), path),
    readPrivate: async (path) => priv.get(path) ?? null,
    putPublic: async (path, bytes) => (pub.set(path, bytes), `https://public.blob.test/${path}`),
    deletePrivate: async (path) => void priv.delete(path),
    deletePublic: async (url) => void pub.delete(url.replace('https://public.blob.test/', '')),
  };
  return { store, priv, pub };
}

describe.skipIf(!hasDb)('report lifecycle (dev database)', () => {
  const db = hasDb ? appDb() : (undefined as never);
  const cleanup: (() => Promise<unknown>)[] = [];
  const mem = memoryStore();
  type Walker = { id: string; cookie: string };
  let reporter: Walker, neighbour: Walker, newcomer: Walker, moderator: Walker;

  async function walker(opts: { trust?: number; ageMs?: number; role?: 'moderator' } = {}): Promise<Walker> {
    const [u] = await db
      .insert(users)
      .values({ handle: newHandle(), trust: opts.trust ?? 0, createdAt: new Date(Date.now() - (opts.ageMs ?? 2 * day)) })
      .returning();
    cleanup.push(() => db.delete(users).where(eq(users.id, u!.id)));
    if (opts.role) await db.insert(roles).values({ userId: u!.id, role: opts.role });
    const cookie = (await createSession(db, u!.id)).cookie.split(';')[0]!;
    return { id: u!.id, cookie };
  }

  const call = (who: Walker, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    dispatch(apiRequest(method, path, { cookie: who.cookie, body, headers }), routes, { db });

  async function pin(who: Walker, hazard: string, at = base) {
    const clientId = randomUUID();
    const res = await call(
      who, 'POST', '/api/reports',
      { client_id: clientId, kind: 'quick_pin', hazard, ...at, created_at: new Date().toISOString() },
      { 'x-report-publisher': sha256Hex('outbox:' + who.id) },
    );
    const json = (await res.json()) as { id: string };
    if (json.id) cleanup.push(() => db.delete(reports).where(eq(reports.id, json.id)));
    return { res, clientId, id: json.id };
  }

  const vote = (who: Walker, id: string, answer: 'yes' | 'no', at = base) =>
    call(who, 'POST', `/api/reports/${id}/votes`, { answer, ...at }).then(async (r) => ({ status: r.status, ...((await r.json()) as { counted: boolean }) }));

  const upload = (who: Walker, clientId: string, bytes: Uint8Array, type = 'image/jpeg') =>
    dispatch(
      new Request(`http://localhost:4173/api/reports/${clientId}/photo`, {
        method: 'PUT',
        headers: { origin: 'http://localhost:4173', 'content-type': type, cookie: who.cookie, 'x-real-ip': '10.9.8.7' },
        body: bytes as BodyInit,
      }),
      routes,
      { db },
    );

  const row = async (id: string) => (await db.select().from(reports).where(eq(reports.id, id)))[0]!;

  beforeAll(async () => {
    usePhotoStore(mem.store);
    reporter = await walker({ trust: 0 });
    neighbour = await walker({ trust: 10, ageMs: 30 * day });
    newcomer = await walker({ trust: 10, ageMs: 3600_000 });
    moderator = await walker({ role: 'moderator', ageMs: 30 * day });
  });
  afterEach(() => vi.unstubAllEnvs());
  afterAll(async () => {
    usePhotoStore(vercelPhotoStore);
    for (const fn of cleanup.reverse()) await fn().catch(() => undefined);
  });

  test('a new reporter goes live as unconfirmed; ignored votes leave no trace; a nearby yes confirms and extends it', async () => {
    const { res, id } = await pin(reporter, 'blocked_sidewalk');
    expect(res.status).toBe(201);
    const fresh = await row(id);
    expect(fresh.status).toBe('unconfirmed');
    expect(fresh.trustedOrigin).toBe(false);

    // Public map read: coarse place and plain facts only.
    const cell = `${Math.floor(base.lat * 10)}_${Math.floor(base.lon * 10)}`;
    const listed = (await (await dispatch(apiRequest('GET', `/api/reports?cell=${cell}`), routes, { db })).json()) as {
      reports: Record<string, unknown>[];
    };
    const mine = listed.reports.find((r) => r.id === id)!;
    expect(Object.keys(mine).sort()).toEqual(['confirmed', 'hazard', 'id', 'lasting', 'lat', 'lon']);
    expect(mine.confirmed).toBe(false);

    expect(await vote(reporter, id, 'yes')).toEqual({ status: 200, received: true, counted: false });
    expect(await vote(newcomer, id, 'yes')).toEqual({ status: 200, received: true, counted: false });
    expect(await vote(neighbour, id, 'yes', offset(200))).toEqual({ status: 200, received: true, counted: false });
    expect(await db.select().from(reportVotes).where(eq(reportVotes.reportId, id))).toHaveLength(0);

    const before = (await db.select().from(users).where(eq(users.id, reporter.id)))[0]!.trust;
    expect(await vote(neighbour, id, 'yes', offset(10))).toMatchObject({ counted: true });
    const confirmed = await row(id);
    expect(confirmed.status).toBe('open');
    expect(confirmed.expiresAt!.getTime()).toBeGreaterThan(fresh.expiresAt!.getTime());
    expect(confirmed.expiresAt!.getTime() - Date.now()).toBeLessThanOrEqual(LIFESPAN_H.blocked_sidewalk * 3600_000 + 60_000);
    const [stored] = await db.select().from(reportVotes).where(eq(reportVotes.reportId, id));
    expect(stored).toMatchObject({ userId: neighbour.id, kind: 'still_there', weight: 1 });
    expect((await db.select().from(users).where(eq(users.id, reporter.id)))[0]!.trust).toBe(before + 1);

    // The database refuses a reporter's own vote even if application code were bypassed.
    await expect(db.insert(reportVotes).values({ reportId: id, userId: reporter.id, kind: 'still_there' })).rejects.toThrow();

    // A "cleared" answer from someone nearby ends a reported (not trusted) problem.
    expect(await vote(neighbour, id, 'no', offset(5))).toMatchObject({ counted: true });
    const ended = await row(id);
    expect(ended.status).toBe('cleared');
    expect(ended.closedAt).not.toBeNull();
  });

  test('a second pin of the same problem close by joins the first and counts as a confirmation', async () => {
    const first = await pin(reporter, 'light_out', offset(300));
    const second = await pin(neighbour, 'light_out', offset(310));
    expect(second.res.status).toBe(201);
    expect(second.id).toBe(first.id);
    const joined = await db.select().from(reports).where(eq(reports.mergedInto, first.id));
    expect(joined).toHaveLength(1);
    cleanup.push(() => db.delete(reports).where(eq(reports.id, joined[0]!.id)));
    expect((await row(first.id)).status).toBe('open');

    // A different problem at the same spot stays separate.
    const other = await pin(neighbour, 'construction', offset(310));
    expect(other.id).not.toBe(first.id);
  });

  test('a lasting problem changes the map only after a moderator or enough weighted confirmations', async () => {
    const { id } = await pin(reporter, 'no_curb_ramp', offset(600));
    expect((await row(id)).status).toBe('pending');
    expect(await vote(neighbour, id, 'yes', offset(605))).toMatchObject({ counted: true });
    expect((await row(id)).status).toBe('pending'); // weight 1 from one person is not enough

    expect((await call(neighbour, 'POST', `/api/moderation/reports/${id}`, { decision: 'verify' })).status).toBe(403);
    const res = await call(moderator, 'POST', `/api/moderation/reports/${id}`, { decision: 'verify' });
    expect(res.status).toBe(200);
    const verified = await row(id);
    expect(verified.status).toBe('verified');
    expect(verified.verifiedAt).not.toBeNull();
    const page = await rawAs('DATABASE_URL_APP')`select * from audit_log_page(null, 50)`;
    expect(page.filter((r) => r.target === `report:${id}` && r.action === 'moderation.report_verify')).toHaveLength(1);
  });

  test('photos stay private until a moderator approves them; metadata and second photos are refused', async () => {
    const { clientId, id } = await pin(reporter, 'broken_surface', offset(900));

    expect((await upload(reporter, clientId, jpeg({ extra: [exifSegment] }))).status).toBe(422);
    expect(mem.priv.size + mem.pub.size).toBe(0);
    expect((await upload(neighbour, clientId, jpeg())).status).toBe(404); // someone else's pin

    const sent = await upload(reporter, clientId, jpeg());
    expect(sent.status).toBe(201);
    expect(mem.priv.size).toBe(1);
    expect(mem.pub.size).toBe(0);
    // Sending it again (a lost reply) is a repeat; a photo from someone whose pin joined this report is not kept.
    const again = await upload(reporter, clientId, jpeg());
    expect([again.status, ((await again.json()) as { code: string }).code]).toEqual([409, 'bad_request']);
    const joined = await pin(neighbour, 'broken_surface', offset(905));
    expect(joined.id).toBe(id);
    const [merged] = await db.select().from(reports).where(eq(reports.mergedInto, id));
    cleanup.push(() => db.delete(reports).where(eq(reports.id, merged!.id)));
    const theirs = await upload(neighbour, joined.clientId, jpeg());
    expect([theirs.status, ((await theirs.json()) as { code: string }).code]).toEqual([409, 'photo_exists']);
    expect(mem.priv.size).toBe(1);

    const [photo] = await db.select().from(photos).where(eq(photos.reportId, id));
    expect(photo).toMatchObject({ status: 'pending', publicUrl: null, width: 800, height: 600, contentType: 'image/jpeg' });
    expect(photo!.privateKey).toMatch(/^pending\/[0-9a-f]{16}-[0-9a-f-]{36}\.jpg$/);

    // Only moderators see the queue and the private photo.
    expect((await call(neighbour, 'GET', '/api/moderation/queue')).status).toBe(403);
    const queue = (await (await call(moderator, 'GET', '/api/moderation/queue')).json()) as { photos: Record<string, unknown>[] };
    const item = queue.photos.find((p) => p.id === photo!.id)!;
    expect(item).toMatchObject({ hazard: 'broken_surface', band: 'new' });
    expect(JSON.stringify(item)).not.toContain(reporter.id);
    const proxied = await call(moderator, 'GET', `/api/moderation/photos/${photo!.id}`);
    expect(proxied.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await proxied.arrayBuffer())).toEqual(jpeg());

    // Approval needs the moderator's statement that no face or plate shows.
    expect((await call(moderator, 'POST', `/api/moderation/photos/${photo!.id}`, { decision: 'approve' })).status).toBe(422);
    expect((await call(moderator, 'POST', `/api/moderation/photos/${photo!.id}`, { decision: 'approve', checked: true })).status).toBe(200);
    const [approved] = await db.select().from(photos).where(eq(photos.id, photo!.id));
    expect(approved).toMatchObject({ status: 'approved', privateKey: null });
    expect(approved!.publicUrl).toMatch(/^https:\/\/public\.blob\.test\/photos\/[0-9a-f-]{36}\.jpg$/);
    expect(mem.priv.size).toBe(0);
    expect(mem.pub.size).toBe(1);
  });

  test('a rejected photo is deleted from the private store and never made public', async () => {
    const { clientId, id } = await pin(reporter, 'flooding', offset(1200));
    mem.pub.clear();
    expect((await upload(reporter, clientId, jpeg())).status).toBe(201);
    const [photo] = await db.select().from(photos).where(eq(photos.reportId, id));
    expect((await call(moderator, 'POST', `/api/moderation/photos/${photo!.id}`, { decision: 'reject' })).status).toBe(200);
    const [rejected] = await db.select().from(photos).where(eq(photos.id, photo!.id));
    expect(rejected).toMatchObject({ status: 'rejected', privateKey: null, publicUrl: null });
    expect(mem.priv.size).toBe(0);
    expect(mem.pub.size).toBe(0);
  });

  test('without the private store, uploads fail closed and nothing is written', async () => {
    usePhotoStore(vercelPhotoStore);
    vi.stubEnv('BLOB_PRIVATE_READ_WRITE_TOKEN', '');
    try {
      const { clientId, id } = await pin(reporter, 'construction', offset(1500));
      expect((await upload(reporter, clientId, jpeg())).status).toBe(503);
      expect(await db.select().from(photos).where(inArray(photos.reportId, [id]))).toHaveLength(0);
    } finally {
      usePhotoStore(mem.store);
    }
  });

  test('my reports show plain states, never ids of other people', async () => {
    const res = await call(reporter, 'GET', '/api/me/reports');
    const body = (await res.json()) as { reports: { state: string; day: string; photo: string; joined: boolean }[] };
    expect(body.reports.length).toBeGreaterThan(0);
    for (const r of body.reports) {
      expect(['review', 'live', 'checking', 'confirmed', 'ended', 'declined']).toContain(r.state);
      expect(r.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(JSON.stringify(body)).not.toContain(neighbour.id);
  });
});
