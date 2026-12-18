/// <reference lib="webworker" />
/// <reference types="vite/client" />
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { partOf } from './map/archives';
import { AREAS_CHANNEL, CLEAR_DEVICE_CHANNEL, closeDb } from './offline/db';
import { RANGE_CACHE, rangeRead } from './offline/range-cache';
import { forgetIndex, savedLatest, serveFile, serveRange } from './offline/serve';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | { url: string; revision: string | null }>;
};

/**
 * LANDAS service worker (ARCHITECTURE §1, SPEC AC12).
 * 1. App shell: every built file is precached, so a repeat visit (and an installed app) opens without signal.
 * 2. Map glyphs and sprites: kept after first use (cache first), so labels still draw offline.
 * 3. Map data: downloaded areas are answered from the phone (src/offline/serve.ts), the rest from the network.
 *    Archive Range reads made with signal are kept in a small bounded store (src/offline/range-cache.ts) and used
 *    only when the network cannot answer, so the map already seen still draws without signal.
 *    `latest.json` is network first; without signal it is the copy saved with the newest downloaded area.
 * Nothing under /api is touched: reports made offline wait in the app's own outbox (src/offline/outbox.ts).
 */
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Single-page app: every navigation except the API serves the cached shell.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }));

const ASSET_CACHE = 'landas-map-assets';
const LATEST_CACHE = 'landas-latest';
const DATA_ROOT = new URL((import.meta.env.VITE_DATA_BASE_URL ?? '').trim() || '/data', self.location.origin).href.replace(/\/+$/, '');

async function cacheFirst(request: Request): Promise<Response> {
  const cache = await caches.open(ASSET_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

// Glyph ranges and sprites are small and change only with a new build of the app.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && (url.pathname.startsWith('/glyphs/') || url.pathname.startsWith('/sprites/')),
  ({ request }) => cacheFirst(request),
);

const relPath = (url: URL): string | null => {
  const base = `${DATA_ROOT}/`;
  const href = url.href.split(/[?#]/)[0]!;
  return href.startsWith(base) ? decodeURIComponent(href.slice(base.length)) : null;
};

async function latest(request: Request): Promise<Response> {
  const cache = await caches.open(LATEST_CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(request.url, res.clone());
    return res;
  } catch (err) {
    const saved = (await savedLatest()) ?? (await cache.match(request.url));
    if (saved) return saved;
    throw err;
  }
}

/**
 * A read of one part of a split archive (`<archive>.parts/<offset>.gz`, see src/map/archives.ts) is a read of the
 * archive at `offset` more: saved areas keep the archive's own path and offsets, so look there.
 */
async function servePart(part: { archive: string; offset: number }, range: string): Promise<Response | null> {
  const m = /^bytes=(\d+)-(\d+)$/.exec(range.trim());
  if (!m) return null;
  const start = Number(m[1]);
  const end = Number(m[2]);
  const res = await serveRange(part.archive, `bytes=${start + part.offset}-${end + part.offset}`);
  if (!res) return null;
  const headers = new Headers(res.headers);
  headers.set('Content-Range', `bytes ${start}-${start + Number(headers.get('Content-Length')) - 1}/*`);
  return new Response(res.body, { status: res.status, headers });
}

/** No Cache API (some private windows): reads go to the network and nothing is kept. */
const noStore = { match: async () => undefined, put: async () => {}, keys: async () => [], delete: async () => false };

async function data(request: Request, path: string): Promise<Response> {
  const range = request.headers.get('Range');
  const part = range ? partOf(path) : null;
  const local = part ? await servePart(part, range!) : range ? await serveRange(path, range) : await serveFile(path, request.url);
  if (local) return local;
  if (range) return rangeRead(request, await caches.open(RANGE_CACHE).catch(() => noStore));
  return fetch(request);
}

registerRoute(
  ({ url, request }) => request.method === 'GET' && relPath(url) !== null,
  ({ url, request }) => {
    const path = relPath(url)!;
    return path === 'latest.json' ? latest(request) : data(request, path);
  },
);

// A page downloaded or removed an area: read the saved-area list again on the next request.
try {
  new BroadcastChannel(AREAS_CHANNEL).onmessage = () => forgetIndex();
} catch {
  /* no BroadcastChannel: the page also sends a message */
}

try {
  new BroadcastChannel(CLEAR_DEVICE_CHANNEL).onmessage = (event) => {
    if (event.data?.type === 'RELEASE_STORAGE') {
      forgetIndex();
      void closeDb();
    } else if (event.data?.type === 'DEVICE_CLEARED') {
      forgetIndex();
    }
  };
} catch {
  /* no BroadcastChannel: the page also sends a message */
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
  if (event.data?.type === 'AREAS_CHANGED') forgetIndex();
  if (event.data?.type === 'RELEASE_STORAGE') {
    forgetIndex();
    const port = event.ports?.[0];
    event.waitUntil(
      closeDb().then(() => {
        port?.postMessage({ ok: true });
      }),
    );
  }
});
// The first install takes over open pages at once, so the first visit is ready for the next one without signal.
// Later updates wait for every tab to close, so a page never mixes two builds.
self.addEventListener('install', () => {
  if (!self.registration.active) void self.skipWaiting();
});
clientsClaim();
