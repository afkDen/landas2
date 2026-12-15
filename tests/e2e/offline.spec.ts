import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

/**
 * Offline and PWA (SPEC AC12, AC13, AC30). Runs against the built app served by server/dev/serve.ts, which serves the
 * local data build under /data with Range support (needs data/build: tiles, graph and search). The service worker is
 * real: every offline step below is answered by it from what the download saved on the phone.
 *
 * Pateros is the test area: the smallest Metro Manila city, about 3 MB.
 */
const evidence = 'docs/evidence/offline';
mkdirSync(evidence, { recursive: true });
const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));
const PATEROS_HASH = '#16/14.5455/121.0703';
const PATEROS = { latitude: 14.5455, longitude: 121.0703 };

async function shot(page: Page, name: string, project: string) {
  await page.screenshot({ path: `${evidence}/${name}-${project}.png`, fullPage: true });
}

/** Text a walker reads: everything outside More info / Why? panels and the licence credit. */
async function walkerText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('[data-disclosure], .maplibregl-ctrl-attrib, script, style')) continue;
      if (!el.checkVisibility?.() || el.closest('.sr')) continue;
      const t = n.textContent?.trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  });
}

async function plainAndAccessible(page: Page) {
  const text = await walkerText(page);
  expect(bannedHits(text, ['walker'], banned), text).toEqual([]);
  // Numbers on walker screens are sizes only ("Pateros: about 4.2 MB", "1.2 of 4.2 MB"), never percentages, ids or dates.
  for (const line of text.split('\n')) if (/\d/.test(line)) expect(line, 'only sizes carry numbers').toMatch(/\bMB\b|\bGB\b|^\d+ reports? /);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  expect(await page.locator('.btn-primary:visible').count()).toBeLessThanOrEqual(1);
  const axe = await new AxeBuilder({ page }).exclude('.maplibregl-canvas').analyze();
  expect(axe.violations).toEqual([]);
}

/** Opens a page and waits until the service worker controls it (first install claims the page at once). */
async function openControlled(page: Page, path: string) {
  await page.addInitScript(() => {
    localStorage.setItem('landas.legend.seen.v1', '1');
    localStorage.setItem('landas.map.seen.v1', '1');
  });
  await page.goto(path);
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30_000 });
}

async function downloadPateros(page: Page, project: string, shots = false) {
  await page.goto('/offline/new');
  await page.getByLabel('Find your city').fill('Pateros');
  const item = page.getByRole('button', { name: /Pateros/ });
  if (shots) await shot(page, '01-choose-city', project);
  await item.click();
  await expect(page.getByRole('heading', { name: /Pateros: about \d+(\.\d)? MB/ })).toBeVisible({ timeout: 30_000 });
  if (shots) {
    await plainAndAccessible(page);
    await shot(page, '02-size-before-download', project);
  }
  await page.getByRole('button', { name: 'Download' }).click();
  await expect(page.getByText('Pateros is ready to use without signal.')).toBeVisible({ timeout: 60_000 });
  if (shots) await shot(page, '03-download-done', project);
}

async function clearDevice(context: BrowserContext, page: Page) {
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) await root.removeEntry(name, { recursive: true });
    await new Promise((r) => {
      const req = indexedDB.deleteDatabase('landas-offline');
      req.onsuccess = req.onerror = req.onblocked = r;
    });
  });
  await context.setOffline(false);
}

