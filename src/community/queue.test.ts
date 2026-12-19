import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { QueuedCheck } from './queue-db';
import { CHECKS_ENDPOINT, flushChecks, getCheck, hasWaiting, queueCheck, saveDraft } from './queue';

const rows = new Map<string, QueuedCheck>();
vi.mock('./queue-db', () => {
  const store = {
    get: async (_t: string, id: string) => structuredClone(rows.get(id)),
    getAll: async () => [...rows.values()].map((r) => structuredClone(r)),
    put: async (_t: string, r: QueuedCheck) => void rows.set(r.taskId, structuredClone(r)),
    delete: async (_t: string, id: string) => void rows.delete(id),
  };
  return { db: async () => store, WAITING_KEY: 'landas:checks:waiting' };
});

const storage = new Map<string, string>();
beforeEach(() => {
  rows.clear();
  storage.clear();
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

let n = 0;
async function draft(answers: QueuedCheck['answers'] = { lighting: 'lit' }) {
  n++;
  return saveDraft({
    taskId: `00000000-0000-4000-8000-00000000000${n % 10}`, mapathonId: 'm', mapathonName: 'Walk', clientId: `c${n}`,
    street: { name: 'Mabini Street', kind: 12, lengthM: 100, line: [[121, 14.5], [121.001, 14.5]], questions: ['lighting'] },
    answers, step: 1, state: 'draft', updatedAt: 0,
  });
}
type Send = (url: string, init?: RequestInit) => Promise<Response>;
const ok: Send = async () => Response.json({ stored: true }, { status: 201 });

test('drafts stay on the phone; only "send" queues them, and nothing goes out without signal', async () => {
  const d = await draft();
  const send = vi.fn<Send>(ok);
  expect(await flushChecks(send)).toEqual({ sent: 0, closed: 0, left: 0, needsSignIn: false });
  expect(send).not.toHaveBeenCalled();

  await queueCheck(d.taskId);
  expect(hasWaiting()).toBe(true);
  vi.stubGlobal('navigator', { onLine: false });
  expect((await flushChecks(send)).left).toBe(1);
  expect(send).not.toHaveBeenCalled();

  vi.stubGlobal('navigator', { onLine: true });
  expect(await flushChecks(send)).toEqual({ sent: 1, closed: 0, left: 0, needsSignIn: false });
  expect(send).toHaveBeenCalledWith(CHECKS_ENDPOINT, expect.objectContaining({ method: 'POST' }));
  expect(JSON.parse(send.mock.calls[0]![1]!.body as string)).toEqual({ client_id: d.clientId, task_id: d.taskId, answers: { lighting: 'lit' } });
  expect((await getCheck(d.taskId))!.state).toBe('sent');
  expect(hasWaiting()).toBe(false);
});

test('a lost reply retries with the same client id; a late draft save never reopens a queued check', async () => {
  const d = await draft();
  await queueCheck(d.taskId);
  await saveDraft({ ...d, answers: { lighting: 'dark' } });
  expect((await getCheck(d.taskId))!.answers).toEqual({ lighting: 'lit' });
  const lost = vi.fn(async () => {
    throw new TypeError('network');
  });
  expect((await flushChecks(lost)).left).toBe(1);
  const send = vi.fn<Send>(ok);
  await flushChecks(send);
  expect(JSON.parse(send.mock.calls[0]![1]!.body as string).client_id).toBe(d.clientId);
});

test('sign-in needed stops the queue; refused or already-finished streets do not block the rest', async () => {
  const a = await draft();
  const b = await draft();
  const c = await draft();
  for (const x of [a, b, c]) await queueCheck(x.taskId);
  expect(await flushChecks(vi.fn(async () => new Response(null, { status: 401 })))).toEqual({ sent: 0, closed: 0, left: 3, needsSignIn: true });

  const replies = [new Response(null, { status: 409 }), new Response(null, { status: 422 }), Response.json({ stored: true }, { status: 201 })];
  const send = vi.fn(async () => replies.shift()!);
  expect(await flushChecks(send)).toEqual({ sent: 1, closed: 2, left: 0, needsSignIn: false });
});

test('server trouble keeps the order and tries again later', async () => {
  const a = await draft();
  const b = await draft();
  await queueCheck(a.taskId);
  await queueCheck(b.taskId);
  const busy = vi.fn(async () => new Response(null, { status: 503 }));
  expect((await flushChecks(busy)).left).toBe(2);
  expect(busy).toHaveBeenCalledTimes(1);
  // Two flushes at once (page start and the online event) never post the same check twice.
  const send = vi.fn<Send>(ok);
  await Promise.all([flushChecks(send), flushChecks(send)]);
  expect(send).toHaveBeenCalledTimes(2);
});
