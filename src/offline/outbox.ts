/**
 * Reports made without signal wait here and are sent when the phone is back online (SPEC AC12).
 *
 *   await queueReport({ hazard: 'blocked_sidewalk', lon, lat });   // always saved first, then sent if it can be
 *   await flushOutbox();                                             // on start, on 'online', after a new report
 *
 * Every report carries its own id (`client_id`), so sending the same one twice creates one report on the server.
 * A report stays queued when there is no signal, the server is busy or down, or the walker must sign in first;
 * it is dropped only when the server says it can never accept it (a bad request).
 */
import { announce, db, OUTBOX_CHANNEL, type QueuedReport } from './db';

export const REPORTS_ENDPOINT = '/api/reports';

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export type FlushResult = { sent: number; left: number; needsSignIn: boolean };

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export async function queueReport(r: { hazard: string; lon: number; lat: number }): Promise<QueuedReport> {
  const item: QueuedReport = { id: newId(), kind: 'quick_pin', hazard: r.hazard, lon: r.lon, lat: r.lat, createdAt: Date.now(), tries: 0 };
  await (await db()).put('outbox', item);
  announce(OUTBOX_CHANNEL, { type: 'queued' });
  return item;
}

export async function listOutbox(): Promise<QueuedReport[]> {
  try {
    return await (await db()).getAllFromIndex('outbox', 'createdAt');
  } catch {
    return [];
  }
}

/** What the server is sent for one queued report. */
export function reportBody(r: QueuedReport) {
  return { client_id: r.id, kind: r.kind, hazard: r.hazard, lon: r.lon, lat: r.lat, created_at: new Date(r.createdAt).toISOString() };
}

let running: Promise<FlushResult> | null = null;

/** Sends queued reports oldest first. Stops at the first one that cannot go now; the rest wait for the next try. */
export function flushOutbox(fetchFn: Fetch = (i, o) => fetch(i, o)): Promise<FlushResult> {
  running ??= (async () => {
    const store = await db();
    let sent = 0;
    let needsSignIn = false;
    for (const item of await listOutbox()) {
      let res: Response;
      // Signal can drop during the queue read or while sending an earlier pin.
      if (globalThis.navigator?.onLine === false) break;
      try {
        res = await fetchFn(REPORTS_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(reportBody(item)),
        });
      } catch {
        break; // no signal
      }
      if (res.ok || res.status === 409) {
        // 409: the server already has this report (sent before the answer was lost).
        await store.delete('outbox', item.id);
        sent++;
        continue;
      }
      if (res.status === 401 || res.status === 403) {
        needsSignIn = true;
        break;
      }
      if (res.status === 400 || res.status === 422) {
        await store.delete('outbox', item.id); // can never be accepted
        continue;
      }
      await store.put('outbox', { ...item, tries: item.tries + 1 });
      break; // busy, down or not there yet: try again later
    }
    const left = (await listOutbox()).length;
    if (sent) announce(OUTBOX_CHANNEL, { type: 'sent', sent, left });
    return { sent, left, needsSignIn };
  })().finally(() => {
    running = null;
  });
  return running;
}
