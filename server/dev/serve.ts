/**
 * Local stand-in for Vercel: serves the built app from dist/ with the headers and SPA rewrite in vercel.json,
 * and the API from api/ through the same dispatcher the Vercel Function uses. For e2e tests and local trials
 * only; it is never deployed. Binds to 127.0.0.1.
 *
 *   npm run build && npm run serve:local -- --port 4173
 *
 * `/data/…` serves the local pipeline output (data/build) with Range support, standing in for the published data
 * root (see server/dev/data-files.ts).
 *
 * E2E_DIST (default dist) picks another build folder, so two e2e runs can work in one checkout side by side.
 *
 * Test-only: the `x-test-client-ip` header sets the client address, so e2e runs can exercise per-address rate
 * limits without tripping each other. Any client-sent `x-real-ip`/`x-forwarded-for` is overwritten.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { GET as health } from '../../api/health.js';
import { serveData } from './data-files.js';
import { dispatch } from '../http/router.js';
import { routes } from '../routes.js';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const portArg = process.argv.indexOf('--port');
const port = Number(portArg > -1 ? process.argv[portArg + 1] : (process.env.SERVE_PORT ?? 4173));
process.env.APP_ORIGINS ??= `http://localhost:${port},http://127.0.0.1:${port}`;
// Local trials and e2e runs never call the weather service: /api/weather answers "dry" from a fixture.
// Set WEATHER_UPSTREAM=live to try the real service locally.
if (process.env.WEATHER_UPSTREAM !== 'live') process.env.WEATHER_UPSTREAM = 'fixture';

const root = resolve(process.env.E2E_DIST ?? 'dist');
type HeaderRule = { source: string; headers: { key: string; value: string }[] };
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  headers: HeaderRule[];
  rewrites: { source: string; destination: string }[];
};
const headerRules = vercel.headers.map((h) => ({
  re: new RegExp(`^${h.source.replace(/\(\.\*\)/g, '.*')}$`),
  headers: h.headers,
}));

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.pbf': 'application/x-protobuf',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
  '.tflite': 'application/octet-stream',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
};

function applyHeaders(path: string, res: ServerResponse) {
  for (const rule of headerRules) {
    if (!rule.re.test(path)) continue;
    for (const { key, value } of rule.headers) {
      // The local server is plain HTTP; HSTS and upgrade-insecure-requests would break it.
      if (key === 'Strict-Transport-Security') continue;
      res.setHeader(key, key === 'Content-Security-Policy' ? value.replace(/;\s*upgrade-insecure-requests/, '') : value);
    }
  }
}

async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined || k === 'x-real-ip' || k === 'x-forwarded-for') continue;
    headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  }
  const testIp = req.headers['x-test-client-ip'];
  headers.set('x-real-ip', typeof testIp === 'string' ? testIp : (req.socket.remoteAddress ?? '127.0.0.1'));
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  return new Request(`http://${req.headers.host}${req.url}`, {
    method: req.method,
    headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
  });
}

async function send(res: ServerResponse, response: Response) {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key !== 'set-cookie') res.setHeader(key, value);
  });
  const cookies = response.headers.getSetCookie();
  if (cookies.length) res.setHeader('set-cookie', cookies);
  res.end(Buffer.from(await response.arrayBuffer()));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://local');
  applyHeaders(url.pathname, res);
  try {
    if (serveData(req, res)) return; // /data/… → the local pipeline output, with Range support
    if (url.pathname === '/api/health') return send(res, health());
    if (url.pathname.startsWith('/api/')) return send(res, await dispatch(await toRequest(req), routes));
    // Match explicit public documents before the SPA fallback, as on Vercel.
    const document = vercel.rewrites.find(rule => rule.source === url.pathname);
    let file = normalize(join(root, decodeURIComponent(document?.destination ?? url.pathname)));
    if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html');
    res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
    res.end(readFileSync(file));
  } catch (err) {
    console.error('[serve] failed:', err instanceof Error ? err.message : 'unknown');
    res.statusCode = 500;
    res.end();
  }
});

server.listen(port, '127.0.0.1', () => console.log(`LANDAS local server on http://localhost:${port}`));
