import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import {
  audits,
  authChallenges,
  hatidSessions,
  passkeys,
  photos,
  recoveryCodes,
  reportVotes,
  reports,
  roles,
  sessions,
  syncConsents,
  syncedItems,
  users,
} from '../../db/schema.js';
import { auditInsert } from '../audit.js';
import type { Db } from '../db.js';
import { HttpError } from '../http/problem.js';
import { deletePhotoBlobs, type BlobDeleter } from '../photos/blobs.js';
import { exportSynced } from './sync.js';

export type { BlobDeleter };

export const EXPORT_FORMAT = 'landas-account-export/1';

/** Photos this person sent, wherever a merge moved them. Older rows name no sender: those count by the report. */
function sentBy(userId: string, reportIds: string[]) {
  return or(
    eq(photos.uploaderId, userId),
    reportIds.length ? and(isNull(photos.uploaderId), inArray(photos.reportId, reportIds)) : undefined,
  );
}

/**
 * Everything the server keeps about one account (AC25, THREAT_MODEL §5.4). Never includes key material:
 * no passkey public keys, no session or recovery-code hashes, no Hatid ciphertext.
 */
export async function exportAccount(db: Db, userId: string) {
  const [user] = await db
    .select({ id: users.id, handle: users.handle, locale: users.locale, trust: users.trust, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, userId));
  if (!user) return null;
  const [keys, sess, codes, grants, myReports, votes, myAudits, shares] = await Promise.all([
    db
      .select({ createdAt: passkeys.createdAt, lastUsedAt: passkeys.lastUsedAt, deviceType: passkeys.deviceType, backedUp: passkeys.backedUp })
      .from(passkeys)
      .where(eq(passkeys.userId, userId)),
    db
      .select({ kind: sessions.kind, createdAt: sessions.createdAt, lastSeenAt: sessions.lastSeenAt, expiresAt: sessions.expiresAt })
      .from(sessions)
      .where(eq(sessions.userId, userId)),
    db
      .select({ unused: sql<number>`count(*) filter (where ${recoveryCodes.usedAt} is null)::int`, used: sql<number>`count(*) filter (where ${recoveryCodes.usedAt} is not null)::int` })
      .from(recoveryCodes)
      .where(eq(recoveryCodes.userId, userId)),
    db.select({ role: roles.role, psgcCode: roles.psgcCode, grantedAt: roles.grantedAt }).from(roles).where(eq(roles.userId, userId)),
    db
      .select({
        id: reports.id,
        category: reports.category,
        tier: reports.tier,
        status: reports.status,
        lon: sql<number>`ST_X(${reports.geom})`,
        lat: sql<number>`ST_Y(${reports.geom})`,
        note: reports.note,
        createdAt: reports.createdAt,
        expiresAt: reports.expiresAt,
        verifiedAt: reports.verifiedAt,
      })
      .from(reports)
      .where(eq(reports.reporterId, userId)),
    db
      .select({ reportId: reportVotes.reportId, kind: reportVotes.kind, createdAt: reportVotes.createdAt })
      .from(reportVotes)
      .where(eq(reportVotes.userId, userId)),
    db.select({ taskId: audits.taskId, answers: audits.answers, createdAt: audits.createdAt }).from(audits).where(eq(audits.auditorId, userId)),
    db
      .select({ status: hatidSessions.status, createdAt: hatidSessions.createdAt, expiresAt: hatidSessions.expiresAt, deadlineAt: hatidSessions.deadlineAt })
      .from(hatidSessions)
      .where(eq(hatidSessions.ownerId, userId)),
  ]);
  const backup = await exportSynced(db, userId);
  const myPhotos = await db
    .select({ reportId: photos.reportId, status: photos.status, publicUrl: photos.publicUrl, createdAt: photos.createdAt })
    .from(photos)
    .where(sentBy(userId, myReports.map((r) => r.id)));
  return {
    format: EXPORT_FORMAT,
    generatedAt: new Date().toISOString(),
    account: user,
    passkeys: keys,
    sessions: sess,
    recoveryCodes: codes[0] ?? { unused: 0, used: 0 },
    roles: grants,
    reports: myReports,
    votes,
    photos: myPhotos,
    mapathonAudits: myAudits,
    activeHatidShares: shares,
    backup,
    notOnServer: {
      mobilityProfiles: backup.on
        ? 'Backup is on: the copy in your account is under "backup" above. Each device also keeps its own.'
        : 'Kept on your device only. Backup is off.',
      trips: 'Never stored.',
    },
  };
}

export type DeletionSummary = {
  deleted: Record<string, number>;
  kept: { what: string; why: string }[];
};

