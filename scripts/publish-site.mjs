// Assemble and check the GitHub Pages site for the static data.
//   node scripts/publish-site.mjs [--tiles data/build/tiles] [--graph data/build/graph] [--coverage data/build/coverage.json]
//                                 [--coverage-areas data/build/coverage-areas.json]
//                                 [--search data/build/search] [--out _site] [--published-url https://afkden.github.io/landas2/]
//                                 [--pmtiles <path to pmtiles CLI>] [--check-only]
//
// Layout (ADR-2): _site/data/v{n}/{basemap,pedestrian,flood}.pmtiles.gz (see ARCHIVE_SUFFIX), graph/, search/ (if built), coverage.json,
// coverage-areas.json (city outlines, read by the map's checked badge where city boxes overlap),
// packs/index.json + packs/{id}.json, manifest.json; and _site/latest.json pointing at data/v{n}/.
// Published: national archives + manifests only. Per-pack archive copies (packs/{id}/*.pmtiles) are never copied
// (decided 2026-12-14; Pages limit 1 GB); they stay in the workflow artifact.
// Any failed check exits non-zero and removes the output folder, so the deploy job never receives a bad site.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve, relative, sep } from 'node:path';

const args = new Map();
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (!argv[i].startsWith('--')) continue;
  const next = argv[i + 1];
  if (next === undefined || next.startsWith('--')) args.set(argv[i], true);
  else args.set(argv[i], argv[++i]);
}
const opt = (k, d) => (args.has(k) ? args.get(k) : d);

const tilesDir = resolve(opt('--tiles', 'data/build/tiles'));
const graphDir = resolve(opt('--graph', 'data/build/graph'));
const coverageFile = resolve(opt('--coverage', 'data/build/coverage.json'));
const coverageAreasFile = resolve(opt('--coverage-areas', join(coverageFile, '..', 'coverage-areas.json')));
const searchDir = resolve(opt('--search', 'data/build/search'));
const outDir = resolve(opt('--out', '_site'));
const publishedUrl = String(opt('--published-url', 'https://afkden.github.io/landas2/'));
const pmtilesCli = opt('--pmtiles', process.env.PMTILES || '');

const MB = 1024 * 1024;
// Budgets: ARCHITECTURE section 4.1 and docs/DECISIONS.md (2026-12-14). Site total is the 950 MB line under Pages' 1 GB.
// The national z14 footprint replacement measured 446.7 MiB. Keep the total site gate unchanged.
const BUDGET = { 'basemap.pmtiles': 480 * MB, 'pedestrian.pmtiles': 170 * MB, 'flood.pmtiles': 120 * MB };
const BUDGET_GRAPH = 120 * MB;
const BUDGET_SEARCH = 60 * MB;
// The outlines are about 0.65 MB (2026-12-15); a jump means the simplification stopped working.
const BUDGET_COVERAGE_AREAS = 2 * MB;
const BUDGET_SITE = 950 * MB;
const PUBLISHED = ['basemap.pmtiles', 'pedestrian.pmtiles', 'flood.pmtiles'];
// GitHub Pages compresses responses for unknown file types (application/octet-stream, so .pmtiles) whenever the browser
// sends Accept-Encoding: gzip, and byte ranges then address the compressed stream, which breaks PMTiles. Files with a
// known binary type (.gz is application/gzip) are served untouched. Measured 2026-12-14: .pmtiles .bin .dat .br .pbf
// .sqlite are compressed; .gz .zip .png .mp4 .pdf .7z .bz2 .xz are not. The archives are therefore published as <name>.gz.
const ARCHIVE_SUFFIX = '.gz';

const problems = [];
const fail = (m) => problems.push(m);
const log = (m) => console.log(`publish-site: ${m}`);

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

