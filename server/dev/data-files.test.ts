import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';
import type { serveData as ServeDataFn } from './data-files.js';

const ORIG_CWD = process.cwd();
const ORIG_E2E_BASEMAP = process.env.E2E_BASEMAP;
const temps: string[] = [];
const servers: Server[] = [];

async function startDataServer(serveData: typeof ServeDataFn): Promise<string> {
  const srv = createServer((req, res) => {
    if (!serveData(req, res)) {
      res.statusCode = 404;
      res.end('not-data');
    }
  });
  servers.push(srv);
  await new Promise<void>((resolveReady) => srv.listen(0, '127.0.0.1', () => resolveReady()));
  const addr = srv.address();
  if (!addr || typeof addr === 'string') throw new Error('unexpected server address');
  return `http://127.0.0.1:${addr.port}`;
}

async function loadDataFilesIn(dir: string, envBasemap?: string) {
  process.chdir(dir);
  if (envBasemap === undefined) delete process.env.E2E_BASEMAP;
  else process.env.E2E_BASEMAP = envBasemap;
  vi.resetModules();
  return import('./data-files.js');
}

function makeFixture() {
  const dir = mkdtempSync(join(tmpdir(), 'landas-data-files-'));
  temps.push(dir);
  mkdirSync(join(dir, 'data', 'build', 'tiles', 'packs'), { recursive: true });
  mkdirSync(join(dir, 'data', 'build', 'graph', '12', '1'), { recursive: true });
  mkdirSync(join(dir, 'data', 'build', 'search'), { recursive: true });

  const packsIndexBody = JSON.stringify({
    format: 'landas-pack-index',
    packs: [{ id: 'pateros', name: 'Pateros', kind: 'city', bbox: [121.06, 14.53, 121.08, 14.56] }],
  });
  const coverageBody = JSON.stringify({ format: 'landas-coverage', extract_date: '2026-12-12' });
  const basemapBytes = Buffer.from('PMTiles\x030123456789abcdefghijklmnopqrstuvwxyz');
  const graphBytes = Buffer.from('LNDG_GRAPH_TILE_0123456789');
  const searchBytes = Buffer.from([0x1f, 0x8b, 0x08, 0x00, 0xde, 0xad, 0xbe, 0xef]);

  writeFileSync(join(dir, 'data', 'build', 'tiles', 'packs', 'index.json'), packsIndexBody);
  writeFileSync(join(dir, 'data', 'build', 'tiles', 'basemap.pmtiles'), basemapBytes);
  writeFileSync(join(dir, 'data', 'build', 'coverage.json'), coverageBody);
  writeFileSync(join(dir, 'data', 'build', 'graph', '12', '1', '2.bin'), graphBytes);
  writeFileSync(join(dir, 'data', 'build', 'search', 'gazetteer.json.gz'), searchBytes);
  // Outside ROOTS, to verify traversal cannot reach real files on disk.
  writeFileSync(join(dir, 'data', 'secret.txt'), 'secret-data');
  writeFileSync(join(dir, 'secret.txt'), 'secret-root');

  return { dir, packsIndexBody, coverageBody, basemapBytes, graphBytes, searchBytes };
}

afterEach(async () => {
  process.chdir(ORIG_CWD);
  if (ORIG_E2E_BASEMAP === undefined) delete process.env.E2E_BASEMAP;
  else process.env.E2E_BASEMAP = ORIG_E2E_BASEMAP;
  while (servers.length) {
    const srv = servers.pop()!;
    await new Promise<void>((done) => srv.close(() => done()));
  }
});

afterAll(() => {
  process.chdir(ORIG_CWD);
  if (ORIG_E2E_BASEMAP === undefined) delete process.env.E2E_BASEMAP;
  else process.env.E2E_BASEMAP = ORIG_E2E_BASEMAP;
  while (temps.length) {
    rmSync(temps.pop()!, { recursive: true, force: true });
  }
});