/**
 * Deletes an account (THREAT_MODEL §5.4). The backup of needs and places, credentials, sessions, shares, votes, photos, roles and unverified
 * reports are deleted; verified reports stay as infrastructure records with the reporter removed and the note
 * cleared. The user row is deleted at once: every credential is gone, so an undo window could never be used.
 * The audit log is not touched (append-only; it never holds a walker's id).
 */
export async function deleteAccount(
  db: Db,
  userId: string,
  deleteBlobs: BlobDeleter = deletePhotoBlobs,
): Promise<DeletionSummary> {
  const [activeUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  if (!activeUser) throw new HttpError(404, 'not_found');

  const mine = await db.select({ id: reports.id, verifiedAt: reports.verifiedAt }).from(reports).where(eq(reports.reporterId, userId));
  const unverifiedIds = mine.filter((r) => !r.verifiedAt).map((r) => r.id);
  // Someone else's photo on a report that is about to be deleted goes too: its row leaves with the report.
  const photoRows = await db
    .select({ id: photos.id, privateKey: photos.privateKey, publicUrl: photos.publicUrl })
    .from(photos)
    .where(
      or(
        sentBy(userId, mine.map((r) => r.id)),
        unverifiedIds.length ? inArray(photos.reportId, unverifiedIds) : undefined,
      ),
    );
  const blobRefs = photoRows.flatMap((p) => [p.privateKey, p.publicUrl]).filter((x): x is string => Boolean(x));
  if (blobRefs.length > 0) await deleteBlobs(blobRefs);

  const verifiedIds = mine.filter((r) => r.verifiedAt).map((r) => r.id);
  const none = sql`false`;

  const [bi, bc, p, s, c, ch, h, v, ph, ro, ur, vr, au, del] = await db.batch([
    db.delete(syncedItems).where(eq(syncedItems.userId, userId)).returning({ id: syncedItems.itemId }),
    db.delete(syncConsents).where(eq(syncConsents.userId, userId)).returning({ id: syncConsents.userId }),
    db.delete(passkeys).where(eq(passkeys.userId, userId)).returning({ id: passkeys.id }),
    db.delete(sessions).where(eq(sessions.userId, userId)).returning({ id: sessions.idHash }),
    db.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)).returning({ id: recoveryCodes.id }),
    db.delete(authChallenges).where(eq(authChallenges.userId, userId)).returning({ id: authChallenges.id }),
    db.delete(hatidSessions).where(eq(hatidSessions.ownerId, userId)).returning({ id: hatidSessions.id }),
    db.delete(reportVotes).where(eq(reportVotes.userId, userId)).returning({ id: reportVotes.id }),
    db
      .delete(photos)
      .where(photoRows.length ? inArray(photos.id, photoRows.map((x) => x.id)) : none)
      .returning({ id: photos.id }),
    db.delete(roles).where(eq(roles.userId, userId)).returning({ id: roles.id }),
    db
      .delete(reports)
      .where(unverifiedIds.length ? inArray(reports.id, unverifiedIds) : none)
      .returning({ id: reports.id }),
    db
      .update(reports)
      .set({ reporterId: null, note: null })
      .where(verifiedIds.length ? inArray(reports.id, verifiedIds) : none)
      .returning({ id: reports.id }),
    db.update(audits).set({ auditorId: null }).where(eq(audits.auditorId, userId)).returning({ id: audits.id }),
    db.delete(users).where(and(eq(users.id, userId), isNull(users.deletedAt))).returning({ id: users.id }),
    auditInsert(db, {
      actorId: null,
      action: 'me.delete',
      details: { reports: mine.length, photos: photoRows.length },
    }),
  ]);
  if (del.length !== 1) throw new HttpError(404, 'not_found');
  return {
    deleted: {
      account: del.length,
      passkeys: p.length,
      sessions: s.length,
      recoveryCodes: c.length,
      pendingSignIns: ch.length,
      hatidShares: h.length,
      votes: v.length,
      photos: ph.length,
      roles: ro.length,
      unverifiedReports: ur.length,
      mapathonAuditsUnlinked: au.length,
      backedUpItems: bi.length,
      backup: bc.length,
    },
    kept: [
      ...(vr.length
        ? [
            {
              what: `${vr.length} verified barrier report(s), with your name and note removed`,
              why: 'They describe the street itself, and others rely on them to plan routes.',
            },
          ]
        : []),
      {
        what: 'Records of staff actions in the audit log',
        why: 'They hold no walker names. They let people check how staff used their powers.',
      },
      {
        what: 'Database backups for a short time',
        why: 'Our database provider keeps backups for a few days. Your data leaves them when they expire.',
      },
    ],
  };
}
