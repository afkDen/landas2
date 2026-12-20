// Assemble and check the GitHub Pages site for the static data.
//   node scripts/publish-site.mjs [--tiles data/build/tiles] [--graph data/build/graph] [--coverage data/build/coverage.json]
//                                 [--coverage-areas data/build/coverage-areas.json] [--places data/build/places]
//                                 [--search data/build/search] [--out _site] [--published-url https://afkden.github.io/landas2/]
//                                 [--pmtiles <path to pmtiles CLI>] [--part-bytes 8388608] [--check-only]
//
// Layout (ADR-2, docs/DECISIONS.md 2026-12-16):
//   _site/latest.json
//   _site/data/v{n}/{basemap,pedestrian,flood}.pmtiles.gz.parts/<offset>.gz   (8 MiB slices, never monolithic copies)
//   _site/data/v{n}/graph/, search/, places/stops.json, coverage.json, coverage-areas.json, packs/index.json, packs/{id}.json, manifest.json
//
// Published: split national archive parts + required data files and manifests only. Per-pack archive copies
// (packs/{id}/*.pmtiles) are never copied (decided 2026-12-14; Pages limit 1 GB); they stay in the workflow artifact.
// Any failed check exits non-zero and removes the output folder, so the deploy job never receives a bad site.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { cp, mkdir, open, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const MB = 1024 * 1024;
export const PART_BYTES = 8 * MB;
// Budgets: ARCHITECTURE section 4.1 and docs/DECISIONS.md. Site total is the 950 MB line under Pages' 1 GB.
// pedestrian: 300 MiB since the z16 street view (275 MiB measured 2026-12-20; docs/DECISIONS.md 2026-12-20).
export const BUDGET = { 'basemap.pmtiles': 480 * MB, 'pedestrian.pmtiles': 300 * MB, 'flood.pmtiles': 120 * MB };
export const BUDGET_GRAPH = 120 * MB;
export const BUDGET_SEARCH = 60 * MB;
export const BUDGET_PLACES = 5 * MB;
// The outlines are about 0.65 MB (2026-12-15); a jump means the simplification stopped working.
export const BUDGET_COVERAGE_AREAS = 2 * MB;
export const BUDGET_SITE = 950 * MB;
export const PUBLISHED = ['basemap.pmtiles', 'pedestrian.pmtiles', 'flood.pmtiles'];
// GitHub Pages compresses responses for unknown file types whenever the browser sends Accept-Encoding: gzip, and byte
// ranges then address the compressed stream, which breaks range reads. Files with a known binary type (.gz) are served
// untouched, so both the logical archive names and their parts use the .gz suffix.
export const ARCHIVE_SUFFIX = '.gz';

async function sha256(file) {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk);
  return h.digest('hex');
}

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

