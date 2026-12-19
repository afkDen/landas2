import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { reports, roles, users } from '../../db/schema.js';
import { createSession } from '../auth/sessions.js';
import { newHandle } from '../crypto.js';
import { dispatch } from '../http/router.js';
import { routes } from '../routes.js';
import { apiRequest, appDb, hasOwner, rawAs } from '../test/env.js';
import { LABEL } from './export.js';
import { CELL_DEG } from './rules.js';

/**
 * The console against the dev database (SPEC AC21; THREAT_MODEL V6, C4, C5, C6): jurisdiction scope, the five-people
 * rule with hidden squares counted, no personal data in any console response or export, the repair steps with walker
 * confirmation, and what the console database role may read. Uses demo jurisdictions (area numbers starting 99,
 * which no real place has) made with the owner role and deleted at the end, with every account and report.
 */

const day = 24 * 3600_000;
const rnd = (n: number) => Math.floor(Math.random() * n);
// A clear patch of the grid no other test uses; each run picks its own squares.
const gx = Math.floor((121.3 + rnd(400) * CELL_DEG) / CELL_DEG);
const gy = Math.floor((13.2 + rnd(200) * CELL_DEG) / CELL_DEG);
const centre = (dx: number, dy: number) => ({ lon: (gx + dx + 0.5) * CELL_DEG, lat: (gy + dy + 0.5) * CELL_DEG });
const box = (x0: number, y0: number, x1: number, y1: number) =>
  `MULTIPOLYGON(((${x0} ${y0},${x1} ${y0},${x1} ${y1},${x0} ${y1},${x0} ${y0})))`;

