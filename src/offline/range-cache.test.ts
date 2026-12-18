import { describe, expect, test } from 'vitest';
import { MAX_ENTRIES, rangeKey, rangeRead, type RangeStore } from './range-cache';

/** Behaves like the Cache API on keys: the fragment is ignored. */
function memoryStore(): RangeStore & { map: Map<string, Response> } {
  const map = new Map<string, Response>();
  const k = (key: string) => key.split('#')[0]!;
  return {
    map,
    match: async (key) => map.get(k(key))?.clone(),
    put: async (key, r) => {
      map.delete(k(key));
      map.set(k(key), r);
    },
    keys: async () => [...map.keys()].map((url) => ({ url })),
    delete: async (key) => map.delete(k(key)),
  };
}

const URL_ = 'https://example.test/data/basemap.pmtiles';
const req = (start: number, end: number) => new Request(URL_, { headers: { Range: `bytes=${start}-${end}` } });
const partial = (start: number, bytes: number[], end = start + bytes.length - 1, etag = '"v1"') =>
  new Response(new Uint8Array(bytes), {
    status: 206,
    headers: { 'Content-Range': `bytes ${start}-${end}/1000`, ETag: etag, 'Content-Type': 'application/octet-stream' },
  });
const offline = async (): Promise<Response> => {
  throw new TypeError('Failed to fetch');
};
const settle = () => new Promise((r) => setImmediate(r));

describe('archive range reads kept for offline use', () => {
  test('an exact 206 read with signal answers the same read without signal, as a 206 with the same bytes', async () => {
    const store = memoryStore();
    const online = await rangeRead(req(10, 13), store, async () => partial(10, [1, 2, 3, 4]));
    expect(online.status).toBe(206);
    await settle();
    expect(store.map.get(rangeKey(URL_, 10, 13))?.status).toBe(200);

    const res = await rangeRead(req(10, 13), store, offline);
    expect(res.status).toBe(206);
    expect(res.headers.get('Content-Range')).toBe('bytes 10-13/1000');
    expect(res.headers.get('ETag')).toBe('"v1"');
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([1, 2, 3, 4]);
  });

  test('the network always wins while it answers', async () => {
    const store = memoryStore();
    await rangeRead(req(0, 1), store, async () => partial(0, [1, 1], 1, '"old"'));
    await settle();
    const res = await rangeRead(req(0, 1), store, async () => partial(0, [9, 9], 1, '"new"'));
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([9, 9]);
  });

  test('never keeps a whole-file 200, a different range or a short body', async () => {
    const store = memoryStore();
    await rangeRead(req(0, 3), store, async () => new Response(new Uint8Array(4), { status: 200 }));
    await rangeRead(req(0, 3), store, async () => partial(4, [1, 2, 3, 4]));
    await rangeRead(req(0, 3), store, async () => partial(0, [1, 2], 3));
    await settle();
    expect(store.map.size).toBe(0);
  });

  test('a read never seen still fails without signal, and the store stays bounded', async () => {
    const store = memoryStore();
    await expect(rangeRead(req(50, 51), store, offline)).rejects.toThrow('Failed to fetch');
    for (let i = 0; i < MAX_ENTRIES + 5; i++) {
      await rangeRead(req(i * 2, i * 2 + 1), store, async () => partial(i * 2, [i % 256, 0]));
      await settle();
    }
    expect(store.map.size).toBe(MAX_ENTRIES);
    expect(store.map.has(rangeKey(URL_, 0, 1))).toBe(false);
  }, 30_000);
});
