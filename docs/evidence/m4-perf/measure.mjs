import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
mkdirSync(here, { recursive: true });

const NETWORK_PROFILE = {
  offline: false,
  downloadThroughput: Math.floor((1.6 * 1024 * 1024) / 8),
  uploadThroughput: Math.floor((750 * 1024) / 8),
  latency: 150,
};
const CPU_RATE = 4;
const MANILA_HASH = '#16/14.5900/120.9820';
const CDP_PORT = Number(process.env.PERF_CDP_PORT ?? 9238);

const TARGETS = [
  { id: 'local', label: 'Local production build', baseUrl: 'http://127.0.0.1:4175' },
  { id: 'live', label: 'Live production', baseUrl: 'https://landas2.vercel.app' },
];

const TRIALS = Number(process.argv[2] ?? 3);

function median(values) {
  const sorted = [...values].filter((v) => typeof v === 'number' && !Number.isNaN(v)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
}

function summarize(runs, keys) {
  const out = {};
  for (const k of keys) {
    const vals = runs.map((r) => r[k]).filter((v) => typeof v === 'number' && !Number.isNaN(v));
    if (!vals.length) {
      out[k] = null;
      continue;
    }
    out[k] = {
      median: median(vals),
      min: Math.min(...vals),
      max: Math.max(...vals),
    };
  }
  return out;
}

function classifyUrl(url) {
  const u = url.split('?')[0];
  if (u.includes('pmtiles')) return 'pmtiles';
  if (u.includes('/places/') || u.includes('/coverage') || u.includes('/latest') || u.includes('/search')) return 'dataJson';
  if (u.includes('/glyphs/') || u.includes('/sprites/') || u.includes('/fonts/')) return 'fontsSprites';
  if (u.includes('maplibre') || u.includes('style-') || u.includes('MapView')) return 'mapBundle';
  if (u.endsWith('.mp3')) return 'voiceClips';
  if (u.endsWith('.js') || u.endsWith('.mjs') || u.endsWith('.css')) return 'appBundle';
  if (u.includes('/api/')) return 'api';
  return 'other';
}

async function createBrowserCdp(port) {
  const ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(ver.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const bgRequests = new Map();
  const bgFinished = [];

  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      const msg = sessionId ? { id, method, params, sessionId } : { id, method, params };
      ws.send(JSON.stringify(msg));
    });

  const sessionTypes = new Map();

  ws.addEventListener('message', ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'Target.attachedToTarget') {
      const sid = msg.params?.sessionId;
      const type = msg.params?.targetInfo?.type ?? 'other';
      if (sid) sessionTypes.set(sid, type);
      if (sid && (type === 'service_worker' || type === 'worker')) {
        void send('Network.enable', {}, sid).catch(() => {});
        void send('Network.emulateNetworkConditions', NETWORK_PROFILE, sid).catch(() => {});
      }
      return;
    }
    if (msg.method === 'Network.requestWillBeSent' && msg.sessionId) {
      const type = sessionTypes.get(msg.sessionId);
      if (type === 'service_worker' || type === 'worker') {
        bgRequests.set(`${msg.sessionId}:${msg.params.requestId}`, {
          url: msg.params.request.url,
          targetType: type,
        });
      }
      return;
    }
    if (msg.method === 'Network.responseReceived' && msg.sessionId) {
      const req = bgRequests.get(`${msg.sessionId}:${msg.params.requestId}`);
      if (req) {
        req.status = msg.params.response.status;
        req.fromDiskCache = Boolean(msg.params.response.fromDiskCache);
      }
      return;
    }
    if (msg.method === 'Network.loadingFinished' && msg.sessionId) {
      const req = bgRequests.get(`${msg.sessionId}:${msg.params.requestId}`);
      if (req) {
        bgFinished.push({
          url: req.url,
          targetType: req.targetType,
          status: req.status ?? 0,
          fromDiskCache: req.fromDiskCache ?? false,
          encodedDataLength: Math.round(msg.params.encodedDataLength ?? 0),
        });
      }
    }
  });

  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });

  return {
    resetBg() {
      bgRequests.clear();
      bgFinished.length = 0;
    },
    snapshotBg() {
      return [...bgFinished];
    },
    close() {
      ws.close();
    },
  };
}

