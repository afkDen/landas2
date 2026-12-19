/**
 * Street checks kept on this phone (IndexedDB through `idb`), so a volunteer can answer without signal and the
 * answers are sent later (src/community/queue.ts). Its own database, apart from `landas-offline`, so the offline
 * maps keep their schema version; "Clear this device" deletes it too (src/app/clear-device.ts).
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Answers, QuestionId } from './questions';

export const CHECKS_DB = 'landas-community';
/** Set while answers wait to be sent, so app start only opens this database when there is something to send. */
export const WAITING_KEY = 'landas:checks:waiting';

export type CheckState = 'draft' | 'queued' | 'sent' | 'closed';

export interface StreetInfo {
  name: string | null;
  kind: number;
  lengthM: number;
  line: Array<[number, number]>;
  questions: QuestionId[];
}

export interface QueuedCheck {
  taskId: string;
  mapathonId: string;
  mapathonName: string;
  /** Sent with the answers; the server treats a repeat with the same id as the same check. */
  clientId: string;
  street: StreetInfo;
  answers: Answers;
  /** The question the volunteer is on (index into street.questions; length = the summary). */
  step: number;
  state: CheckState;
  updatedAt: number;
}

interface ChecksDB extends DBSchema {
  checks: { key: string; value: QueuedCheck };
}

let dbp: Promise<IDBPDatabase<ChecksDB>> | null = null;

export function db(): Promise<IDBPDatabase<ChecksDB>> {
  if (!dbp) {
    const opening = openDB<ChecksDB>(CHECKS_DB, 1, {
      upgrade(d) {
        d.createObjectStore('checks', { keyPath: 'taskId' });
      },
      blocking(_current, _blocked, event) {
        (event.target as IDBDatabase | null)?.close();
        if (dbp === opening) dbp = null;
      },
      terminated() {
        if (dbp === opening) dbp = null;
      },
    });
    dbp = opening;
    opening.catch(() => {
      if (dbp === opening) dbp = null;
    });
  }
  return dbp;
}
