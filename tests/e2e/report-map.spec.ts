import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route as Fulfil, type TestInfo } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';
import type { WeatherReport } from '../../src/modes/weather-types';

/**
 * Problems people reported, on the map and in routes (SPEC AC15, AC30). Runs against the built app on
 * server/dev/serve.ts. The browser's GET /api/reports and /api/weather requests are answered here with the exact
 * shape server/reports/routes.ts sends (the server is tested on its own in server/reports), so each case controls
 * which reports exist. Routes come from the real walking data and the real router; nothing is substituted.
 */
const ERMITA_LAT = 14.5785, ERMITA_LON = 120.9845;
const ERMITA = `#17/${ERMITA_LAT}/${ERMITA_LON}`;
const NOON = new Date('2026-12-14T12:00:00+08:00');
const EVENING = new Date('2026-12-14T19:30:00+08:00');
const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));
// Words, numbers and ids a walker must never see on these screens (Standing Rule 11).
const technical = /\b(hazard|api|server|segment|node|osm|cell|confidence|score|uuid|id)\b|\d+\s?%|[0-9a-f]{8}-[0-9a-f]{4}/i;
const evidence = 'docs/evidence/report-map';
mkdirSync(evidence, { recursive: true });

type Pub = { id: string; hazard: string; lasting: boolean; confirmed: boolean; lon: number; lat: number };
const ID = {
  blocked: '6f1c2a40-0000-4000-8000-000000000001',
  broken: '6f1c2a40-0000-4000-8000-000000000002',
  light: '6f1c2a40-0000-4000-8000-000000000003',
};
/** A blocked sidewalk right at the map's centre (so a tap on the centre hits it), and two more nearby. */
const NEAR: Pub[] = [
  { id: ID.blocked, hazard: 'blocked_sidewalk', lasting: false, confirmed: true, lon: ERMITA_LON, lat: ERMITA_LAT },
  { id: ID.broken, hazard: 'broken_surface', lasting: true, confirmed: false, lon: 120.9852, lat: 14.5791 },
  { id: ID.light, hazard: 'light_out', lasting: false, confirmed: true, lon: 120.9838, lat: 14.578 },
];

function weather(cell: string): WeatherReport {
  return { cell, rain: false, heavy: false, source: 'weather', observedAt: new Date(NOON.getTime() - 5 * 60_000).toISOString(), override: null, floods: [] };
}

/** Answers the browser's reports requests from `list()`, for whichever cell it asks (a 503 when `busy()`). */
async function answer(page: Page, list: () => Pub[], busy: () => boolean = () => false) {
  await page.route('**/api/weather?**', (r: Fulfil) => {
    const cell = new URL(r.request().url()).searchParams.get('cell')!;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(weather(cell)) });
  });
  await page.route('**/api/reports?**', (r: Fulfil) => {
    if (busy()) return r.fulfill({ status: 503, contentType: 'application/problem+json', body: '{}' });
    const cell = new URL(r.request().url()).searchParams.get('cell')!;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ cell, floods: [], reports: list() }) });
  });
}

async function openMap(page: Page) {
  // Phone evidence at the narrowest common Android width (360), desktop at 1440 (playwright.config.ts).
  if ((page.viewportSize()?.width ?? 0) < 400) await page.setViewportSize({ width: 360, height: 780 });
  await page.addInitScript(() => localStorage.setItem('landas.map.seen.v1', '1'));
  await page.goto(`/?profile=standard${ERMITA}`);
  await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
}

/** Text a walker reads outside More info / Why? panels and the licence credits. */
async function walkerText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('[data-disclosure], [data-scope=credits], .maplibregl-ctrl-attrib, .trip-credit, script, style')) continue;
      if (!el.checkVisibility?.() || el.closest('.sr')) continue;
      const t = n.textContent?.trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  });
}

