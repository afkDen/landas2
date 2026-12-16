// npm run data:check [-- --url https://afkden.github.io/landas2/] [--origin https://example.org] [--retries N]
// Checks the PUBLISHED static data (ADR-2, docs/DECISIONS.md 2026-12-16): latest.json, manifest.json, CORS, split
// archive parts with HTTP 206 byte ranges, and every required file the app fetches (packs, graph, coverage, outlines,
// places/stops.json, search gazetteer + shard). Plain Node 22, no dependencies.
import { gunzipSync } from 'node:zlib';

const argv = process.argv.slice(2);
const get = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 ? argv[i + 1] : d;
};
const base = new URL(get('--url', process.env.LANDAS_DATA_URL || 'https://afkden.github.io/landas2/').replace(/\/?$/, '/'));
const origin = get('--origin', 'https://landas.example');
const retries = Number(get('--retries', '1'));

const problems = [];
const ok = (m) => console.log(`  ok   ${m}`);
const bad = (m) => {
  problems.push(m);
  console.log(`  FAIL ${m}`);
};
const check = (cond, good, fault) => (cond ? ok(good) : bad(fault));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function req(url, init = {}) {
  const headers = { origin, 'accept-encoding': 'gzip, br', ...init.headers };
  return fetch(url, { ...init, headers });
}
const acao = (r) => r.headers.get('access-control-allow-origin');
const corsOk = (r) => acao(r) === '*' || acao(r) === origin;

async function pool(items, concurrency, fn) {
  let next = 0;
  async function slot() {
    while (next < items.length) {
      const idx = next++;
      await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, slot));
}

async function fetchJson(url, label) {
  const r = await req(url);
  if (!r.ok) {
    bad(`${label}: HTTP ${r.status}`);
    await r.arrayBuffer().catch(() => {});
    return null;
  }
  check(corsOk(r), `${label} CORS`, `${label} has no CORS header`);
  try {
    return await r.json();
  } catch (e) {
    bad(`${label}: invalid JSON (${e.message})`);
    return null;
  }
}

async function fetchMaybeGzipJson(url, label) {
  const r = await req(url);
  if (!r.ok) {
    bad(`${label}: HTTP ${r.status}`);
    await r.arrayBuffer().catch(() => {});
    return null;
  }
  check(corsOk(r), `${label} CORS`, `${label} has no CORS header`);
  try {
    const raw = Buffer.from(await r.arrayBuffer());
    const text = raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw).toString('utf8') : raw.toString('utf8');
    return JSON.parse(text);
  } catch (e) {
    bad(`${label}: unreadable gzip JSON (${e.message})`);
    return null;
  }
}

async function checkMonolithicArchive(name, archivePath, expectedBytes) {
  const pm = new URL(archivePath, base);
  const head = await req(pm, { headers: { range: 'bytes=0-126' } });
  check(head.status === 206, `${name}: Range bytes=0-126 returns 206 Partial Content`, `${name}: Range request returned HTTP ${head.status} (expected 206)`);
  if (head.status === 206 || head.status === 200) {
    const buf = Buffer.from(await head.arrayBuffer());
    const cr = head.headers.get('content-range');
    check(buf.length === 127, `${name}: got exactly 127 bytes`, `${name}: got ${buf.length} bytes, expected 127`);
    check(buf.subarray(0, 7).toString('latin1') === 'PMTiles' && buf[7] === 3, `${name}: header magic "PMTiles", spec version 3`, `${name}: bytes 0-6 are not the PMTiles v3 header`);
    const total = Number(/\/(\d+)$/.exec(cr ?? '')?.[1]);
    check(/^bytes 0-126\/\d+$/.test(cr ?? ''), `${name}: Content-Range ${cr}`, `${name}: Content-Range is "${cr}"`);
    if (expectedBytes) check(total === expectedBytes, `${name}: size ${total} equals the manifest (${expectedBytes})`, `${name}: size ${total} differs from the manifest (${expectedBytes})`);
    check(!head.headers.get('content-encoding'), `${name}: no content-encoding on the range response`, `${name}: content-encoding ${head.headers.get('content-encoding')} would break range reads`);
    check(head.headers.get('accept-ranges') === 'bytes', `${name}: Accept-Ranges: bytes`, `${name}: Accept-Ranges is "${head.headers.get('accept-ranges')}"`);
    check(corsOk(head), `${name}: archive CORS (access-control-allow-origin: ${acao(head)})`, `${name}: archive has no CORS header`);
    if (total) {
      const tail = await req(pm, { headers: { range: `bytes=${total - 64}-${total - 1}` } });
      const tb = Buffer.from(await tail.arrayBuffer());
      check(tail.status === 206 && tb.length === 64, `${name}: last 64 bytes by range (206, 64 bytes)`, `${name}: tail range HTTP ${tail.status}, ${tb.length} bytes`);
    }
  }
  return { probeUrl: pm, head };
}