async function attachPageThrottling(context, page, browserCdp) {
  const client = await context.newCDPSession(page);
  await client.send('Network.enable');
  await client.send('Network.emulateNetworkConditions', NETWORK_PROFILE);
  await client.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE });

  const pageReqs = new Map();
  const pageDone = [];

  client.on('Network.requestWillBeSent', (e) => {
    pageReqs.set(e.requestId, { url: e.request.url });
  });
  client.on('Network.responseReceived', (e) => {
    const req = pageReqs.get(e.requestId);
    if (req) {
      req.status = e.response.status;
      req.fromServiceWorker = Boolean(e.response.fromServiceWorker);
      req.fromDiskCache = Boolean(e.response.fromDiskCache);
    }
  });
  client.on('Network.loadingFinished', (e) => {
    const req = pageReqs.get(e.requestId);
    if (req) {
      pageDone.push({
        url: req.url,
        targetType: 'page',
        status: req.status ?? 0,
        fromServiceWorker: req.fromServiceWorker ?? false,
        fromDiskCache: req.fromDiskCache ?? false,
        encodedDataLength: Math.round(e.encodedDataLength ?? 0),
      });
    }
  });

  return {
    reset() {
      pageReqs.clear();
      pageDone.length = 0;
      browserCdp.resetBg();
    },
    snapshot() {
      const bg = browserCdp.snapshotBg();
      let pageNetworkBytes = 0;
      let swNetworkBytes = 0;
      let fromServiceWorkerCount = 0;
      let fromDiskCacheCount = 0;
      const byKind = {};
      const all = [];

      for (const item of pageDone) {
        if (item.fromServiceWorker) fromServiceWorkerCount++;
        else if (item.fromDiskCache) fromDiskCacheCount++;
        else pageNetworkBytes += item.encodedDataLength;
        const kind = classifyUrl(item.url);
        if (!item.fromServiceWorker && !item.fromDiskCache) {
          byKind[kind] = (byKind[kind] ?? 0) + item.encodedDataLength;
        }
        all.push({
          url: item.url,
          target: 'page',
          bytes: item.encodedDataLength,
          status: item.status,
          fromServiceWorker: item.fromServiceWorker,
          fromDiskCache: item.fromDiskCache,
          kind,
        });
      }

      for (const item of bg) {
        if (item.fromDiskCache) {
          fromDiskCacheCount++;
          continue;
        }
        swNetworkBytes += item.encodedDataLength;
        const kind = classifyUrl(item.url);
        byKind[kind] = (byKind[kind] ?? 0) + item.encodedDataLength;
        all.push({
          url: item.url,
          target: item.targetType,
          bytes: item.encodedDataLength,
          status: item.status,
          fromServiceWorker: false,
          fromDiskCache: false,
          kind,
        });
      }

      all.sort((a, b) => b.bytes - a.bytes);
      return {
        pageRequests: pageDone.length,
        bgNetworkRequests: bg.length,
        fromServiceWorkerCount,
        fromDiskCacheCount,
        pageNetworkBytes,
        swNetworkBytes,
        totalTransferBytes: pageNetworkBytes + swNetworkBytes,
        byKindBytes: byKind,
        topRequests: all.filter((x) => x.bytes > 0).slice(0, 8),
      };
    },
  };
}

