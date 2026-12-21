/// <reference lib="webworker" />
/// <reference types="vite/client" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { canReload } from './app/update-rules';
import { partOf } from './map/archives';
import { AREAS_CHANNEL, CLEAR_DEVICE_CHANNEL, closeDb } from './offline/db';
import { RANGE_CACHE, rangeRead } from './offline/range-cache';
import { forgetIndex, savedLatest, serveFile, serveRange } from './offline/serve';
import { TIME_MARK, dropFollow, getFollow, pruneFollows, type NoticeKind } from './hatid/follows';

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

// The pictures of the map's first view (src/map/MapStill.tsx): the one this phone uses is kept, and brought up to date
// behind the answer, since a new build may draw it anew under the same name.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/map/start/'),
  async ({ request, event }) => {
    const cache = await caches.open(ASSET_CACHE);
    const fresh = fetch(request).then(async (res) => {
      if (res.ok) await cache.put(request, res.clone());
      return res;
    });
    const hit = await cache.match(request);
    if (!hit) return fresh;
    (event as FetchEvent).waitUntil(fresh.catch(() => undefined));
    return hit;
  },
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
  if (event.data?.type === 'USE_NEW_VERSION') event.waitUntil(answerSwitch(event));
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
/**
 * Hatid messages (SPEC AC20, THREAT_MODEL H3). The push payload is a fixed template: kind, share id and two times.
 * The sentences, with the walker's name, were saved on this device when the person turned messages on
 * (src/hatid/follows.ts); here only the clock time is added. Without a saved entry a plain generic message shows.
 */
type HatidNotice = { v: 1; sid: string; kind: NoticeKind; beatAt: number | null; deadlineAt: number | null };

function clock(ms: number | null): string {
  if (!ms) return '';
  const parts = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Manila' }).formatToParts(new Date(ms));
  return parts.map((p) => (p.type === 'dayPeriod' ? p.value.toLowerCase() : p.value)).join('').replace(/\u202f/g, ' ');
}

async function showHatid(notice: HatidNotice): Promise<void> {
  const follow = await getFollow(notice.sid).catch(() => undefined);
  const text = follow?.texts[notice.kind];
  const time = clock(notice.kind === 'overdue' ? notice.deadlineAt : notice.beatAt);
  // Fallback words match messages/en.json hatid_viewer_kicker; a service worker cannot load the message files.
  const title = text?.title ?? 'Hatid (safe-walk sharing) from LANDAS';
  const body = (text?.body ?? 'Open LANDAS to see the walk.').split(TIME_MARK).join(time);
  if (notice.kind === 'arrived' || notice.kind === 'ended') await dropFollow(notice.sid).catch(() => {});
  await self.registration.showNotification(title, {
    body,
    tag: `hatid-${notice.sid}`,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-monochrome-512.png',
    data: { link: follow?.link ?? (notice.kind === 'checkin' ? '/hatid/new' : '/') },
    requireInteraction: notice.kind === 'stop' || notice.kind === 'overdue' || notice.kind === 'checkin',
  });
}

/**
 * "One of your reports changed" (server/reports/notify.ts). The payload is a fixed marker; the sentence was saved on
 * this phone in the reporter's language when they turned messages on (src/reports/push.ts). Opens My reports.
 */
async function showReportChange(): Promise<void> {
  let text: { title?: string; body?: string } = {};
  try {
    const saved = await (await caches.open('landas-texts')).match('/__landas/report-message');
    if (saved) text = (await saved.json()) as typeof text;
  } catch {
    text = {};
  }
  // Fallback words match messages/en.json report_push_title and report_push_body.
  await self.registration.showNotification(text.title ?? 'LANDAS', {
    body: text.body ?? 'One of your reports changed. Open My reports to see it.',
    tag: 'landas-reports',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-monochrome-512.png',
    data: { link: '/me/reports' },
  });
}

self.addEventListener('push', (event) => {
  let notice: HatidNotice | null = null;
  let report = false;
  try {
    const data = event.data?.json() as (HatidNotice & { type?: string }) | undefined;
    if (data?.v === 1 && data.type === 'report') report = true;
    else if (data?.v === 1 && typeof data.sid === 'string') notice = data;
  } catch {
    notice = null;
  }
  if (report) event.waitUntil(showReportChange());
  if (notice) event.waitUntil(showHatid(notice).then(() => pruneFollows().catch(() => {})));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = new URL((event.notification.data as { link?: string } | null)?.link ?? '/', self.location.origin);
  if (link.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const same = open.find((c) => new URL(c.url).pathname === link.pathname) as WindowClient | undefined;
      if (same) {
        await same.focus();
        return;
      }
      await self.clients.openWindow(link.href);
    })(),
  );
});

/**
 * Taking over from an older version. A page must never mix two builds, so every open tab reloads when this one starts,
 * and it only starts when no tab would lose something (src/app/update-rules.ts). A page asks when it opens or when a
 * person comes back to it (src/app/update.ts); the page that asked reloads itself.
 */
const SWITCH_MARK = 'landas-switches-itself';
let toReload: string[] = [];

async function otherTabs(askingId?: string): Promise<readonly WindowClient[]> {
  const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return tabs.filter((tab) => tab.id !== askingId);
}

async function takeOver(askingId?: string): Promise<boolean> {
  const tabs = await otherTabs(askingId);
  if (!tabs.every((tab) => canReload(new URL(tab.url).pathname))) return false;
  toReload = tabs.map((tab) => tab.id);
  void self.skipWaiting();
  return true;
}

async function answerSwitch(event: ExtendableMessageEvent): Promise<void> {
  const agreed = await takeOver((event.source as WindowClient | null)?.id);
  event.ports[0]?.postMessage(agreed);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // The first install starts at once, so the first visit is ready for the next one without signal.
      if (!self.registration.active) void self.skipWaiting();
      // Versions from before this mark never ask, so they are replaced once without being asked.
      else if (!(await caches.has(SWITCH_MARK))) await takeOver();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await caches.open(SWITCH_MARK);
      await self.clients.claim();
      const tabs = (await otherTabs()).filter((tab) => toReload.includes(tab.id));
      // Not awaited: a reloading tab waits until this file is active, so waiting for the tab would block both.
      for (const tab of tabs) void tab.navigate(tab.url).catch(() => null);
    })(),
  );
});