async function checkSplitArchive(name, partMeta, expectedBytes) {
  if (!partMeta || typeof partMeta.dir !== 'string' || !Number.isSafeInteger(partMeta.bytes) || !Number.isSafeInteger(partMeta.part_bytes) || partMeta.bytes <= 0 || partMeta.part_bytes <= 0) {
    bad(`${name}: latest.parts.${name} is missing or malformed`);
    return null;
  }
  const { bytes, part_bytes: partBytes, dir } = partMeta;
  if (expectedBytes) check(bytes === expectedBytes, `${name}: split size ${bytes} equals manifest (${expectedBytes})`, `${name}: split size ${bytes} differs from manifest (${expectedBytes})`);
  const dirUrl = new URL(dir.endsWith('/') ? dir : `${dir}/`, base);

  // Part 0 header check
  const part0Url = new URL('0.gz', dirUrl);
  const firstPartLen = Math.min(partBytes, bytes);
  const head = await req(part0Url, { headers: { range: 'bytes=0-126' } });
  check(head.status === 206, `${name}: part 0.gz Range bytes=0-126 returns 206`, `${name}: part 0.gz Range returned HTTP ${head.status}`);
  if (head.status === 206 || head.status === 200) {
    const buf = Buffer.from(await head.arrayBuffer());
    const cr = head.headers.get('content-range');
    check(buf.length === 127, `${name}: part 0.gz got exactly 127 bytes`, `${name}: part 0.gz got ${buf.length} bytes, expected 127`);
    check(buf.subarray(0, 7).toString('latin1') === 'PMTiles' && buf[7] === 3, `${name}: PMTiles v3 header magic`, `${name}: part 0.gz lacks PMTiles v3 header`);
    check(cr === `bytes 0-126/${firstPartLen}`, `${name}: part 0.gz Content-Range ${cr}`, `${name}: part 0.gz Content-Range "${cr}", expected bytes 0-126/${firstPartLen}`);
    check(!head.headers.get('content-encoding'), `${name}: no content-encoding on part 0.gz`, `${name}: part 0.gz has content-encoding ${head.headers.get('content-encoding')}`);
    check(head.headers.get('accept-ranges') === 'bytes', `${name}: Accept-Ranges: bytes`, `${name}: Accept-Ranges is "${head.headers.get('accept-ranges')}"`);
    check(corsOk(head), `${name}: part 0.gz CORS (${acao(head)})`, `${name}: part 0.gz has no CORS header`);
  } else {
    await head.arrayBuffer().catch(() => {});
  }

  // Last part tail check
  const lastOffset = Math.floor((bytes - 1) / partBytes) * partBytes;
  const lastLen = bytes - lastOffset;
  const tailLen = Math.min(64, lastLen);
  const lastUrl = new URL(`${lastOffset}.gz`, dirUrl);
  const tail = await req(lastUrl, { headers: { range: `bytes=${lastLen - tailLen}-${lastLen - 1}` } });
  const tb = Buffer.from(await tail.arrayBuffer());
  const tailCr = tail.headers.get('content-range');
  check(
    tail.status === 206 && tb.length === tailLen && tailCr === `bytes ${lastLen - tailLen}-${lastLen - 1}/${lastLen}` && !tail.headers.get('content-encoding') && corsOk(tail),
    `${name}: last part ${lastOffset}.gz tail range (${tailLen} bytes, 206, CORS)`,
    `${name}: last part ${lastOffset}.gz tail failed (HTTP ${tail.status}, ${tb.length}/${tailLen} bytes, cr="${tailCr}", enc="${tail.headers.get('content-encoding')}", cors="${acao(tail)}")`,
  );

  // Every part exists and serves a 1-byte Range 206 with CORS
  const offsets = [];
  for (let off = 0; off < bytes; off += partBytes) offsets.push(off);
  const badParts = [];
  await pool(offsets, 8, async (off) => {
    const partUrl = new URL(`${off}.gz`, dirUrl);
    const r = await req(partUrl, { headers: { range: 'bytes=0-0' } }).catch((e) => ({ status: e.message, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) }));
    const b = Buffer.from(await r.arrayBuffer().catch(() => new ArrayBuffer(0)));
    if (r.status !== 206 || b.length !== 1 || !corsOk(r)) badParts.push(`${off}.gz (HTTP ${r.status}, ${b.length}B, cors=${acao(r)})`);
  });
  check(badParts.length === 0, `${name}: all ${offsets.length} part(s) answer 206 Range + CORS`, `${name}: bad/missing part(s): ${badParts.join(', ')}`);
  return { probeUrl: part0Url, head };
}

