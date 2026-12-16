import { and, eq, gt } from 'drizzle-orm';
import { authChallenges } from '../../db/schema.js';
import type { Db } from '../db.js';

export type Purpose = 'register' | 'login' | 'reauth' | 'add_passkey' | 'native';
const TTL_S: Record<Purpose, number> = { register: 300, login: 300, reauth: 300, add_passkey: 300, native: 60 };

export async function saveChallenge(
  db: Db,
  purpose: Purpose,
  challenge: string,
  opts: { userId?: string | null; data?: Record<string, unknown> } = {},
): Promise<string> {
  const [row] = await db
    .insert(authChallenges)
    .values({
      purpose,
      challenge,
      userId: opts.userId ?? null,
      data: opts.data ?? null,
      expiresAt: new Date(Date.now() + TTL_S[purpose] * 1000),
    })
    .returning({ id: authChallenges.id });
  return row!.id;
}

/** Single use: the row is deleted as it is read, so a challenge can never be replayed. */
export async function takeChallenge(db: Db, id: string, purpose: Purpose) {
  const rows = await db
    .delete(authChallenges)
    .where(and(eq(authChallenges.id, id), eq(authChallenges.purpose, purpose), gt(authChallenges.expiresAt, new Date())))
    .returning();
  return rows[0] ?? null;
}

/** For the Android one-time code, looked up by its hash rather than by row id. */
export async function takeChallengeByValue(db: Db, challenge: string, purpose: Purpose) {
  const rows = await db
    .delete(authChallenges)
    .where(
      and(
        eq(authChallenges.challenge, challenge),
        eq(authChallenges.purpose, purpose),
        gt(authChallenges.expiresAt, new Date()),
      ),
    )
    .returning();
  return rows[0] ?? null;
}