describe('parseRange', () => {
  test('parses absent, bounded, open-ended, and suffix byte ranges', async () => {
    const { parseRange } = await loadDataFilesIn(ORIG_CWD);
    expect(parseRange(undefined, 100)).toBeNull();
    expect(parseRange('bytes=0-15', 100)).toEqual({ start: 0, end: 15 });
    expect(parseRange('bytes=10-', 100)).toEqual({ start: 10, end: 99 });
    expect(parseRange('bytes=-8', 100)).toEqual({ start: 92, end: 99 });
    expect(parseRange('bytes=-50', 10)).toEqual({ start: 0, end: 9 });
    expect(parseRange('bytes=5-500', 100)).toEqual({ start: 5, end: 99 });
  });

  test('rejects unsatisfiable and malformed ranges', async () => {
    const { parseRange } = await loadDataFilesIn(ORIG_CWD);
    for (const header of ['bytes=100-120', 'bytes=20-10', 'bytes=-', 'bytes=0-1, 2-3', 'items=0-5', 'bytes=abc-def']) {
      expect(parseRange(header, 100), header).toBe('invalid');
    }
  });
});

describe('resolveDataFile', () => {
  test('rejects non-/data/ paths, traversal, encoded traversal, null bytes, and directories', async () => {
    const f = makeFixture();
    const { resolveDataFile } = await loadDataFilesIn(f.dir);

    for (const bad of [
      '/',
      '/api/health',
      '/data',
      '/data-other/coverage.json',
      '/data/',
      '/data/packs',
      '/data/missing.json',
      '/data/../secret.txt',
      '/data/../../secret.txt',
      '/data/packs/../../secret.txt',
      '/data/%2e%2e/secret.txt',
      '/data/%2e%2e%2fsecret.txt',
      '/data/packs/%2e%2e/%2e%2e%2fsecret.txt',
      '/data/coverage.json\0.txt',
      '/data/coverage.json%00',
    ]) {
      expect(resolveDataFile(bad), bad).toBeNull();
    }
  });

  test('resolves valid files across data/build/tiles and data/build', async () => {
    const f = makeFixture();
    const { resolveDataFile } = await loadDataFilesIn(f.dir);

    expect(resolveDataFile('/data/packs/index.json')).toBe(resolve(f.dir, 'data', 'build', 'tiles', 'packs', 'index.json'));
    expect(resolveDataFile('/data/basemap.pmtiles')).toBe(resolve(f.dir, 'data', 'build', 'tiles', 'basemap.pmtiles'));
    expect(resolveDataFile('/data/coverage.json')).toBe(resolve(f.dir, 'data', 'build', 'coverage.json'));
    expect(resolveDataFile('/data/graph/12/1/2.bin')).toBe(resolve(f.dir, 'data', 'build', 'graph', '12', '1', '2.bin'));
    expect(resolveDataFile('/data/search/gazetteer.json.gz')).toBe(
      resolve(f.dir, 'data', 'build', 'search', 'gazetteer.json.gz'),
    );
  });

  test('supports E2E_BASEMAP override for basemap.pmtiles only', async () => {
    const f = makeFixture();
    const override = join(f.dir, 'override.pmtiles');
    writeFileSync(override, Buffer.from('PMTiles\x03override'));
    const { resolveDataFile } = await loadDataFilesIn(f.dir, override);

    expect(resolveDataFile('/data/basemap.pmtiles')).toBe(resolve(override));
    expect(resolveDataFile('/data/packs/index.json')).toBe(resolve(f.dir, 'data', 'build', 'tiles', 'packs', 'index.json'));
  });
});

