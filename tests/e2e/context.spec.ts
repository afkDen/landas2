import { expect, test } from '@playwright/test';

const cities = [
  { city: 'Manila', center: '14.61023/120.96498', start: [120.96463, 14.61036], end: [120.96499, 14.60991] },
  { city: 'Cebu', center: '10.2933/123.9019', start: [123.90116, 10.29331], end: [123.90236, 10.2929] },
];
const themes = { light: 'theme=light', dark: 'theme=dark', contrast: 'theme=light&contrast=high' };

for (const { city, center, start, end } of cities) {
  for (const [theme, query] of Object.entries(themes)) {
    test(`@context ${city} ${theme} street detail and walk preview`, async ({ page }, info) => {
      test.setTimeout(90000);
      const capture = async (view: string) => {
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await page.screenshot({
          path: `docs/evidence/context/${city}-${info.project.name}-${theme}-${view}.jpg`,
          quality: 93, scale: 'css',
        });
      };
      await page.route('**/api/**', route => route.abort());
      await page.addInitScript((places) => {
        localStorage.setItem('landas:plan:saved', JSON.stringify(places));
        // A returning walker: the home page opens the live map instead of the still preview.
        localStorage.setItem('landas.map.seen.v1', '1');
      }, [start, end].map(([lon, lat], index) => ({
        id: String(index), name: index ? 'End' : 'Start', lon, lat, kind: 'pin', area: city,
      })));

      if (city === 'Manila' && theme === 'light') {
        await page.goto('/?theme=light&profile=wheelchair');
        await expect(page.getByTestId('map-status')).toContainText('Zoom in for details', { timeout: 30000 });
        await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30000 });
        await capture('country');
      }
      for (const [view, zoom] of [['overview', 13], ['street', 18.75]]) {
        // Mount a new map even when only the fragment changes from the static preview.
        await page.goto('about:blank');
        await page.goto(`/?${query}&profile=wheelchair#${zoom}/${center}`);
        await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30000 });
        // The needs in use show beside the map; the area's checked level is one tap away in the status chip.
        const needs = page.locator('.r2-needs .text > b');
        await expect(needs).toHaveText('Wheelchair and stroller');
        expect(await needs.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
        await expect(page.getByTestId('map-status')).toHaveAccessibleName(new RegExp('^Map status, .*' + city));
        if (view === 'street') {
          const [actualZoom, lat, lon] = new URL(page.url()).hash.slice(1).split('/').map(Number);
          expect(actualZoom).toBe(zoom);
          expect([lat, lon]).toEqual(center.split('/').map(Number));
          await page.getByRole('button', { name: 'Map layers' }).click();
          await expect(page.getByRole('checkbox', { name: 'Streets that fit you' })).toBeChecked();
          await page.keyboard.press('Escape');
          await expect(page.getByRole('region', { name: 'Map layers' })).toBeHidden();
        }
        await capture(String(view));
      }

      await page.getByRole('link', { name: /^Plan a walk/ }).click();
      await expect(page).toHaveURL(/\/plan/);
      await page.goto('/plan?profile=standard&' + query);
      for (const [name, place] of [['From', 'Start'], ['To', 'End']] as const) {
        const group = page.getByRole('group', { name, exact: true });
        await group.getByText('Saved places').click();
        await group.getByText(place + ' ' + city).click();
      }
      const preview = page.locator('.trip-map[data-ready]');
      await expect(preview).toBeVisible({ timeout: 20000 });
      await preview.scrollIntoViewIfNeeded();
      await expect(preview.locator('canvas')).toBeInViewport();
      await capture('walk');
    });
  }
}
