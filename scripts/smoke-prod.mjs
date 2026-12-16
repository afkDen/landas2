#!/usr/bin/env node
/**
 * Read-only production browser smoke test across phone and desktop viewports.
 *
 *   node scripts/smoke-prod.mjs https://landas2.vercel.app
 *
 * Visits real map, search, and station screens in clean Chromium contexts without creating
 * accounts or writing data. Fails on any HTTP >= 500 response, data-host HTTP >= 400 response,
 * x-vercel-error header, pageerror, console.error, or route assertion failure.
 */
import { chromium } from '@playwright/test';

const rawBase = process.argv[2] ?? process.env.SMOKE_BASE_URL ?? '';
let baseUrl = '';
try {
  const parsed = new URL(rawBase.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('protocol');
  baseUrl = parsed.href.replace(/\/+$/, '');
} catch {
  console.error('Usage: node scripts/smoke-prod.mjs <base URL>');
  process.exit(2);
}

const PEDESTRIAN_PART_RE = /pedestrian\.pmtiles(?:\.gz\.parts\/|$)/;
const SEARCH_DATA_RE = /\/search\/[^/?#]+\.json\.gz(?:$|[?#])/;
const STREET_NOTE_RE = /(Well|Partly|Not)\s+checked/i;
const STATION_ID = 'lrt1-fernando-poe-jr';
const STATION_OFFLINE_FALLBACK = "We can't check elevators right now";
const NO_DETAIL_FALLBACK = 'Street details are not ready for this area yet.';
const DATA_HOST_RE = /^https:\/\/afkden\.github\.io\/landas2\/|\/data\//;

const results = [];
const serverFailures = [];
const pageErrors = [];
const consoleErrors = [];

function record(ok, label, detail) {
  results.push({ ok, label, detail });
  const line = `${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`;
  (ok ? console.log : console.error)(line);
}

async function runCheck(label, fn) {
  try {
    const detail = await fn();
    record(true, label, detail);
  } catch (err) {
    const msg = err instanceof Error ? err.message.split('\n')[0] : String(err);
    record(false, label, msg);
  }
}

function attachContextListeners(context, scopeLabel) {
  context.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    const vercelErr = res.headers()['x-vercel-error'];
    if (status >= 500 || vercelErr || (status >= 400 && DATA_HOST_RE.test(url))) {
      serverFailures.push(`[${scopeLabel}] ${status} ${url}${vercelErr ? ` (x-vercel-error: ${vercelErr})` : ''}`);
    }
  });
  context.on('page', (page) => {
    page.on('pageerror', (err) => {
      pageErrors.push(`[${scopeLabel}] ${err.message}`);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(`[${scopeLabel}] ${msg.text()}`);
      }
    });
  });
}

async function checkMapRoute(context, { path, cityPattern, requireStreetNote, requirePedestrian206 }) {
  const page = await context.newPage();
  const ped206Urls = [];
  const onResponse = (res) => {
    if (res.status() === 206 && PEDESTRIAN_PART_RE.test(res.url())) {
      ped206Urls.push(res.url());
    }
  };
  context.on('response', onResponse);

  try {
    const started = Date.now();
    await page.goto(`${baseUrl}${path}`);

    // If a first-visit preview is interactive before map code loads, tap it to open the live map.
    const mapEl = page.locator('[data-testid="map"]');
    const interactivePreview = page.locator('[data-testid="map-preview"][tabindex="0"]');
    await Promise.any([
      mapEl.waitFor({ state: 'attached', timeout: 25_000 }),
      interactivePreview.waitFor({ state: 'visible', timeout: 25_000 }),
    ]);
    if ((await mapEl.count()) === 0 && (await interactivePreview.isVisible())) {
      await interactivePreview.click();
    }
    await mapEl.waitFor({ state: 'visible', timeout: 25_000 });

    const statusEl = page.locator('[data-testid="map-status"]');
    await statusEl.waitFor({ state: 'visible', timeout: 25_000 });
    await page.waitForFunction(
      ({ citySrc, noteSrc, needNote }) => {
        const text = document.querySelector('[data-testid="map-status"]')?.textContent ?? '';
        if (!new RegExp(citySrc, 'i').test(text)) return false;
        return !needNote || new RegExp(noteSrc, 'i').test(text);
      },
      { citySrc: cityPattern.source, noteSrc: STREET_NOTE_RE.source, needNote: requireStreetNote },
      { timeout: 25_000 },
    );

    const canvas = page.locator('[data-testid="map"] canvas');
    await canvas.waitFor({ state: 'visible', timeout: 25_000 });
    const box = await canvas.boundingBox();
    if (!box || box.width <= 0 || box.height <= 0) {
      throw new Error(`map canvas bounding box invalid (${JSON.stringify(box)})`);
    }

    const idleTimeout = Math.max(10_000, 30_000 - (Date.now() - started));
    await page.locator('[data-testid="map"][data-idle="true"]').waitFor({ state: 'visible', timeout: idleTimeout });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    const bodyText = await page.locator('body').innerText();
    if (bodyText.includes(NO_DETAIL_FALLBACK)) {
      throw new Error(`map rendered missing street detail fallback "${NO_DETAIL_FALLBACK}"`);
    }

    if (requirePedestrian206 && ped206Urls.length === 0) {
      throw new Error('no HTTP 206 pedestrian archive responses observed');
    }

    const statusLine = (await statusEl.innerText()).split('\n').find((s) => cityPattern.test(s)) ?? '';
    return `${statusLine.trim()} (canvas ${Math.round(box.width)}x${Math.round(box.height)}${requirePedestrian206 ? `, ${ped206Urls.length} pedestrian 206` : ''})`;
  } finally {
    context.off('response', onResponse);
    await page.close();
  }
}

