import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';
import { changeStop, openPlan, startButton, startWalking } from './walking';

const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));
/** Plain words, one primary action, nothing wider than the screen, no accessibility problem. */
async function check(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const copy = (await page.locator('main').innerText()).replace(/© OpenStreetMap/g, '').replace(/\b\d+\.\d+ km\b/g, '');
  expect(bannedHits(copy, ['walker'], banned)).toEqual([]);
  expect(await page.locator(':is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
}
const ways = (page: Page) => page.getByRole('radiogroup', { name: 'Ways to walk there' }).getByRole('radio');
const mapReady = (page: Page) => expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30000 });

test.use({ geolocation: { longitude: 120.98196, latitude: 14.58937 }, permissions: ['geolocation'] });

test('@plan pick the second way, start, and guidance shows the map and the instruction', async ({ page }) => {
  test.setTimeout(90000);
  await openPlan(page);
  await expect(startButton(page)).toBeInViewport({ timeout: 20000 });
  expect(await ways(page).count()).toBeGreaterThan(1);
  await ways(page).nth(1).click();
  await expect(ways(page).nth(1)).toHaveAttribute('aria-checked', 'true');
  // The arrow keys move the choice, as in any set of radio buttons.
  await page.keyboard.press('ArrowUp');
  await expect(ways(page).first()).toBeFocused();
  await expect(ways(page).first()).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await mapReady(page);
  await check(page);
  await startWalking(page);
  const sign = page.locator('.guide-sign');
  await expect(sign).toBeInViewport();
  await expect(sign.getByRole('heading', { level: 1 })).toHaveText(/\S/);
  await mapReady(page);
  // The map keeps most of the screen, and nothing asks for another tap before the first direction.
  const box = (await page.locator('[data-testid=map]').boundingBox())!;
  const view = page.viewportSize()!;
  expect((box.width * box.height) / (view.width * view.height)).toBeGreaterThan(0.6);
  await check(page);
});

test('@plan opened without a place goes to the search', async ({ page }) => {
  await page.goto('/plan');
  await expect(page).toHaveURL(/\/\?find=1/);
});

test('@plan with twice-as-large text Start stays in view and the whole walk is on the map', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('landas.display.v1', JSON.stringify({ theme: 'light', doubleText: true })));
  await openPlan(page);
  await expect(startButton(page)).toBeInViewport({ timeout: 20000 });
  await expect(page.locator('.walk-choices .time').first()).toBeInViewport({ ratio: 1 });
  await mapReady(page);
  await check(page);
  await startWalking(page);
  await expect(page.locator('.guide-sign')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'End', exact: true })).toBeInViewport();
  await check(page);
});

test('@plan save a place, leave later, and stay off a street', async ({ page }) => {
  test.setTimeout(90000);
  await openPlan(page);
  await page.locator('.walk-stop[data-side=to]').click();
  await page.getByRole('button', { name: 'Save on this device' }).click();
  await expect(page.getByRole('button', { name: 'Save on this device' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(startButton(page)).toBeVisible({ timeout: 20000 });

  // A walk for later can be looked at, but not started now.
  await page.getByRole('button', { name: 'Leave now' }).click();
  await page.getByLabel('Departure in the Philippines').fill('2032-04-10T10:30');
  await expect(startButton(page)).toHaveCount(0);
  await expect(ways(page).first()).toBeVisible({ timeout: 20000 });
  await page.locator('.r2-btn-primary').getByText('Leave now').click();
  await expect(startButton(page)).toBeVisible({ timeout: 20000 });

  await page.getByRole('button', { name: 'Why this route?' }).click();
  await expect(page.getByRole('heading', { name: 'Why this route?' })).toBeFocused();
  await check(page);
  await page.getByText('Check a street').click();
  await page.locator('.walk-parts button').nth(2).click();
  await page.getByText('Avoid this part').click();
  // The plan is found again without that part; Back returns to it when a way was found at once.
  const back = page.locator('.walk-sub-head').getByRole('button', { name: 'Back', exact: true });
  await expect(page.getByText('Avoiding parts', { exact: false }).or(back)).toBeVisible({ timeout: 15000 });
  if (await back.isVisible()) await back.click();
  await expect(page.getByText('Avoiding parts', { exact: false })).toBeVisible();
  await page.getByText('Clear places to avoid').click();
  await expect(page.getByText('Avoiding parts', { exact: false })).toHaveCount(0);
});

test('@plan choose a spot on the map and swap the ends', async ({ page }) => {
  await openPlan(page);
  await mapReady(page);
  await page.locator('.walk-stop[data-side=to]').click();
  await page.getByRole('button', { name: 'Choose on the map' }).click();
  const use = page.getByRole('button', { name: 'Use this spot' });
  await expect(use).toBeEnabled({ timeout: 15000 });
  await page.locator('[data-testid=map] canvas').click({ position: { x: 90, y: 95 } });
  await check(page);
  await use.click();
  await expect(page.locator('.walk-stop[data-side=to]')).toContainText('Map pin');
  await expect(startButton(page)).toBeVisible({ timeout: 20000 });
  await page.getByRole('button', { name: 'Swap places' }).click();
  await expect(page.locator('.walk-stop[data-side=from]')).toContainText('Map pin');
  await expect(startButton(page)).toBeVisible({ timeout: 20000 });
});

test('@plan station entrance with keyboard street details when the map cannot draw', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (kind: string, ...args: unknown[]) {
        if (kind.startsWith('webgl') && location.pathname === '/plan') return null;
        return Reflect.apply(original, this, [kind, ...args]);
      },
    });
  });
  await page.goto('/station/lrt2-recto?profile=wheelchair');
  await page.locator('.find-foot').first().click();
  await expect(page.getByText(/step-free entrance for Recto/)).toBeVisible({ timeout: 20000 });
  // The walk's shape stands in for the map.
  await expect(page.locator('.plc-sketch')).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: 'Why this route?' }).click();
  await page.getByText('Check a street').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Avoid this part')).toBeVisible();
  await check(page);
});

