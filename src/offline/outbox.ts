/** Guest and legacy pins are drafts. Only an explicit Send can bind a draft to
 * a signed-in publisher. Reconnect retries only that publisher's approved pins. */
import { announce, db, OUTBOX_CHANNEL, type QueuedReport } from './db';

export const REPORTS_ENDPOINT = '/api/reports';
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export type FlushResult = { sent: number; left: number; needsSignIn: boolean };

export async function queueReport(r: { hazard: string; lon: number; lat: number }): Promise<QueuedReport> {
  const item: QueuedReport = {
    id: crypto.randomUUID(), kind: 'quick_pin', hazard: r.hazard, lon: r.lon, lat: r.lat, createdAt: Date.now(), tries: 0,
  };
  await (await db()).put('outbox', item);
  announce(OUTBOX_CHANNEL, { type: 'queued' });
  return item;
}

export async function listOutbox(): Promise<QueuedReport[]> {
  const store = await db();
  const rows = await store.getAllFromIndex('outbox', 'createdAt');
  const cutoff = Date.now() - 30 * 86_400_000;
  for (const row of rows) {
    if (row.createdAt <= cutoff) await store.delete('outbox', row.id);
  }
  return rows.filter((row) => row.createdAt > cutoff);
}

export function reportBody(r: QueuedReport) {
  return { client_id: r.id, kind: r.kind, hazard: r.hazard, lon: r.lon, lat: r.lat, created_at: new Date(r.createdAt).toISOString() };
}

const offline = () => globalThis.navigator?.onLine === false;
const request: RequestInit = { credentials: 'same-origin', redirect: 'error', cache: 'no-store' };
const isJson = (res: Response) =>
  !res.redirected && res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() === 'application/json';

async function send(selected: Set<string>, fetchFn: Fetch): Promise<FlushResult> {
  const store = await db();
  const pins = (await listOutbox()).filter((p) => selected.size ? selected.has(p.id) : !!p.publisher);
  let sent = 0;
  let needsSignIn = false;
  const result = async () => ({ sent, left: (await listOutbox()).length, needsSignIn });
  if (!pins.length || offline()) return result();

  let publisher: string;
  try {
    const res = await fetchFn(REPORTS_ENDPOINT + '/publisher', request);
    needsSignIn = res.status === 401 || res.status === 403;
    if (res.status !== 200 || !isJson(res)) return result();
    publisher = (await res.json()).publisher;
    if (typeof publisher !== 'string' || !/^[a-f0-9]{64}$/.test(publisher)) return result();
  } catch {
    return result();
  }

  // Commit consent before the first POST, including when the response gets lost.
  // Re-read inside the transaction so another tab cannot resurrect a sent pin.
  const tx = store.transaction('outbox', 'readwrite');
  const approved: QueuedReport[] = [];
  for (const pin of pins) {
    const item = await tx.store.get(pin.id);
    if (!item || (item.publisher && item.publisher !== publisher)) continue;
    if (!item.publisher) {
      if (!selected.has(item.id)) continue;
      item.publisher = publisher;
      await tx.store.put(item);
    }
    approved.push(item);
  }
  await tx.done;

  for (const item of approved) {
    if (offline()) break;
    try {
      const res = await fetchFn(REPORTS_ENDPOINT, {
        ...request, method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Report-Publisher': publisher },
        body: JSON.stringify(reportBody(item)),
      });
      if (res.status === 401 || res.status === 403) {
        needsSignIn = true;
        break;
      }
      // An expired or conflicting pin must not starve later, valid pins.
      if ([400, 409, 422].includes(res.status)) continue;
      if ((res.status !== 200 && res.status !== 201) || !isJson(res)) break;
      const receipt = await res.json();
      if (receipt?.stored !== true || receipt.client_id !== item.id) break;
    } catch {
      break;
    }
    await store.delete('outbox', item.id);
    sent++;
  }
  const summary = await result();
  if (sent) announce(OUTBOX_CHANNEL, { type: 'sent', sent, left: summary.left });
  return summary;
}

// Serialize automatic and explicit sends without losing a selection to an in-flight flush.
let tail = Promise.resolve();
function schedule(ids: readonly string[], fetchFn: Fetch) {
  const selected = new Set(ids);
  const next = tail.then(() => send(selected, fetchFn));
  tail = next.then(() => undefined, () => undefined);
  return next;
}

export function flushOutbox(fetchFn: Fetch = fetch): Promise<FlushResult> {
  return schedule([], fetchFn);
}

export function publishOutbox(ids: readonly string[], fetchFn: Fetch = fetch): Promise<FlushResult> {
  if (!ids.length) return listOutbox().then((pins) => ({ sent: 0, left: pins.length, needsSignIn: false }));
  return schedule(ids, fetchFn);
}