test.describe('@offline offline and install', () => {
  test.describe.configure({ mode: 'serial', timeout: 120_000 });

  test('@offline installs: manifest, icons, a service worker, and the repeat visit opens without signal', async ({ page, context }, info) => {
    await openControlled(page, '/');
    const manifestHref = await page.locator('link[rel=manifest]').getAttribute('href');
    expect(manifestHref).toBe('/manifest.webmanifest');
    const manifest = await (await page.request.get(manifestHref!)).json();
    expect(manifest).toMatchObject({ name: 'LANDAS', display: 'standalone', start_url: '/' });
    const sizes = manifest.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes} ${i.purpose}`);
    expect(sizes).toEqual(expect.arrayContaining(['192x192 any', '512x512 any', '512x512 maskable']));
    for (const icon of manifest.icons) expect((await page.request.get(icon.src)).ok()).toBe(true);
    expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.scriptURL)).toMatch(/\/sw\.js$/);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('link', { name: 'Where are you going?' })).toBeVisible();
    await page.goto('/offline');
    await expect(page.getByRole('heading', { level: 1, name: 'Downloaded areas' })).toBeVisible();
    await expect(page.getByText('No signal. Your downloaded areas still work.')).toBeVisible();
    await shot(page, '00-shell-offline', info.project.name);
    await context.setOffline(false);
  });

  test('@offline download a city after seeing its size, then manage it', async ({ page, context }, info) => {
    const project = info.project.name;
    await openControlled(page, '/offline');
    await expect(page.getByText('No downloaded areas yet. Download your area to get directions without signal.')).toBeVisible();
    await plainAndAccessible(page);
    await shot(page, '00-empty', project);
    await page.getByRole('link', { name: 'Download an area' }).click();
    await expect(page).toHaveURL(/\/offline\/new$/);
    await downloadPateros(page, project, true);

    await page.getByRole('link', { name: 'See downloaded areas' }).click();
    const row = page.getByRole('listitem').filter({ hasText: 'Pateros' });
    await expect(row).toContainText(/\d+(\.\d)? MB/);
    await expect(row).toContainText('Ready without signal');
    await plainAndAccessible(page);
    await shot(page, '04-storage-list', project);

    // What is saved: blocks of the map archives, routing and search files, all on the phone.
    const saved = await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory();
      const names: string[] = [];
      for await (const n of (root as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(n);
      return names.sort();
    });
    expect(saved).toEqual(['landas-areas', 'landas-data']);

    await row.getByRole('button', { name: 'More info' }).click();
    await expect(row.getByText(/Downloaded on \d+ \w+ \d{4}\./)).toBeVisible();
    await shot(page, '05-more-info', project);

    // Remove: a plain question, then it is gone from the list and from the phone.
    await row.getByRole('button', { name: 'Remove' }).click();
    const dialog = page.getByRole('dialog', { name: 'Remove Pateros from this phone?' });
    await expect(dialog).toBeVisible();
    await shot(page, '06-remove-dialog', project);
    await dialog.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByText('No downloaded areas yet.', { exact: false })).toBeVisible();
    const left = await page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('landas-areas');
      const names: string[] = [];
      for await (const n of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(n);
      return names;
    });
    expect(left).toEqual([]);
    await clearDevice(context, page);
  });

  test('@offline with the network cut mid-walk: map, directions, a new way and search keep working', async ({ page, context }, info) => {
    const project = info.project.name;
    await openControlled(page, '/offline');
    await downloadPateros(page, project);

    // The walk starts with signal; then the signal goes.
    await page.goto(`/${PATEROS_HASH}`);
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await context.setOffline(true);

    // The map still draws the area, from the phone, after a reload with no signal.
    await page.reload();
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('The map did not load')).toHaveCount(0);
    await shot(page, '07-map-no-signal', project);

    // Directions and a new way from beside the route (as when a walker leaves it), from the phone only.
    await page.goto('/offline');
    const row = page.getByRole('listitem').filter({ hasText: 'Pateros' });
    await row.getByRole('button', { name: 'More info' }).click();
    await row.getByRole('button', { name: 'Test without signal' }).click();
    await expect(row.locator('.off-check[data-route]')).toBeVisible({ timeout: 60_000 });
    expect(await row.locator('.off-check').evaluate((el) => ({ ...(el as HTMLElement).dataset }))).toEqual({ route: 'true', newWay: 'true', search: 'true' });
    await expect(row.getByText('Directions and search work here without signal.')).toBeVisible();
    await shot(page, '08-test-no-signal', project);

    // Search inside the downloaded area answers from the phone.
    await page.goto('/search');
    await page.getByRole('combobox', { name: 'Search for a place' }).fill('Pateros');
    await expect(page.getByRole('option').first()).toBeVisible({ timeout: 30_000 });
    await shot(page, '09-search-no-signal', project);

    await clearDevice(context, page);
  });

  test('@offline a hazard pin made without signal waits, then is sent when back online', async ({ page, context }, info) => {
    const project = info.project.name;
    const received: unknown[] = [];
    await context.route('**/api/reports', async (route) => {
      received.push(route.request().postDataJSON());
      await route.fulfill({ status: 201, contentType: 'application/json', body: '{"ok":true}' });
    });
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(PATEROS);
    await openControlled(page, '/report/new');
    await context.setOffline(true);

    await expect(page.getByRole('heading', { level: 1, name: 'Pin a problem' })).toBeVisible();
    await page.getByRole('radio', { name: 'Construction' }).check();
    await page.getByRole('radio', { name: 'Blocked sidewalk' }).check();
    await plainAndAccessible(page);
    await shot(page, '10-pin-choose', project);
    await page.getByRole('button', { name: 'Pin it' }).click();
    await expect(page.getByText('No signal. Your report is saved and will send when you are back online.')).toBeVisible();
    await shot(page, '11-pin-saved-no-signal', project);
    expect(received).toEqual([]);

    await page.goto('/offline');
    await expect(page.getByText('1 report is waiting to send. It will send when you are back online.')).toBeVisible();
    await shot(page, '12-report-waiting', project);

    await context.setOffline(false);
    await expect(page.getByText('Your report was sent.')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/waiting to send/)).toHaveCount(0);
    await shot(page, '13-report-sent', project);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ kind: 'quick_pin', hazard: 'blocked_sidewalk', lon: PATEROS.longitude, lat: PATEROS.latitude });
    await clearDevice(context, page);
  });

  test('@offline low-data mode keeps the home text-first and loads no map until asked', async ({ page }, info) => {
    const project = info.project.name;
    await openControlled(page, '/offline');
    const sw = page.getByRole('switch', { name: 'Low-data mode' });
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await shot(page, '14-low-data-switch', project);

    const mapCode: string[] = [];
    page.on('request', (r) => {
      if (/\/assets\/MapView-|\.pmtiles/.test(r.url())) mapCode.push(r.url());
    });
    await page.goto('/');
    await expect(page.getByTestId('map-preview')).toBeVisible();
    await expect(page.getByText('Low-data mode: text first, fewer pictures.')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(mapCode, 'the map is not downloaded on its own in low-data mode').toEqual([]);
    await shot(page, '15-low-data-home', project);
    const text = await walkerText(page);
    expect(bannedHits(text, ['walker'], banned), text).toEqual([]);
    await page.evaluate(() => localStorage.removeItem('landas.lowdata.v1'));
  });
});