async function installPerfObservers(page) {
  await page.addInitScript(() => {
    window.__perf = { lcpMs: null, lcpElement: null, cls: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__perf.lcpMs = Math.round(entry.startTime * 10) / 10;
          window.__perf.lcpElement = entry.element
            ? `${entry.element.tagName.toLowerCase()}.${String(entry.element.className || '').trim()}`
            : null;
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__perf.cls += entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {
      /* observer unsupported */
    }
  });
}

async function readPageMetrics(page) {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const paints = performance.getEntriesByType('paint');
    const fcp = paints.find((p) => p.name === 'first-contentful-paint');
    const gl = (() => {
      const c = document.createElement('canvas');
      const ctx = c.getContext('webgl2') || c.getContext('webgl');
      if (!ctx) return null;
      const dbg = ctx.getExtension('WEBGL_debug_renderer_info');
      return dbg ? ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER);
    })();
    return {
      fcpMs: fcp ? Math.round(fcp.startTime * 10) / 10 : null,
      lcpMs: window.__perf?.lcpMs ?? null,
      lcpElement: window.__perf?.lcpElement ?? null,
      cls: Math.round((window.__perf?.cls ?? 0) * 10000) / 10000,
      domContentLoadedMs: nav ? Math.round((nav.domContentLoadedEventEnd - nav.startTime) * 10) / 10 : null,
      loadMs: nav ? Math.round((nav.loadEventEnd - nav.startTime) * 10) / 10 : null,
      swControlled: Boolean(navigator.serviceWorker?.controller),
      webglRenderer: gl,
    };
  });
}

async function waitServiceWorkerActive(page) {
  await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 90_000 });
  await page.waitForTimeout(800);
}

async function openFreshThrottledPage(context, browserCdp) {
  const page = await context.newPage();
  page.setDefaultTimeout(120_000);
  await installPerfObservers(page);
  const tracker = await attachPageThrottling(context, page, browserCdp);
  tracker.reset();
  return { page, tracker };
}

async function runHomeLandingFlow(browser, browserCdp, target, trialIndex) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: 'en-US',
  });

  // Cold landing on /
  const { page: p1, tracker: t1 } = await openFreshThrottledPage(context, browserCdp);
  const navStart = performance.now();
  await p1.goto(`${target.baseUrl}/`, { waitUntil: 'domcontentloaded' });
  await p1.getByRole('link', { name: /Where are you going\?/ }).waitFor({ state: 'visible' });
  await p1.getByTestId('map-preview').waitFor({ state: 'visible' });
  const usableHomeMs = Math.round((performance.now() - navStart) * 10) / 10;
  await p1.waitForLoadState('load');
  await p1.waitForTimeout(400);
  const coldMetrics = await readPageMetrics(p1);
  const coldTransfer = t1.snapshot();

  // Wait for SW install + precache over Slow 4G, then wake interactive map
  await waitServiceWorkerActive(p1);
  const swReadyAtMs = Math.round((performance.now() - navStart) * 10) / 10;
  const wakeStart = performance.now();
  await p1.getByTestId('map-preview').click();
  await p1.locator('[data-testid="map"][data-idle="true"]').waitFor({ state: 'visible', timeout: 120_000 });
  const wakeToMapIdleMs = Math.round((performance.now() - wakeStart) * 10) / 10;
  await p1.waitForTimeout(400);
  await p1.close();

  // Repeat warm navigation on a new page in the same context (SW active + map.seen = '1')
  const { page: p2, tracker: t2 } = await openFreshThrottledPage(context, browserCdp);
  const repStart = performance.now();
  await p2.goto(`${target.baseUrl}/`, { waitUntil: 'domcontentloaded' });
  await p2.getByRole('link', { name: /Where are you going\?/ }).waitFor({ state: 'visible' });
  const repUsableHomeMs = Math.round((performance.now() - repStart) * 10) / 10;
  await p2.locator('[data-testid="map"][data-idle="true"]').waitFor({ state: 'visible', timeout: 120_000 });
  const repMapReadyMs = Math.round((performance.now() - repStart) * 10) / 10;
  await p2.waitForLoadState('load');
  await p2.waitForTimeout(400);
  const repeatMetrics = await readPageMetrics(p2);
  const repeatTransfer = t2.snapshot();

  await context.close();
  return {
    trial: trialIndex + 1,
    cold: {
      ...coldMetrics,
      usableHomeMs,
      swReadyAtMs,
      wakeToMapIdleMs,
      ...coldTransfer,
    },
    repeat: {
      ...repeatMetrics,
      usableHomeMs: repUsableHomeMs,
      mapReadyMs: repMapReadyMs,
      ...repeatTransfer,
    },
  };
}

