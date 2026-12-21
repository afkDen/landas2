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
  // Numbers on walker screens are sizes only ("Pateros: about 4.2 MB", "1.2 of 4.2 MB") and the report steps
  // ("Step 3 of 3"), never percentages, ids or dates.
  for (const line of text.split('\n')) if (/\d/.test(line)) expect(line, 'only sizes and steps carry numbers').toMatch(/\bMB\b|\bGB\b|^\d+ reports? |^Step \d of \d$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  expect(await page.locator(':is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
  // A step that is still fading in reads as low contrast: measure it once its entrance is over.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity));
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
    await expect(page.getByRole('combobox', { name: 'Search for a place' })).toBeVisible();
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
    await page.goto('/?find=1');
    await page.getByRole('combobox', { name: 'Search for a place' }).fill('Pateros');
    await expect(page.getByRole('option').first()).toBeVisible({ timeout: 30_000 });
    await shot(page, '09-search-no-signal', project);

    await clearDevice(context, page);
  });

  test('@offline @queue a saved pin stays private until Send and retries a lost receipt', async ({ page, context }, info) => {
    const project = info.project.name;
    const snap = async (name: string) => {
      await page.evaluate(() => document.fonts.ready.then(() => true));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: 'docs/evidence/queue/' + name + '-' + project + '.png', fullPage: true });
    };
    const received: unknown[] = [];
    const publisher = 'a'.repeat(64);
    let signedIn = false;
    let checks = 0;
    // Exercise the real IndexedDB and reconnect path against a controlled receipt endpoint.
    await context.route('**/api/**', (route) => route.abort());
    await context.route('**/api/reports/publisher', (route) => {
      checks++;
      expect(route.request().postData()).toBeNull();
      return signedIn ? route.fulfill({ json: { publisher } }) : route.fulfill({ status: 401, json: {} });
    });
    await context.route('**/api/reports', async (route) => {
      expect(route.request().headers()['x-report-publisher']).toBe(publisher);
      const body = route.request().postDataJSON();
      received.push(body);
      if (received.length === 1) return route.abort();
      await route.fulfill({ status: 200, json: { stored: true, client_id: body.client_id } });
    });
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(PATEROS);
    await openControlled(page, '/report/new');
    await context.setOffline(true);

    await expect(page.getByRole('heading', { level: 1, name: 'Report a problem' })).toBeVisible();
    await page.getByRole('radio', { name: 'Construction' }).check();
    await page.getByRole('radio', { name: 'Blocked sidewalk' }).check();
    await plainAndAccessible(page);
    await snap('choose');
    await page.getByRole('button', { name: 'Report this spot' }).click();
    const send = page.getByRole('button', { name: 'Send report' });
    await expect(page.getByRole('heading', { name: 'Ready to send' })).toBeVisible();
    await plainAndAccessible(page);
    await snap('draft-offline');
    await page.getByRole('link', { name: 'My reports' }).click();
    await page.getByRole('link', { name: 'Report a problem' }).click();
    await page.getByRole('radio', { name: 'Construction' }).check();
    await page.getByRole('button', { name: 'Report this spot' }).click();
    await expect(send).toBeVisible();
    await page.getByRole('link', { name: 'My reports' }).click();
    await expect(page.getByText(/Draft .* Only on this device/)).toHaveCount(2);
    await snap('saved-pins');
    await page.locator('.saved-pin').getByRole('link', { name: 'Blocked sidewalk' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Finish your report' })).toBeVisible();
    // Nothing goes out when the signal returns: only Send sends.
    await context.setOffline(false);
    await expect(send).toBeEnabled();
    expect(checks).toBe(0);
    await send.click();
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await plainAndAccessible(page);
    await snap('signin');
    expect(received).toHaveLength(0);
    signedIn = true;
    await page.reload();
    await expect(send).toBeEnabled();
    expect(checks).toBe(1);
    await send.click();
    // The receipt was lost: the page says so and keeps the pin, with the same button to try again.
    await expect(page.getByText(/We couldn.t send your report. It is still saved/)).toBeVisible();
    await expect(send).toBeEnabled();
    expect(received).toHaveLength(1);
    await plainAndAccessible(page);
    await snap('unconfirmed');
    await context.setOffline(true);
    await context.setOffline(false);
    await expect.poll(() => received.length).toBe(2);
    // It went out by itself when the signal came back: no stale error and nothing left to send.
    await expect(page.getByRole('heading', { level: 1, name: 'Report sent' })).toBeVisible();
    await expect(send).toHaveCount(0);
    await expect(page.getByText(/We couldn.t send your report/)).toHaveCount(0);
    await expect(page.getByText('Your report was sent.')).toBeVisible();
    await expect(page.getByText(/Try again with the account/)).toHaveCount(0);
    await snap('receipt');
    await page.getByRole('link', { name: 'My reports' }).click();
    await expect(page.getByText(/Draft .* Only on this device/)).toHaveCount(1);
    await expect(page.locator('.saved-pin').getByRole('link', { name: 'Construction' })).toBeVisible();
    await plainAndAccessible(page);
    const discard = page.getByRole('button', { name: 'Discard report' });
    await discard.click();
    await page.getByRole('button', { name: 'Keep report' }).click();
    await discard.click();
    await expect(page.getByText(/Discard this report/)).toBeVisible();
    await discard.click();
    await expect(page.getByText('Report removed from this device.')).toBeVisible();
    await page.reload();
    await expect(page.getByText('No saved reports on this device.')).toBeVisible();
    expect(received).toHaveLength(2);
    expect(received[1]).toEqual(received[0]);
    expect(received[0]).toMatchObject({ kind: 'quick_pin', hazard: 'blocked_sidewalk', lon: PATEROS.longitude, lat: PATEROS.latitude });
    await clearDevice(context, page);
  });

  test('@offline @queue a pin opened at a spot stays on the phone, and sending without signal waits for it', async ({ page, context }) => {
    const spot = { lat: 14.5826, lng: 120.9848 };
    const received: Array<{ lat: number; lon: number }> = [];
    const publisher = 'b'.repeat(64);
    const leaks: string[] = [];
    await context.route('**/api/**', (route) => route.abort());
    await context.route('**/api/reports/publisher', (route) => route.fulfill({ json: { publisher } }));
    await context.route('**/api/reports', async (route) => {
      const body = route.request().postDataJSON();
      received.push(body);
      await route.fulfill({ status: 200, json: { stored: true, client_id: body.client_id } });
    });
    await openControlled(page, '/help');
    page.on('request', (r) => {
      if (/14\.58\d|120\.98\d/.test(r.url() + (r.postData() ?? '')) && !r.url().endsWith('/api/reports')) leaks.push(r.url());
    });
    // Opened as a whole new page, the worst case: the place sits after the "#", so it is in no request.
    await page.goto(`/report/new#lat=${spot.lat}&lng=${spot.lng}&kind=flooding&what=Taft%20Avenue`);
    await expect(page.getByRole('heading', { level: 1, name: 'Report a problem' })).toBeVisible();
    await expect(page.getByText('About: Taft Avenue')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Flooding' })).toBeChecked();
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Report this spot' }).click();
    await expect(page.getByRole('heading', { name: 'Ready to send' })).toBeVisible();
    expect(received).toEqual([]);

    await context.setOffline(true);
    await page.getByRole('button', { name: 'Send report' }).click();
    await expect(page.getByText("We'll send it when you're online")).toBeVisible();
    await plainAndAccessible(page);
    expect(received).toEqual([]);

    await context.setOffline(false);
    await expect.poll(() => received.length, { timeout: 20_000 }).toBe(1);
    await expect(page.getByRole('heading', { level: 1, name: 'Report sent' })).toBeVisible();
    expect(Math.abs(received[0]!.lat - spot.lat) + Math.abs(received[0]!.lon - spot.lng)).toBeLessThan(0.00002);
    expect(leaks).toEqual([]);
    await clearDevice(context, page);
  });

  test('@offline @queue expired pins can be discarded without sending', async ({ page, context }, info) => {
    const requests: string[] = [];
    await context.route('**/api/**', (route) => {
      if (route.request().url().includes('/api/reports')) requests.push(route.request().method());
      return route.abort();
    });
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation(PATEROS);
    await openControlled(page, '/report/new');
    await page.getByRole('radio', { name: 'Flooding' }).check();
    await page.getByRole('button', { name: 'Report this spot' }).click();
    await expect(page.getByRole('button', { name: 'Send report' })).toBeEnabled();
    await page.clock.setFixedTime(new Date(Date.now() + 4 * 3600000));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.getByText(/Too old to send/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send report' })).toHaveCount(0);
    await plainAndAccessible(page);
    await page.screenshot({ path: 'docs/evidence/queue/expired-' + info.project.name + '.png', fullPage: true });
    await page.getByRole('button', { name: 'Discard report' }).click();
    await page.getByRole('button', { name: 'Discard report' }).click();
    await expect(page.getByText('Report removed from this device.')).toBeVisible();
    expect(requests).toEqual([]);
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