console.log(`data:check ${base}`);

// 1. latest.json (Pages caches for 10 minutes, so after a deploy wait for it to appear)
let latest;
for (let i = 1; i <= retries; i++) {
  const r = await req(new URL('latest.json', base)).catch((e) => ({ ok: false, status: e.message }));
  if (r.ok) {
    check(corsOk(r), `latest.json CORS (access-control-allow-origin: ${acao(r)})`, `latest.json has no CORS header for ${origin}`);
    latest = await r.json().catch(() => null);
    break;
  }
  if (i < retries) await sleep(15000);
  else bad(`latest.json: HTTP ${r.status}`);
}
if (!latest) finish();
check(latest.format === 'landas-latest' && Number.isSafeInteger(latest.data_version) && /^data\/v\d+\/$/.test(latest.path), `latest.json -> ${latest.path} (data_version ${latest.data_version})`, 'latest.json has the wrong shape');
check(latest.path === `data/v${latest.data_version}/`, 'path matches data_version', 'latest.json path and data_version disagree');
const root = new URL(latest.path, base);

// 2. manifest.json and packs/index.json
const manifest = await fetchJson(new URL('manifest.json', root), 'manifest.json');
if (manifest) {
  check(manifest.data_version === latest.data_version, 'manifest data_version matches latest.json', `manifest ${manifest.data_version} != latest ${latest.data_version}`);
}
const packsIndex = await fetchJson(new URL('packs/index.json', root), 'packs/index.json');
if (packsIndex) {
  check(Array.isArray(packsIndex.packs) && packsIndex.packs.length > 0, `packs/index.json lists ${packsIndex.packs?.length} pack(s)`, 'packs/index.json has no packs');
  const firstPack = packsIndex.packs?.[0]?.id;
  if (firstPack) {
    const pm = await fetchJson(new URL(`packs/${firstPack}.json`, root), `packs/${firstPack}.json`);
    check(pm?.data_version === latest.data_version, `packs/${firstPack}.json matches data_version`, `packs/${firstPack}.json data_version mismatch`);
  }
}

// 3. Archives: split parts when latest.parts is present, else monolithic fallback
const ARCHIVE_NAMES = ['basemap', 'pedestrian', 'flood'];
let probeInfo = null;
for (const name of ARCHIVE_NAMES) {
  const archivePath = latest.archives?.[name];
  check(typeof archivePath === 'string', `latest.json names ${name} (${archivePath})`, `latest.json has no archives.${name}`);
  if (typeof archivePath !== 'string') continue;
  const expected = manifest?.files?.find((f) => f.path === `${name}.pmtiles`)?.bytes;
  const res = latest.parts
    ? await checkSplitArchive(name, latest.parts[name], expected)
    : await checkMonolithicArchive(name, archivePath, expected);
  if (name === 'basemap') probeInfo = res;
}

