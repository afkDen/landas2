import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { reports, roles, users } from '../../db/schema.js';
import { createSession } from '../auth/sessions.js';
import { newHandle } from '../crypto.js';
import { dispatch } from '../http/router.js';
import { routes } from '../routes.js';
import { apiRequest, appDb, hasOwner, rawAs } from '../test/env.js';
import { sentVote } from '../test/votes.js';
import { LABEL } from './export.js';
import { CELL_DEG, windowFor } from './rules.js';

/**
 * The console against the dev database (SPEC AC21; THREAT_MODEL V6, C4, C5, C6): jurisdiction scope, the five-people
 * rule with hidden squares counted, no personal data in any console response or export, the repair steps with walker
 * confirmation, and what the console database role may read and in which areas, by hand-written queries on that
 * role (migration 0009). Uses demo jurisdictions (area numbers starting 99,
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
  let barrier: string, barrier2: string, barrierB: string, reporter2: Person;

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

    // A second barrier in A, in the same square (it stays under 5 people), and one in B.
    reporter2 = await person();
    barrier2 = await report({ lon: centre(1, 3).lon + 0.0004, lat: centre(1, 3).lat }, reporter2, { status: 'verified' });
    barrierB = await report(centre(6, 2), await person(), { status: 'verified' });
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

  /** A hand-written query on the console role, in one transaction whose area scope is `scope` (none: not set). */
  async function asConsole(scope: string | null, query: string, params: unknown[] = []) {
    const consoleRo = rawAs('DATABASE_URL_CONSOLE');
    if (scope === null) return consoleRo.query(query, params);
    const [, rows] = await consoleRo.transaction([
      consoleRo`select set_config('app.psgc_scope', ${scope}, true)`,
      consoleRo.query(query, params),
    ]);
    return rows as Record<string, unknown>[];
  }

  test('the database limits barrier rows to the officer\u2019s areas, whatever the query asks', async () => {
    const ids = async (scope: string | null, where = '') =>
      ((await asConsole(scope, `select id from console_barriers_v ${where}`)) as { id: string }[]).map((r) => r.id);
    const inA = await ids(A);
    expect(inA).toEqual(expect.arrayContaining([barrier, barrier2]));
    expect(inA).not.toContain(barrierB);
    const inB = await ids(B);
    expect(inB).toContain(barrierB);
    expect(inB).not.toContain(barrier);
    // Asking for A's barrier by id with B's scope, or with no scope or a forged one, returns nothing.
    expect(await ids(B, `where id = '${barrier}'`)).toEqual([]);
    expect(await ids(null, `where id = '${barrier}'`)).toEqual([]);
    expect(await ids(`${B}' or true or '`, `where id = '${barrier}'`)).toEqual([]);
    expect(await ids(A1)).not.toContain(barrier); // A1 is the barangay; the barrier lies outside it
    expect(await ids('*')).toEqual(expect.arrayContaining([barrier, barrierB]));
    // Only infrastructure facts: no reporter, vote, photo key, walker note or time of day.
    const [row] = await asConsole(A, 'select * from console_barriers_v where id = $1', [barrier]);
    expect(Object.keys(row!).sort()).toEqual([
      'area_code', 'closed_on', 'confirmed_on', 'geom', 'id', 'kind', 'lat', 'lon', 'photo', 'place', 'recency',
      'repair_changed_on', 'repair_note', 'repair_status', 'report_status', 'revision', 'still_there',
    ]);
    expect(row!.confirmed_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('the database applies the 5-people rule and rounding; the console role never sees a smaller square', async () => {
    const grid = async (scope: string | null, code: string, category: string | null = null) =>
      (await asConsole(scope, 'select console_heatmap($1, $2) as g', [code, category]))[0]!.g as {
        since: string; until: string; hidden: number; cells: { x: number; y: number; people: number; top: string; place: string | null }[];
      };
    const a = await grid(A, A);
    expect(a.cells).toEqual([{ x: gx, y: gy, people: 5, top: 'blocked_sidewalk', place: 'Demo Barangay A1 (test)' }]);
    expect(a.hidden).toBe(2);
    // The window is fixed by the database and matches the one the console shows.
    const w = windowFor(new Date());
    expect(new Date(a.since).getTime()).toBe(w.since.getTime());
    expect(new Date(a.until).getTime()).toBe(w.until.getTime());
    // One kind leaves the busy square under 5: nothing is shown, both squares are only counted.
    expect(await grid(A, A, 'broken_surface')).toMatchObject({ cells: [], hidden: 2 });
    // The barangay inside A is open to A's officer; an admin's '*' opens every area.
    expect((await grid(A, A1)).cells.map((c) => `${c.x}:${c.y}`)).toEqual([`${gx}:${gy}`]);
    expect((await grid('*', B)).cells.map((c) => `${c.x}:${c.y}`)).toEqual([`${gx + 5}:${gy + 1}`]);
    // Another area, no scope, a forged scope or an unknown kind is refused.
    await expect(grid(B, A)).rejects.toThrow(/permission denied/);
    await expect(grid(A, B)).rejects.toThrow(/permission denied/);
    await expect(grid(null, A)).rejects.toThrow(/permission denied/);
    await expect(grid(`${A};*`, B)).rejects.toThrow(/permission denied/);
    await expect(grid(A, A, 'anything')).rejects.toThrow(/unknown problem kind/);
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
      sentVote(barrier, who.id, () => call(who, 'POST', `/api/reports/${barrier}/votes`, { answer: 'no', ...at }));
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

  test('a barrier confirmed again after the work gives its reporter no second trust bonus', async () => {
    const trust = async () => (await rawAs('DATABASE_URL_APP')`select trust from users where id = ${reporter2.id}`)[0]?.trust as number;
    const before = await trust();
    const act = (action: string) => call(officerA, 'POST', '/api/console/repairs', { id: barrier2, action });
    expect((await act('schedule')).status).toBe(200);
    expect((await act('done')).status).toBe(200);
    const at = { lon: centre(1, 3).lon + 0.0004, lat: centre(1, 3).lat };
    for (const who of [await person(), await person()]) {
      const res = await sentVote(barrier2, who.id, () => call(who, 'POST', `/api/reports/${barrier2}/votes`, { answer: 'yes', ...at }));
      expect(res.counted).toBe(true);
    }
    expect((await rawAs('DATABASE_URL_APP')`select status from reports where id = ${barrier2}`)[0]?.status).toBe('verified');
    const view = JSON.parse((await read(officerA, `/api/console/areas/${A}`)).text) as { barriers: { id: string; stage: string }[] };
    expect(view.barriers.find((b) => b.id === barrier2)?.stage).toBe('still_there');
    expect(await trust()).toBe(before);
  });

  test('an admin can list staff roles and demo areas; officers cannot', async () => {
    const grants = JSON.parse((await read(admin, '/api/admin/roles')).text) as { grants: { handle: string; area: string | null }[] };
    expect(grants.grants.find((g) => g.handle === officerA.handle)?.area).toBe('Demo City A (test)');
    const areas = JSON.parse((await read(admin, `/api/admin/jurisdictions?q=${encodeURIComponent('Demo City A')}`)).text) as { areas: { code: string }[] };
    expect(areas.areas.map((a) => a.code)).toContain(A);
    expect((await read(officerA, '/api/admin/roles')).status).toBe(403);
    expect((await read(officerA, '/api/admin/audit-log')).status).toBe(403);
  });

  test('the console database role reads only boundaries, the barrier view and the grid function', async () => {
    const consoleRo = rawAs('DATABASE_URL_CONSOLE');
    const grants = await consoleRo`
      select table_name, privilege_type from information_schema.role_table_grants where grantee = 'console_ro'`;
    expect(grants.map((g) => `${g.table_name}:${g.privilege_type}`).sort()).toEqual(['console_barriers_v:SELECT', 'jurisdictions:SELECT']);
    for (const table of ['users', 'reports', 'report_votes', 'repairs', 'photos', 'roles', 'hatid_sessions', 'segment_checks', 'audit_log']) {
      await expect(consoleRo.query(`select 1 from ${table} limit 1`), table).rejects.toThrow(/permission denied/);
    }
  });
});
