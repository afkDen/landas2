// npm run data:check [-- --url https://afkden.github.io/landas2/] [--origin https://example.org] [--retries N]
// Checks the PUBLISHED static data (ADR-2): latest.json, manifest.json, CORS, and HTTP byte ranges on
// the basemap archive (206, exact Content-Range, no content-encoding, PMTiles v3 header). Plain Node 22, no dependencies.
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

// 2. manifest.json agrees with the pointer
const mr = await req(new URL('manifest.json', root));
check(mr.ok, 'manifest.json reachable', `manifest.json HTTP ${mr.status}`);
let manifest = null;
if (mr.ok) {
  check(corsOk(mr), 'manifest.json CORS', 'manifest.json has no CORS header');
  manifest = await mr.json();
  check(manifest.data_version === latest.data_version, 'manifest data_version matches latest.json', `manifest ${manifest.data_version} != latest ${latest.data_version}`);
}
const pi = await req(new URL('packs/index.json', root));
check(pi.ok, 'packs/index.json reachable', `packs/index.json HTTP ${pi.status}`);
await pi.arrayBuffer().catch(() => {});

// 3. basemap.pmtiles: byte ranges
const basemapPath = latest.archives?.basemap;
check(typeof basemapPath === 'string', `latest.json names the basemap archive (${basemapPath})`, 'latest.json has no archives.basemap');
if (typeof basemapPath !== 'string') finish();
const pm = new URL(basemapPath, base);
const expected = manifest?.files?.find((f) => f.path === 'basemap.pmtiles')?.bytes;
const head = await req(pm, { headers: { range: 'bytes=0-126' } });
check(head.status === 206, 'Range bytes=0-126 returns 206 Partial Content', `Range request returned HTTP ${head.status} (expected 206)`);
if (head.status === 206 || head.status === 200) {
  const buf = Buffer.from(await head.arrayBuffer());
  const cr = head.headers.get('content-range');
  check(buf.length === 127, 'got exactly 127 bytes', `got ${buf.length} bytes, expected 127`);
  check(buf.subarray(0, 7).toString('latin1') === 'PMTiles' && buf[7] === 3, 'header magic "PMTiles", spec version 3', 'bytes 0-6 are not the PMTiles v3 header');
  const total = Number(/\/(\d+)$/.exec(cr ?? '')?.[1]);
  check(/^bytes 0-126\/\d+$/.test(cr ?? ''), `Content-Range ${cr}`, `Content-Range is "${cr}"`);
  if (expected) check(total === expected, `size ${total} equals the manifest (${expected})`, `size ${total} differs from the manifest (${expected})`);
  check(!head.headers.get('content-encoding'), 'no content-encoding on the range response', `content-encoding ${head.headers.get('content-encoding')} would break range reads`);
  check(head.headers.get('accept-ranges') === 'bytes', 'Accept-Ranges: bytes', `Accept-Ranges is "${head.headers.get('accept-ranges')}"`);
  check(corsOk(head), `basemap archive CORS (access-control-allow-origin: ${acao(head)})`, 'basemap archive has no CORS header');
  // a range from the far end of the 300 MB file proves ranges are real, not a truncated first read
  if (total) {
    const tail = await req(pm, { headers: { range: `bytes=${total - 64}-${total - 1}` } });
    const tb = Buffer.from(await tail.arrayBuffer());
    check(tail.status === 206 && tb.length === 64, 'last 64 bytes by range (206, 64 bytes)', `tail range: HTTP ${tail.status}, ${tb.length} bytes`);
  }
}

// 4. CORS preflight. Pages answers OPTIONS with 405, so a request must never need one. A GET whose only extra header is
// a single-range Range is CORS-safelisted (no preflight), which is all the pmtiles library sends (it avoids If-Match).
const pf = await fetch(pm, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'GET', 'access-control-request-headers': 'range' } });
console.log(`  info OPTIONS preflight answers HTTP ${pf.status}: keep reads to a plain GET with only a Range header`);
const cross = await req(pm, { headers: { range: 'bytes=0-6' } });
check(cross.status === 206 && corsOk(cross), `cross-origin simple Range GET from ${origin} works (206 with allow-origin ${acao(cross)})`, `cross-origin Range GET failed: HTTP ${cross.status}`);
await cross.arrayBuffer().catch(() => {});
const expose = head.headers.get('access-control-expose-headers');
console.log(`  info access-control-expose-headers: ${expose ?? '(none)'}; cache-control: ${head.headers.get('cache-control')}`);

function finish() {
  console.log(problems.length ? `data:check FAILED (${problems.length})` : 'data:check passed');
  process.exit(problems.length ? 1 : 0);
}
finish();