test('@plan Cebu wheelchair walk shows stairs and the nearest reachable point', async ({ page, context }) => {
  await context.setGeolocation({ longitude: 123.8969339, latitude: 10.29882895 });
  await openPlan(page, { name: 'End', lon: 123.8970043, lat: 10.29863955 }, 'profile=wheelchair');
  await expect(page.getByRole('button', { name: /Plan to this point|Plan a walk to/ })).toBeVisible({ timeout: 15000 });
  await expect(page.locator('main [role=alert]')).toContainText('The closest you can get');
  await mapReady(page);
  await check(page);
  await page.locator('.r2-row').filter({ hasText: 'Steps on a path' }).first().click();
  await expect(page.locator('.walk-street')).toContainText('This way is blocked for you.');
});

/** A fixed theme, so the evidence does not depend on the time of day (Automatic follows night mode). */
async function theme(page: Page, scheme: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.addInitScript((t) => localStorage.setItem('landas.display.v1', JSON.stringify({ theme: t })), scheme);
}

for (const scheme of ['light', 'dark'] as const) {
  for (const profile of ['standard', 'wheelchair'] as const) {
    test(`@plan Ali Mall, ${profile}, ${scheme}: names the missing connection, then the nearest street and how far`, async ({ page }) => {
      test.setTimeout(60000);
      await theme(page, scheme);
      await openPlan(page, undefined, 'profile=' + profile);
      await changeStop(page, 'from', 'Araneta Coliseum Plaza', 'Cubao');
      await changeStop(page, 'to', 'Ali Mall', 'Mangga');
      const alert = page.locator('main [role=alert]');
      await expect(alert).toContainText('Ali Mall', { timeout: 20000 });
      // The map gap leads. The walker's limits are not blamed for it, even for Standard.
      await expect(alert).toHaveText(/We couldn't find a way there yet\s*Our map has no connected walking path between these places yet\./);
      await expect(alert).not.toContainText('fits your limits');
      await expect(alert).toContainText(/The closest you can get is Times Square Avenue\. That is \d+\sm from Ali Mall\./);
      await expect(page.getByRole('button', { name: 'Plan a walk to Times Square Avenue' })).toBeVisible();
      await mapReady(page);
      await check(page);
    });
  }

  test(`@plan Baywalk, blind and low vision, ${scheme}: like-looking choices say how they differ and agree with Why`, async ({ page }) => {
    test.setTimeout(60000);
    await theme(page, scheme);
    await openPlan(page, undefined, 'profile=blind_low_vision');
    await changeStop(page, 'from', 'Malate Church', 'Malate');
    await changeStop(page, 'to', 'Manila Baywalk', 'Malate');
    const cards = ways(page);
    await expect(startButton(page)).toBeVisible({ timeout: 20000 });
    const faces = await cards.evaluateAll((els) => els.map((el) => el.textContent ?? ''));
    expect(new Set(faces).size).toBe(faces.length);
    const minutes = await cards.locator('.time').evaluateAll((els) => els.map((el) => el.firstChild?.textContent ?? ''));
    // The crossing with no traffic light is on the card, in the same words as "Why this route?".
    const caution = cards.first().locator('.caution', { hasText: 'no traffic light recorded' });
    await expect(caution).toBeVisible();
    const text = (await caution.innerText()).trim();
    await page.getByRole('button', { name: 'Why this route?' }).click();
    const why = page.getByRole('region', { name: 'Watch for' });
    await expect(why).toContainText(text);
    // Cards that show the same minutes never say one takes longer.
    if (new Set(minutes).size === 1) await expect(why).not.toContainText('longer than the fastest way');
    await mapReady(page);
    await check(page);
  });
}
