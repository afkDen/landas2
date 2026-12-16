/**
 * Local stand-in for the published data root (GitHub Pages), for the dev server and e2e runs only. Serves the
 * gitignored pipeline output under `/data/…` with HTTP Range support, which PMTiles needs:
 *   /data/basemap.pmtiles → data/build/tiles/basemap.pmtiles
 *   /data/coverage.json   → data/build/coverage.json
 * Never part of the production bundle: vite.config.ts registers it with `apply: 'serve'` and server/dev/serve.ts is
 * never deployed. The app reads its data root from VITE_DATA_BASE_URL and falls back to `/data` (src/map/data-url.ts).
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

export const DATA_PREFIX = '/data/';
// Exercise a newly built archive without replacing the current offline packs.
// Only the local server reads this override. All other assets keep their normal roots.
const candidate = process.env.E2E_BASEMAP;
const ROOTS = [resolve('data/build/tiles'), resolve('data/build')];
const TYPES: Record<string, string> = {
  '.pmtiles': 'application/octet-stream',
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
};

/** The file a `/data/…` path maps to, or null (outside the data folders or missing). */
export function resolveDataFile(pathname: string): string | null {
  if (!pathname.startsWith(DATA_PREFIX)) return null;
  const rest = decodeURIComponent(pathname.slice(DATA_PREFIX.length));
  if (rest === 'basemap.pmtiles' && candidate) return resolve(candidate);
  if (!rest || rest.includes('\0')) return null;
  for (const root of ROOTS) {
    const file = resolve(join(root, rest));
    if (!file.startsWith(root + sep)) return null;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

/** Parses a single `bytes=a-b` range against a file size; null when absent, 'invalid' when unsatisfiable. */
export function parseRange(header: string | undefined, size: number): { start: number; end: number } | null | 'invalid' {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === '' && m[2] === '')) return 'invalid';
  let start: number;
  let end: number;
  if (m[1] === '') {
    const suffix = Number(m[2]);
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start > end || start >= size) return 'invalid';
  return { start, end };
}

/** Handles a `/data/…` request. Returns false when the path is not a data path (the caller carries on). */
export function serveData(req: IncomingMessage, res: ServerResponse): boolean {
  const url = new URL(req.url ?? '/', 'http://local');
  if (!url.pathname.startsWith(DATA_PREFIX)) return false;
  const file = resolveDataFile(url.pathname);
  if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.statusCode = 404;
    res.end();
    return true;
  }
  const size = statSync(file).size;
  res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'no-cache');
  const range = parseRange(req.headers.range, size);
  if (range === 'invalid') {
    res.statusCode = 416;
    res.setHeader('Content-Range', `bytes */${size}`);
    res.end();
    return true;
  }
  const { start, end } = range ?? { start: 0, end: size - 1 };
  res.statusCode = range ? 206 : 200;
  if (range) res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  res.setHeader('Content-Length', String(end - start + 1));
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  createReadStream(file, { start, end }).pipe(res);
  return true;
}