async function runManilaMapFlow(browser, browserCdp, target, trialIndex) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    locale: 'en-US',
  });

  // Cold visit directly to Manila street view
  const { page: p1, tracker: t1 } = await openFreshThrottledPage(context, browserCdp);
  const coldStart = performance.now();
  await p1.goto(`${target.baseUrl}/${MANILA_HASH}`, { waitUntil: 'domcontentloaded' });
  await p1.getByRole('link', { name: /Where are you going\?/ }).waitFor({ state: 'visible' });
  const coldUsableHomeMs = Math.round((performance.now() - coldStart) * 10) / 10;
  await p1.locator('[data-testid="map"][data-idle="true"]').waitFor({ state: 'visible', timeout: 120_000 });
  await p1.locator('.status-area').filter({ hasText: 'Manila' }).waitFor({ state: 'visible', timeout: 30_000 });
  const coldMapReadyMs = Math.round((performance.now() - coldStart) * 10) / 10;
  await p1.waitForLoadState('load');
  await p1.waitForTimeout(400);
  const coldMetrics = await readPageMetrics(p1);
  const coldTransfer = t1.snapshot();

  // Wait for SW precaching to complete before repeat trial
  await waitServiceWorkerActive(p1);
  const swReadyAtMs = Math.round((performance.now() - coldStart) * 10) / 10;
  await p1.close();

  // Repeat warm visit to Manila street view on a fresh page in the same context
  const { page: p2, tracker: t2 } = await openFreshThrottledPage(context, browserCdp);
  const repStart = performance.now();
  await p2.goto(`${target.baseUrl}/${MANILA_HASH}`, { waitUntil: 'domcontentloaded' });
  await p2.getByRole('link', { name: /Where are you going\?/ }).waitFor({ state: 'visible' });
  const repUsableHomeMs = Math.round((performance.now() - repStart) * 10) / 10;
  await p2.locator('[data-testid="map"][data-idle="true"]').waitFor({ state: 'visible', timeout: 120_000 });
  await p2.locator('.status-area').filter({ hasText: 'Manila' }).waitFor({ state: 'visible', timeout: 30_000 });
  const repMapReadyMs = Math.round((performance.now() - repStart) * 10) / 10;
  await p2.waitForLoadState('load');
  await p2.waitForTimeout(400);
  const repeatMetrics = await readPageMetrics(p2);
  const repeatTransfer = t2.snapshot();

  await context.close();
  return {
    trial: trialIndex + 1,
    cold: {
      ...coldMetrics,
      usableHomeMs: coldUsableHomeMs,
      mapReadyMs: coldMapReadyMs,
      swReadyAtMs,
      ...coldTransfer,
    },
    repeat: {
      ...repeatMetrics,
      usableHomeMs: repUsableHomeMs,
      mapReadyMs: repMapReadyMs,
      ...repeatTransfer,
    },
  };
}

const browser = await chromium.launch({ headless: true, args: [`--remote-debugging-port=${CDP_PORT}`] });
const browserCdp = await createBrowserCdp(CDP_PORT);

const report = {
  measuredAt: new Date().toISOString(),
  profile: {
    viewport: '390x844',
    deviceScaleFactor: 2,
    network: {
      downloadBps: NETWORK_PROFILE.downloadThroughput,
      uploadBps: NETWORK_PROFILE.uploadThroughput,
      latencyMs: NETWORK_PROFILE.latency,
    },
    cpuThrottlingRate: CPU_RATE,
  },
  targetsSpecMs: { cold: 5000, repeat: 2000 },
  results: {},
};

