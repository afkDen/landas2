import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/**
 * Losing signal during active walking directions (SPEC AC12). A real area is saved first (the real download, the real
 * service worker, the real map, graph and search data from data/build). Walking directions start with signal; then the
 * network is cut and the walker keeps going: the position comes from Chromium's real geolocation (set step by step),
 * the walker leaves the route, a new way is found from the saved files alone, and the walker arrives. Nothing in the
 * routing or the data is mocked.
 *
 * Two areas: Pateros (Metro Manila) and Mandaue (Cebu).
 * What a browser cannot prove (GPS hardware, screen off, real audio, vibration) is listed in
 * docs/evidence/offline-walk/README.md.
 */
const evidence = 'docs/evidence/m4-offline';
mkdirSync(evidence, { recursive: true });

type Point = [number, number];
declare global {
  interface Window {
    trail: Point[];
    routes: number;
    sawNewWay: boolean;
  }
}

interface Case {
  id: string;
  search: string;
  download: RegExp;
  ready: string;
  start: { latitude: number; longitude: number };
  destination: string;
}

const CASES: Case[] = [
  {
    id: 'pateros',
    search: 'Pateros',
    download: /Pateros: about \d+(\.\d)? MB/,
    ready: 'Pateros is ready to use without signal.',
    start: { latitude: 14.5455, longitude: 121.0703 },
    destination: 'Pateros Elementary School',
  },
  {
    id: 'mandaue',
    search: 'Mandaue',
    download: /Mandaue: about \d+(\.\d)? MB/,
    ready: 'Mandaue is ready to use without signal.',
    start: { latitude: 10.32342, longitude: 123.94279 }, // Mandaue City Hospital
    destination: 'Mandaue City Public Market',
  },
];

const M_PER_DEG = 111_000;
const ACCURACY = 5;

async function openControlled(page: Page, path: string) {
  await page.addInitScript(() => {
    localStorage.setItem('landas.legend.seen.v1', '1');
    localStorage.setItem('landas.map.seen.v1', '1');
    // Observe the real router's reply (the worker's message). Never replace it.
    window.routes = 0;
    // The "New route found." notice goes away at the next fix, so it is recorded the moment it is shown.
    new MutationObserver(() => {
      if (document.body?.innerText.includes('New route found.')) window.sawNewWay = true;
    }).observe(document, { subtree: true, childList: true, characterData: true });
    // Chromium reports a momentary POSITION_UNAVAILABLE each time setGeolocation replaces the position; a steady GPS
    // does not. The error is held back briefly and dropped when the new fix arrives, so a walker with a steady signal
    // is simulated. A real loss of fix (no new fix) still reaches the app.
    const watch = navigator.geolocation.watchPosition.bind(navigator.geolocation);
    navigator.geolocation.watchPosition = (ok, bad, options) => {
      let held: number | undefined;
      return watch(
        (p) => {
          clearTimeout(held);
          ok(p);
        },
        (e) => {
          clearTimeout(held);
          held = window.setTimeout(() => bad?.(e), 400);
        },
        options,
      );
    };
    window.Worker = class extends Worker {
      constructor(url: URL | string, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener('message', (e) => {
          const line = e.data?.value?.routes?.[0]?.geometry;
          if (!line) return;
          window.trail = line;
          window.routes++;
        });
      }
    };
  });
  await page.goto(path);
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30_000 });
}

async function download(page: Page, c: Case) {
  await page.goto('/offline/new');
  await page.getByLabel('Find your city').fill(c.search);
  await page
    .getByRole('button', { name: new RegExp(c.search) })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: c.download })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Download' }).click();
  await expect(page.getByText(c.ready)).toBeVisible({ timeout: 120_000 });
}

/** One walker position. Chromium reports it to the page's real watchPosition with a fresh timestamp. */
async function at(context: BrowserContext, [longitude, latitude]: Point) {
  await context.setGeolocation({ longitude, latitude, accuracy: ACCURACY });
}

/** Walks along a line in short steps. The pause lets the page take each fix as its own (real time passes, as when walking). */
async function walk(context: BrowserContext, page: Page, line: Point[], from = 0, to = line.length - 1, stepM = 6) {
  for (let i = Math.max(from, 1); i <= to; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const n = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * M_PER_DEG * 0.99, (b[1] - a[1]) * M_PER_DEG) / stepM));
    for (let j = 1; j <= n; j++) {
      await at(context, [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]);
      await page.waitForTimeout(110);
    }
  }
}