async function proof(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const text = await walkerText(page);
  expect(bannedHits(text, ['walker'], banned)).toEqual([]);
  expect(text).not.toMatch(technical);
  const axe = await new AxeBuilder({ page }).exclude('.maplibregl-canvas').analyze();
  expect(axe.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
  await page.screenshot({ path: `${evidence}/${name}-${info.project.name}.png` });
}

const statusButton = (page: Page) => page.getByRole('button', { name: /Map status/ });

test.describe('@report-map reported problems on the map', () => {
  test('@report-map every kind shows; a tap opens a plain summary that links to the report (light)', async ({ page }, info) => {
    await page.clock.setFixedTime(NOON);
    await answer(page, () => NEAR);
    await openMap(page);
    const map = page.getByTestId('map');
    await expect(map).toHaveAttribute('data-reports', '3', { timeout: 15_000 });
    await expect(map).toHaveAttribute('data-idle', 'true', { timeout: 15_000 });
    await proof(page, info, '01-map-light');

    // Tap the mark at the map's centre.
    const box = (await map.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const card = page.getByTestId('report-card');
    await expect(card).toBeVisible();
    await expect(card.getByRole('heading', { name: 'Blocked sidewalk' })).toBeFocused();
    await expect(card).toContainText('Others say it is still there.');
    await expect(card).toContainText('Your routes may pass it.');
    await expect(card.getByRole('link', { name: 'See the report' })).toHaveAttribute('href', `/report/${ID.blocked}`);
    await proof(page, info, '02-summary-light');
    await card.getByText('More info').click();
    await expect(card).toContainText('The mark is placed roughly');
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();

    // The legend explains both marks in plain words.
    await statusButton(page).click();
    const sheet = page.getByRole('dialog', { name: 'Map status' });
    await expect(sheet).toContainText('Problem people reported. Others say it is still there.');
    await expect(sheet).toContainText('Problem reported, not confirmed yet.');
    await sheet.getByText('Problem reported, not confirmed yet.').scrollIntoViewIfNeeded();
    await proof(page, info, '03-legend-light');
  });

  test('@report-map the keyboard path: "Describe the map" lists nearby problems and opens the same summary', async ({ page }) => {
    await page.clock.setFixedTime(NOON);
    await answer(page, () => NEAR);
    await openMap(page);
    await expect(page.getByTestId('map')).toHaveAttribute('data-reports', '3', { timeout: 15_000 });
    const twin = page.getByRole('button', { name: 'Nearby', exact: true });
    await twin.focus();
    await page.keyboard.press('Enter');
    const list = page.getByTestId('twin-reports');
    await expect(list).toBeVisible();
    const broken = list.getByRole('button', { name: /Broken surface/ });
    await expect(broken).toContainText('Waiting for others to confirm it.');
    await broken.focus();
    await page.keyboard.press('Enter');
    const card = page.getByTestId('report-card');
    await expect(card.getByRole('heading', { name: 'Broken surface' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(broken).toBeFocused();
  });

  test('@report-map night: marks and summary in the night map', async ({ page }, info) => {
    await page.clock.setFixedTime(EVENING);
    await answer(page, () => NEAR);
    await openMap(page);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
    const map = page.getByTestId('map');
    await expect(map).toHaveAttribute('data-reports', '3', { timeout: 15_000 });
    await expect(map).toHaveAttribute('data-idle', 'true', { timeout: 15_000 });
    await proof(page, info, '04-map-night');
    const box = (await map.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByTestId('report-card')).toBeVisible();
    await proof(page, info, '05-summary-night');
  });

  test('@report-map dark theme draws the marks too', async ({ page }, info) => {
    await page.clock.setFixedTime(NOON);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.addInitScript(() => localStorage.setItem('landas.display.v1', JSON.stringify({ theme: 'dark' })));
    await answer(page, () => NEAR);
    await openMap(page);
    const map = page.getByTestId('map');
    await expect(map).toHaveAttribute('data-reports', '3', { timeout: 15_000 });
    await expect(map).toHaveAttribute('data-idle', 'true', { timeout: 15_000 });
    await page.screenshot({ path: `${evidence}/06-map-dark-${info.project.name}.png` });
  });

  test('@report-map an expired report leaves the map without a reload', async ({ page }) => {
    await page.clock.install({ time: NOON });
    let busy = false;
    await answer(page, () => [NEAR[0]!], () => busy);
    await openMap(page);
    const map = page.getByTestId('map');
    await expect(map).toHaveAttribute('data-reports', '1', { timeout: 15_000 });
    // The server cannot be reached any more, so the phone keeps its copy until the copy is past the report's lifespan.
    busy = true;
    await page.clock.runFor('05:00:00');
    await expect(map).toHaveAttribute('data-reports', '1');
    await page.clock.runFor('01:02:00');
    await expect(map).toHaveAttribute('data-reports', '0', { timeout: 15_000 });
  });

  test('@report-map a report the server no longer lists leaves on the next refresh', async ({ page }) => {
    await page.clock.install({ time: NOON });
    let list = NEAR;
    await answer(page, () => list);
    await openMap(page);
    const map = page.getByTestId('map');
    await expect(map).toHaveAttribute('data-reports', '3', { timeout: 15_000 });
    list = [NEAR[1]!];
    await page.clock.runFor('00:11:00');
    await expect(map).toHaveAttribute('data-reports', '1', { timeout: 15_000 });
  });

  test('@report-map offline: the last known reports stay, and say they may be out of date', async ({ page, context }, info) => {
    await page.clock.setFixedTime(NOON);
    await answer(page, () => NEAR);
    await openMap(page);
    const map = page.getByTestId('map');
    await expect(map).toHaveAttribute('data-reports', '3', { timeout: 15_000 });
    await context.setOffline(true);
    const box = (await map.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const card = page.getByTestId('report-card');
    await expect(card).toContainText('You are offline. This may be out of date.');
    await proof(page, info, '07-offline-summary');
    await page.keyboard.press('Escape');
    await statusButton(page).click();
    await expect(page.getByRole('dialog', { name: 'Map status' })).toContainText('reported problems may be out of date');
    // Kept on this phone: a reload offline still knows them (the app shell is cached by the browser for this run).
    await context.setOffline(false);
  });
});

test.describe('@report-map reported problems in routes', () => {
  test.use({ geolocation: { longitude: 120.98196, latitude: 14.58937 }, permissions: ['geolocation'] });

  test('@report-map a problem on the way is said in plain words on the card and in the walk', async ({ page }, info) => {
    test.setTimeout(120_000);
    let list: Pub[] = [];
    await answer(page, () => list);
    // Read the real router's answer to place a report on the route it chose.
    await page.addInitScript(() => {
      (window as unknown as { trail: number[][] }).trail = [];
      window.Worker = class extends Worker {
        constructor(url: URL | string, options?: WorkerOptions) {
          super(url, options);
          this.addEventListener('message', (e) => {
            const line = e.data?.value?.routes?.[0]?.geometry;
            if (line) (window as unknown as { trail: number[][] }).trail = line;
          });
        }
      };
    });
    await page.goto('/plan?profile=standard');
    const to = page.getByRole('group', { name: 'To', exact: true });
    await to.getByRole('combobox').fill('Quiapo Church');
    await to.getByRole('option').first().click();
    await page.getByText('Use my location').click();
    await expect(page.getByRole('link', { name: 'View walk' })).toBeVisible({ timeout: 30_000 });
    const trail = await page.evaluate(() => (window as unknown as { trail: number[][] }).trail);
    expect(trail.length).toBeGreaterThan(3);
    const [lon, lat] = trail[Math.floor(trail.length / 2)]!;
    list = [{ id: ID.broken, hazard: 'broken_surface', lasting: true, confirmed: true, lon: lon!, lat: lat! }];
    // Coming back online asks for the reports again at once (as after a dead zone).
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    const card = page.locator('.trip-option[aria-pressed=true]');
    await expect(card).toContainText(/Someone (said the sidewalk is broken on|reported a broken sidewalk on)/, { timeout: 30_000 });
    await expect(page.getByTestId('route-reports')).toBeVisible();
    await page.getByText('Why this route?').click();
    await expect(page.getByText('We only know about problems people reported.')).toBeVisible();
    await proof(page, info, '08-plan-warning');
  });
});
