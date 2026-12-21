/** Guest and legacy pins are drafts. Only an explicit Send can bind a draft to
 * a signed-in publisher. Reconnect retries only that publisher's approved pins, and
 * the pins whose Send was pressed without signal (sendLater). */
import { reportsChanged } from '../modes/store';
import { announce, db, OUTBOX_CHANNEL, type QueuedReport } from './db';

export const REPORTS_ENDPOINT = '/api/reports';
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export type FlushResult = { sent: number; left: number; needsSignIn: boolean; photoFailed?: number };

/** Saves a pin on this phone. `hazard` may be empty for a pin dropped while walking (finished after arrival). */
export async function queueReport(r: { hazard?: string; lon: number; lat: number; fromWalk?: boolean }): Promise<QueuedReport> {
  const item: QueuedReport = {
    id: crypto.randomUUID(), kind: 'quick_pin', hazard: r.hazard ?? '', lon: r.lon, lat: r.lat, createdAt: Date.now(), tries: 0,
    ...(r.fromWalk ? { fromWalk: true } : {}),
  };
  await (await db()).put('outbox', item);
  announce(OUTBOX_CHANNEL, { type: 'queued' });
  return item;
}

/** Finishes a draft: the problem and an optional checked photo. Pins already chosen for sending stay as they are. */
export async function updatePin(id: string, patch: { hazard?: string; photo?: Blob | null }): Promise<QueuedReport | null> {
  const store = await db();
  const tx = store.transaction('outbox', 'readwrite');
  const item = await tx.store.get(id);
  if (!item || item.publisher) {
    await tx.done;
    return null;
  }
  if (patch.hazard !== undefined) item.hazard = patch.hazard;
  if (patch.photo === null) delete item.photo;
  else if (patch.photo) item.photo = patch.photo;
  await tx.store.put(item);
  await tx.done;
  announce(OUTBOX_CHANNEL, { type: 'updated' });
  return item;
}

/** Send was pressed without signal: the next connection sends it. Null when the pin is gone or already bound. */
export async function sendWhenOnline(id: string): Promise<QueuedReport | null> {
  const store = await db();
  const tx = store.transaction('outbox', 'readwrite');
  const item = await tx.store.get(id);
  if (!item || !item.hazard) {
    await tx.done;
    return null;
  }
  if (!item.publisher) {
    item.sendLater = 'waiting';
    await tx.store.put(item);
  }
  await tx.done;
  announce(OUTBOX_CHANNEL, { type: 'updated' });
  return item;
}

/** Nobody is signed in: pins waiting for signal become drafts that ask for a sign-in. */
async function handBack(): Promise<void> {
  const store = await db();
  const waiting = (await listOutbox()).filter((p) => p.sendLater === 'waiting');
  if (!waiting.length) return;
  const tx = store.transaction('outbox', 'readwrite');
  for (const { id } of waiting) {
    const item = await tx.store.get(id);
    if (item?.sendLater === 'waiting') await tx.store.put({ ...item, sendLater: 'signin' });
  }
  await tx.done;
  announce(OUTBOX_CHANNEL, { type: 'updated' });
}

export async function getPin(id: string): Promise<QueuedReport | undefined> {
  return (await listOutbox()).find((pin) => pin.id === id);
}

/** Ids of reports this phone sent (live report ids from receipts), so post-trip questions never ask about them. */
export const MINE_KEY = 'landas:reports:mine';
export function rememberMine(id: unknown): void {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return;
  try {
    const list = JSON.parse(globalThis.localStorage?.getItem(MINE_KEY) ?? '[]') as string[];
    globalThis.localStorage?.setItem(MINE_KEY, JSON.stringify([id, ...list.filter((x) => x !== id)].slice(0, 100)));
  } catch {
    /* storage full or blocked: the server ignores a reporter's own answers anyway */
  }
}
export function mine(): Set<string> {
  try {
    return new Set(JSON.parse(globalThis.localStorage?.getItem(MINE_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

type PhotoOutcome = 'sent' | 'failed' | 'retry' | 'signin';

async function sendPhoto(item: QueuedReport, fetchFn: Fetch): Promise<PhotoOutcome> {
  if (!item.photo) return 'sent';
  try {
    const res = await fetchFn(REPORTS_ENDPOINT + '/' + encodeURIComponent(item.id) + '/photo', {
      ...request, method: 'PUT', headers: { 'Content-Type': item.photo.type }, body: item.photo,
    });
    if (res.status === 401 || res.status === 403) return 'signin';
    // 409 repeats this pin's own stored photo, unless someone else's photo of the same problem is already kept.
    if (res.status === 409) return (await problemCode(res)) === 'photo_exists' ? 'failed' : 'sent';
    if (res.status === 201) return 'sent';
    // Refused (422, 413, 415, 404) or photos switched off here (503 photos_unavailable): drop the photo, keep the report.
    if (res.status >= 400 && res.status < 500) return 'failed';
    if (res.status === 503 && (await problemCode(res)) === 'photos_unavailable') return 'failed';
    return 'retry';
  } catch {
    return 'retry';
  }
}
const problemCode = async (res: Response): Promise<string | undefined> =>
  res.headers.get('content-type')?.startsWith('application/problem+json')
    ? (await res.json().catch(() => null))?.code
    : undefined;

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
  // A pin dropped while walking is sent only after the walker has chosen the problem.
  const pins = (await listOutbox()).filter((p) => !!p.hazard && (selected.size ? selected.has(p.id) : !!p.publisher || p.sendLater === 'waiting'));
  let sent = 0;
  let photoFailed = 0;
  let needsSignIn = false;
  const result = async () => ({ sent, left: (await listOutbox()).length, needsSignIn, ...(photoFailed ? { photoFailed } : {}) });
  if (!pins.length || offline()) return result();

  let publisher: string;
  try {
    const res = await fetchFn(REPORTS_ENDPOINT + '/publisher', request);
    needsSignIn = res.status === 401 || res.status === 403;
    if (needsSignIn) await handBack();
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
      if (!selected.has(item.id) && item.sendLater !== 'waiting') continue;
      item.publisher = publisher;
      delete item.sendLater;
      await tx.store.put(item);
    }
    approved.push(item);
  }
  await tx.done;

  for (const item of approved) {
    if (offline()) break;
    if (!item.reportStored) try {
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
      rememberMine(receipt.id);
      reportsChanged();
    } catch {
      break;
    }
    const photo = await sendPhoto(item, fetchFn);
    if (photo === 'retry' || photo === 'signin') {
      // The report is stored; keep only the photo for the next try.
      await store.put('outbox', { ...item, reportStored: true });
      if (!item.reportStored) sent++;
      if (photo === 'signin') needsSignIn = true;
      break;
    }
    if (photo === 'failed') photoFailed++;
    await store.delete('outbox', item.id);
    if (!item.reportStored) sent++;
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
