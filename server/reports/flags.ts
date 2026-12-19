import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AuthState } from '../auth/sessions.js';
import { authSecret } from '../config.js';
import { hmac } from '../crypto.js';
import type { Db } from '../db.js';
import { json } from '../http/problem.js';
import { route } from '../http/router.js';
import { LIMITS } from '../ratelimit.js';
import { FLAG_HIDE_WEIGHT, FLAG_REASONS, flagWeight, type FlagReason } from '../../src/reports/rules.js';

/**
 * "Report this photo" (THREAT_MODEL R12). Anyone may flag a public photo, signed in or not. A flag stores only a keyed
 * hash of who sent it (the account, or the daily IP key for signed-out browsers), the reason and its weight. Once flags
 * from at least two different people reach FLAG_HIDE_WEIGHT, the photo is hidden from the public report page until a
 * moderator keeps it or takes it down; the hiding is written to the audit log.
 *
 * The endpoint answers every well-formed request the same way (202), whether the photo exists, is public, was already
 * flagged by this person or not: it cannot be used to find photos or to learn what anyone else did. There is no way
 * to list photos or flags outside the moderators' queue.
 */

export function flaggerKey(auth: AuthState | null, ipKey: string): string {
  return auth ? 'u:' + hmac(authSecret(), 'photo-flag:' + auth.user.id).slice(0, 32) : 'ip:' + ipKey;
}

export async function flagPhoto(
  db: Db,
  photoId: string,
  who: { key: string; user: AuthState['user'] | null },
  reason: FlagReason,
  now = Date.now(),
): Promise<void> {
  const weight = flagWeight(who.user, now);
  await db.batch([
    // One flag at a time per photo, so two flags arriving together both count toward hiding it.
    db.execute(sql`select pg_advisory_xact_lock(4, hashtext(${photoId}))`),
    db.execute(sql`
      insert into photo_flags (photo_id, flagger, reason, weight)
      select id, ${who.key}, ${reason}, ${weight} from photos
      where id = ${photoId} and status = 'approved' and public_url is not null and hidden_at is null
      on conflict (photo_id, flagger) do nothing`),
    db.execute(sql`
      update photos set hidden_at = now()
      where id = ${photoId} and status = 'approved' and hidden_at is null
        and (select count(*) from photo_flags where photo_id = ${photoId}) >= 2
        and (select sum(weight) from photo_flags where photo_id = ${photoId}) >= ${FLAG_HIDE_WEIGHT}`),
    db.execute(sql`
      insert into audit_log (action, target)
      select 'photo.hidden_by_flags', 'photo:' || id from photos
      where id = ${photoId} and hidden_at = now()`),
  ]);
}

export const flagRoutes = [
  route({
    method: 'POST', path: '/api/photos/:id/flags', policy: { kind: 'public' },
    body: z.strictObject({ reason: z.enum(FLAG_REASONS) }),
    limits: [LIMITS.default, LIMITS.flagIp],
    handler: async ({ db, auth, ipKey, params, body, limit }) => {
      if (auth) await limit(LIMITS.flagUser);
      if (z.uuid().safeParse(params.id).success) {
        // A failure here is not the flagger's problem and must not tell them anything either.
        await flagPhoto(db, params.id!, { key: flaggerKey(auth, ipKey), user: auth?.user ?? null }, body.reason).catch(
          () => undefined,
        );
      }
      return json({ received: true }, { status: 202 });
    },
  }),
];
