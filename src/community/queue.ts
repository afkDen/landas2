/**
 * The offline street-check queue (SPEC AC18), on the same pattern as the report outbox (src/offline/outbox.ts):
 * answers are saved on the phone at every step, "Send" marks them queued, and they are sent when there is signal,
 * on page start and on the `online` event. Each check keeps one client id, so a lost reply never makes two checks.
 */
import { db, WAITING_KEY, type QueuedCheck } from './queue-db';

export const CHECKS_ENDPOINT = '/api/audits';
type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export type FlushResult = { sent: number; closed: number; left: number; needsSignIn: boolean };

const KEEP_SENT_MS = 7 * 86_400_000;
const request: RequestInit = { credentials: 'same-origin', redirect: 'error', cache: 'no-store' };

function flag(on: boolean) {
  try {
    if (on) globalThis.localStorage?.setItem(WAITING_KEY, '1');
    else globalThis.localStorage?.removeItem(WAITING_KEY);
  } catch {
    /* storage blocked: the community pages still send on open */
  }
}

export function hasWaiting(): boolean {
  try {
    return globalThis.localStorage?.getItem(WAITING_KEY) === '1';
  } catch {
    return false;
  }
}

export async function getCheck(taskId: string): Promise<QueuedCheck | undefined> {
  return (await db()).get('checks', taskId);
}

export async function listChecks(): Promise<QueuedCheck[]> {
  const store = await db();
  const rows = await store.getAll('checks');
  const cutoff = Date.now() - KEEP_SENT_MS;
  for (const r of rows) if ((r.state === 'sent' || r.state === 'closed') && r.updatedAt < cutoff) await store.delete('checks', r.taskId);
  return rows.filter((r) => !((r.state === 'sent' || r.state === 'closed') && r.updatedAt < cutoff));
}

/** Saves the volunteer's progress. A check already queued or sent is never changed by a late draft save. */
export async function saveDraft(check: QueuedCheck): Promise<QueuedCheck> {
  const store = await db();
  const existing = await store.get('checks', check.taskId);
  if (existing && existing.state !== 'draft') return existing;
  const next = { ...check, state: 'draft' as const, updatedAt: Date.now() };
  await store.put('checks', next);
  return next;
}

/** "Send my answers": queued now, sent as soon as there is signal. */
export async function queueCheck(taskId: string): Promise<QueuedCheck | undefined> {
  const store = await db();
  const item = await store.get('checks', taskId);
  if (!item || item.state !== 'draft') return item;
  const next = { ...item, state: 'queued' as const, updatedAt: Date.now() };
  await store.put('checks', next);
  flag(true);
  return next;
}

export async function discardCheck(taskId: string): Promise<void> {
  const store = await db();
  const item = await store.get('checks', taskId);
  if (item?.state === 'draft') await store.delete('checks', taskId);
}

async function send(fetchFn: Fetch): Promise<FlushResult> {
  const store = await db();
  const queued = (await store.getAll('checks')).filter((c) => c.state === 'queued').sort((a, b) => a.updatedAt - b.updatedAt);
  let sent = 0;
  let closed = 0;
  let needsSignIn = false;
  for (const item of queued) {
    if (globalThis.navigator?.onLine === false) break;
    let res: Response;
    try {
      res = await fetchFn(CHECKS_ENDPOINT, {
        ...request,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: item.clientId, task_id: item.taskId, answers: item.answers }),
      });
    } catch {
      break; // no signal after all: try again later
    }
    if (res.status === 401 || res.status === 403) {
      needsSignIn = true;
      break;
    }
    if (res.status === 200 || res.status === 201) {
      await store.put('checks', { ...item, state: 'sent', updatedAt: Date.now() });
      sent++;
      continue;
    }
    // 409: two people already checked this street (or the mapathon ended). 404/422: the street is gone or the
    // answers were refused. None of these will change by retrying, and must not block the checks behind them.
    if ([404, 409, 422].includes(res.status)) {
      await store.put('checks', { ...item, state: 'closed', updatedAt: Date.now() });
      closed++;
      continue;
    }
    break; // server trouble (429, 5xx): try later, in order
  }
  const left = (await store.getAll('checks')).filter((c) => c.state === 'queued').length;
  flag(left > 0);
  return { sent, closed, left, needsSignIn };
}

// One send at a time, so a page start and an `online` event never post the same check twice at once.
let tail: Promise<unknown> = Promise.resolve();
export function flushChecks(fetchFn: Fetch = fetch): Promise<FlushResult> {
  const next = tail.then(() => send(fetchFn));
  tail = next.catch(() => undefined);
  return next;
}
