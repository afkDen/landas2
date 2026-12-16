import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { reports, roles, users, weatherOverrides } from '../../db/schema.js';
import { createSession } from '../auth/sessions.js';
import { newHandle } from '../crypto.js';
import { dispatch } from '../http/router.js';
import { routes } from '../routes.js';
import { apiRequest, appDb, hasOwner, rawAs } from '../test/env.js';

/**
 * Rain-mode overrides and reported floods on the Neon dev branch (skipped without it). Two demo jurisdictions are
 * seeded with the owner role (app_rw may only read jurisdictions) and removed afterwards.
 */
describe.skipIf(!hasOwner)('weather overrides and reported floods (dev database)', () => {
  const db = hasOwner ? appDb() : (undefined as never);
  const owner = hasOwner ? rawAs('DATABASE_URL_UNPOOLED') : (undefined as never);
  const suffix = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  const ERMITA = `9901${suffix}`; // demo code inside cell 145_1209
  const CEBU = `9902${suffix}`; // demo code far away
  const userIds: string[] = [];
  const reportIds: string[] = [];
  let modCookie = '';
  let otherCookie = '';
  let walkerCookie = '';
  const cookieOf = (c: string) => c.split(';')[0]!;
  // The local fixture stands in for the weather service: always dry.
  process.env.WEATHER_UPSTREAM = 'fixture';

  beforeAll(async () => {
    await owner`insert into jurisdictions (psgc_code, name, level, is_demo, geom) values
      (${ERMITA}, 'Demo Ermita', 'bgy', true, st_multi(st_makeenvelope(120.975, 14.575, 120.99, 14.59, 4326))),
      (${CEBU}, 'Demo Cebu', 'bgy', true, st_multi(st_makeenvelope(123.89, 10.29, 123.91, 10.31, 4326)))`;
    const mk = async (role?: { role: 'moderator' | 'lgu_officer'; psgc: string }) => {
      const [u] = await db.insert(users).values({ handle: newHandle() }).returning();
      userIds.push(u!.id);
      if (role) await db.insert(roles).values({ userId: u!.id, role: role.role, psgcCode: role.psgc });
      return cookieOf((await createSession(db, u!.id, { fresh: true })).cookie);
    };
    modCookie = await mk({ role: 'lgu_officer', psgc: ERMITA });
    otherCookie = await mk({ role: 'moderator', psgc: CEBU });
    walkerCookie = await mk();
  });

  afterAll(async () => {
    await db.delete(weatherOverrides).where(inArray(weatherOverrides.psgcCode, [ERMITA, CEBU])).catch(() => undefined);
    if (reportIds.length) await db.delete(reports).where(inArray(reports.id, reportIds)).catch(() => undefined);
    if (userIds.length) await db.delete(users).where(inArray(users.id, userIds)).catch(() => undefined);
    await owner`delete from jurisdictions where psgc_code in (${ERMITA}, ${CEBU})`.catch(() => undefined);
  });

  const call = (method: string, path: string, cookie?: string, body?: unknown) =>
    dispatch(apiRequest(method, path, { cookie, body }), routes, { db });
  const weather = async () => (await call('GET', '/api/weather?cell=145_1209')).json();

  test('an LGU officer turns rain mode on for their area; walkers there see it; it can end early', async () => {
    expect(await weather()).toMatchObject({ source: 'weather', rain: false });

    const set = await call('POST', '/api/weather/overrides', modCookie, { psgcCode: ERMITA, mode: 'rain', hours: 2 });
    expect(set.status).toBe(201);
    const { id } = await set.json();
    const on = await weather();
    expect(on).toMatchObject({ source: 'override', rain: true, override: { mode: 'rain', by: 'lgu' } });

    const list = await (await call('GET', '/api/weather/overrides', modCookie)).json();
    expect(list.overrides.map((o: { id: string }) => o.id)).toContain(id);

    expect((await call('DELETE', `/api/weather/overrides/${id}`, modCookie, {})).status).toBe(200);
    expect(await weather()).toMatchObject({ source: 'weather', rain: false });
  });

  test('outside their jurisdiction, or without a role, it is refused', async () => {
    expect((await call('POST', '/api/weather/overrides', otherCookie, { psgcCode: ERMITA, mode: 'rain', hours: 1 })).status).toBe(403);
    expect((await call('POST', '/api/weather/overrides', walkerCookie, { psgcCode: ERMITA, mode: 'rain', hours: 1 })).status).toBe(403);
    expect((await call('POST', '/api/weather/overrides', modCookie, { psgcCode: ERMITA, mode: 'rain', hours: 500 })).status).toBe(422);
    const rows = await db.select().from(weatherOverrides).where(eq(weatherOverrides.psgcCode, ERMITA));
    expect(rows.every((r) => r.until.getTime() <= Date.now())).toBe(true);
  });

  test('active flood reports in and near the cell come with the answer; cleared ones do not', async () => {
    const [active] = await db.insert(reports).values({ category: 'flooding', tier: 'temporary', expiresAt: new Date(Date.now() + 60000), geom: { x: 120.9832, y: 14.5791 } }).returning();
    const [gone] = await db.insert(reports).values({ category: 'flooding', tier: 'temporary', expiresAt: new Date(Date.now() + 60000), geom: { x: 120.9841, y: 14.5795 }, closedAt: new Date() }).returning();
    const [other] = await db.insert(reports).values({ category: 'broken_surface', tier: 'temporary', expiresAt: new Date(Date.now() + 60000), geom: { x: 120.9845, y: 14.5799 } }).returning();
    reportIds.push(active!.id, gone!.id, other!.id);
    const w = await weather();
    expect(w.floods).toContainEqual({ lon: 120.9832, lat: 14.5792 });
    expect(w.floods).not.toContainEqual({ lon: 120.984, lat: 14.5796 });
    expect(w.floods).not.toContainEqual({ lon: 120.9844, lat: 14.58 });
  });
});