// 4. CORS preflight + simple cross-origin Range GET
if (probeInfo) {
  const { probeUrl, head } = probeInfo;
  const pf = await fetch(probeUrl, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'GET', 'access-control-request-headers': 'range' } });
  console.log(`  info OPTIONS preflight answers HTTP ${pf.status}: keep reads to a plain GET with only a Range header`);
  const cross = await req(probeUrl, { headers: { range: 'bytes=0-6' } });
  check(cross.status === 206 && corsOk(cross), `cross-origin simple Range GET from ${origin} works (206 with allow-origin ${acao(cross)})`, `cross-origin Range GET failed: HTTP ${cross.status}`);
  await cross.arrayBuffer().catch(() => {});
  const expose = head.headers.get('access-control-expose-headers');
  console.log(`  info access-control-expose-headers: ${expose ?? '(none)'}; cache-control: ${head.headers.get('cache-control')}`);
}

// 5. Required JSON / gzip files fetched by the app (graph, coverage, outlines, stops, search)
const graphIndex = await fetchJson(new URL('graph/tiles.json', root), 'graph/tiles.json');
if (graphIndex) {
  const tiles = graphIndex.tiles ?? [];
  check(Array.isArray(tiles) && tiles.length > 0, `graph/tiles.json lists ${tiles.length} tile(s)`, 'graph/tiles.json has no tiles');
  if (tiles.length > 0) {
    const cols = graphIndex.columns ?? [];
    const col = (name, d) => (cols.indexOf(name) >= 0 ? cols.indexOf(name) : d);
    const first = tiles[0];
    const tilePath = `graph/${first[col('z', 0)]}/${first[col('x', 1)]}/${first[col('y', 2)]}.bin`;
    const tr = await req(new URL(tilePath, root));
    const tb = Buffer.from(await tr.arrayBuffer().catch(() => new ArrayBuffer(0)));
    check(tr.ok && tb.length > 0 && corsOk(tr), `${tilePath} reachable (${tb.length} bytes, CORS)`, `${tilePath} failed: HTTP ${tr.status}, ${tb.length}B`);
  }
}

const cov = await fetchJson(new URL('coverage.json', root), 'coverage.json');
if (cov) check(cov.format === 'landas-coverage', 'coverage.json format valid', `coverage.json unexpected format ${cov.format}`);

const areas = await fetchJson(new URL('coverage-areas.json', root), 'coverage-areas.json');
if (areas) check(areas.format === 'landas-coverage-areas', 'coverage-areas.json format valid', `coverage-areas.json unexpected format ${areas.format}`);

const stops = await fetchJson(new URL('places/stops.json', root), 'places/stops.json');
if (stops) check(stops.version === 1 && Array.isArray(stops.x) && stops.x.length > 0, `places/stops.json valid (${stops.x?.length} stops)`, 'places/stops.json invalid or empty');

const gaz = await fetchMaybeGzipJson(new URL('search/gazetteer.json.gz', root), 'search/gazetteer.json.gz');
if (gaz) {
  check(gaz.format === 'landas-search' && Array.isArray(gaz.shards) && gaz.shards.length > 0, `search/gazetteer.json.gz valid (${gaz.shards?.length} shards)`, 'search/gazetteer.json.gz invalid or empty shards');
  const s0 = gaz.shards?.[0];
  if (Array.isArray(s0)) {
    const shardPath = `search/${s0[0]}-${s0[1]}-${s0[2]}.json.gz`;
    const sr = await req(new URL(shardPath, root));
    const sb = Buffer.from(await sr.arrayBuffer().catch(() => new ArrayBuffer(0)));
    check(sr.ok && sb.length > 0 && corsOk(sr), `${shardPath} reachable (${sb.length} bytes, CORS)`, `${shardPath} failed: HTTP ${sr.status}, ${sb.length}B`);
  }
}

function finish() {
  console.log(problems.length ? `data:check FAILED (${problems.length})` : 'data:check passed');
  process.exit(problems.length ? 1 : 0);
}
finish();
