import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { SYNC_KINDS, syncConsents, syncedItems, type SyncKind } from '../../db/schema.js';
import { authSecret } from '../config.js';
import type { Db } from '../db.js';
import { HttpError } from '../http/problem.js';

/**
 * Backup of mobility profiles and saved places across a person's devices (SPEC AC5, AC25; docs/DECISIONS.md
 * "Profile and saved-place backup"). Nothing here runs without a row in sync_consents, and turning backup off deletes
 * that row, which deletes every item with it.
 *
 * Conflicts: every item carries a revision. A write names the revision it was based on and only lands when that is
 * still the current one (compare-and-set). A write that loses is answered with the current version; the device keeps
 * its own version as a copy (src/sync/merge.ts), so no change is ever dropped.
 *
 * At rest each body is AES-256-GCM ciphertext under a key derived from AUTH_SECRET, bound to its user, kind and item
 * id. The database, its backups and anyone holding only a database role see sizes and revisions, never a profile.
 * Nothing in this module logs, and no body or item id goes into the audit log.
 */

/** The consent text version the client must show and send (src/account/BackupPage.tsx). */
export const SYNC_CONSENT_VERSION = 'backup-1';
export const SYNC_CAPS: Record<SyncKind, number> = { profile: 50, place: 500, shortcut: 2 };
export const MAX_CHANGES = 60;

const int = (min: number, max: number) => z.number().int().min(min).max(max);
const text = (min: number, max: number) => z.string().min(min).max(max);

export const profileBody = z.strictObject({
  name: z.string().trim().min(1).max(32),
  base: z.enum(['wheelchair', 'cane_senior', 'blind_low_vision', 'ligtas_night', 'standard']),
  missingData: z.enum(['cautious', 'optimistic']),
  limits: z.strictObject({
    maxInclinePermille: int(0, 1000).nullable(),
    minWidthCm: int(1, 1000).nullable(),
    maxKerbMm: int(0, 1000).nullable(),
    stairsAllowed: z.boolean(),
    speedMps: z.number().min(0.1).max(10),
  }),
});
export const placeBody = z.strictObject({
  name: text(1, 200),
  area: text(0, 200),
  kind: text(1, 40),
  lon: z.number().min(-180).max(180),
  lat: z.number().min(-90).max(90),
  fromDevice: z.boolean(),
  approx: z.boolean(),
});
export const shortcutBody = placeBody.extend({ id: text(1, 128) });

const BODY: Record<SyncKind, z.ZodType> = { profile: profileBody, place: placeBody, shortcut: shortcutBody };
const ITEM_ID: Record<SyncKind, z.ZodType<string>> = {
  profile: z.string().regex(/^custom:[A-Za-z0-9-]{1,100}$/),
  place: text(1, 128),
  shortcut: z.enum(['home', 'work']),
};

const change = z
  .strictObject({
    kind: z.enum(SYNC_KINDS),
    id: text(1, 128),
    baseRev: int(0, 2_000_000_000),
    body: z.record(z.string(), z.unknown()).nullable(),
  })
  .transform((c, ctx) => {
    const id = ITEM_ID[c.kind].safeParse(c.id);
    const body = c.body === null ? { success: true as const, data: null } : BODY[c.kind].safeParse(c.body);
    if (!id.success || !body.success) {
      ctx.addIssue({ code: 'custom', message: 'bad item' });
      return z.NEVER;
    }
    return { kind: c.kind, id: c.id, baseRev: c.baseRev, body: body.data as Record<string, unknown> | null };
  });

export const syncRequest = z.strictObject({
  /** The account this device's backup belongs to: a device never writes into another account's backup. */
  handle: z.string().regex(/^[a-z0-9_]{3,24}$/),
  changes: z.array(change).max(MAX_CHANGES),
});
export type SyncChange = z.output<typeof change>;

export type SyncItem = { kind: SyncKind; id: string; rev: number; body: Record<string, unknown> | null };
export type SyncResult = { kind: SyncKind; id: string; status: 'ok' | 'conflict' };

// ---------------------------------------------------------------- encryption at rest

const FORMAT = 1;

