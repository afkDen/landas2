import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/** Finding a way in: from the map home to a station, from a station to the plan, and the street in words. */
const TAFT = '#17.6/14.58255/120.98475';

async function openHome(page: Page, hash = '') {
  await page.goto(`/?theme=light${hash}`);
  await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
}
const axeClean = async (page: Page) => {
  const axe = await new AxeBuilder({ page }).exclude('.maplibregl-canvas').analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
};

test('@find a first visit shows stations near by with their walk, and opens one', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ longitude: 120.98475, latitude: 14.58255 });
  await openHome(page);
  const near = page.getByRole('region', { name: 'Near you' });
  const row = near.getByRole('link', { name: /United Nations/ });
  await expect(row).toContainText(/\d+\smin/, { timeout: 30_000 });
  await axeClean(page);
  await row.click();
  await expect(page).toHaveURL(/\/station\/lrt1-united-nations/);
  await expect(page.getByRole('heading', { level: 1, name: 'United Nations' })).toBeFocused();
  // The map stays: going back is instant and the list is still there.
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(near).toBeVisible();
});

test('@find a station leads to the plan with the station already filled in', async ({ page }) => {
  await page.goto('/station/lrt2-recto?theme=light');
  await expect(page.getByRole('heading', { level: 1, name: 'Recto' })).toBeVisible({ timeout: 20_000 });
  await page.locator('.find-foot').click();
  await expect(page).toHaveURL(/\/plan/);
  await expect(page.locator('main')).toContainText('Recto');
});

test('@find the nearest crossing can be inspected with the keyboard alone', async ({ page }) => {
  await openHome(page, TAFT);
  await page.getByRole('button', { name: /^Look at this street/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Look at this street' })).toBeFocused();
  const crossing = page.getByRole('region', { name: 'On the street' }).getByRole('button', { name: /crossing/i }).first();
  await expect(crossing).toBeVisible({ timeout: 20_000 });
  for (let i = 0; i < 12 && !(await crossing.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(crossing).toBeFocused();
  await page.keyboard.press('Enter');
  const card = page.getByTestId('street-card');
  await expect(card.getByRole('heading', { level: 1, name: /crossing/i })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Report a problem' })).toHaveAttribute('href', /^\/report\/new#lat=14\.58\d+&lng=120\.98\d+/);
  await axeClean(page);
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Where to?' })).toBeFocused();
});

test('@find a tap on a street says what is known about it', async ({ page }) => {
  await openHome(page, '#18/10.29615/123.8985');
  const box = (await page.getByTestId('map').locator('canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByTestId('street-card').getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByTestId('street-card').getByRole('listitem').first()).toBeVisible();
});

test('@find a phone that cannot draw the map still finds places', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return /webgl/.test(type) ? null : (real as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof real;
  });
  await page.goto('/?theme=light');
  await expect(page.getByText("This phone can't draw the map.", { exact: false })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Show where I am' })).toHaveCount(0);
  await axeClean(page);
  await page.getByRole('combobox', { name: 'Search for a place' }).fill('Recto');
  await page.getByRole('option').first().click({ timeout: 20_000 });
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Recto');
  await expect(page.locator('.find-foot')).toBeVisible();
});

test('@find old search links open the search on the map', async ({ page }) => {
  await page.goto('/search');
  await expect(page).toHaveURL(/\/\?find=1/);
  await expect(page.getByRole('heading', { level: 1, name: 'Find a place' })).toBeAttached();
  await expect(page.getByRole('combobox', { name: 'Search for a place' })).toBeFocused();
});

test('@find Back from a place returns to the search and its results', async ({ page }) => {
  await page.goto('/?find=1');
  const field = page.getByRole('combobox', { name: 'Search for a place' });
  await field.fill('Quiapo Church');
  await page.getByRole('option').first().click({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/place\//);
  await page.goBack();
  await expect(field).toHaveValue('Quiapo Church');
  await expect(page.getByRole('option').first()).toBeVisible({ timeout: 20_000 });
});