const LANDING_KEYS = [
  'fcpMs',
  'lcpMs',
  'domContentLoadedMs',
  'loadMs',
  'usableHomeMs',
  'swReadyAtMs',
  'wakeToMapIdleMs',
  'mapReadyMs',
  'totalTransferBytes',
  'pageNetworkBytes',
  'swNetworkBytes',
];
const MAP_KEYS = [
  'fcpMs',
  'lcpMs',
  'domContentLoadedMs',
  'loadMs',
  'usableHomeMs',
  'mapReadyMs',
  'swReadyAtMs',
  'totalTransferBytes',
  'pageNetworkBytes',
  'swNetworkBytes',
];

try {
  for (const target of TARGETS) {
    console.log(`=== Benchmarking ${target.id} (${target.baseUrl}) ===`);
    const landingTrials = [];
    const manilaTrials = [];
    for (let i = 0; i < TRIALS; i++) {
      console.log(`  [${target.id}] landing trial ${i + 1}/${TRIALS}`);
      const res = await runHomeLandingFlow(browser, browserCdp, target, i);
      landingTrials.push(res);
      console.log(
        `    cold: usable=${res.cold.usableHomeMs}ms FCP=${res.cold.fcpMs}ms LCP=${res.cold.lcpMs}ms swReady=${res.cold.swReadyAtMs}ms wakeMap=${res.cold.wakeToMapIdleMs}ms bytes=${res.cold.totalTransferBytes} (page=${res.cold.pageNetworkBytes}, bg=${res.cold.swNetworkBytes})`,
      );
      console.log(
        `    repeat: usable=${res.repeat.usableHomeMs}ms mapReady=${res.repeat.mapReadyMs}ms FCP=${res.repeat.fcpMs}ms LCP=${res.repeat.lcpMs}ms bytes=${res.repeat.totalTransferBytes} (page=${res.repeat.pageNetworkBytes}, bg=${res.repeat.swNetworkBytes}, swHits=${res.repeat.fromServiceWorkerCount})`,
      );
    }
    for (let i = 0; i < TRIALS; i++) {
      console.log(`  [${target.id}] manila map trial ${i + 1}/${TRIALS}`);
      const res = await runManilaMapFlow(browser, browserCdp, target, i);
      manilaTrials.push(res);
      console.log(
        `    cold: usable=${res.cold.usableHomeMs}ms mapReady=${res.cold.mapReadyMs}ms FCP=${res.cold.fcpMs}ms LCP=${res.cold.lcpMs}ms bytes=${res.cold.totalTransferBytes} (page=${res.cold.pageNetworkBytes}, bg=${res.cold.swNetworkBytes})`,
      );
      console.log(
        `    repeat: usable=${res.repeat.usableHomeMs}ms mapReady=${res.repeat.mapReadyMs}ms FCP=${res.repeat.fcpMs}ms LCP=${res.repeat.lcpMs}ms bytes=${res.repeat.totalTransferBytes} (page=${res.repeat.pageNetworkBytes}, bg=${res.repeat.swNetworkBytes}, swHits=${res.repeat.fromServiceWorkerCount})`,
      );
    }
    report.results[target.id] = {
      label: target.label,
      baseUrl: target.baseUrl,
      landing: {
        trials: landingTrials,
        summary: {
          cold: summarize(landingTrials.map((t) => t.cold), LANDING_KEYS),
          repeat: summarize(landingTrials.map((t) => t.repeat), LANDING_KEYS),
        },
      },
      manilaStreetMap: {
        trials: manilaTrials,
        summary: {
          cold: summarize(manilaTrials.map((t) => t.cold), MAP_KEYS),
          repeat: summarize(manilaTrials.map((t) => t.repeat), MAP_KEYS),
        },
      },
    };
  }
} finally {
  browserCdp.close();
  await browser.close();
}

const outPath = path.join(here, 'perf-throttled.json');
writeFileSync(outPath, JSON.stringify(report, null, 2));
console.log(`Saved ${outPath}`);
