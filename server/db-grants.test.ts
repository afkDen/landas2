import { describe, expect, test } from 'vitest';
import { hasDb, hasOwner, rawAs } from './test/env.js';

/**
 * Database-level guarantees (THREAT_MODEL C8, §6.7, V1, V8, V17). Runs against the Neon dev branch.
 * These prove the database itself enforces the rules, whatever the app code does.
 */
describe.skipIf(!hasDb)('database roles and the append-only audit log', () => {
  const marker = `test.audit.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;

  test('runtime strings connect as the three runtime roles, never the owner', async () => {
    expect((await rawAs('DATABASE_URL_APP')`select current_user as u`)[0]?.u).toBe('app_rw');
    expect((await rawAs('DATABASE_URL_CONSOLE')`select current_user as u`)[0]?.u).toBe('console_ro');
    expect((await rawAs('DATABASE_URL_SNAPSHOT')`select current_user as u`)[0]?.u).toBe('snapshot_ro');
  });

  test('app_rw can append to the audit log, and the database fills the hash chain', async () => {
    const app = rawAs('DATABASE_URL_APP');
    await app`insert into audit_log (action, details) values (${marker}, '{"n":1}')`;
    const page = await app`select * from audit_log_page(null, 20)`;
    const row = page.find((r) => r.action === marker);
    expect(row).toBeDefined();
    const [verify] = await app`select audit_log_verify() as broken`;
    expect(verify?.broken).toBeNull();
  });

  test('app_rw cannot read, change or delete audit rows directly', async () => {
    const app = rawAs('DATABASE_URL_APP');
    await expect(app`select * from audit_log limit 1`).rejects.toThrow(/permission denied/);
    await expect(app`update audit_log set action = 'x' where action = ${marker}`).rejects.toThrow(/permission denied/);
    await expect(app`delete from audit_log where action = ${marker}`).rejects.toThrow(/permission denied/);
    await expect(app`truncate audit_log`).rejects.toThrow(/permission denied/);
  });

  test.skipIf(!hasOwner)('even the owner role cannot UPDATE or DELETE audit rows (trigger)', async () => {
    const owner = rawAs('DATABASE_URL_UNPOOLED');
    await expect(owner`update audit_log set action = 'tampered' where action = ${marker}`).rejects.toThrow(/append-only/);
    await expect(owner`delete from audit_log where action = ${marker}`).rejects.toThrow(/append-only/);
    const [still] = await owner`select count(*)::int as n from audit_log where action = ${marker}`;
    expect(still?.n).toBe(1);
  });

  test('console_ro and snapshot_ro get permission denied on people, reports and Hatid', async () => {
    for (const env of ['DATABASE_URL_CONSOLE', 'DATABASE_URL_SNAPSHOT'] as const) {
      const db = rawAs(env);
      for (const table of ['users', 'reports', 'hatid_sessions', 'hatid_push', 'sessions', 'passkeys', 'segment_checks', 'audit_log', 'rate_limits']) {
        await expect(db.query(`select 1 from ${table} limit 1`), `${env} ${table}`).rejects.toThrow(/permission denied/);
      }
    }
    // console_ro may read jurisdictions (needed for scope joins).
    await expect(rawAs('DATABASE_URL_CONSOLE')`select count(*) from jurisdictions`).resolves.toBeDefined();
  });

  test('app_rw cannot change the schema', async () => {
    const app = rawAs('DATABASE_URL_APP');
    await expect(app`create table should_not_exist (id int)`).rejects.toThrow(/permission denied/);
    await expect(app`alter table users add column nope int`).rejects.toThrow(/must be owner|permission denied/);
  });

  test('segment_checks has no user_id column; Hatid shares are capped at 12 h', async () => {
    const app = rawAs('DATABASE_URL_APP');
    const cols = await app`select column_name from information_schema.columns where table_name = 'segment_checks'`;
    expect(cols.map((c) => c.column_name)).not.toContain('user_id');
    const [check] = await app`select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'hatid_sessions_cap_12h'`;
    expect(check?.def).toMatch(/12:00:00|12 hours/);
  });

  test('PostGIS is installed', async () => {
    const [v] = await rawAs('DATABASE_URL_APP')`select postgis_lib_version() as v`;
    expect(v?.v).toMatch(/^3\./);
  });
});
