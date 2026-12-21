import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { hatidSessions, recoveryCodes, roles, sessions, users } from '../../db/schema.js';
import { hashRecoveryCode, newHandle, newRecoveryCode, randomToken } from '../crypto.js';
import { dispatch } from '../http/router.js';
import { resetLocalCounters } from '../ratelimit.js';
import { routes } from '../routes.js';
import { apiRequest, appDb, cookieFrom, hasDb, rawAs } from '../test/env.js';
import { createSession } from './sessions.js';

describe.skipIf(!hasDb)('sessions, recovery codes and roles against the dev database', () => {
  const db = hasDb ? appDb() : (undefined as never);
  const made: string[] = [];

  async function newUser() {
    const [u] = await db.insert(users).values({ handle: newHandle() }).returning();
    made.push(u!.id);
    return u!;
  }
  const call = (method: string, path: string, opts: Parameters<typeof apiRequest>[2] = {}) =>
    dispatch(apiRequest(method, path, opts), routes, { db });

  beforeAll(() => resetLocalCounters());
  afterAll(async () => {
    for (const id of made) await db.delete(users).where(eq(users.id, id));
  });

  test('GET /api/me works with the cookie and the session hash is all the database keeps', async () => {
    const u = await newUser();
    const { token, cookie } = await createSession(db, u.id);
    const res = await call('GET', '/api/me', { cookie: cookie.split(';')[0] });
    expect(res.status).toBe(200);
    expect((await res.json()).handle).toBe(u.handle);
    const rows = await db.select().from(sessions).where(eq(sessions.userId, u.id));
    expect(rows[0]?.idHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain(token);
  });

  test('the Android bearer token is accepted like the cookie', async () => {
    const u = await newUser();
    const { token } = await createSession(db, u.id, { kind: 'native' });
    const res = await call('GET', '/api/me', { headers: { authorization: `Bearer ${token}` } });
    expect(res.status).toBe(200);
  });

  test('a recovery code ends every session and share, and the new session can only add a passkey', async () => {
    const u = await newUser();
    const code = newRecoveryCode();
    await db.insert(recoveryCodes).values({ userId: u.id, codeHash: hashRecoveryCode(code) });
    const old = await createSession(db, u.id);
    await db.insert(hatidSessions).values({
      id: randomToken(16).slice(0, 22),
      ownerId: u.id,
      writeTokenHash: 'x',
      expiresAt: new Date(Date.now() + 3600_000),
    });

    const res = await call('POST', '/api/auth/recovery', { body: { code: code.toLowerCase() } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ needsPasskey: true });
    const cookie = cookieFrom(res)!;
    expect(cookie).toMatch(/^__Host-landas_sid=/);

    expect((await call('GET', '/api/me', { cookie: old.cookie.split(';')[0] })).status).toBe(401);
    expect(await db.select().from(hatidSessions).where(eq(hatidSessions.ownerId, u.id))).toHaveLength(0);
    const me = await call('GET', '/api/me', { cookie });
    expect((await me.json()).needsPasskey).toBe(true);
    const blocked = await call('POST', '/api/auth/logout-all', { cookie });
    expect(blocked.status).toBe(403);

    const again = await call('POST', '/api/auth/recovery', { body: { code } });
    expect(again.status).toBe(401);
    expect((await again.json()).detail).toBe("That code didn't work. Check it and try again.");
  });

  test('recovery attempts from one address hit the limit with a 429', async () => {
    resetLocalCounters();
    const ip = `192.0.2.${Math.floor(Math.random() * 200) + 1}`;
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      statuses.push((await call('POST', '/api/auth/recovery', { ip, body: { code: newRecoveryCode() } })).status);
    }
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  test('sign out ends the session; sign out everywhere ends all of them', async () => {
    const u = await newUser();
    const a = (await createSession(db, u.id)).cookie.split(';')[0]!;
    const b = (await createSession(db, u.id)).cookie.split(';')[0]!;
    const out = await call('POST', '/api/auth/logout', { cookie: a });
    expect(out.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await call('GET', '/api/me', { cookie: a })).status).toBe(401);
    expect((await call('GET', '/api/me', { cookie: b })).status).toBe(200);
    const c = (await createSession(db, u.id)).cookie.split(';')[0]!;
    expect((await call('POST', '/api/auth/logout-all', { cookie: c })).status).toBe(200);
    expect((await call('GET', '/api/me', { cookie: b })).status).toBe(401);
  });

  test('export and delete refuse without a fresh passkey confirmation', async () => {
    const u = await newUser();
    const cookie = (await createSession(db, u.id)).cookie.split(';')[0]!;
    const exp = await call('GET', '/api/me/export', { cookie });
    expect(exp.status).toBe(403);
    expect((await exp.json()).code).toBe('confirm_needed');
    expect((await call('DELETE', '/api/me', { cookie })).status).toBe(403);
  });

  test('adding a passkey needs a recent sign-in', async () => {
    const u = await newUser();
    const old = (await createSession(db, u.id)).cookie.split(';')[0]!;
    const recent = (await createSession(db, u.id, { fresh: true })).cookie.split(';')[0]!;
    const refused = await call('POST', '/api/auth/passkeys/options', { cookie: old, body: {} });
    expect(refused.status).toBe(403);
    expect((await refused.json()).code).toBe('confirm_needed');
    expect((await call('POST', '/api/auth/passkeys/options', { cookie: recent, body: {} })).status).toBe(200);
  });

  test('only admins grant roles; never to themselves; grants are audited and end the target sessions', async () => {
    const admin = await newUser();
    const target = await newUser();
    await rawAs('DATABASE_URL_APP')`insert into roles (user_id, role) values (${admin.id}, 'admin')`;
    const adminCookie = (await createSession(db, admin.id, { fresh: true })).cookie.split(';')[0]!;
    const walkerCookie = (await createSession(db, target.id, { fresh: true })).cookie.split(';')[0]!;

    const denied = await call('POST', '/api/admin/roles', {
      cookie: walkerCookie,
      body: { handle: admin.handle, role: 'admin', psgcCode: null },
    });
    expect(denied.status).toBe(403);

    const self = await call('POST', '/api/admin/roles', {
      cookie: adminCookie,
      body: { handle: admin.handle, role: 'admin', psgcCode: null },
    });
    expect(self.status).toBe(403);

    const ok = await call('POST', '/api/admin/roles', {
      cookie: adminCookie,
      body: { handle: target.handle, role: 'admin', psgcCode: null },
    });
    expect(ok.status).toBe(201);
    expect(await db.select().from(roles).where(eq(roles.userId, target.id))).toHaveLength(1);
    expect((await call('GET', '/api/me', { cookie: walkerCookie })).status).toBe(401);

    const log = await call('GET', '/api/admin/audit-log', { cookie: adminCookie });
    const body = await log.json();
    expect(body.chainIntact).toBe(true);
    expect(body.entries.some((e: { action: string; target: string }) => e.action === 'role.grant' && e.target === `user:${target.id}`)).toBe(true);
  });

  test('staff sessions get the 12 h cookie lifetime', async () => {
    const u = await newUser();
    await db.insert(roles).values({ userId: u.id, role: 'admin' });
    const { cookie } = await createSession(db, u.id);
    expect(cookie).toContain(`Max-Age=${12 * 3600}`);
  });

  test('rate-limit rows are keyed by pseudonymous ids, never a raw IP', async () => {
    const ip = '198.51.100.77';
    await call('POST', '/api/auth/login/options', { ip });
    const rows = await db.execute<{ key: string }>(sql`select key from rate_limits where key like 'auth.login:%' order by window_start desc limit 50`);
    expect(rows.rows.length).toBeGreaterThan(0);
    expect(rows.rows.some((r) => r.key.includes(ip))).toBe(false);
  });
});
