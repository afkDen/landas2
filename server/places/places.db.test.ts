import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { facilities, roles, stations, users } from '../../db/schema.js';
import { createSession } from '../auth/sessions.js';
import { newHandle } from '../crypto.js';
import { dispatch } from '../http/router.js';
import { resetLocalCounters } from '../ratelimit.js';
import { routes } from '../routes.js';
import { apiRequest, appDb, hasOwner, rawAs } from '../test/env.js';

/**
 * Station facility status on the Neon dev branch (skipped without it). The station's own jurisdiction (Quezon City
 * under NCR) is seeded as demo rows with the owner role when the table does not have it yet, and removed afterwards.
 */
describe.skipIf(!hasOwner)('station facility status (dev database)', () => {
  const db = hasOwner ? appDb() : (undefined as never);
  const owner = hasOwner ? rawAs('DATABASE_URL_UNPOOLED') : (undefined as never);
  const NCR = '1300000000';
  const QC = '1381300000';
  const IN_SCOPE = 'mrt3-north-avenue'; // Quezon City
  const OUT_OF_SCOPE = 'lrt1-doroteo-jose'; // Manila
  const seeded: string[] = [];
  const userIds: string[] = [];
  let walker = '';
  let manager = '';
  let newcomer = '';
  const cookieOf = (c: string) => c.split(';')[0]!;
  const call = (method: string, path: string, cookie?: string, body?: unknown) => dispatch(apiRequest(method, path, { cookie, body }), routes, { db });
  const status = async (slug: string, cookie?: string) => (await call('GET', `/api/stations/${slug}/status`, cookie)).json();

  beforeAll(async () => {
    resetLocalCounters();
    for (const [code, name, level, parent] of [
      [NCR, 'Demo NCR', 'reg', null],
      [QC, 'Demo Quezon City', 'city', NCR],
    ] as const) {
      const rows = (await owner`insert into jurisdictions (psgc_code, name, level, parent, is_demo)
        values (${code}, ${name}, ${level}, ${parent}, true) on conflict do nothing returning psgc_code`) as { psgc_code: string }[];
      if (rows.length) seeded.push(code);
    }
    const mk = async (role?: string, createdAt = new Date(Date.now() - 3 * 864e5)) => {
      const [u] = await db.insert(users).values({ handle: newHandle(), isDemo: true, createdAt }).returning();
      userIds.push(u!.id);
      if (role) await db.insert(roles).values({ userId: u!.id, role: 'venue_manager', psgcCode: role });
      return cookieOf((await createSession(db, u!.id, { fresh: true })).cookie);
    };
    walker = await mk();
    manager = await mk(QC);
    newcomer = await mk(undefined, new Date());
    await db.delete(stations).where(inArray(stations.slug, [IN_SCOPE, OUT_OF_SCOPE]));
  });

  afterAll(async () => {
    await db.delete(stations).where(inArray(stations.slug, [IN_SCOPE, OUT_OF_SCOPE])).catch(() => undefined);
    if (userIds.length) await db.delete(users).where(inArray(users.id, userIds)).catch(() => undefined);
    for (const code of [...seeded].reverse()) await owner`delete from jurisdictions where psgc_code = ${code}`.catch(() => undefined);
  });

  test('anyone can read status; nothing reported reads as no rows; unknown station is 404', async () => {
    const s = await status(IN_SCOPE);
    expect(s).toMatchObject({ facilities: {}, signedIn: false, canManage: false });
    expect((await call('GET', '/api/stations/not-a-station/status')).status).toBe(404);
  });

  test('a signed-in walker says an elevator works; no user id is kept; signed-out walkers cannot', async () => {
    expect((await call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-1/report`, undefined, { status: 'working' })).status).toBe(401);
    const res = await call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-1/report`, walker, { status: 'working' });
    expect(res.status).toBe(201);
    const s = await status(IN_SCOPE, walker);
    expect(s.signedIn).toBe(true);
    expect(s.canManage).toBe(false);
    expect(s.facilities['elevator-1']).toMatchObject({ status: 'working', source: 'walker' });
    const [row] = await db.select().from(facilities).where(inArray(facilities.key, [`${IN_SCOPE}/elevator-1`]));
    expect(row!.updatedBy).toBeNull();
    // A facility the station does not have, and a status walkers may not set.
    expect((await call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-9/report`, walker, { status: 'working' })).status).toBe(404);
    expect((await call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-1/report`, walker, { status: 'planned_closure' })).status).toBe(422);
  });

  test('a walker cannot use the station staff update', async () => {
    expect((await call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-1/manage`, walker, { status: 'out_of_order' })).status).toBe(403);
  });

  test('a venue manager in scope sets status and planned repairs, with an audit entry', async () => {
    expect((await status(IN_SCOPE, manager)).canManage).toBe(true);
    const from = new Date(Date.now() + 2 * 864e5).toISOString();
    const until = new Date(Date.now() + 4 * 864e5).toISOString();
    const res = await call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-1/manage`, manager, { status: 'out_of_order', plannedFrom: from, plannedUntil: until });
    expect(res.status).toBe(200);
    const f = (await status(IN_SCOPE)).facilities['elevator-1'];
    expect(f).toMatchObject({ status: 'out_of_order', source: 'venue_manager', plannedFrom: from, plannedUntil: until });
    const audit = (await owner`select action, role from audit_log where target = ${`facility:${IN_SCOPE}/elevator-1`} order by id desc limit 1`) as {
      action: string;
      role: string;
    }[];
    expect(audit[0]).toMatchObject({ action: 'facility.update', role: 'venue_manager' });
    // Repairs that started earlier today read as closed, and the status set before is kept.
    const started = new Date(Date.now() - 3 * 3600e3).toISOString();
    expect((await call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-1/manage`, manager, { plannedFrom: started, plannedUntil: until })).status).toBe(200);
    expect((await status(IN_SCOPE)).facilities['elevator-1']).toMatchObject({ status: 'out_of_order', plannedFrom: started, plannedUntil: until });
    // Clearing repairs.
    expect((await call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-1/manage`, manager, { plannedFrom: null, plannedUntil: null })).status).toBe(200);
    expect((await status(IN_SCOPE)).facilities['elevator-1']).toMatchObject({ plannedFrom: null, plannedUntil: null });
  });

  test('a walker cannot replace what station staff said today, and a day-old staff status gives way', async () => {
    const report = (cookie: string, s: string) => call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-1/report`, cookie, { status: s });
    const now = async () => (await status(IN_SCOPE)).facilities['elevator-1'];
    await call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-1/manage`, manager, { status: 'out_of_order' });
    expect((await report(walker, 'working')).status).toBe(201);
    expect(await now()).toMatchObject({ status: 'out_of_order', source: 'venue_manager' });

    const key = `${IN_SCOPE}/elevator-1`;
    await db.update(facilities).set({ updatedAt: new Date(Date.now() - 25 * 3600e3) }).where(inArray(facilities.key, [key]));
    // An account made today is thanked, and nothing changes.
    expect((await report(newcomer, 'working')).status).toBe(201);
    expect(await now()).toMatchObject({ status: 'out_of_order', source: 'venue_manager' });
    expect((await report(walker, 'working')).status).toBe(201);
    expect(await now()).toMatchObject({ status: 'working', source: 'walker' });

    const from = new Date(Date.now() - 3600e3);
    const until = new Date(Date.now() + 864e5);
    await db.update(facilities).set({ status: 'out_of_order', plannedFrom: from, plannedUntil: until }).where(inArray(facilities.key, [key]));
    await report(walker, 'working');
    expect(await now()).toMatchObject({ status: 'out_of_order' });
    await db.update(facilities).set({ plannedFrom: null, plannedUntil: null }).where(inArray(facilities.key, [key]));
  });

  test('a venue manager cannot set repairs in the past, half a window, or outside their city', async () => {
    const past = new Date(Date.now() - 864e5).toISOString();
    const pastEnd = new Date(Date.now() - 3600e3).toISOString();
    expect((await call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-1/manage`, manager, { plannedFrom: past, plannedUntil: pastEnd })).status).toBe(422);
    expect((await call('POST', `/api/stations/${IN_SCOPE}/facilities/elevator-1/manage`, manager, { plannedFrom: past })).status).toBe(422);
    expect((await status(OUT_OF_SCOPE, manager)).canManage).toBe(false);
    expect((await call('POST', `/api/stations/${OUT_OF_SCOPE}/facilities/elevator-1/manage`, manager, { status: 'working' })).status).toBe(403);
  });
});
