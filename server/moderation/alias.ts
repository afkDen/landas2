import { authSecret } from '../config.js';
import { hmac } from '../crypto.js';
import type { Db } from '../db.js';
import { writeAudit } from '../audit.js';

/**
 * Per-report reporter alias for moderators (ARCHITECTURE §11.4, THREAT_MODEL R7). The same person gets a
 * different alias on every report, so a moderator cannot follow one pseudonym across reports. Seeing a
 * reporter's other reports is a separate, audited action (`revealReporterHistory`), built on by modes/reports.
 */
export function reporterAlias(reportId: string, reporterId: string | null): string {
  if (!reporterId) return 'Reporter gone';
  const h = hmac(authSecret(), `alias:${reportId}:${reporterId}`).replace(/[^A-Za-z0-9]/g, '');
  return `Reporter ${h.slice(0, 4).toUpperCase()}`;
}

/** Trust as a band, never the number (moderators act on "new", "known", "trusted"). */
export function trustBand(trust: number, accountCreatedAt: Date, now = new Date()): 'new' | 'known' | 'trusted' {
  if (now.getTime() - accountCreatedAt.getTime() < 24 * 3600 * 1000 || trust < 5) return 'new';
  return trust >= 50 ? 'trusted' : 'known';
}

/** Must be called (and succeed) before a moderator screen shows a reporter's history. Reason is required. */
export async function recordHistoryReveal(
  db: Db,
  actor: { id: string; role: string },
  reportId: string,
  reason: string,
): Promise<void> {
  const clean = reason.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 200);
  if (clean.length < 10) throw new Error('A reason of at least 10 characters is required');
  await writeAudit(db, {
    actorId: actor.id,
    role: actor.role,
    action: 'moderation.reveal_reporter_history',
    target: `report:${reportId}`,
    details: { reason: clean },
  });
}
