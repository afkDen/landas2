/**
 * The data-access seam (data.ts) with in-memory stand-ins for OPFS, the Cache API and fetch: device copies win, the
 * network is the fallback, and with no network a stored file still reads. The browser proof is the @search e2e test.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DataUnavailableError, decodeJson, readDataFile, removeDataFile, storeDataFile } from './data';

class FakeFile {
  constructor(public data: Uint8Array) {}
  async arrayBuffer() {
    return this.data.slice().buffer;
  }
}
class FakeDir {
  dirs = new Map<string, FakeDir>();
  files = new Map<string, Uint8Array>();
  async getDirectoryHandle(name: string, o?: { create?: boolean }) {
    if (!this.dirs.has(name)) {
      if (!o?.create) throw new DOMException('missing', 'NotFoundError');
      this.dirs.set(name, new FakeDir());
    }
    return this.dirs.get(name)!;
  }
  async getFileHandle(name: string, o?: { create?: boolean }) {
    if (!this.files.has(name) && !o?.create) throw new DOMException('missing', 'NotFoundError');
    return {
      getFile: async () => new FakeFile(this.files.get(name) ?? new Uint8Array()),
      createWritable: async () => ({ write: async (b: Uint8Array) => void this.files.set(name, b), close: async () => {} }),
    };
  }
  async removeEntry(name: string) {
    this.files.delete(name);
  }
}

const BASE = 'https://data.test/v1';
let opfs: FakeDir;
let cache: Map<string, Uint8Array>;
let net: Map<string, Uint8Array>;
let online: boolean;
const bytes = (s: string) => new TextEncoder().encode(s);

beforeEach(() => {
  opfs = new FakeDir();
  cache = new Map();
  net = new Map();
  online = true;
  vi.stubGlobal('navigator', { storage: { getDirectory: async () => opfs } });
  vi.stubGlobal('caches', {
    open: async () => ({
      match: async (url: string) => (cache.has(url) ? new Response(cache.get(url)! as BodyInit) : undefined),
      put: async (url: string, res: Response) => void cache.set(url, new Uint8Array(await res.arrayBuffer())),
      delete: async (url: string) => cache.delete(url),
    }),
  });
  vi.stubGlobal('fetch', async (url: string) => {
    if (!online) throw new TypeError('Failed to fetch');
    return net.has(url) ? new Response(net.get(url)! as BodyInit) : new Response(null, { status: 404 });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('readDataFile', () => {
  test('reads from the network when nothing is stored', async () => {
    net.set(`${BASE}/search/a.json.gz`, bytes('net'));
    const f = await readDataFile('search/a.json.gz', { baseUrl: BASE });
    expect(f.from).toBe('network');
    expect(new TextDecoder().decode(f.bytes)).toBe('net');
  });

  test('a file stored for offline use is read with the network off (OPFS)', async () => {
    expect(await storeDataFile('search/a.json.gz', bytes('saved'), BASE)).toBe('opfs');
    online = false;
    const f = await readDataFile('search/a.json.gz', { baseUrl: BASE });
    expect(f).toMatchObject({ from: 'device' });
    expect(new TextDecoder().decode(f.bytes)).toBe('saved');
  });

  test('falls back to the Cache API when OPFS cannot write', async () => {
    vi.stubGlobal('navigator', {});
    expect(await storeDataFile('search/b.json.gz', bytes('cached'), BASE)).toBe('cache');
    online = false;
    expect((await readDataFile('search/b.json.gz', { baseUrl: BASE })).from).toBe('device');
  });

  test('device copies win over the network', async () => {
    net.set(`${BASE}/search/a.json.gz`, bytes('net'));
    await storeDataFile('search/a.json.gz', bytes('saved'), BASE);
    expect(new TextDecoder().decode((await readDataFile('search/a.json.gz', { baseUrl: BASE })).bytes)).toBe('saved');
  });

  test('no copy and no network: DataUnavailableError marked offline', async () => {
    online = false;
    const err = await readDataFile('search/c.json.gz', { baseUrl: BASE }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DataUnavailableError);
    expect((err as DataUnavailableError).offline).toBe(true);
  });

  test('keep: a network read leaves a copy that later works offline', async () => {
    net.set(`${BASE}/search/gazetteer.json.gz`, bytes('g'));
    await readDataFile('search/gazetteer.json.gz', { baseUrl: BASE, keep: true });
    online = false;
    expect((await readDataFile('search/gazetteer.json.gz', { baseUrl: BASE })).from).toBe('device');
  });

  test('removeDataFile forgets both copies; paths cannot climb out', async () => {
    await storeDataFile('search/a.json.gz', bytes('x'), BASE);
    await removeDataFile('search/a.json.gz', BASE);
    online = false;
    await expect(readDataFile('search/a.json.gz', { baseUrl: BASE })).rejects.toBeInstanceOf(DataUnavailableError);
    await expect(readDataFile('../secret', { baseUrl: BASE })).rejects.toThrow('Bad data path');
  });
});

test('decodeJson reads gzip bodies and plain JSON', async () => {
  const gz = new Uint8Array(await new Response(new Blob([bytes('{"a":1}')]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  expect(await decodeJson(gz)).toEqual({ a: 1 });
  expect(await decodeJson(bytes('{"b":2}'))).toEqual({ b: 2 });
});