async function checkSearchRoute(context) {
  const page = await context.newPage();
  const shardFailures = [];
  let shardOk = 0;
  const onResponse = (res) => {
    if (!SEARCH_DATA_RE.test(res.url())) return;
    if (res.status() === 404 || res.status() >= 500) shardFailures.push(`${res.status()} ${res.url()}`);
    else if (res.ok()) shardOk++;
  };
  context.on('response', onResponse);

  try {
    await page.goto(`${baseUrl}/search`);
    const combobox = page.getByRole('combobox', { name: 'Search for a place' });
    await combobox.waitFor({ state: 'visible', timeout: 15_000 });
    await combobox.fill('Quiapo');

    const match = page.getByRole('option').filter({ hasText: 'Quiapo Church' }).first();
    await match.waitFor({ state: 'visible', timeout: 15_000 });

    if (shardFailures.length > 0) {
      throw new Error(`search shard failures: ${shardFailures.join(', ')}`);
    }
    if (shardOk === 0) {
      throw new Error('no successful search data responses observed');
    }
    const text = (await match.innerText()).replace(/\s+/g, ' ').trim();
    return `${text} (${shardOk} search responses OK)`;
  } finally {
    context.off('response', onResponse);
    await page.close();
  }
}

async function checkStationRoute(context) {
  const page = await context.newPage();
  try {
    const statusPromise = page.waitForResponse(
      (res) => res.url().includes(`/api/stations/${STATION_ID}/status`),
      { timeout: 15_000 },
    );
    await page.goto(`${baseUrl}/station/${STATION_ID}`);
    const statusRes = await statusPromise;
    if (statusRes.status() !== 200) {
      throw new Error(`/api/stations/${STATION_ID}/status returned HTTP ${statusRes.status()}`);
    }

    const heading = page.getByRole('heading', { level: 1 });
    await heading.waitFor({ state: 'visible', timeout: 15_000 });
    const title = (await heading.innerText()).trim();
    if (!title || /page not found|we can't find this place/i.test(title)) {
      throw new Error(`unexpected station heading: "${title}"`);
    }

    await page.locator('[data-testid="station-headline"]').waitFor({ state: 'visible', timeout: 15_000 });
    const bodyText = await page.locator('body').innerText();
    if (bodyText.includes(STATION_OFFLINE_FALLBACK)) {
      throw new Error(`station page rendered offline fallback "${STATION_OFFLINE_FALLBACK}"`);
    }
    return `${title} (status API HTTP ${statusRes.status()})`;
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch();
try {
  // 1. Phone viewport (390x844): fresh Manila map + search + station
  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  attachContextListeners(phone, 'phone');
  try {
    await runCheck('[phone] Manila map + coverage + pedestrian 206 + canvas', () =>
      checkMapRoute(phone, {
        path: '/#16/14.5895/120.9819',
        cityPattern: /Manila/,
        requireStreetNote: true,
        requirePedestrian206: true,
      }),
    );
    await runCheck('[phone] Search Quiapo -> Quiapo Church', () => checkSearchRoute(phone));
    await runCheck(`[phone] Station ${STATION_ID} status 200`, () => checkStationRoute(phone));
  } finally {
    await phone.close();
  }

  // 2. Desktop viewport (1440x900): fresh Cebu City map + returning Manila session
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  attachContextListeners(desktop, 'desktop');
  try {
    await runCheck('[desktop] Cebu City map + coverage + pedestrian 206 + canvas', () =>
      checkMapRoute(desktop, {
        path: '/#16/10.3157/123.8854',
        cityPattern: /Cebu/,
        requireStreetNote: true,
        requirePedestrian206: true,
      }),
    );
    await runCheck('[desktop] Manila returning session + coverage + canvas', () =>
      checkMapRoute(desktop, {
        path: '/#16/14.5895/120.9819',
        cityPattern: /Manila/,
        requireStreetNote: true,
        requirePedestrian206: false,
      }),
    );
  } finally {
    await desktop.close();
  }
} finally {
  await browser.close();
}

const globalErrors = [...serverFailures, ...pageErrors, ...consoleErrors];
if (globalErrors.length > 0) {
  record(false, 'Runtime/HTTP error budget', `${globalErrors.length} error(s): ${globalErrors.slice(0, 5).join(' | ')}`);
} else {
  record(true, 'Runtime/HTTP error budget', '0 HTTP >= 500, data HTTP >= 400, x-vercel-error, pageerror, or console.error');
}

const failedCount = results.filter((r) => !r.ok).length;
if (failedCount > 0) {
  console.error(`\n${failedCount} of ${results.length} production smoke checks failed on ${baseUrl}.`);
  process.exit(1);
}
console.log(`\nAll ${results.length} production smoke checks passed on ${baseUrl}.`);