async function dirBytes(dir) {
  let n = 0;
  for (const f of await walk(dir)) n += (await stat(f)).size;
  return n;
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

async function readMaybeGzipJson(file) {
  const raw = await readFile(file);
  const body = raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw;
  return JSON.parse(body.toString('utf8'));
}

async function writeArchiveParts(srcFile, size, destDir, partBytes) {
  await mkdir(destDir, { recursive: true });
  const fh = await open(srcFile, 'r');
  try {
    const buf = Buffer.allocUnsafe(Math.min(partBytes, size));
    let offset = 0;
    let count = 0;
    while (offset < size) {
      const len = Math.min(partBytes, size - offset);
      let readTotal = 0;
      while (readTotal < len) {
        const { bytesRead } = await fh.read(buf, readTotal, len - readTotal, offset + readTotal);
        if (bytesRead === 0) throw new Error(`unexpected EOF reading ${srcFile} at ${offset + readTotal}`);
        readTotal += bytesRead;
      }
      await writeFile(join(destDir, `${offset}${ARCHIVE_SUFFIX}`), buf.subarray(0, len));
      offset += len;
      count++;
    }
    return count;
  } finally {
    await fh.close();
  }
}

async function verifyArchiveParts(partsDir, expectedSize, partBytes, expectedSha256, label) {
  if (!existsSync(partsDir)) return [`${label} parts folder missing after assembly`];
  const entries = (await readdir(partsDir)).sort();
  const expectedNames = [];
  const h = createHash('sha256');
  const errs = [];
  for (let offset = 0; offset < expectedSize; offset += partBytes) {
    const name = `${offset}${ARCHIVE_SUFFIX}`;
    expectedNames.push(name);
    const p = join(partsDir, name);
    if (!existsSync(p)) {
      errs.push(`${label}: assembled part ${name} missing`);
      continue;
    }
    const wantLen = Math.min(partBytes, expectedSize - offset);
    const data = await readFile(p);
    if (data.length !== wantLen) {
      errs.push(`${label}: assembled part ${name} is ${data.length} bytes, expected ${wantLen}`);
      continue;
    }
    h.update(data);
  }
  const extra = entries.filter((e) => !expectedNames.includes(e));
  if (extra.length) errs.push(`${label}: unexpected extra part file(s) ${extra.join(', ')}`);
  if (!errs.length) {
    const digest = h.digest('hex');
    if (digest !== expectedSha256) errs.push(`${label}: concatenated parts sha256 differs from manifest`);
  }
  return errs;
}

export async function publishSite(options = {}) {
  const tilesDir = resolve(options.tilesDir ?? 'data/build/tiles');
  const graphDir = resolve(options.graphDir ?? 'data/build/graph');
  const coverageFile = resolve(options.coverageFile ?? 'data/build/coverage.json');
  const coverageAreasFile = resolve(options.coverageAreasFile ?? join(coverageFile, '..', 'coverage-areas.json'));
  const placesDir = resolve(options.placesDir ?? 'data/build/places');
  const searchDir = resolve(options.searchDir ?? 'data/build/search');
  const outDir = resolve(options.outDir ?? '_site');
  const publishedUrl = String(options.publishedUrl ?? 'https://afkden.github.io/landas2/');
  const pmtilesCli = options.pmtilesCli ?? process.env.PMTILES ?? '';
  const partBytes = Number(options.partBytes ?? PART_BYTES);
  const checkOnly = Boolean(options.checkOnly);
  const fetchFn = options.fetchFn ?? fetch;
  const log = options.log ?? ((m) => console.log(`publish-site: ${m}`));

  const problems = [];
  const fail = (m) => problems.push(m);

  try {
    if (!Number.isSafeInteger(partBytes) || partBytes <= 0) fail(`part-bytes must be a positive integer, got ${partBytes}`);
    if (!existsSync(join(tilesDir, 'manifest.json'))) {
      fail(`${tilesDir}/manifest.json missing (run npm run pipeline:tiles)`);
    } else {
      const manifest = await readJson(join(tilesDir, 'manifest.json'));
      const n = manifest.data_version;
      if (!Number.isSafeInteger(n) || n < 200001010000) fail(`manifest.data_version must be a YYYYMMDDHHMM integer, got ${n}`);
      if (manifest.format !== 'landas-data-manifest') fail(`unexpected manifest format ${manifest.format}`);

      // 1. Every published national archive: present, size and SHA-256 as the manifest says, within budget, pmtiles verify.
      const byPath = new Map((manifest.files ?? []).map((f) => [f.path, f]));
      const graphHash = new Map();
      const archives = []; // { key, name, file, size, sha256 }
      const siteFiles = []; // { from, to, bytes }
      for (const name of PUBLISHED) {
        const entry = byPath.get(name);
        const file = join(tilesDir, name);
        if (!entry) { fail(`manifest.json has no entry for ${name}`); continue; }
        if (!existsSync(file)) { fail(`${name} missing`); continue; }
        const size = (await stat(file)).size;
        if (size !== entry.bytes) fail(`${name}: ${size} bytes on disk, manifest says ${entry.bytes}`);
        if (size > BUDGET[name]) fail(`${name}: ${size} bytes is over its budget of ${BUDGET[name]}`);
        const digest = await sha256(file);
        if (digest !== entry.sha256) fail(`${name}: sha256 differs from manifest.json`);
        if (pmtilesCli) {
          const r = spawnSync(pmtilesCli, ['verify', file], { encoding: 'utf8' });
          if (r.status !== 0) fail(`pmtiles verify ${name} failed: ${(r.stdout + r.stderr).trim().slice(0, 300)}`);
        }
        archives.push({ key: name.replace('.pmtiles', ''), name, file, size, sha256: entry.sha256 });
      }

      // 2. Pack manifests and index: every pack listed has its json, with files that match manifest.json (not published).
      const packIds = [];
      const indexFile = join(tilesDir, 'packs', 'index.json');
      if (!existsSync(indexFile)) fail('packs/index.json missing');
      else {
        const index = await readJson(indexFile);
        if (index.data_version !== n) fail(`packs/index.json data_version ${index.data_version} != manifest ${n}`);
        if (!index.packs?.length) fail('packs/index.json lists no packs');
        siteFiles.push({ from: indexFile, to: 'packs/index.json', bytes: (await stat(indexFile)).size });
        for (const p of index.packs ?? []) {
          const f = join(tilesDir, 'packs', `${p.id}.json`);
          if (!existsSync(f)) { fail(`pack manifest ${p.id}.json missing`); continue; }
          const pm = await readJson(f);
          if (pm.data_version !== n) fail(`${p.id}.json data_version ${pm.data_version} != ${n}`);
          for (const pf of pm.files ?? []) {
            if (pf.path.startsWith('graph/')) {
              const g = join(graphDir, pf.path.slice('graph/'.length));
              const ok = existsSync(g) && (await stat(g)).size === pf.bytes && (graphHash.get(g) ?? (await sha256(g))) === pf.sha256;
              if (!ok) fail(`${p.id}.json: ${pf.path} differs from the graph tile on disk`);
              else graphHash.set(g, pf.sha256);
              continue;
            }
            const e = byPath.get(pf.path);
            if (!e || e.bytes !== pf.bytes || e.sha256 !== pf.sha256) fail(`${p.id}.json: ${pf.path} does not match manifest.json`);
          }
          packIds.push(p.id);
          siteFiles.push({ from: f, to: `packs/${p.id}.json`, bytes: (await stat(f)).size });
        }
      }
      siteFiles.push({ from: join(tilesDir, 'manifest.json'), to: 'manifest.json', bytes: (await stat(join(tilesDir, 'manifest.json'))).size });

      // 3. Graph tiles: tiles.json lists what exists; every listed tile must be there.
      const graphIndexFile = join(graphDir, 'tiles.json');
      let graphTiles = [];
      let graphBytes = 0;
      if (!existsSync(graphIndexFile)) fail('graph/tiles.json missing');
      else {
        const gi = await readJson(graphIndexFile);
        const col = gi.columns ?? [];
        const iz = col.indexOf('z'), ix = col.indexOf('x'), iy = col.indexOf('y');
        for (const t of gi.tiles ?? []) {
          const relTile = `${t[iz]}/${t[ix]}/${t[iy]}.bin`;
          const f = join(graphDir, relTile);
          if (!existsSync(f)) { fail(`graph tile ${relTile} missing`); break; }
          graphTiles.push(relTile);
        }
        graphBytes = await dirBytes(graphDir);
        if (graphBytes > BUDGET_GRAPH) fail(`graph is ${graphBytes} bytes, over ${BUDGET_GRAPH}`);
        if (!(gi.tiles?.length > 0)) fail('graph/tiles.json lists no tiles');
      }

      // 4. Coverage, outlines and places/stops.json (all required).
      if (existsSync(coverageFile)) siteFiles.push({ from: coverageFile, to: 'coverage.json', bytes: (await stat(coverageFile)).size });
      else fail('coverage.json missing');

      if (existsSync(coverageAreasFile)) {
        const bytes = (await stat(coverageAreasFile)).size;
        if (bytes > BUDGET_COVERAGE_AREAS) fail(`coverage-areas.json is ${bytes} bytes, over ${BUDGET_COVERAGE_AREAS}`);
        siteFiles.push({ from: coverageAreasFile, to: 'coverage-areas.json', bytes });
      } else fail('coverage-areas.json missing');

      const stopsFile = join(placesDir, 'stops.json');
      if (!existsSync(stopsFile)) fail('places/stops.json missing');
      else {
        const stopsBytes = (await stat(stopsFile)).size;
        if (stopsBytes > BUDGET_PLACES) fail(`places/stops.json is ${stopsBytes} bytes, over ${BUDGET_PLACES}`);
        try {
          const stops = await readJson(stopsFile);
          if (stops?.version !== 1 || !Array.isArray(stops?.x) || stops.x.length === 0) fail('places/stops.json has invalid shape or zero stops');
        } catch (err) {
          fail(`places/stops.json invalid JSON: ${err.message}`);
        }
        siteFiles.push({ from: stopsFile, to: 'places/stops.json', bytes: stopsBytes });
      }

      // 5. Search index: gazetteer.json.gz and every listed shard are required.
      const shardNames = [];
      let searchBytes = 0;
      const gazFile = join(searchDir, 'gazetteer.json.gz');
      if (!existsSync(searchDir) || !existsSync(gazFile)) fail('search/gazetteer.json.gz missing');
      else {
        const gazBytes = (await stat(gazFile)).size;
        searchBytes += gazBytes;
        siteFiles.push({ from: gazFile, to: 'search/gazetteer.json.gz', bytes: gazBytes });
        try {
          const gaz = await readMaybeGzipJson(gazFile);
          if (gaz?.format !== 'landas-search' || !Array.isArray(gaz?.shards) || gaz.shards.length === 0) {
            fail('search/gazetteer.json.gz has invalid format or empty shard list');
          } else {
            for (const entry of gaz.shards) {
              const [z, x, y, expectedBytes] = entry ?? [];
              if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(expectedBytes)) {
                fail(`search/gazetteer.json.gz has malformed shard entry ${JSON.stringify(entry)}`);
                break;
              }
              const shardName = `${z}-${x}-${y}.json.gz`;
              const shardFile = join(searchDir, shardName);
              if (!existsSync(shardFile)) { fail(`search/${shardName} missing`); continue; }
              const actualBytes = (await stat(shardFile)).size;
              if (actualBytes !== expectedBytes) fail(`search/${shardName}: ${actualBytes} bytes on disk, gazetteer says ${expectedBytes}`);
              shardNames.push(shardName);
              searchBytes += actualBytes;
              siteFiles.push({ from: shardFile, to: `search/${shardName}`, bytes: actualBytes });
            }
          }
        } catch (err) {
          fail(`search/gazetteer.json.gz unreadable: ${err.message}`);
        }
        if (searchBytes > BUDGET_SEARCH) fail(`search is ${searchBytes} bytes, over ${BUDGET_SEARCH}`);
      }

      const archiveBytes = archives.reduce((s, a) => s + a.size, 0);
      const otherBytes = siteFiles.reduce((s, f) => s + f.bytes, 0);
      const total = archiveBytes + otherBytes + graphBytes;
      if (total > BUDGET_SITE) fail(`site would be ${total} bytes, over the ${BUDGET_SITE} budget (Pages limit 1 GB)`);

      // 6. Never go backwards: the new data_version must beat the one that is live (a missing latest.json is a first publish).
      let live = null;
      if (publishedUrl && publishedUrl !== 'none') {
        try {
          const res = await fetchFn(new URL('latest.json', publishedUrl), { headers: { 'cache-control': 'no-cache' } });
          if (res.ok) live = await res.json();
          else if (res.status !== 404) fail(`could not read the live latest.json (HTTP ${res.status}); refusing to publish blind`);
        } catch (e) {
          fail(`could not reach ${publishedUrl} (${e.message}); refusing to publish blind`);
        }
        if (live && Number.isSafeInteger(n) && !(n > live.data_version)) fail(`data_version ${n} does not beat the published ${live.data_version}`);
      }

      log(`data_version ${n}: archives ${(archiveBytes / MB).toFixed(1)} MB (${partBytes / MB} MB parts) + graph ${(graphBytes / MB).toFixed(1)} MB + search ${(searchBytes / MB).toFixed(1)} MB + ${siteFiles.length - shardNames.length - 1} files = ${(total / MB).toFixed(1)} MB of ${BUDGET_SITE / MB} MB`);
      if (!problems.length && !checkOnly) {
        // 7. Assemble. Only after every input check passed.
        await rm(outDir, { recursive: true, force: true });
        const root = join(outDir, 'data', `v${n}`);
        await mkdir(join(root, 'packs'), { recursive: true });
        for (const f of siteFiles) {
          const dest = join(root, ...f.to.split('/'));
          await mkdir(join(dest, '..'), { recursive: true });
          await cp(f.from, dest);
        }
        await cp(graphDir, join(root, 'graph'), { recursive: true });

        const latestArchives = {};
        const latestParts = {};
        for (const a of archives) {
          const relArchive = `data/v${n}/${a.name}${ARCHIVE_SUFFIX}`;
          const partsRelDir = `${relArchive}.parts/`;
          await writeArchiveParts(a.file, a.size, join(outDir, ...partsRelDir.split('/')), partBytes);
          latestArchives[a.key] = relArchive;
          latestParts[a.key] = { bytes: a.size, part_bytes: partBytes, dir: partsRelDir };
        }

        const latest = {
          format: 'landas-latest',
          format_version: 1,
          data_version: n,
          path: `data/v${n}/`,
          manifest: `data/v${n}/manifest.json`,
          packs_index: `data/v${n}/packs/index.json`,
          archive_suffix: ARCHIVE_SUFFIX,
          archives: latestArchives,
          parts: latestParts,
          extract_date: manifest.extract_date,
          built: manifest.built,
          published: new Date().toISOString(),
          total_bytes: total,
          previous: live ? { data_version: live.data_version, note: 'its folder is removed by this deploy (1 GB site limit); clients fall back to latest' } : null,
        };
        await writeFile(join(outDir, 'latest.json'), JSON.stringify(latest, null, 1) + '\n');
        await writeFile(join(outDir, '.nojekyll'), '');
        await writeFile(
          join(outDir, 'index.html'),
          '<!doctype html><meta charset="utf-8"><title>LANDAS data</title><p>Static data for LANDAS. See <a href="latest.json">latest.json</a>.</p>\n',
        );

        // 8. Post-assembly verification of every required file and every part digest.
        for (const relTop of ['latest.json', '.nojekyll', 'index.html']) {
          if (!existsSync(join(outDir, relTop))) fail(`assembled ${relTop} missing`);
        }
        const requiredInRoot = [
          'manifest.json', 'packs/index.json', ...packIds.map((id) => `packs/${id}.json`),
          'graph/tiles.json', ...graphTiles.map((t) => `graph/${t}`),
          'coverage.json', 'coverage-areas.json', 'places/stops.json',
          'search/gazetteer.json.gz', ...shardNames.map((s) => `search/${s}`),
        ];
        for (const relPath of requiredInRoot) {
          if (!existsSync(join(root, ...relPath.split('/')))) fail(`assembled ${relPath} missing`);
        }
        for (const a of archives) {
          if (existsSync(join(root, a.name + ARCHIVE_SUFFIX))) fail(`monolithic ${a.name}${ARCHIVE_SUFFIX} must not be published beside parts`);
          const partErrs = await verifyArchiveParts(join(root, `${a.name}${ARCHIVE_SUFFIX}.parts`), a.size, partBytes, a.sha256, a.name);
          for (const e of partErrs) fail(e);
        }

        if (!problems.length) {
          const written = await dirBytes(outDir);
          log(`assembled ${relative(process.cwd(), outDir) || '.'}${sep} ${(written / MB).toFixed(1)} MB (latest.json -> ${latest.path})`);
          return { dataVersion: n, totalBytes: total, writtenBytes: written, latest };
        }
      }
    }
  } catch (e) {
    fail(`unexpected error: ${e.stack || e.message}`);
  }

  if (problems.length) {
    if (!checkOnly) await rm(outDir, { recursive: true, force: true }).catch(() => {});
    const err = new Error(problems.join('; '));
    err.problems = problems;
    throw err;
  }
  return { checkOnly: true };
}

