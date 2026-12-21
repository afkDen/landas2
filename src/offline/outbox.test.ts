import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { QueuedReport } from './db';
import { flushOutbox, listOutbox, publishOutbox, queueReport, REPORTS_ENDPOINT, sendWhenOnline, updatePin } from './outbox';

const pins = new Map<string, QueuedReport>();
vi.mock('./db', () => {
  const store = {
    put: (_table: string, pin: QueuedReport) => pins.set(pin.id, pin),
    getAllFromIndex: () => [...pins.values()],
    delete: (_table: string, id: string) => pins.delete(id),
    transaction: () => ({
      store: { get: (id: string) => structuredClone(pins.get(id)), put: (pin: QueuedReport) => pins.set(pin.id, pin) },
      done: Promise.resolve(),
    }),
  };
  return { db: async () => store, announce: vi.fn(), OUTBOX_CHANNEL: 'outbox' };
});
const queue = () => queueReport({ hazard: 'blocked_sidewalk', lon: 121, lat: 14 });
const account = (c = 'a') => Response.json({ publisher: c.repeat(64) });
const receipt = (id: string) => Response.json({ stored: true, client_id: id });
beforeEach(() => {
  pins.clear();
  vi.stubGlobal('navigator', { onLine: true });
});
afterEach(() => { vi.unstubAllGlobals(); });

test('drafts stay local, including after reconnect and unsuccessful sign-in', async () => {
  const pin = await queue();
  const send = vi.fn(async () => new Response(null, { status: 401 }));
  await flushOutbox(send);
  expect(send).not.toHaveBeenCalled();
  expect(await publishOutbox([pin.id], send)).toEqual({ sent: 0, left: 1, needsSignIn: true });
  await flushOutbox(send);
  expect(send.mock.calls).toEqual([[REPORTS_ENDPOINT + '/publisher', expect.not.objectContaining({ body: expect.anything() })]]);
  expect(await listOutbox()).toEqual([pin]);
});

test('lost reply: only selected pins retry, under the original account and id', async () => {
  const pin = await queue(), draft = await queue();
  const bodies: string[] = [];
  const send = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/publisher')) return account();
    expect(init?.redirect).toBe('error');
    bodies.push(String(init?.body));
    if (bodies.length === 1) throw new Error('disconnect');
    return receipt(pin.id);
  });
  expect(await publishOutbox([pin.id], send)).toMatchObject({ sent: 0, left: 2 });
  const startup = flushOutbox(send);
  vi.stubGlobal('navigator', { onLine: false });
  expect(await startup).toMatchObject({ sent: 0, left: 2 });
  vi.stubGlobal('navigator', { onLine: true });
  const other = vi.fn(async () => account('b'));
  await flushOutbox(other);
  expect(other).toHaveBeenCalledTimes(1);
  expect(await flushOutbox(send)).toMatchObject({ sent: 1, left: 1 });
  expect(bodies).toEqual([bodies[0], bodies[0]]);
  expect(JSON.parse(bodies[0]!)).toMatchObject({ client_id: pin.id });
  expect(await listOutbox()).toEqual([draft]);
});

test('only a matching JSON receipt removes a pin', async () => {
  const pin = await queue();
  for (const response of [
    new Response('<html>sign in</html>'), new Response(null, { status: 201 }),
    ...[400, 401, 403, 409, 422, 429, 503].map((status) => new Response(null, { status })),
    Response.json({ ok: true }), receipt('wrong'), Response.redirect('https://example.invalid/'),
    new Response('{', { headers: { 'Content-Type': 'application/json' } }),
    Object.defineProperty(receipt(pin.id), 'redirected', { value: true }),
  ]) {
    const send = async (url: string) => url.endsWith('/publisher') ? account() : response;
    expect(await publishOutbox([pin.id], send)).toMatchObject({ sent: 0, left: 1 });
  }
  expect((await listOutbox())[0]?.id).toBe(pin.id);
});

test('old drafts expire locally without being sent', async () => {
  const pin = await queue();
  pins.set(pin.id, { ...pin, createdAt: Date.now() - 31 * 86_400_000 });
  const send = vi.fn(async () => account());
  expect(await publishOutbox([pin.id], send)).toMatchObject({ sent: 0, left: 0 });
  expect(send).not.toHaveBeenCalled();
  expect(pins.size).toBe(0);
});

test('a repeated photo counts as sent; someone else kept photo means this one did not go', async () => {
  const problem = (code: string) =>
    new Response(JSON.stringify({ code }), { status: 409, headers: { 'Content-Type': 'application/problem+json' } });
  for (const [reply, failed] of [[problem('bad_request'), undefined], [problem('photo_exists'), 1]] as const) {
    pins.clear();
    const pin = await queue();
    await updatePin(pin.id, { photo: new Blob(['x'], { type: 'image/webp' }) });
    const send = async (url: string) => (url.endsWith('/publisher') ? account() : url.endsWith('/photo') ? reply : receipt(pin.id));
    expect(await publishOutbox([pin.id], send)).toEqual({ sent: 1, left: 0, needsSignIn: false, ...(failed ? { photoFailed: failed } : {}) });
  }
});

test('Send without signal goes out on the next connection; other drafts stay', async () => {
  const pin = await queue(), draft = await queue();
  vi.stubGlobal('navigator', { onLine: false });
  const posted: string[] = [];
  const send = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/publisher')) return account();
    posted.push(JSON.parse(String(init?.body)).client_id);
    return receipt(pin.id);
  });
  await sendWhenOnline(pin.id);
  await flushOutbox(send);
  expect(send).not.toHaveBeenCalled();
  vi.stubGlobal('navigator', { onLine: true });
  expect(await flushOutbox(send)).toEqual({ sent: 1, left: 1, needsSignIn: false });
  expect(posted).toEqual([pin.id]);
  expect(await listOutbox()).toEqual([draft]);
});

test('Send without signal and signed out: back to a draft that no later sign-in sends by itself', async () => {
  const pin = await queue();
  await sendWhenOnline(pin.id);
  const signedOut = vi.fn(async () => new Response(null, { status: 401 }));
  expect(await flushOutbox(signedOut)).toEqual({ sent: 0, left: 1, needsSignIn: true });
  expect((await listOutbox())[0]).toMatchObject({ sendLater: 'signin' });
  const send = vi.fn(async (url: string) => (url.endsWith('/publisher') ? account('b') : receipt(pin.id)));
  await flushOutbox(send);
  expect(send).not.toHaveBeenCalled();
  expect(await publishOutbox([pin.id], send)).toMatchObject({ sent: 1, left: 0 });
});

test('a pin without a problem cannot wait to be sent', async () => {
  const pin = await queueReport({ lon: 121, lat: 14, fromWalk: true });
  expect(await sendWhenOnline(pin.id)).toBeNull();
});