describe.skipIf(!hasOwner)('LGU/PDAO console (dev database)', () => {
  const db = hasOwner ? appDb() : (undefined as never);
  const owner = hasOwner ? rawAs('DATABASE_URL_UNPOOLED') : (undefined as never);
  const tag = String(rnd(1e8)).padStart(8, '0');
  const A = `99${tag}`;
  const A1 = `98${tag}`;
  const B = `97${tag}`;
  type Person = { id: string; handle: string; cookie: string };
  const people: Person[] = [];
  const reportIds: string[] = [];
  let officerA: Person, officerB: Person, walker: Person, reviewer: Person, admin: Person;
  let barrier: string;

  async function person(opts: { trust?: number; role?: 'lgu_officer' | 'moderator' | 'admin'; code?: string | null } = {}) {
    const [u] = await db
      .insert(users)
      .values({ handle: newHandle(), trust: opts.trust ?? 10, createdAt: new Date(Date.now() - 30 * day) })
      .returning();
    if (opts.role) await db.insert(roles).values({ userId: u!.id, role: opts.role, psgcCode: opts.code ?? null });
    const p = { id: u!.id, handle: u!.handle, cookie: (await createSession(db, u!.id)).cookie.split(';')[0]! };
    people.push(p);
    return p;
  }
  const call = (who: Person | null, method: string, path: string, body?: unknown) =>
    dispatch(apiRequest(method, path, { cookie: who?.cookie, body }), routes, { db });
  const read = async (who: Person, path: string) => {
    const res = await call(who, 'GET', path);
    return { status: res.status, text: await res.text() };
  };

  async function report(at: { lon: number; lat: number }, by: Person | null, opts: { status?: string; tier?: string; category?: string } = {}) {
    const res = await rawAs('DATABASE_URL_APP')`
      insert into reports (reporter_id, category, tier, status, geom, created_at, verified_at)
      values (${by?.id ?? null}, ${opts.category ?? 'broken_surface'}, ${opts.tier ?? 'permanent'}, ${opts.status ?? 'pending'},
        st_setsrid(st_makepoint(${at.lon}, ${at.lat}), 4326), ${new Date(Date.now() - 3 * day).toISOString()},
        ${opts.status === 'verified' ? new Date(Date.now() - 2 * day).toISOString() : null})
      returning id`;
    reportIds.push(res[0]!.id);
    return res[0]!.id as string;
  }

  beforeAll(async () => {
    // Demo jurisdictions: city A (4 x 4 squares) with one barangay inside it, and city B beside it.
    const [x0, y0] = [gx * CELL_DEG, gy * CELL_DEG];
    await owner.transaction([
      owner`insert into jurisdictions (psgc_code, name, level, parent, geom, is_demo) values
        (${A}, ${'Demo City A (test)'}, 'city', null, st_geomfromtext(${box(x0, y0, x0 + 4 * CELL_DEG, y0 + 4 * CELL_DEG)}, 4326), true),
        (${A1}, ${'Demo Barangay A1 (test)'}, 'bgy', ${A}, st_geomfromtext(${box(x0, y0, x0 + 2 * CELL_DEG, y0 + 2 * CELL_DEG)}, 4326), true),
        (${B}, ${'Demo City B (test)'}, 'city', null, st_geomfromtext(${box(x0 + 4 * CELL_DEG, y0, x0 + 8 * CELL_DEG, y0 + 4 * CELL_DEG)}, 4326), true)`,
    ]);
    officerA = await person({ role: 'lgu_officer', code: A });
    officerB = await person({ role: 'lgu_officer', code: B });
    walker = await person();
    reviewer = await person({ role: 'moderator', code: null });
    admin = await person({ role: 'admin', code: null });

    // Square (0,0) in A1: 6 different reporters. Square (2,2) in A: 3 reporters plus 1 confirmer (4 people, hidden).
    // Square (5,1) in B: 6 reporters.
    for (let i = 0; i < 6; i++) await report(centre(0, 0), await person(), { tier: 'temporary', status: 'open', category: 'blocked_sidewalk' });
    const hiddenIds: string[] = [];
    for (let i = 0; i < 3; i++) hiddenIds.push(await report(centre(2, 2), await person()));
    const confirmer = await person();
    await rawAs('DATABASE_URL_APP')`insert into report_votes (report_id, user_id, kind, weight) values (${hiddenIds[0]}, ${confirmer.id}, 'confirm', 1)`;
    for (let i = 0; i < 6; i++) await report(centre(5, 1), await person());

    // A confirmed barrier in A, with two old "confirm" answers from before any repair.
    barrier = await report(centre(1, 3), await person(), { status: 'verified' });
    for (const v of [await person(), await person()]) {
      await rawAs('DATABASE_URL_APP')`insert into report_votes (report_id, user_id, kind, weight, created_at)
        values (${barrier}, ${v.id}, 'confirm', 1, ${new Date(Date.now() - 2 * day).toISOString()})`;
    }
  }, 120_000);

  afterAll(async () => {
    if (reportIds.length) await db.delete(reports).where(inArray(reports.id, reportIds)).catch(() => undefined);
    if (people.length) await db.delete(users).where(inArray(users.id, people.map((p) => p.id))).catch(() => undefined);
    await owner`delete from jurisdictions where psgc_code in (${A1}, ${A}, ${B})`.catch(() => undefined);
  }, 60_000);

  test('an officer sees only their own area and the areas inside it', async () => {
    const res = await read(officerA, '/api/console/areas');
    expect(res.status).toBe(200);
    const codes = (JSON.parse(res.text) as { areas: { code: string }[] }).areas.map((a) => a.code).sort();
    expect(codes).toEqual([A, A1].sort());
    expect((await read(officerA, `/api/console/areas/${B}`)).status).toBe(403);
    expect((await read(officerB, `/api/console/areas/${A1}`)).status).toBe(403);
    expect((await read(officerA, `/api/console/areas/${A1}`)).status).toBe(200);
  });

  test('walkers and report reviewers without an officer role are refused', async () => {
    expect((await read(walker, `/api/console/areas/${A}`)).status).toBe(403);
    expect((await read(reviewer, '/api/console/areas')).status).toBe(403);
    expect((await call(null, 'GET', '/api/console/areas')).status).toBe(401);
    expect((await read(walker, `/api/console/areas/${A}/export.csv`)).status).toBe(403);
  });

  test('squares show only with 5 or more different people; the rest are counted, never shown', async () => {
    const view = JSON.parse((await read(officerA, `/api/console/areas/${A}`)).text) as {
      cells: { id: string; people: number; place: string | null; top: string }[]; hidden: number;
    };
    expect(view.cells.map((c) => c.id)).toEqual([`${gx}:${gy}`]);
    expect(view.cells[0]).toMatchObject({ people: 5, place: 'Demo Barangay A1 (test)', top: 'blocked_sidewalk' });
    // (2,2) has 4 people; (1,3) the barrier with its reporter and two confirmers: 3 people.
    expect(view.hidden).toBe(2);
    // B's busy square is B's only.
    const b = JSON.parse((await read(officerB, `/api/console/areas/${B}`)).text) as { cells: { id: string }[] };
    expect(b.cells.map((c) => c.id)).toEqual([`${gx + 5}:${gy + 1}`]);
    // The threshold is applied after the filter: one kind leaves the busy square under 5.
    const filtered = JSON.parse((await read(officerA, `/api/console/areas/${A}?category=broken_surface`)).text) as { cells: unknown[]; hidden: number };
    expect(filtered.cells).toEqual([]);
    expect(filtered.hidden).toBe(2);
  });

  test('no console response or export holds anyone\u2019s account, name, vote or trip', async () => {
    const texts = [
      (await read(officerA, '/api/console/areas')).text,
      (await read(officerA, `/api/console/areas/${A}`)).text,
      (await read(officerA, `/api/console/areas/${A}/export.csv`)).text,
      Buffer.from(await (await call(officerA, 'GET', `/api/console/areas/${A}/export.pdf`)).arrayBuffer()).toString('latin1'),
    ];
    for (const text of texts) {
      for (const p of people) {
        expect(text).not.toContain(p.id);
        expect(text).not.toContain(p.handle);
      }
      expect(text).not.toMatch(/reporter_?id|user_?id|"handle"|alias|trust|hatid_|"votes?"|created_?at|segment/i);
    }
    const view = JSON.parse(texts[1]!) as Record<string, unknown> & { barriers: Record<string, unknown>[] };
    expect(Object.keys(view).sort()).toEqual(['area', 'barriers', 'cells', 'hidden', 'since', 'until']);
    expect(Object.keys(view.barriers[0]!).sort()).toEqual(['confirmedOn', 'hazard', 'id', 'lat', 'lon', 'note', 'photo', 'place', 'stage']);
  });

  test('exports carry the label and an export number the audit log keeps', async () => {
    const csv = await call(officerA, 'GET', `/api/console/areas/${A}/export.csv`);
    expect(csv.status).toBe(200);
    expect(csv.headers.get('content-type')).toMatch(/text\/csv/);
    const text = await csv.text();
    expect(text).toContain(LABEL);
    const id = /landas-evidence-\d+-[\d-]+-([0-9a-f]{8})\.csv/.exec(csv.headers.get('content-disposition') ?? '')?.[1];
    expect(id).toBeDefined();
    expect(text).toContain(id);
    const pdf = await call(officerA, 'GET', `/api/console/areas/${A}/export.pdf`);
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect(Buffer.from(await pdf.arrayBuffer()).toString('latin1')).toContain('BP 344 benchmark evidence \\(not a compliance certificate\\)');
    const log = await rawAs('DATABASE_URL_APP')`select * from audit_log_page(null, 200)`;
    const mine = log.filter((r) => r.actor_id === officerA.id);
    expect(mine.some((r) => r.action === 'console.export.csv' && (r.details as { exportId?: string }).exportId === id)).toBe(true);
    expect(mine.some((r) => r.action === 'console.view' && r.target === `psgc:${A}`)).toBe(true);
  });

  test('repairs: officer plans and finishes; only walkers near it make it fixed', async () => {
    const stage = async () =>
      (JSON.parse((await read(officerA, `/api/console/areas/${A}`)).text) as { barriers: { id: string; stage: string }[] }).barriers.find(
        (b) => b.id === barrier,
      )?.stage;
    const act = (who: Person, action: string, note?: string) => call(who, 'POST', '/api/console/repairs', { id: barrier, action, note });
    expect(await stage()).toBe('open');
    // Another area's officer cannot touch it; nobody can skip a step.
    expect((await act(officerB, 'schedule')).status).toBe(404);
    expect((await act(officerA, 'done')).status).toBe(409);
    expect((await act(officerA, 'schedule', 'Work order 7')).status).toBe(200);
    expect(await stage()).toBe('scheduled');
    expect((await act(officerA, 'schedule')).status).toBe(409);
    expect((await act(officerA, 'done')).status).toBe(200);
    expect(await stage()).toBe('checking');

    // Walkers near it answer "It's fixed". The two old confirmations from before the work do not count against them.
    const at = centre(1, 3);
    const vote = (who: Person) =>
      call(who, 'POST', `/api/reports/${barrier}/votes`, { answer: 'no', ...at }).then((r) => r.json() as Promise<{ counted: boolean }>);
    const status = async () => (await rawAs('DATABASE_URL_APP')`select status from reports where id = ${barrier}`)[0]?.status;
    expect(await vote(await person())).toMatchObject({ counted: true });
    expect(await status()).toBe('pending');
    expect(await stage()).toBe('checking');
    expect(await vote(await person())).toMatchObject({ counted: true });
    expect(await status()).toBe('cleared');
    expect(await stage()).toBe('resolved');
    const [rep] = await rawAs('DATABASE_URL_APP')`select status from repairs where report_id = ${barrier}`;
    expect(rep?.status).toBe('resolved');
    // Resolved is final for officers.
    expect((await act(officerA, 'done')).status).toBe(409);
  });

  test('an admin can list staff roles and demo areas; officers cannot', async () => {
    const grants = JSON.parse((await read(admin, '/api/admin/roles')).text) as { grants: { handle: string; area: string | null }[] };
    expect(grants.grants.find((g) => g.handle === officerA.handle)?.area).toBe('Demo City A (test)');
    const areas = JSON.parse((await read(admin, `/api/admin/jurisdictions?q=${encodeURIComponent('Demo City A')}`)).text) as { areas: { code: string }[] };
    expect(areas.areas.map((a) => a.code)).toContain(A);
    expect((await read(officerA, '/api/admin/roles')).status).toBe(403);
    expect((await read(officerA, '/api/admin/audit-log')).status).toBe(403);
  });

  test('the console database role can read no table that holds people, reports, votes, repairs or Hatid', async () => {
    const consoleRo = rawAs('DATABASE_URL_CONSOLE');
    const grants = await consoleRo`
      select table_name, privilege_type from information_schema.role_table_grants where grantee = 'console_ro'`;
    const allowed = new Set(['jurisdictions', 'console_heatmap_v', 'console_barriers_v', 'console_repairs_v']);
    expect(grants.filter((g) => !allowed.has(g.table_name as string))).toEqual([]);
    expect(grants.every((g) => g.privilege_type === 'SELECT')).toBe(true);
    for (const table of ['users', 'reports', 'report_votes', 'repairs', 'photos', 'roles', 'hatid_sessions', 'segment_checks', 'audit_log']) {
      await expect(consoleRo.query(`select 1 from ${table} limit 1`), table).rejects.toThrow(/permission denied/);
    }
  });
});