function parseArgs(argv) {
  const args = new Map();
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) args.set(argv[i], true);
    else args.set(argv[i], argv[++i]);
  }
  const opt = (k, d) => (args.has(k) ? args.get(k) : d);
  const coverageFile = resolve(opt('--coverage', 'data/build/coverage.json'));
  return {
    tilesDir: opt('--tiles', 'data/build/tiles'),
    graphDir: opt('--graph', 'data/build/graph'),
    coverageFile,
    coverageAreasFile: opt('--coverage-areas', join(coverageFile, '..', 'coverage-areas.json')),
    placesDir: opt('--places', 'data/build/places'),
    searchDir: opt('--search', 'data/build/search'),
    outDir: opt('--out', '_site'),
    publishedUrl: opt('--published-url', 'https://afkden.github.io/landas2/'),
    pmtilesCli: opt('--pmtiles', process.env.PMTILES || ''),
    partBytes: Number(opt('--part-bytes', PART_BYTES)),
    checkOnly: args.has('--check-only'),
  };
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  try {
    await publishSite(parseArgs(process.argv.slice(2)));
    console.log('publish-site: ok');
  } catch (err) {
    const list = Array.isArray(err?.problems) ? err.problems : [err?.message || String(err)];
    for (const p of list) console.error(`publish-site: FAIL ${p}`);
    process.exit(1);
  }
}
