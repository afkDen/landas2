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
const evidence = 'docs/evidence/offline-walk';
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
      const failedData: string[] = [];
      page.on('requestfailed', (r) => {
        if (/\/data\//.test(r.url())) failedData.push(r.url());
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
      expect(failedData, 'no map, graph or search file was missing').toEqual([]);
      await context.setOffline(false);
    });
  }
});
