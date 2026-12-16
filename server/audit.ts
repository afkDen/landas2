import { auditLog } from '../db/schema.js';
import type { Db } from './db.js';

/**
 * Writes one row to the append-only audit log (THREAT_MODEL C8). The database fills the hash chain.
 * Rules: no subject coordinates, no Hatid ids, no report free text, no raw IPs. A walker's own self-service
 * actions are written with actorId null so the row never has to change when the account is deleted.
 */
export type AuditEntry = {
  actorId: string | null;
  role?: string | null;
  action: string;
  target?: string | null;
  details?: Record<string, unknown>;
};

export async function writeAudit(db: Db, entry: AuditEntry): Promise<void> {
  await db.insert(auditLog).values({
    actorId: entry.actorId,
    role: entry.role ?? null,
    action: entry.action,
    target: entry.target ?? null,
    details: entry.details ?? null,
  });
}

/** The query form, for use inside db.batch([...]) so the audit row commits with the change it records. */
export function auditInsert(db: Db, entry: AuditEntry) {
  return db.insert(auditLog).values({
    actorId: entry.actorId,
    role: entry.role ?? null,
    action: entry.action,
    target: entry.target ?? null,
    details: entry.details ?? null,
  });
}