function key(): Buffer {
  return createHmac('sha256', authSecret()).update('landas.sync.at-rest.v1').digest();
}
function aad(userId: string, kind: string, itemId: string): Buffer {
  return Buffer.from(`${userId}|${kind}|${itemId}`, 'utf8');
}

/** Stable JSON: object keys sorted, so two equal bodies always compare equal. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function seal(userId: string, kind: string, itemId: string, body: Record<string, unknown>): Uint8Array {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(aad(userId, kind, itemId));
  const ct = Buffer.concat([cipher.update(canonical(body), 'utf8'), cipher.final()]);
  return new Uint8Array(Buffer.concat([Buffer.from([FORMAT]), iv, cipher.getAuthTag(), ct]));
}

/** The body, or undefined when it cannot be read (another key, or bytes changed). Never throws. */
export function open(userId: string, kind: string, itemId: string, sealed: Uint8Array): Record<string, unknown> | undefined {
  try {
    const buf = Buffer.from(sealed);
    if (buf[0] !== FORMAT || buf.length < 1 + 12 + 16) return undefined;
    const decipher = createDecipheriv('aes-256-gcm', key(), buf.subarray(1, 13));
    decipher.setAAD(aad(userId, kind, itemId));
    decipher.setAuthTag(buf.subarray(13, 29));
    const plain = Buffer.concat([decipher.update(buf.subarray(29)), decipher.final()]).toString('utf8');
    const parsed: unknown = JSON.parse(plain);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------- data access

type Row = { kind: SyncKind; id: string; rev: number; body: Record<string, unknown> | null; unreadable: boolean };

async function readRows(db: Db, userId: string): Promise<Row[]> {
  const rows = await db
    .select({ kind: syncedItems.kind, id: syncedItems.itemId, rev: syncedItems.rev, body: syncedItems.body })
    .from(syncedItems)
    .where(eq(syncedItems.userId, userId));
  return rows.map((r) => {
    const kind = r.kind as SyncKind;
    if (r.body === null) return { kind, id: r.id, rev: r.rev, body: null, unreadable: false };
    const body = open(userId, kind, r.id, r.body);
    return { kind, id: r.id, rev: r.rev, body: body ?? null, unreadable: body === undefined };
  });
}

/** What the device sees: every readable item and every deletion marker. Unreadable rows are left out. */
function visible(rows: Row[]): SyncItem[] {
  return rows.filter((r) => !r.unreadable).map(({ kind, id, rev, body }) => ({ kind, id, rev, body }));
}

export async function syncStatus(db: Db, userId: string) {
  const [row] = await db
    .select({ version: syncConsents.version, consentedAt: syncConsents.consentedAt })
    .from(syncConsents)
    .where(eq(syncConsents.userId, userId));
  return row ? { on: true as const, version: row.version, consentedAt: row.consentedAt } : { on: false as const };
}

/** Records the person's yes. Saying yes again (another device) keeps the first date and the items. */
export async function giveConsent(db: Db, userId: string, version: string) {
  if (version !== SYNC_CONSENT_VERSION) throw new HttpError(409, 'consent_changed');
  await db
    .insert(syncConsents)
    .values({ userId, version })
    .onConflictDoUpdate({ target: syncConsents.userId, set: { version, lastSyncAt: sql`now()` } });
  return syncStatus(db, userId);
}

/** Turns backup off for the whole account: deletes the consent and, by cascade, every synced item. */
export async function turnOff(db: Db, userId: string): Promise<{ deleted: number }> {
  const [items] = await db.batch([
    db.delete(syncedItems).where(eq(syncedItems.userId, userId)).returning({ id: syncedItems.itemId }),
    db.delete(syncConsents).where(eq(syncConsents.userId, userId)).returning({ id: syncConsents.userId }),
  ]);
  return { deleted: items.length };
}

/**
 * Applies a device's changes with compare-and-set and returns the whole backup afterwards. Throws 409 `backup_off`
 * when this account has no consent (never on, turned off on another device, or removed by the idle rule).
 */
export async function applyChanges(
  db: Db,
  userId: string,
  changes: readonly SyncChange[],
): Promise<{ items: SyncItem[]; results: SyncResult[] }> {
  const status = await syncStatus(db, userId);
  if (!status.on) throw new HttpError(409, 'backup_off');
  const rows = await readRows(db, userId);
  const byKey = new Map(rows.map((r) => [`${r.kind}:${r.id}`, r]));

  // Caps, counted on the state the changes would leave behind.
  const live = new Map(rows.filter((r) => r.body || r.unreadable).map((r) => [`${r.kind}:${r.id}`, r.kind]));
  for (const c of changes) {
    if (c.body) live.set(`${c.kind}:${c.id}`, c.kind);
    else live.delete(`${c.kind}:${c.id}`);
  }
  for (const kind of SYNC_KINDS) {
    if ([...live.values()].filter((k) => k === kind).length > SYNC_CAPS[kind]) throw new HttpError(422, 'too_many');
  }

  const results: SyncResult[] = [];
  const writes = [];
  const seen = new Set<string>();
  for (const c of changes) {
    const k = `${c.kind}:${c.id}`;
    if (seen.has(k)) throw new HttpError(422, 'bad_request');
    seen.add(k);
    const row = byKey.get(k);
    // Already the same: nothing to write (a second device saving the same place, or a repeated request).
    const same = row && !row.unreadable && (c.body === null ? row.body === null : !!row.body && canonical(row.body) === canonical(c.body));
    if (same || (!row && c.body === null)) {
      results.push({ kind: c.kind, id: c.id, status: 'ok' });
      continue;
    }
    // A row nobody can read any more (the key changed) is replaced by whichever device writes first.
    const expected = row?.unreadable ? row.rev : c.baseRev;
    const body = c.body === null ? null : seal(userId, c.kind, c.id, c.body);
    writes.push({
      key: k,
      kind: c.kind,
      id: c.id,
      stmt: db
        .insert(syncedItems)
        .values({ userId, kind: c.kind, itemId: c.id, rev: 1, body })
        .onConflictDoUpdate({
          target: [syncedItems.userId, syncedItems.kind, syncedItems.itemId],
          set: { body: sql`excluded.body`, rev: sql`${syncedItems.rev} + 1`, updatedAt: sql`now()` },
          setWhere: sql`${syncedItems.rev} = ${expected}`,
        })
        .returning({ rev: syncedItems.rev }),
    });
  }

  const touch = db
    .update(syncConsents)
    .set({ lastSyncAt: sql`now()` })
    .where(eq(syncConsents.userId, userId))
    .returning({ id: syncConsents.userId });
  let out: readonly unknown[];
  try {
    out = await db.batch([touch, ...writes.map((w) => w.stmt)] as unknown as Parameters<Db['batch']>[0]);
  } catch (err) {
    // The consent row went away between the check and the write (turned off on another device at that moment).
    if ((err as { code?: string } | undefined)?.code === '23503') throw new HttpError(409, 'backup_off');
    throw err;
  }
  if ((out[0] as unknown[]).length === 0) throw new HttpError(409, 'backup_off');
  writes.forEach((w, i) => {
    const landed = (out[i + 1] as unknown[]).length === 1;
    results.push({ kind: w.kind, id: w.id, status: landed ? 'ok' : 'conflict' });
  });
  return { items: visible(await readRows(db, userId)), results };
}

/** For the account export (GET /api/me/export): every readable item, grouped, without revisions or markers. */
export async function exportSynced(db: Db, userId: string) {
  const status = await syncStatus(db, userId);
  if (!status.on) return { on: false as const };
  const items = visible(await readRows(db, userId)).filter((i) => i.body);
  const of = (kind: SyncKind) => items.filter((i) => i.kind === kind).map((i) => ({ id: i.id, ...i.body }));
  return {
    on: true as const,
    consentedAt: status.consentedAt,
    profiles: of('profile'),
    places: of('place'),
    homeAndWork: of('shortcut'),
  };
}

/** Rows for one user (tests and the account deletion summary). */
export async function countItems(db: Db, userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(syncedItems)
    .where(eq(syncedItems.userId, userId));
  return row?.n ?? 0;
}
