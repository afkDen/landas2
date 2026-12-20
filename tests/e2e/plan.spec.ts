import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));
async function proof(page: Page, info: TestInfo, name: string, folder = 'plan') {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  // Required map attribution and measurements have their own scopes.
  const copy = (await page.locator('main').innerText())
    .replace(await page.locator('.trip-credit').innerText(), '')
    .replace(/\b\d+\.\d+ km\b/g, '');
  expect(bannedHits(copy, ['walker'], banned)).toEqual([]);
  expect(await page.locator(':is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: `docs/evidence/${folder}/${name}-${info.project.name}.png`, fullPage: true });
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

/** A fixed theme, so the evidence does not depend on the time of day (Automatic follows night mode). */
async function theme(page: Page, scheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.addInitScript((t) => localStorage.setItem('landas.display.v1', JSON.stringify({ theme: t })), scheme);
}

/** Search a field and pick the option whose text includes `area` (the sub-line that tells same-named places apart). */
async function choose(page: Page, side: 'From' | 'To', place: string, area: string) {
  const group = page.getByRole('group', { name: side, exact: true });
  await group.getByRole('combobox').fill(place);
  await group.getByRole('option').filter({ hasText: place }).filter({ hasText: area }).first().click();
}

for (const scheme of ['light', 'dark'] as const) {
  for (const profile of ['standard', 'wheelchair'] as const) {
    test(`@plan Ali Mall, ${profile}, ${scheme}: names the missing connection, then the nearest street and how far`, async ({ page }, info) => {
      test.setTimeout(60000);
      await theme(page, scheme);
      await page.goto('/plan?profile=' + profile);
      await choose(page, 'From', 'Araneta Coliseum Plaza', 'Cubao');
      await choose(page, 'To', 'Ali Mall', 'Mangga');
      const alert = page.locator('main [role=alert]');
      await expect(alert).toBeVisible({ timeout: 20000 });
      // The map gap leads. The walker's limits are not blamed for it, even for Standard.
      await expect(alert).toHaveText(/^Our map has no connected walking path between these places yet\./);
      await expect(alert).not.toContainText('fits your limits');
      await expect(alert).toContainText(/The closest you can get is Times Square Avenue\. That is \d+\sm from Ali Mall\./);
      await expect(page.getByRole('button', { name: 'Plan a walk to Times Square Avenue' })).toBeVisible();
      await expect(page.locator('.trip-pin [data-ready]')).toBeVisible({ timeout: 15000 });
      await proof(page, info, `ali-mall-${profile}-${scheme}`, 'planner');
    });
  }

  test(`@plan Baywalk, blind and low vision, ${scheme}: like-looking choices say how they differ and agree with Why`, async ({ page }, info) => {
    test.setTimeout(60000);
    await theme(page, scheme);
    await page.goto('/plan?profile=blind_low_vision');
    await choose(page, 'From', 'Malate Church', 'Malate');
    await choose(page, 'To', 'Manila Baywalk', 'Malate');
    const cards = page.locator('.trip-option[aria-pressed]');
    await expect(cards.first()).toBeVisible({ timeout: 20000 });
    const faces = await cards.evaluateAll((els) => els.map((el) => el.querySelector('.trip-card')?.textContent ?? ''));
    expect(new Set(faces).size).toBe(faces.length);
    const minutes = await cards.locator('.trip-measures strong').allInnerTexts();
    // The crossing with no traffic light is on the card, in the same words as "Why this route?".
    const caution = cards.first().locator('.trip-caution', { hasText: 'no traffic light recorded' });
    await expect(caution).toBeVisible();
    const why = page.locator('.trip-why[data-disclosure=why]');
    await why.getByText('Why this route?').click();
    await expect(why).toContainText((await caution.innerText()).trim());
    // Cards that show the same minutes never say one takes longer.
    if (new Set(minutes).size === 1) await expect(why).not.toContainText('longer than the fastest way');
    await expect(page.locator('.trip-map')).toHaveAttribute('data-ready', '', { timeout: 15000 });
    await proof(page, info, `baywalk-blind-${scheme}`, 'planner');
  });
}
