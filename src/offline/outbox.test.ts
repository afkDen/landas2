import { afterEach, expect, test, vi } from 'vitest';
import type { QueuedReport } from './db';
import { flushOutbox, listOutbox, queueReport } from './outbox';

vi.mock('./db', () => {
  const pins = new Map<string, QueuedReport>();
  const store = {
    put: (_table: string, pin: QueuedReport) => pins.set(pin.id, pin),
    getAllFromIndex: () => [...pins.values()],
    delete: (_table: string, id: string) => pins.delete(id),
  };
  return { db: async () => store, announce: vi.fn(), OUTBOX_CHANNEL: 'outbox' };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('a disconnect during startup flush leaves the pin untouched until reconnect', async () => {
  const network = { onLine: true };
  vi.stubGlobal('navigator', network);
  const pin = await queueReport({ hazard: 'blocked_sidewalk', lon: 121, lat: 14 });
  const send = vi.fn(async () => new Response(null, { status: 201 }));

  const startup = flushOutbox(send);
  network.onLine = false;
  expect(await startup).toMatchObject({ sent: 0, left: 1 });
  expect(send).not.toHaveBeenCalled();
  expect(await listOutbox()).toEqual([pin]);

  network.onLine = true;
  expect(await flushOutbox(send)).toMatchObject({ sent: 1, left: 0 });
  expect(send).toHaveBeenCalledTimes(1);
});