describe('serveData', () => {
  test('returns false for non-/data/ paths and 404 for missing, traversal, or non-GET/HEAD requests', async () => {
    const f = makeFixture();
    const { serveData } = await loadDataFilesIn(f.dir);
    const origin = await startDataServer(serveData);

    const nonData = await fetch(`${origin}/api/health`);
    expect(nonData.status).toBe(404);
    expect(await nonData.text()).toBe('not-data');

    for (const badPath of ['/data/missing.json', '/data/../secret.txt', '/data/%2e%2e/secret.txt', '/data/coverage.json%00']) {
      const res = await fetch(`${origin}${badPath}`);
      expect(res.status, badPath).toBe(404);
    }

    for (const method of ['POST', 'PUT', 'DELETE']) {
      const res = await fetch(`${origin}/data/packs/index.json`, { method });
      expect(res.status, method).toBe(404);
    }
  });

  test('serves 200 with exact MIME type, range headers, and body for GET and HEAD', async () => {
    const f = makeFixture();
    const { serveData } = await loadDataFilesIn(f.dir);
    const origin = await startDataServer(serveData);

    const idxRes = await fetch(`${origin}/data/packs/index.json`);
    expect(idxRes.status).toBe(200);
    expect(idxRes.headers.get('content-type')).toBe('application/json');
    expect(idxRes.headers.get('accept-ranges')).toBe('bytes');
    expect(idxRes.headers.get('cache-control')).toBe('no-cache');
    expect(await idxRes.text()).toBe(f.packsIndexBody);

    const headRes = await fetch(`${origin}/data/packs/index.json`, { method: 'HEAD' });
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get('content-type')).toBe('application/json');
    expect(headRes.headers.get('content-length')).toBe(String(Buffer.byteLength(f.packsIndexBody)));
    expect((await headRes.arrayBuffer()).byteLength).toBe(0);

    const pmRes = await fetch(`${origin}/data/basemap.pmtiles`);
    expect(pmRes.status).toBe(200);
    expect(pmRes.headers.get('content-type')).toBe('application/octet-stream');
    expect(Buffer.from(await pmRes.arrayBuffer()).equals(f.basemapBytes)).toBe(true);

    const binRes = await fetch(`${origin}/data/graph/12/1/2.bin`);
    expect(binRes.status).toBe(200);
    expect(binRes.headers.get('content-type')).toBe('application/octet-stream');
    expect(Buffer.from(await binRes.arrayBuffer()).equals(f.graphBytes)).toBe(true);
  });

  test('serves 206 slices for single byte ranges and 416 for unsatisfiable or malformed ranges', async () => {
    const f = makeFixture();
    const { serveData } = await loadDataFilesIn(f.dir);
    const origin = await startDataServer(serveData);
    const size = f.basemapBytes.length;

    const r1 = await fetch(`${origin}/data/basemap.pmtiles`, { headers: { Range: 'bytes=0-15' } });
    expect(r1.status).toBe(206);
    expect(r1.headers.get('content-range')).toBe(`bytes 0-15/${size}`);
    expect(r1.headers.get('accept-ranges')).toBe('bytes');
    expect(r1.headers.get('cache-control')).toBe('no-cache');
    expect(Buffer.from(await r1.arrayBuffer()).equals(f.basemapBytes.subarray(0, 16))).toBe(true);

    const r2 = await fetch(`${origin}/data/basemap.pmtiles`, { headers: { Range: 'bytes=10-' } });
    expect(r2.status).toBe(206);
    expect(r2.headers.get('content-range')).toBe(`bytes 10-${size - 1}/${size}`);
    expect(Buffer.from(await r2.arrayBuffer()).equals(f.basemapBytes.subarray(10))).toBe(true);

    const r3 = await fetch(`${origin}/data/basemap.pmtiles`, { headers: { Range: 'bytes=-8' } });
    expect(r3.status).toBe(206);
    expect(r3.headers.get('content-range')).toBe(`bytes ${size - 8}-${size - 1}/${size}`);
    expect(Buffer.from(await r3.arrayBuffer()).equals(f.basemapBytes.subarray(size - 8))).toBe(true);

    for (const badRange of ['bytes=9999-10010', 'bytes=10-5', 'bytes=0-1,2-3', 'items=0-5']) {
      const badRes = await fetch(`${origin}/data/basemap.pmtiles`, { headers: { Range: badRange } });
      expect(badRes.status, badRange).toBe(416);
      expect(badRes.headers.get('content-range'), badRange).toBe(`bytes */${size}`);
      await badRes.arrayBuffer();
    }
  });

  const realPacksIndex = resolve(ORIG_CWD, 'data', 'build', 'tiles', 'packs', 'index.json');
  test.skipIf(!existsSync(realPacksIndex))('serves real repo data/build/tiles/packs/index.json when present', async () => {
    const { resolveDataFile, serveData } = await loadDataFilesIn(ORIG_CWD);
    expect(resolveDataFile('/data/packs/index.json')).toBe(realPacksIndex);

    const origin = await startDataServer(serveData);
    const res = await fetch(`${origin}/data/packs/index.json`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json');
    const body = await res.text();
    expect(body).toBe(readFileSync(realPacksIndex, 'utf8'));
    const parsed = JSON.parse(body) as { format?: string; packs?: unknown[] };
    expect(parsed.format).toBe('landas-pack-index');
    expect(Array.isArray(parsed.packs) && parsed.packs.length > 0).toBe(true);
  });
});