function cumulative(line: Point[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++) {
    out.push(
      out[i - 1]! +
        Math.hypot((line[i]![0] - line[i - 1]![0]) * M_PER_DEG * 0.99, (line[i]![1] - line[i - 1]![1]) * M_PER_DEG),
    );
  }
  return out;
}

/** A point about `meters` to the side of the route, at the vertex nearest the given distance along it. */
function beside(line: Point[], alongM: number, meters: number): { index: number; point: Point } {
  const d = cumulative(line);
  let index = d.findIndex((x) => x >= alongM);
  index = Math.min(Math.max(index, 1), line.length - 2);
  const [a, b] = [line[index - 1]!, line[index + 1]!];
  const dx = (b[0] - a[0]) * M_PER_DEG * 0.99;
  const dy = (b[1] - a[1]) * M_PER_DEG;
  const len = Math.hypot(dx, dy) || 1;
  const p = line[index]!;
  return {
    index,
    point: [p[0] + ((-dy / len) * meters) / (M_PER_DEG * 0.99), p[1] + ((dx / len) * meters) / M_PER_DEG],
  };
}

async function shot(page: Page, name: string, c: Case, project: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${evidence}/${name}-${c.id}-${project}.png` });
}

test.describe('@offline-walk signal lost during walking directions', () => {
  test.describe.configure({ timeout: 240_000 });

  for (const c of CASES) {
    test(`@offline-walk ${c.id}: guidance, a new way and arrival continue with the network cut`, async ({
      page,
      context,
    }, info) => {
      const project = info.project.name;
      await context.grantPermissions(['geolocation']);
      await at(context, [c.start.longitude, c.start.latitude]);

      // 1. Save the area, with the service worker in control.
      await openControlled(page, '/offline');
      await download(page, c);

      // 2. Plan the walk with signal, then start directions.
      await page.goto('/plan?profile=standard');
      await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
      const to = page.getByRole('group', { name: 'To', exact: true });
      await to.getByRole('combobox').fill(c.destination);
      await to.getByRole('option', { name: c.destination }).first().click();
      await page.getByText('Use my location').click();
      await page.getByRole('link', { name: 'View walk' }).click({ timeout: 30_000 });
      await expect(page.getByText('Start directions')).toBeVisible();
      await page.getByText('Start directions').click();
      const planned = await page.evaluate(() => window.trail);
      expect(planned.length).toBeGreaterThan(5);
      const length = cumulative(planned).at(-1)!;
      expect(length, 'a real walk, long enough to lose signal in the middle').toBeGreaterThan(150);

      await at(context, planned[0]!);
      await expect(page.getByText(/to go$/)).toBeVisible({ timeout: 15_000 });
      await shot(page, '01-walking-with-signal', c, project);

      // 3. Walk about a quarter of the way, then lose the network.
      const along = cumulative(planned);
      const quarter = along.findIndex((x) => x >= length * 0.25);
      await walk(context, page, planned, 1, quarter);
      await expect(page.getByText(/to go$/)).toBeVisible();
      const criticalRe = /assets\/maplibre-gl-worker-.*\.mjs|\/icons\/mark\.svg|places\/stops\.json|\/data\//;
      const failedData: string[] = [];
      const badResponses: string[] = [];
      page.on('requestfailed', (r) => {
        if (/\/data\/latest\.json$/.test(r.url())) return;
        if (criticalRe.test(r.url())) failedData.push(`${r.url()} (${r.failure()?.errorText ?? 'failed'})`);
      });
      page.on('response', (r) => {
        if (/\/data\/latest\.json$/.test(r.url()) && r.status() === 404) return;
        if (criticalRe.test(r.url()) && !r.ok()) badResponses.push(`${r.status()} ${r.url()}`);
      });
      await context.setOffline(true);
      expect(await page.evaluate(() => navigator.onLine)).toBe(false);

      // 4. Keep walking with no network: guidance continues.
      const before = await page.getByText(/to go$/).textContent();
      const half = along.findIndex((x) => x >= length * 0.5);
      await walk(context, page, planned, quarter + 1, half);
      await expect(page.getByText(/to go$/)).toBeVisible();
      expect(
        await page.getByText(/to go$/).textContent(),
        'the distance left shrinks as the walker keeps going',
      ).not.toBe(before);
      await shot(page, '02-walking-no-signal', c, project);

      // 5. Leave the route by about 50 m and stay there: a new way is found from the saved files, with no network.
      const routesBefore = await page.evaluate(() => window.routes);
      const off = beside(planned, along[half]!, 50);
      let jitter = 0;
      await expect
        .poll(
          async () => {
            jitter = (jitter + 1) % 4;
            await at(context, [off.point[0] + jitter * 0.000002, off.point[1]]);
            return page.evaluate((n) => window.routes > n, routesBefore);
          },
          { timeout: 40_000, intervals: [1000] },
        )
        .toBe(true);
      expect(await page.evaluate(() => window.sawNewWay), 'the walker was told: New route found.').toBe(true);
      expect(await page.evaluate(() => navigator.onLine)).toBe(false);
      await shot(page, '03-new-way-no-signal', c, project);

      // 6. Walk the new way to the end and arrive.
      const rerouted = await page.evaluate(() => window.trail);
      expect(rerouted).not.toEqual(planned);
      await walk(context, page, rerouted, 1, rerouted.length - 1);
      const end = rerouted.at(-1)!;
      await expect
        .poll(
          async () => {
            await at(context, [end[0] + (Math.random() - 0.5) * 0.000002, end[1]]);
            return page.getByText('You’ve arrived.').isVisible();
          },
          { timeout: 30_000, intervals: [1200] },
        )
        .toBe(true);
      await shot(page, '04-arrived-no-signal', c, project);

      // The network stayed off the whole time: every file came from the phone.
      expect(await page.evaluate(() => navigator.onLine)).toBe(false);
      expect(failedData, 'no map, graph, search, stops, brand mark or maplibre worker file failed').toEqual([]);
      expect(badResponses, 'no critical offline request returned an error status').toEqual([]);
      await context.setOffline(false);
    });
  }

  test('@offline-walk pateros: full reload across /, /offline, /plan, /go and low-data mode work offline', async ({
    page,
    context,
  }, info) => {
    const project = info.project.name;
    const pateros = CASES[0]!;
    await context.grantPermissions(['geolocation']);
    await at(context, [pateros.start.longitude, pateros.start.latitude]);

    await openControlled(page, '/offline');
    await download(page, pateros);

    // Warm map sprite/glyph runtime cache on the home view, then cut the network for every reload and route check.
    await page.goto('/#16/14.5455/121.0703');
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });

    const criticalRe = /assets\/maplibre-gl-worker-.*\.mjs|\/icons\/mark\.svg|places\/stops\.json|\/data\//;
    const failedCritical: string[] = [];
    const badCritical: string[] = [];
    const seen = { worker: false, mark: false, stops: false };
    page.on('requestfailed', (r) => {
      if (/\/data\/latest\.json$/.test(r.url())) return;
      if (criticalRe.test(r.url())) failedCritical.push(`${r.url()} (${r.failure()?.errorText ?? 'failed'})`);
    });
    page.on('response', (r) => {
      const url = r.url();
      if (/\/data\/latest\.json$/.test(url) && r.status() === 404) return;
      if (criticalRe.test(url)) {
        if (!r.ok()) badCritical.push(`${r.status()} ${url}`);
        if (/assets\/maplibre-gl-worker-.*\.mjs/.test(url)) seen.worker = true;
        if (/\/icons\/mark\.svg/.test(url)) seen.mark = true;
        if (/places\/stops\.json/.test(url)) seen.stops = true;
      }
    });

    const expectBrandMark = async () => {
      // The mark shows in the desktop rail; on a phone it stays in the page (hidden) and must still load offline.
      const mark = page.locator('img[src="/icons/mark.svg"]').first();
      await expect(mark).toBeAttached();
      await expect.poll(() => mark.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
    };

    await context.setOffline(true);
    expect(await page.evaluate(() => navigator.onLine)).toBe(false);

    // 1. Full reload of /: maplibre worker, places/stops.json, and /icons/mark.svg all work offline. Bus and jeepney
    // stops are off until the walker turns them on, so turn them on first, with no signal.
    await page.evaluate(() => localStorage.setItem('landas.map.layers.v1', JSON.stringify({ stops: true })));
    await page.reload();
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('The map did not load')).toHaveCount(0);
    await expect
      .poll(
        () => page.locator('[data-testid=map]').evaluate((el) => Number((el as HTMLElement).dataset.placesStops ?? '0')),
        { timeout: 15_000 },
      )
      .toBeGreaterThan(0);
    await expectBrandMark();
    await shot(page, '05-reload-home-no-signal', pateros, project);

    // 2. Full reload of /offline: downloaded area and brand mark stay available offline.
    await page.goto('/offline');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Downloaded areas' })).toBeVisible();
    await expect(page.getByText('No signal. Your downloaded areas still work.')).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Pateros' })).toBeVisible();
    await expectBrandMark();

    // 3. Full reload of /plan: plan a walk offline, verify the route inset map renders, then move to /go and reroute.
    await page.goto('/plan?profile=standard');
    await page.reload();
    await expectBrandMark();
    const to = page.getByRole('group', { name: 'To', exact: true });
    await to.getByRole('combobox').fill(pateros.destination);
    await to.getByRole('option', { name: pateros.destination }).first().click();
    await page.getByText('Use my location').click();
    await expect(page.getByRole('link', { name: 'View walk' })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.trip-map[data-ready]')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('link', { name: 'View walk' }).click();

    // 4. On /go: verify route inset + brand mark, start directions, and reroute off-route while offline.
    await expect(page.getByText('Start directions')).toBeVisible();
    await expectBrandMark();
    await page.getByText('Start directions').click();
    const planned = await page.evaluate(() => window.trail);
    expect(planned.length).toBeGreaterThan(5);
    await at(context, planned[0]!);
    await expect(page.getByText(/to go$/)).toBeVisible({ timeout: 15_000 });
    const along = cumulative(planned);
    const half = along.findIndex((x) => x >= along.at(-1)! * 0.5);
    await walk(context, page, planned, 1, half);
    const routesBefore = await page.evaluate(() => window.routes);
    const off = beside(planned, along[half]!, 50);
    let jitter = 0;
    await expect
      .poll(
        async () => {
          jitter = (jitter + 1) % 4;
          await at(context, [off.point[0] + jitter * 0.000002, off.point[1]]);
          return page.evaluate((n) => window.routes > n, routesBefore);
        },
        { timeout: 40_000, intervals: [1000] },
      )
      .toBe(true);
    expect(await page.evaluate(() => window.sawNewWay)).toBe(true);

    // 5. Full reload of /go offline renders the walk screen cleanly with brand mark.
    await page.goto('/go');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Walk' })).toBeVisible();
    await expectBrandMark();

    // 6. Low-data mode ([data-low-data]) persists across offline reloads and keeps planning/rerouting working.
    await page.goto('/offline');
    const lowDataSwitch = page.getByRole('switch', { name: 'Low-data mode' });
    await lowDataSwitch.click();
    await expect(lowDataSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-low-data', '');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-low-data', '');
    await expect(page.getByRole('switch', { name: 'Low-data mode' })).toHaveAttribute('aria-checked', 'true');

    await page.goto('/');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-low-data', '');
    await expect(page.getByTestId('map-preview')).toBeVisible();
    await expect(page.getByText('Low-data mode: text first, fewer pictures.')).toBeVisible();
    await expectBrandMark();
    await shot(page, '06-low-data-offline', pateros, project);

    await page.locator('a[href="/plan"]:visible').first().click();
    await expect(page).toHaveURL(/\/plan$/);
    await expect(page.locator('html')).toHaveAttribute('data-low-data', '');
    const toLowData = page.getByRole('group', { name: 'To', exact: true });
    await toLowData.getByRole('combobox').fill(pateros.destination);
    await toLowData.getByRole('option', { name: pateros.destination }).first().click();
    await page.getByText('Use my location').click();
    await page.getByRole('link', { name: 'View walk' }).click({ timeout: 30_000 });
    await page.getByText('Start directions').click();
    const lowDataTrail = await page.evaluate(() => window.trail);
    expect(lowDataTrail.length).toBeGreaterThan(5);
    await at(context, lowDataTrail[0]!);
    await expect(page.getByText(/to go$/)).toBeVisible({ timeout: 15_000 });
    const lowAlong = cumulative(lowDataTrail);
    const lowHalf = Math.max(1, lowAlong.findIndex((x) => x >= lowAlong.at(-1)! * 0.5));
    await walk(context, page, lowDataTrail, 1, lowHalf);
    const lowRoutesBefore = await page.evaluate(() => window.routes);
    const lowOff = beside(lowDataTrail, lowAlong[lowHalf]!, 50);
    let lowJitter = 0;
    await expect
      .poll(
        async () => {
          lowJitter = (lowJitter + 1) % 4;
          await at(context, [lowOff.point[0] + lowJitter * 0.000002, lowOff.point[1]]);
          return page.evaluate((n) => window.routes > n, lowRoutesBefore);
        },
        { timeout: 40_000, intervals: [1000] },
      )
      .toBe(true);
    expect(await page.evaluate(() => window.sawNewWay)).toBe(true);

    expect(await page.evaluate(() => navigator.onLine)).toBe(false);
    expect(seen).toEqual({ worker: true, mark: true, stops: true });
    expect(failedCritical, 'no critical offline request failed').toEqual([]);
    expect(badCritical, 'no critical offline request returned an error status').toEqual([]);
    await context.setOffline(false);
  });
});
