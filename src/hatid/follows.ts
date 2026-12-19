/**
 * What this browser needs to show a Hatid message by itself (used by the page and by src/sw.ts).
 *
 * Push payloads carry no names or places (THREAT_MODEL H3). When someone turns on messages, the page saves the
 * finished sentences here, in the language they read, with the walker's name already filled in from what this
 * browser decrypted. The service worker only adds the clock time. Entries are removed when the share ends or
 * expires, and "Clear this device" removes the database.
 */

export type NoticeKind = 'checkin' | 'stop' | 'overdue' | 'arrived' | 'ended';
export type Follow = {
  sid: string;
  role: 'contact' | 'walker';
  /** Where a tap on the message goes (the viewer link with its key, or the walker's share page). */
  link: string;
  expiresAt: number;
  texts: Partial<Record<NoticeKind, { title: string; body: string }>>;
};

export const HATID_DB = 'landas-hatid';
const STORE = 'follows';
/** Stands for the clock time in saved sentences; the service worker replaces it. */
export const TIME_MARK = '\u2060TIME\u2060';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(HATID_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'sid' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export const saveFollow = (f: Follow) => run('readwrite', (s) => s.put(f)).then(() => undefined);
export const getFollow = (sid: string) => run<Follow | undefined>('readonly', (s) => s.get(sid) as IDBRequest<Follow | undefined>);
export const dropFollow = (sid: string) => run('readwrite', (s) => s.delete(sid)).then(() => undefined);

/** Removes every saved share whose time is over. */
export async function pruneFollows(now = Date.now()): Promise<void> {
  const all = await run<Follow[]>('readonly', (s) => s.getAll() as IDBRequest<Follow[]>);
  for (const f of all) if (f.expiresAt < now) await dropFollow(f.sid);
}
