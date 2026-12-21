import { expect, test } from '@playwright/test';
import { openPlan, startButton } from './walking';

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
      }, [start, end].map(([lon, lat], index) => ({
        id: String(index), name: index ? 'End' : 'Start', lon, lat, kind: 'pin', area: city,
      })));

      if (city === 'Manila' && theme === 'light') {
        await page.goto('/?theme=light&profile=wheelchair#6/12.5/122');
        await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30000 });
        await capture('country');
      }
      for (const [view, zoom] of [['overview', 13], ['street', 18.75]]) {
        // Mount a new map even when only the fragment changes from the static preview.
        await page.goto('about:blank');
        await page.goto(`/?${query}&profile=wheelchair#${zoom}/${center}`);
        await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30000 });
        // The needs in use show beside the map; so does how well the area is checked.
        const needs = page.locator('.r2-needs .text > b');
        await expect(needs).toHaveText('Wheelchair and stroller');
        expect(await needs.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
        await expect(page.getByRole('region', { name: 'This area' })).toContainText(city);
        if (view === 'street') {
          const [actualZoom, lat, lon] = new URL(page.url()).hash.slice(1).split('/').map(Number);
          expect(actualZoom).toBe(zoom);
          expect([lat, lon]).toEqual(center.split('/').map(Number));
          await page.getByRole('button', { name: 'Map options', exact: true }).click();
          await expect(page.getByRole('checkbox', { name: 'Streets that fit you' })).toBeChecked();
          await page.keyboard.press('Escape');
          await expect(page.getByRole('region', { name: 'Map options' })).toBeHidden();
        }
        await capture(String(view));
      }

      await openPlan(page, { name: 'End', lon: end[0]!, lat: end[1]! }, 'profile=standard&' + query);
      await page.locator('.walk-stop[data-side=from]').click();
      await page.getByRole('region', { name: 'Your places' }).getByRole('button', { name: /^Start/ }).click();
      await expect(startButton(page)).toBeVisible({ timeout: 20000 });
      await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 20000 });
      await capture('walk');
    });
  }
}
