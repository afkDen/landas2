import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { expect, test } from 'vitest';

/**
 * SPEC AC19: LANDAS never writes to OpenStreetMap. Suggestions leave only as files a person loads into MapRoulette
 * and reviews (src/community/export.ts). This scans every shipped source folder and the environment templates for
 * OSM editing endpoints, OAuth apps or credentials, so adding one fails the build.
 */
const root = resolve(__dirname, '../..');
const SCAN = ['src', 'server', 'api', 'db', 'scripts', 'public', 'pipeline'];
const SKIP = new Set(['node_modules', 'paraglide', '.venv', 'tools', '__pycache__', 'build', 'data']);
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|py|yaml|yml|html|toml|sh)$/;

const banned: Array<[string, RegExp]> = [
  ['OSM editing API (api/0.6 writes)', /\/api\/0\.6\/(changeset|node|way|relation|map\b)/i],
  ['OSM API host', /api\.openstreetmap\.org/i],
  ['OSM OAuth', /openstreetmap\.org\/oauth2?/i],
  ['osmChange upload', /<osmChange\b|osmchange\s*upload/i],
  ['OSM editing library', /["'](osm-auth|osm-request|osm-api-js|osmapi)["']/i],
  ['OSM credential variable', /\bOSM_(TOKEN|CLIENT_ID|CLIENT_SECRET|PASSWORD|USER(NAME)?|OAUTH\w*)\b/],
  ['MapRoulette API key', /\bMAPROULETTE_\w*KEY\b|\bapiKey\b[^\n]{0,40}maproulette/i],
];

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name.startsWith('.')) continue;
    const path = join(dir, name);
    const s = statSync(path);
    if (s.isDirectory()) yield* files(path);
    else if (TEXT.test(name) && s.size < 2_000_000) yield path;
  }
}

test('no OpenStreetMap write endpoint, editing library or credential anywhere in the code', () => {
  const hits: string[] = [];
  let scanned = 0;
  for (const folder of SCAN) {
    let exists = true;
    try {
      statSync(join(root, folder));
    } catch {
      exists = false;
    }
    if (!exists) continue;
    for (const file of files(join(root, folder))) {
      if (file.endsWith('no-osm-writes.test.ts')) continue;
      scanned++;
      const text = readFileSync(file, 'utf8');
      for (const [what, re] of banned) if (re.test(text)) hits.push(`${relative(root, file)}: ${what}`);
    }
  }
  expect(scanned).toBeGreaterThan(200);
  expect(hits).toEqual([]);
});

test('no OSM credential in the environment templates or dependencies', () => {
  for (const name of ['.env.example', 'package.json', 'vercel.json']) {
    let text: string;
    try {
      text = readFileSync(join(root, name), 'utf8');
    } catch {
      continue;
    }
    for (const [what, re] of banned) expect(re.test(text), `${name}: ${what}`).toBe(false);
  }
});

test('the export only builds files: it makes no network request at all', () => {
  const source = readFileSync(join(root, 'src/community/export.ts'), 'utf8');
  expect(source).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/);
});
