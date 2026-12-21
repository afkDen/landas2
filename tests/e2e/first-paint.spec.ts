import { expect, test } from '@playwright/test';

// A first visit shows the map's picture and every row at once; the live map takes its place on its own.
test.describe('first visit', () => {
  test('the picture stands in for the map, and the rows do not wait for it', async ({ page }) => {
    // Places are compared below, so nothing glides.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/assets/maplibre-gl-*.js', async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/?theme=light&night=off');
    const picture = page.getByTestId('map-still');
    await expect(picture.locator('img')).toHaveJSProperty('complete', true);
    expect(await picture.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(picture.getByRole('link', { name: /OpenStreetMap/ })).toBeVisible();
    const row = page.locator('.find-near .r2-row').first();
    await expect(row).toContainText('United Nations');
    const before = await row.boundingBox();
    release();
    await expect(page.getByTestId('map')).toHaveAttribute('data-idle', 'true', { timeout: 30_000 });
    await expect(picture).toHaveCount(0);
    await expect.poll(async () => (await row.boundingBox())?.y).toBeCloseTo(before!.y, 0);
  });

  test('the search opens before the map has arrived', async ({ page }) => {
    await page.route('**/assets/maplibre-gl-*.js', () => undefined);
    await page.goto('/');
    await page.getByRole('combobox').first().click();
    await expect(page).toHaveURL(/find=1/);
    await page.keyboard.type('Quiapo');
    await expect(page.getByRole('option').first()).toBeVisible();
  });

  test('a remembered place never opens on a picture of another one', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('landas.map.view.v1', JSON.stringify({ lon: 121.05, lat: 14.55, zoom: 16 })));
    const asked: string[] = [];
    page.on('request', (r) => asked.push(new URL(r.url()).pathname));
    await page.goto('/');
    await expect(page.getByTestId('map')).toHaveAttribute('data-idle', 'true', { timeout: 30_000 });
    expect(asked.filter((p) => p.startsWith('/map/start/'))).toEqual([]);
  });

  test('one language arrives at first, and the switch in settings is at once', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('PARAGLIDE_LOCALE', 'fil'));
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
    await expect(page.getByRole('navigation')).toContainText('Mapa');
    await page.goto('/settings');
    await expect(page.getByRole('heading', { level: 1 })).not.toBeEmpty();
    await page.waitForLoadState('networkidle');
    await page.context().setOffline(true);
    await page.getByRole('radio', { name: 'English' }).check({ force: true });
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  });
});
