import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));
async function proof(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  // Required map attribution and measurements have their own scopes.
  const copy = (await page.locator('main').innerText())
    .replace(await page.locator('.trip-credit').innerText(), '')
    .replace(/\b\d+\.\d+ km\b/g, '');
  expect(bannedHits(copy, ['walker'], banned)).toEqual([]);
  expect(await page.locator('.btn-primary:visible').count()).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'docs/evidence/plan/' + name + '-' + info.project.name + '.png', fullPage: true });
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
}

test.use({ geolocation: { longitude: 120.98196, latitude: 14.58937 }, permissions: ['geolocation'] });
test('@plan find a destination, save, choose a later walk, check a street and replan', async ({ page }, info) => {
  test.setTimeout(90000);
  await page.goto('/plan?profile=standard');
  const to = page.getByRole('group', { name: 'To', exact: true });
  await to.getByRole('combobox').fill('Quiapo Church');
  await to.getByRole('option').first().click();
  await to.getByText('Save on this device').click();
  await page.reload();
  await to.getByText('Saved places').click();
  await to.getByRole('button', { name: /Quiapo Church/ }).click();
  await page.getByLabel('Leave later').check();
  await page.getByLabel('Departure in the Philippines').fill('2032-04-10T10:30');
  await page.getByText('Use my location').click();
  const view = page.getByRole('link', { name: 'View walk' });
  await expect(page.locator('.trip-map')).toBeAttached({ timeout: 20000 });
  await expect(view).toHaveCount(0);
  const cards = page.locator('.trip-option[aria-pressed]');
  expect(await cards.count()).toBeLessThanOrEqual(3);
  await cards.last().click();
  await expect(cards.last()).toHaveAttribute('aria-pressed', 'true');
  await page.getByText('Why this route?').click();
  await expect(page.locator('.trip-map')).toHaveAttribute('data-ready', '', { timeout: 15000 });
  await expect(page.getByText(/Tap a path/)).toBeVisible();
  await page.locator('.trip-inset').scrollIntoViewIfNeeded();
  await expect(page.locator('.trip-map canvas')).toBeInViewport();
  await proof(page, info, 'routes');
  await page.getByText('Check a street').click();
  await page.locator('.trip-parts button').nth(2).click();
  await page.getByText('Avoid this part').click();
  await expect(page.getByText('Avoiding parts', { exact: false })).toBeVisible();
  await expect(page.locator('main .trip-option[aria-pressed=true],main [role=alert]').first()).toBeVisible({
    timeout: 15000,
  });
  await page.getByText('Clear places to avoid').click();
  await page.getByLabel('Leave later').uncheck();
  await view.click();
  await expect(page).toHaveURL(/\/go$/);
});

test('@plan choose a map pin and swap endpoints', async ({ page }, info) => {
  await page.goto('/plan?profile=standard');
  await page.getByText('Use my location').first().click();
  await expect(page.getByText('My location', { exact: true })).toBeVisible();
  await page.getByText('Choose on the map').click();
  const use = page.getByText('Use this spot');
  await expect(use).toBeEnabled({ timeout: 15000 });
  await page.locator('.trip-pin canvas').click({ position: { x: 50, y: 95 } });
  await expect(page.locator('.trip-pin [data-ready]')).toBeVisible();
  await proof(page, info, 'picker');
  await use.click();
  await page.getByText('Swap places').click();
  await expect(page.getByRole('group', { name: 'From', exact: true })).toContainText('Map pin');
  await expect(page.getByRole('link', { name: 'View walk' })).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.trip-map')).toHaveAttribute('data-ready', '', { timeout: 15000 });
  await proof(page, info, 'pin');
});

test('@plan station entrance with keyboard street details when the map cannot draw', async ({ page }, info) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (kind: string, ...args: unknown[]) {
        if (kind.startsWith('webgl')) return null;
        return Reflect.apply(original, this, [kind, ...args]);
      },
    });
  });
  await page.goto('/station/lrt2-recto');
  await page.getByText('Plan a walk here').click();
  await page.getByText('Use my location').click();
  await expect(page.getByText(/step-free entrance for Recto/)).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Tap a path/)).not.toBeVisible();
  const streets = page.getByText('Check a street');
  await streets.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Avoid this part')).toBeVisible();
  await proof(page, info, 'fallback');
});

test('@plan Cebu wheelchair walk shows stairs and the nearest reachable point', async ({ page }, info) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'landas:plan:saved',
      JSON.stringify([
        { id: 'start', name: 'Start', lon: 123.8969339, lat: 10.29882895, kind: 'pin', area: 'Cebu' },
        { id: 'end', name: 'End', lon: 123.8970043, lat: 10.29863955, kind: 'pin', area: 'Cebu' },
      ]),
    );
  });
  await page.goto('/plan?profile=wheelchair');
  for (const [name, place] of [
    ['From', 'Start'],
    ['To', 'End'],
  ] as const) {
    const group = page.getByRole('group', { name, exact: true });
    await group.getByText('Saved places').click();
    await group.getByText(place + ' Cebu').click();
  }
  await expect(page.getByText('Closest point you can reach')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('.trip-pin [data-ready]')).toBeVisible({ timeout: 15000 });
  await proof(page, info, 'blocked');
  await page
    .getByRole('button', { name: /Why not this way/ })
    .first()
    .click();
  await expect(page.getByText('This way is blocked for you.')).toBeVisible();
});
