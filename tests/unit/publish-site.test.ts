import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, test } from 'vitest';
import { publishSite } from '../../scripts/publish-site.mjs';

const temps: string[] = [];

afterEach(() => {
  while (temps.length) {
    const dir = temps.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

function sha256(buf: Uint8Array): string {
  return createHash('sha256').update(buf).digest('hex');
}

function makeFakePmtiles(seed: number, length: number): Buffer {
  const buf = Buffer.alloc(length);
  Buffer.from('PMTiles\x03').copy(buf, 0);
  for (let i = 8; i < length; i++) buf[i] = (i * 31 + seed) & 0xff;
  return buf;
}

interface FixtureDirs {
  root: string;
  tilesDir: string;
  graphDir: string;
  placesDir: string;
  searchDir: string;
  coverageFile: string;
  coverageAreasFile: string;
  outDir: string;
  archives: Record<string, Buffer>;
}

function buildFixture(): FixtureDirs {
  const root = mkdtempSync(join(tmpdir(), 'landas-publish-'));
  temps.push(root);
  const tilesDir = join(root, 'tiles');
  const packsDir = join(tilesDir, 'packs');
  const graphDir = join(root, 'graph');
  const placesDir = join(root, 'places');
  const searchDir = join(root, 'search');
  const outDir = join(root, 'site');

  mkdirSync(packsDir, { recursive: true });
  mkdirSync(join(graphDir, '12', '3420'), { recursive: true });
  mkdirSync(placesDir, { recursive: true });
  mkdirSync(searchDir, { recursive: true });

  const dataVersion = 202612161230;
  const archives = {
    'basemap.pmtiles': makeFakePmtiles(1, 2500),
    'pedestrian.pmtiles': makeFakePmtiles(2, 1700),
    'flood.pmtiles': makeFakePmtiles(3, 900),
  };
  for (const [name, buf] of Object.entries(archives)) writeFileSync(join(tilesDir, name), buf);

  const graphTile = Buffer.from('LANDAS_GRAPH_TILE_V1');
  writeFileSync(join(graphDir, '12', '3420', '1935.bin'), graphTile);
  writeFileSync(
    join(graphDir, 'tiles.json'),
    JSON.stringify({ columns: ['z', 'x', 'y', 'bytes'], tiles: [[12, 3420, 1935, graphTile.length]] }),
  );

  const packFile = { path: 'basemap.pmtiles', bytes: archives['basemap.pmtiles']!.length, sha256: sha256(archives['basemap.pmtiles']!) };
  const graphRef = { path: 'graph/12/3420/1935.bin', bytes: graphTile.length, sha256: sha256(graphTile) };
  writeFileSync(join(packsDir, 'index.json'), JSON.stringify({ data_version: dataVersion, packs: [{ id: 'pateros', name: 'Pateros' }] }));
  writeFileSync(join(packsDir, 'pateros.json'), JSON.stringify({ data_version: dataVersion, files: [packFile, graphRef] }));

  writeFileSync(
    join(tilesDir, 'manifest.json'),
    JSON.stringify({
      format: 'landas-data-manifest',
      data_version: dataVersion,
      extract_date: '2026-12-12',
      built: '2026-12-16T12:30:00Z',
      files: Object.entries(archives).map(([path, buf]) => ({ path, bytes: buf.length, sha256: sha256(buf) })),
    }),
  );

  const coverageFile = join(root, 'coverage.json');
  const coverageAreasFile = join(root, 'coverage-areas.json');
  writeFileSync(coverageFile, JSON.stringify({ format: 'landas-coverage', extract_date: '2026-12-12', cities: { columns: [], rows: [] } }));
  writeFileSync(coverageAreasFile, JSON.stringify({ format: 'landas-coverage-areas', scale: 100000, areas: {} }));

  writeFileSync(
    join(placesDir, 'stops.json'),
    JSON.stringify({ version: 1, extract_date: '2026-12-12', kinds: ['bench'], x: [12098190], y: [1458950], k: [0], s: [0], c: [0], n: ['Bench'], r: ['n1'] }),
  );
  writeFileSync(join(placesDir, 'station-osm.json'), JSON.stringify({ features: [] }));

  const shardBody = gzipSync(Buffer.from(JSON.stringify({ format: 'landas-search', version: 1, kinds: [], areas: [], name: [], alt: [], kind: [], area: [], x: [], y: [], rank: [], ref: [], approx: [] })));
  writeFileSync(join(searchDir, '8-214-118.json.gz'), shardBody);
  const gazBody = gzipSync(
    Buffer.from(JSON.stringify({ format: 'landas-search', version: 1, shards: [[8, 214, 118, shardBody.length, 0, '0000000000000000']] })),
  );
  writeFileSync(join(searchDir, 'gazetteer.json.gz'), gazBody);
  writeFileSync(join(searchDir, 'stats.json'), JSON.stringify({ shards: 1 }));

  return { root, tilesDir, graphDir, placesDir, searchDir, coverageFile, coverageAreasFile, outDir, archives };
}

function optsFor(f: FixtureDirs) {
  return {
    tilesDir: f.tilesDir,
    graphDir: f.graphDir,
    placesDir: f.placesDir,
    searchDir: f.searchDir,
    coverageFile: f.coverageFile,
    coverageAreasFile: f.coverageAreasFile,
    outDir: f.outDir,
    publishedUrl: 'none',
    partBytes: 1024,
    log: () => undefined,
  };
}

describe('publishSite', () => {
  test('splits national archives into byte-exact parts, omits monolithic copies, and publishes stops and search', async () => {
    const f = buildFixture();
    const res = await publishSite(optsFor(f));
    const versionRoot = join(f.outDir, 'data', `v${res.dataVersion}`);
    const latest = JSON.parse(readFileSync(join(f.outDir, 'latest.json'), 'utf8'));

    expect(latest.archives).toEqual({
      basemap: `data/v${res.dataVersion}/basemap.pmtiles.gz`,
      pedestrian: `data/v${res.dataVersion}/pedestrian.pmtiles.gz`,
      flood: `data/v${res.dataVersion}/flood.pmtiles.gz`,
    });
    expect(latest.parts).toEqual({
      basemap: { bytes: 2500, part_bytes: 1024, dir: `data/v${res.dataVersion}/basemap.pmtiles.gz.parts/` },
      pedestrian: { bytes: 1700, part_bytes: 1024, dir: `data/v${res.dataVersion}/pedestrian.pmtiles.gz.parts/` },
      flood: { bytes: 900, part_bytes: 1024, dir: `data/v${res.dataVersion}/flood.pmtiles.gz.parts/` },
    });

    for (const [name, original] of Object.entries(f.archives)) {
      expect(existsSync(join(versionRoot, `${name}.gz`))).toBe(false);
      const chunks: Buffer[] = [];
      for (let off = 0; off < original.length; off += 1024) {
        chunks.push(readFileSync(join(versionRoot, `${name}.gz.parts`, `${off}.gz`)));
      }
      const joined = Buffer.concat(chunks);
      expect(joined.equals(original)).toBe(true);
      expect(sha256(joined)).toBe(sha256(original));
    }

    expect(existsSync(join(versionRoot, 'places', 'stops.json'))).toBe(true);
    expect(existsSync(join(versionRoot, 'places', 'station-osm.json'))).toBe(false);
    expect(existsSync(join(versionRoot, 'search', 'gazetteer.json.gz'))).toBe(true);
    expect(existsSync(join(versionRoot, 'search', '8-214-118.json.gz'))).toBe(true);
    expect(existsSync(join(versionRoot, 'search', 'stats.json'))).toBe(false);
    expect(existsSync(join(versionRoot, 'coverage.json'))).toBe(true);
    expect(existsSync(join(versionRoot, 'coverage-areas.json'))).toBe(true);
    expect(existsSync(join(versionRoot, 'graph', '12', '3420', '1935.bin'))).toBe(true);
  });

  test('fails loudly and removes the output directory when any required input is missing or corrupt', async () => {
    const cases: Array<[string, (f: FixtureDirs) => void, RegExp]> = [
      ['places/stops.json', (f) => rmSync(join(f.placesDir, 'stops.json')), /places\/stops\.json missing/],
      ['search/gazetteer.json.gz', (f) => rmSync(join(f.searchDir, 'gazetteer.json.gz')), /search\/gazetteer\.json\.gz missing/],
      ['listed search shard', (f) => rmSync(join(f.searchDir, '8-214-118.json.gz')), /search\/8-214-118\.json\.gz missing/],
      ['coverage-areas.json', (f) => rmSync(f.coverageAreasFile), /coverage-areas\.json missing/],
      [
        'archive sha256 mismatch',
        (f) => writeFileSync(join(f.tilesDir, 'flood.pmtiles'), makeFakePmtiles(99, 900)),
        /flood\.pmtiles: sha256 differs/,
      ],
    ];

    for (const [, mutate, pattern] of cases) {
      const f = buildFixture();
      mkdirSync(f.outDir, { recursive: true });
      mutate(f);
      await expect(publishSite(optsFor(f))).rejects.toThrow(pattern);
      expect(existsSync(f.outDir)).toBe(false);
    }
  });
});