async function main() {
  if (!existsSync(join(tilesDir, 'manifest.json'))) {
    fail(`${tilesDir}/manifest.json missing (run npm run pipeline:tiles)`);
    return;
  }
  const manifest = await readJson(join(tilesDir, 'manifest.json'));
  const n = manifest.data_version;
  if (!Number.isSafeInteger(n) || n < 200001010000) fail(`manifest.data_version must be a YYYYMMDDHHMM integer, got ${n}`);
  if (manifest.format !== 'landas-data-manifest') fail(`unexpected manifest format ${manifest.format}`);

  // 1. Every published national archive: present, size and SHA-256 as the manifest says, within budget, pmtiles verify.
  const byPath = new Map((manifest.files ?? []).map((f) => [f.path, f]));
  const graphHash = new Map();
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
    siteFiles.push({ from: file, to: name + ARCHIVE_SUFFIX, bytes: size });
  }

  // 2. Pack manifests and index: every pack listed has its json, with files that match manifest.json (not published).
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
          // Graph tiles are published; the pack lists them by exact bytes and hash.
          const g = join(graphDir, pf.path.slice('graph/'.length));
          const ok = existsSync(g) && (await stat(g)).size === pf.bytes && (graphHash.get(g) ?? (await sha256(g))) === pf.sha256;
          if (!ok) fail(`${p.id}.json: ${pf.path} differs from the graph tile on disk`);
          else graphHash.set(g, pf.sha256);
          continue;
        }
        const e = byPath.get(pf.path);
        if (!e || e.bytes !== pf.bytes || e.sha256 !== pf.sha256) fail(`${p.id}.json: ${pf.path} does not match manifest.json`);
      }
      siteFiles.push({ from: f, to: `packs/${p.id}.json`, bytes: (await stat(f)).size });
    }
  }
  siteFiles.push({ from: join(tilesDir, 'manifest.json'), to: 'manifest.json', bytes: (await stat(join(tilesDir, 'manifest.json'))).size });

  // 3. Graph tiles: tiles.json lists what exists; every listed tile must be there.
  const graphIndexFile = join(graphDir, 'tiles.json');
  let graphBytes = 0;
  if (!existsSync(graphIndexFile)) fail('graph/tiles.json missing');
  else {
    const gi = await readJson(graphIndexFile);
    const col = gi.columns ?? [];
    const iz = col.indexOf('z'), ix = col.indexOf('x'), iy = col.indexOf('y');
    for (const t of gi.tiles ?? []) {
      const f = join(graphDir, String(t[iz]), String(t[ix]), `${t[iy]}.bin`);
      if (!existsSync(f)) { fail(`graph tile ${t[iz]}/${t[ix]}/${t[iy]}.bin missing`); break; }
    }
    graphBytes = await dirBytes(graphDir);
    if (graphBytes > BUDGET_GRAPH) fail(`graph is ${graphBytes} bytes, over ${BUDGET_GRAPH}`);
    if (!(gi.tiles?.length > 0)) fail('graph/tiles.json lists no tiles');
  }

  if (existsSync(coverageFile)) siteFiles.push({ from: coverageFile, to: 'coverage.json', bytes: (await stat(coverageFile)).size });
  else fail('coverage.json missing');
  if (existsSync(coverageAreasFile)) {
    const bytes = (await stat(coverageAreasFile)).size;
    if (bytes > BUDGET_COVERAGE_AREAS) fail(`coverage-areas.json is ${bytes} bytes, over ${BUDGET_COVERAGE_AREAS}`);
    siteFiles.push({ from: coverageAreasFile, to: 'coverage-areas.json', bytes });
  } else fail('coverage-areas.json missing');

  let searchBytes = 0;
  if (existsSync(searchDir)) {
    searchBytes = await dirBytes(searchDir);
    if (searchBytes > BUDGET_SEARCH) fail(`search is ${searchBytes} bytes, over ${BUDGET_SEARCH}`);
  }

  const total = siteFiles.reduce((s, f) => s + f.bytes, 0) + graphBytes + searchBytes;
  if (total > BUDGET_SITE) fail(`site would be ${total} bytes, over the ${BUDGET_SITE} budget (Pages limit 1 GB)`);

  // 4. Never go backwards: the new data_version must beat the one that is live (a missing latest.json is a first publish).
  let live = null;
  if (publishedUrl && publishedUrl !== 'none') {
    try {
      const res = await fetch(new URL('latest.json', publishedUrl), { headers: { 'cache-control': 'no-cache' } });
      if (res.ok) live = await res.json();
      else if (res.status !== 404) fail(`could not read the live latest.json (HTTP ${res.status}); refusing to publish blind`);
    } catch (e) {
      fail(`could not reach ${publishedUrl} (${e.message}); refusing to publish blind`);
    }
    if (live && Number.isSafeInteger(n) && !(n > live.data_version)) fail(`data_version ${n} does not beat the published ${live.data_version}`);
  }

  log(`data_version ${n}: ${siteFiles.length} files + graph ${(graphBytes / MB).toFixed(1)} MB + search ${(searchBytes / MB).toFixed(1)} MB = ${(total / MB).toFixed(1)} MB of ${BUDGET_SITE / MB} MB`);
  if (problems.length || args.has('--check-only')) return;

  // 5. Assemble. Only after every check passed.
  await rm(outDir, { recursive: true, force: true });
  const root = join(outDir, 'data', `v${n}`);
  await mkdir(join(root, 'packs'), { recursive: true });
  for (const f of siteFiles) await cp(f.from, join(root, ...f.to.split('/')));
  await cp(graphDir, join(root, 'graph'), { recursive: true });
  if (searchBytes) await cp(searchDir, join(root, 'search'), { recursive: true });
  const latest = {
    format: 'landas-latest',
    format_version: 1,
    data_version: n,
    path: `data/v${n}/`,
    manifest: `data/v${n}/manifest.json`,
    packs_index: `data/v${n}/packs/index.json`,
    archive_suffix: ARCHIVE_SUFFIX,
    archives: Object.fromEntries(PUBLISHED.map((f) => [f.replace('.pmtiles', ''), `data/v${n}/${f}${ARCHIVE_SUFFIX}`])),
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
  const written = await dirBytes(outDir);
  log(`assembled ${relative(process.cwd(), outDir) || '.'}${sep} ${(written / MB).toFixed(1)} MB (latest.json -> ${latest.path})`);
}

await main().catch((e) => fail(`unexpected error: ${e.stack || e.message}`));
if (problems.length) {
  for (const p of problems) console.error(`publish-site: FAIL ${p}`);
  await rm(outDir, { recursive: true, force: true }).catch(() => {});
  process.exit(1);
}
log('ok');
