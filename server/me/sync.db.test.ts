import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, test, vi } from 'vitest';
import { syncConsents, syncedItems, users } from '../../db/schema.js';
import { createSession } from '../auth/sessions.js';
import { newHandle } from '../crypto.js';
import { dispatch } from '../http/router.js';
import { runRetention } from '../retention.js';
import { routes } from '../routes.js';
import { apiRequest, appDb, hasDb, hasOwner, rawAs } from '../test/env.js';
import { deleteAccount, exportAccount } from './data.js';
import { SYNC_CONSENT_VERSION } from './sync.js';

vi.mock('@vercel/blob', () => ({ del: vi.fn(async () => undefined) }));

/**
 * Backup of needs and saved places against the Neon dev branch (SPEC AC5, AC25; THREAT_MODEL §5.5):
 * the consent gate, compare-and-set conflicts, turning off, export and deletion, retention, and that no synced
 * body reaches the console or snapshot roles, the audit log or the server log.
 */
describe.skipIf(!hasDb)('backup of needs and saved places', () => {
  const db = hasDb ? appDb() : (undefined as never);
  const cleanup: (() => Promise<unknown>)[] = [];
  afterAll(async () => {
    for (const fn of cleanup.reverse()) await fn().catch(() => undefined);
  });

  /** A unique word that must never appear anywhere but the walker's own devices and their export. */
  const marker = () => `Zq${randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const profile = (name: string, speedMps = 0.8) => ({
    name,
    base: 'wheelchair',
    missingData: 'cautious',
    limits: { maxInclinePermille: 50, minWidthCm: 90, maxKerbMm: 20, stairsAllowed: false, speedMps },
  });
  const place = (name: string) => ({ name, area: 'Manila', kind: 'church', lon: 120.98375, lat: 14.59872, fromDevice: false, approx: false });

  async function walker() {
    const [u] = await db.insert(users).values({ handle: newHandle() }).returning();
    cleanup.push(() => db.delete(users).where(eq(users.id, u!.id)));
    const cookie = (await createSession(db, u!.id, { fresh: true })).cookie.split(';')[0]!;
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await dispatch(apiRequest(method, path, { cookie, body }), routes, { db });
      return { status: res.status, body: await res.json() };
    };
    const push = (changes: unknown[]) => call('POST', '/api/me/sync', { handle: u!.handle, changes });
    const consent = () => call('POST', '/api/me/sync/consent', { version: SYNC_CONSENT_VERSION, handle: u!.handle });
    return { user: u!, call, push, consent };
  }

  test('nothing is stored until the person says yes; signing in alone never turns backup on', async () => {
    const w = await walker();
    expect((await w.call('GET', '/api/me/sync')).body).toEqual({ on: false, handle: w.user.handle });
    const refused = await w.push([{ kind: 'profile', id: 'custom:a', baseRev: 0, body: profile(marker()) }]);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('backup_off');
    expect(await db.select().from(syncedItems).where(eq(syncedItems.userId, w.user.id))).toHaveLength(0);
    // An old consent text, or a device signed in to another account, is refused too.
    expect((await w.call('POST', '/api/me/sync/consent', { version: 'backup-0', handle: w.user.handle })).status).toBe(409);
    expect((await w.call('POST', '/api/me/sync/consent', { version: SYNC_CONSENT_VERSION, handle: 'walker_other1' })).status).toBe(409);
    expect((await w.call('GET', '/api/me/sync')).body.on).toBe(false);

    expect((await w.consent()).body).toEqual({ on: true });
    const ok = await w.push([{ kind: 'profile', id: 'custom:a', baseRev: 0, body: profile('Mine') }]);
    expect(ok.status).toBe(200);
    expect(ok.body.results).toEqual([{ kind: 'profile', id: 'custom:a', status: 'ok' }]);
    expect(ok.body.items).toEqual([{ kind: 'profile', id: 'custom:a', rev: 1, body: profile('Mine') }]);
    expect((await w.push([])).status).toBe(200);
    expect((await w.call('POST', '/api/me/sync', { handle: 'walker_other1', changes: [] })).status).toBe(409);
  });

  test('compare-and-set: a stale write loses and gets the current version back; equal writes are no-ops', { timeout: 30_000 }, async () => {
    const w = await walker();
    await w.consent();
    await w.push([{ kind: 'profile', id: 'custom:p', baseRev: 0, body: profile('Daily', 0.8) }]);
    // Phone A edits from revision 1 and lands; phone B also edits from revision 1 and loses.
    const a = await w.push([{ kind: 'profile', id: 'custom:p', baseRev: 1, body: profile('Daily', 0.6) }]);
    expect(a.body.results[0].status).toBe('ok');
    const b = await w.push([{ kind: 'profile', id: 'custom:p', baseRev: 1, body: profile('Daily', 1.2) }]);
    expect(b.body.results[0].status).toBe('conflict');
    expect(b.body.items).toEqual([{ kind: 'profile', id: 'custom:p', rev: 2, body: profile('Daily', 0.6) }]);
    // The same place saved on two phones is not a conflict.
    await w.push([{ kind: 'place', id: 'n1', baseRev: 0, body: place('Quiapo Church') }]);
    const again = await w.push([{ kind: 'place', id: 'n1', baseRev: 0, body: place('Quiapo Church') }]);
    expect(again.body.results[0].status).toBe('ok');
    // A deletion leaves a marker other phones can see; deleting it again is fine.
    const del = await w.push([{ kind: 'place', id: 'n1', baseRev: 1, body: null }]);
    expect(del.body.items).toContainEqual({ kind: 'place', id: 'n1', rev: 2, body: null });
    expect((await w.push([{ kind: 'place', id: 'n1', baseRev: 1, body: null }])).body.results[0].status).toBe('ok');
    // Too many items, or one item twice in a request, is refused whole.
    const many = Array.from({ length: 51 }, (_, i) => ({ kind: 'profile', id: `custom:x${i}`, baseRev: 0, body: profile(`P${i}`) }));
    expect((await w.push(many.slice(0, 40))).status).toBe(200);
    expect((await w.push(many.slice(40))).status).toBe(422);
    const twice = { kind: 'shortcut', id: 'home', baseRev: 0, body: { ...place('Home'), id: 'pin:1' } };
    expect((await w.push([twice, twice])).status).toBe(422);
  });

  test('bodies are unreadable in the database and never reach the console or snapshot roles, the audit log or the log', async () => {
    const w = await walker();
    await w.consent();
    const word = marker();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {});
    await w.push([
      { kind: 'profile', id: 'custom:s', baseRev: 0, body: profile(word) },
      { kind: 'shortcut', id: 'home', baseRev: 0, body: { ...place(word), id: 'pin:home' } },
    ]);
    // A refused request (stale and invalid) with the same word in it.
    await w.push([{ kind: 'profile', id: 'custom:s', baseRev: 0, body: { ...profile(word), extra: word } }]);
    const printed = [...errors.mock.calls, ...logs.mock.calls].flat().map(String).join('\n');
    errors.mockRestore();
    logs.mockRestore();
    expect(printed).not.toContain(word);

    const raw = await db.execute(sql`select encode(body, 'escape') as b from synced_items where user_id = ${w.user.id}`);
    expect(raw.rows).toHaveLength(2);
    for (const r of raw.rows) expect(String(r.b)).not.toContain(word);

    for (const env of ['DATABASE_URL_CONSOLE', 'DATABASE_URL_SNAPSHOT'] as const) {
      const ro = rawAs(env);
      for (const table of ['synced_items', 'sync_consents']) {
        await expect(ro.query(`select 1 from ${table} limit 1`), `${env} ${table}`).rejects.toThrow(/permission denied/);
      }
    }
    const app = rawAs('DATABASE_URL_APP');
    const [grants] = await app`select
      has_table_privilege('console_ro', 'synced_items', 'SELECT') or has_table_privilege('console_ro', 'sync_consents', 'SELECT')
      or has_table_privilege('snapshot_ro', 'synced_items', 'SELECT') or has_table_privilege('snapshot_ro', 'sync_consents', 'SELECT') as any`;
    expect(grants?.any).toBe(false);
    const audit = await app`select count(*)::int as n from audit_log_page(null, 500) where details::text like ${'%' + word + '%'} or target like ${'%' + word + '%'}`;
    expect(audit[0]?.n).toBe(0);
  });

  test('turning backup off deletes the copy in the account; the next device write is told it is off', async () => {
    const w = await walker();
    await w.consent();
    await w.push([
      { kind: 'profile', id: 'custom:o', baseRev: 0, body: profile('Off test') },
      { kind: 'place', id: 'n9', baseRev: 0, body: place('Luneta') },
    ]);
    const off = await w.call('DELETE', '/api/me/sync', {});
    expect(off.body).toEqual({ on: false, deleted: 2 });
    expect(await db.select().from(syncedItems).where(eq(syncedItems.userId, w.user.id))).toHaveLength(0);
    expect(await db.select().from(syncConsents).where(eq(syncConsents.userId, w.user.id))).toHaveLength(0);
    expect((await w.push([])).body.code).toBe('backup_off');
    // Saying yes again starts from an empty backup.
    await w.consent();
    expect((await w.push([])).body.items).toEqual([]);
  });

  test('the account export includes the backup, and account deletion removes it', async () => {
    const w = await walker();
    const before = (await exportAccount(db, w.user.id))!;
    expect(before.backup).toEqual({ on: false });
    await w.consent();
    await w.push([
      { kind: 'profile', id: 'custom:e', baseRev: 0, body: profile('Export me') },
      { kind: 'place', id: 'n2', baseRev: 0, body: place('Binondo Church') },
      { kind: 'shortcut', id: 'work', baseRev: 0, body: { ...place('Office'), id: 'pin:w' } },
    ]);
    const data = (await exportAccount(db, w.user.id))!;
    expect(data.backup.on).toBe(true);
    if (!data.backup.on) throw new Error('backup on');
    expect(data.backup.profiles).toEqual([{ id: 'custom:e', ...profile('Export me') }]);
    expect(data.backup.places).toEqual([{ id: 'n2', ...place('Binondo Church') }]);
    // A shortcut's body carries the place's own id, which wins over the slot name in the export.
    expect(data.backup.homeAndWork).toEqual([{ ...place('Office'), id: 'pin:w' }]);

    const summary = await deleteAccount(db, w.user.id, async () => undefined);
    expect(summary.deleted.backedUpItems).toBe(3);
    expect(summary.deleted.backup).toBe(1);
    expect(await db.select().from(syncedItems).where(eq(syncedItems.userId, w.user.id))).toHaveLength(0);
  });

  test.skipIf(!hasOwner)('retention removes backups no device used for 13 months and old deletion markers', async () => {
    const idle = await walker();
    const active = await walker();
    for (const w of [idle, active]) {
      await w.consent();
      await w.push([{ kind: 'place', id: 'n3', baseRev: 0, body: place('Intramuros') }]);
      await w.push([{ kind: 'place', id: 'n3', baseRev: 1, body: null }]);
      await w.push([{ kind: 'place', id: 'n4', baseRev: 0, body: place('Paco Park') }]);
    }
    const owner = rawAs('DATABASE_URL_UNPOOLED');
    await owner`update sync_consents set last_sync_at = now() - interval '14 months' where user_id = ${idle.user.id}`;
    await owner`update synced_items set updated_at = now() - interval '91 days' where user_id = ${active.user.id} and item_id = 'n3'`;
    const counts = await runRetention(db, { deleteBlobs: async () => undefined });
    expect(counts.idleBackups).toBeGreaterThanOrEqual(1);
    expect(counts.oldBackupDeletionMarkers).toBeGreaterThanOrEqual(1);
    expect(await db.select().from(syncConsents).where(eq(syncConsents.userId, idle.user.id))).toHaveLength(0);
    expect(await db.select().from(syncedItems).where(eq(syncedItems.userId, idle.user.id))).toHaveLength(0);
    const left = await db.select({ id: syncedItems.itemId }).from(syncedItems).where(eq(syncedItems.userId, active.user.id));
    expect(left.map((r) => r.id)).toEqual(['n4']);
  }, 60_000);
});
