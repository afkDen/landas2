#!/usr/bin/env node
/**
 * Read-only smoke test of the live API, run by the Deploy workflow right after a production deploy.
 *
 *   node scripts/smoke-api.mjs https://landas2.vercel.app
 *
 * Every check is a GET that changes no data (the only side effect is the per-address rate-limit counter the
 * public routes keep). It never signs up or signs in. It fails on any 5xx, on Vercel's own NOT_FOUND (the
 * request never reached a function) and on any status other than the one expected.
 */
const base = (process.argv[2] ?? process.env.SMOKE_BASE_URL ?? '').replace(/\/$/, '');
if (!/^https?:\/\//.test(base)) {
  console.error('Usage: node scripts/smoke-api.mjs <base URL>');
  process.exit(2);
}

// A Manila weather cell (src/modes/grid.ts: 0.1° cells, id "<lat*10>_<lon*10>") and a station in
// data/stations/stations.json.
const CELL = '145_1209';
const STATION = 'lrt1-fernando-poe-jr';

/** [path, expected status, what the answer proves] */
const CHECKS = [
  ['/api/health', 200, 'the health function runs'],
  ['/api/me', 401, 'the API function loads and a signed-out visitor is asked to sign in'],
  [`/api/weather?cell=${CELL}`, 200, 'weather answers for a cell'],
  [`/api/reports?cell=${CELL}`, 200, 'flood reports answer for a cell (database read)'],
  [`/api/stations/${STATION}/status`, 200, 'a path with several segments reaches the API (database read)'],
  ['/api/stations/no-such-station/status', 404, 'an unknown station gets the API’s own plain 404, not the platform’s'],
];

const ATTEMPTS = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function check([path, expected, proves]) {
  let last = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const res = await fetch(base + path, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
      const platformError = res.headers.get('x-vercel-error');
      const type = res.headers.get('content-type') ?? '';
      await res.arrayBuffer();
      if (platformError) last = `${res.status} from the platform (${platformError}), the API never ran`;
      else if (res.status !== expected) last = `${res.status}, expected ${expected}`;
      else if (!/json/.test(type)) last = `${res.status} but ${type || 'no content type'}, expected JSON`;
      else return { ok: true, line: `ok   ${res.status} GET ${path}  (${proves})` };
      // Only a server error or a platform error is worth retrying (a cold start or an alias still moving).
      if (res.status < 500 && !platformError) break;
    } catch (err) {
      last = err?.name === 'TimeoutError' ? 'no answer within 20 s' : String(err?.message ?? err);
    }
    if (attempt < ATTEMPTS) await sleep(5_000 * attempt);
  }
  return { ok: false, line: `FAIL GET ${path}: ${last}  (should show: ${proves})` };
}

let failed = 0;
for (const c of CHECKS) {
  const { ok, line } = await check(c);
  if (!ok) failed++;
  (ok ? console.log : console.error)(line);
}
if (failed) {
  console.error(`\n${failed} of ${CHECKS.length} live API checks failed on ${base}.`);
  process.exit(1);
}
console.log(`\nAll ${CHECKS.length} live API checks passed on ${base}.`);
