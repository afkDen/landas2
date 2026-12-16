import { and, eq, sql } from 'drizzle-orm';
import { roles, sessions, users } from '../../db/schema.js';
import type { RoleName } from '../../db/schema.js';
import { randomToken, sha256Hex } from '../crypto.js';
import type { Db } from '../db.js';
import { SESSION_COOKIE, readCookie, sessionCookie } from '../http/cookies.js';

/** THREAT_MODEL A1: walkers 30 days sliding; staff (anyone holding a role) 12 h absolute and 30 min idle. */
export const WALKER_TTL_S = 30 * 24 * 3600;
export const STAFF_ABSOLUTE_S = 12 * 3600;
export const STAFF_IDLE_S = 30 * 60;
/** A fresh passkey assertion is valid this long for export, deletion and role changes (C7). */
export const FRESH_AUTH_S = 5 * 60;
/** Walker sessions slide at most once an hour, to keep writes low. */
const TOUCH_EVERY_S = 3600;

export type Grant = { role: RoleName; psgcCode: string | null };
export type AuthState = {
  sessionHash: string;
  kind: 'web' | 'native';
  recovery: boolean;
  reauthAt: Date | null;
  user: { id: string; handle: string; trust: number; createdAt: Date };
  grants: Grant[];
};

export function isStaff(grants: Grant[]): boolean {
  return grants.length > 0;
}

/** Pure expiry rule, tested on its own. */
export function sessionExpired(
  s: { createdAt: Date; lastSeenAt: Date; expiresAt: Date },
  staff: boolean,
  now: Date,
): boolean {
  if (s.expiresAt <= now) return true;
  if (!staff) return false;
  return (
    now.getTime() - s.createdAt.getTime() > STAFF_ABSOLUTE_S * 1000 ||
    now.getTime() - s.lastSeenAt.getTime() > STAFF_IDLE_S * 1000
  );
}

export function isFresh(reauthAt: Date | null, now = new Date()): boolean {
  return !!reauthAt && now.getTime() - reauthAt.getTime() <= FRESH_AUTH_S * 1000;
}

async function grantsOf(db: Db, userId: string): Promise<Grant[]> {
  return db.select({ role: roles.role, psgcCode: roles.psgcCode }).from(roles).where(eq(roles.userId, userId));
}

/**
 * Creates a session and returns the raw token (only its SHA-256 is stored) plus the Set-Cookie value.
 * Login always creates a new id, so ids rotate on every sign-in.
 */
export async function createSession(
  db: Db,
  userId: string,
  opts: { kind?: 'web' | 'native'; recovery?: boolean; fresh?: boolean } = {},
): Promise<{ token: string; cookie: string }> {
  const staff = isStaff(await grantsOf(db, userId));
  const ttl = staff ? STAFF_ABSOLUTE_S : WALKER_TTL_S;
  const token = randomToken();
  const now = new Date();
  await db.insert(sessions).values({
    idHash: sha256Hex(token),
    userId,
    kind: opts.kind ?? 'web',
    recovery: opts.recovery ?? false,
    createdAt: now,
    lastSeenAt: now,
    expiresAt: new Date(now.getTime() + ttl * 1000),
    reauthAt: opts.fresh ? now : null,
  });
  return { token, cookie: sessionCookie(token, ttl) };
}

/** The raw token from the cookie, or from `Authorization: Bearer` for the Android app (ARCHITECTURE §11.6). */
export function tokenFrom(req: Request): { token: string; bearer: boolean } | undefined {
  const auth = req.headers.get('authorization');
  if (auth?.startsWith('Bearer ')) return { token: auth.slice(7).trim(), bearer: true };
  const cookie = readCookie(req.headers.get('cookie'), SESSION_COOKIE);
  return cookie ? { token: cookie, bearer: false } : undefined;
}

export async function resolveSession(db: Db, token: string, now = new Date()): Promise<AuthState | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const idHash = sha256Hex(token);
  const rows = await db
    .select({ s: sessions, u: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.idHash, idHash))
    .limit(1);
  const row = rows[0];
  if (!row || row.u.deletedAt) return null;
  const grants = await grantsOf(db, row.u.id);
  const staff = isStaff(grants);
  if (sessionExpired(row.s, staff, now)) {
    await db.delete(sessions).where(eq(sessions.idHash, idHash));
    return null;
  }
  const sinceTouch = (now.getTime() - row.s.lastSeenAt.getTime()) / 1000;
  if (staff || sinceTouch > TOUCH_EVERY_S) {
    await db
      .update(sessions)
      .set({
        lastSeenAt: now,
        ...(staff ? {} : { expiresAt: new Date(now.getTime() + WALKER_TTL_S * 1000) }),
      })
      .where(eq(sessions.idHash, idHash));
  }
  return {
    sessionHash: idHash,
    kind: row.s.kind as 'web' | 'native',
    recovery: row.s.recovery,
    reauthAt: row.s.reauthAt,
    user: { id: row.u.id, handle: row.u.handle, trust: row.u.trust, createdAt: row.u.createdAt },
    grants,
  };
}

export async function markFresh(db: Db, sessionHash: string): Promise<void> {
  await db.update(sessions).set({ reauthAt: new Date() }).where(eq(sessions.idHash, sessionHash));
}

export async function endSession(db: Db, sessionHash: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.idHash, sessionHash));
}

/** "Sign out everywhere", recovery-code use and role changes. Returns how many sessions ended. */
export async function endAllSessions(db: Db, userId: string, exceptHash?: string): Promise<number> {
  const where = exceptHash
    ? and(eq(sessions.userId, userId), sql`${sessions.idHash} <> ${exceptHash}`)
    : eq(sessions.userId, userId);
  const gone = await db.delete(sessions).where(where).returning({ h: sessions.idHash });
  return gone.length;
}
