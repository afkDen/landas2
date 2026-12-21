import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

const rules = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));

async function capture(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: `docs/evidence/trust/${name}-${info.project.name}.png`,
    fullPage: true,
    animations: 'disabled',
  });
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
}

test.describe('@trust', () => {
  test('check streets in two cities and distinguish missing details from zero', async ({ page }, info) => {
    await page.goto('/about/coverage');
    const search = page.getByRole('searchbox', { name: 'City or town' });
    await expect(search).toBeVisible();
    const { cities, extract_date } = JSON.parse(readFileSync('data/build/coverage.json', 'utf8')) as {
      cities: { columns: string[]; rows: unknown[][] };
      extract_date: string;
    };
    for (const city of ['Manila', 'Cebu City', 'Cuartero']) {
      await search.fill(city);
      const row = cities.rows.find((r) => r[cities.columns.indexOf('name')] === city)!;
      const summary = page.locator('summary', { hasText: 'More info for ' + city });
      const item = page.getByRole('listitem').filter({ has: summary });
      await expect(summary).toBeVisible();
      if (city === 'Cebu City') {
        await expect(page.getByText(/Cebu City Health Department/)).toHaveCount(0);
      }
      // The map's credit is required on every map.
      const text = (await page.locator('main').innerText()).replaceAll('© OpenStreetMap', '');
      expect(bannedHits(text, [], rules)).toEqual([]);
      await summary.press('Enter');
      const expected = ['tier', 'checked', 'sidewalk', 'crossing_known', 'lit'].map((k) => {
        const value = row[cities.columns.indexOf(k)];
        if (value == null) return 'No data';
        return k === 'tier' ? String(value) : Math.round(Number(value) * 100) + '%';
      });
      await expect(item.locator('dd')).toHaveText(expected);
      await expect(item).toContainText(extract_date);
      if (city !== 'Cuartero') await capture(page, info, city === 'Manila' ? 'manila' : 'cebu');
    }
    await page.getByRole('link', { name: 'Data sources and licences' }).click();
    await page.locator('summary', { hasText: 'Place names and borders' }).click();
    await expect(page.getByText(/CC BY-IGO/)).toBeVisible();
    await capture(page, info, 'sources');
  });

  test('find emergency help and the privacy contact gap', async ({ page }, info) => {
    await page.goto('/safety');
    const emergency = page.getByRole('link', { name: /Call 911/ });
    await expect(emergency).toHaveAttribute('href', 'tel:911');
    expect(bannedHits(await page.locator('main').innerText(), [], rules)).toEqual([]);
    await capture(page, info, 'safety');
    await page.goto('/privacy');
    await page.locator('summary', { hasText: 'Who handles my data?' }).press('Enter');
    await expect(page.getByText(/RA 10173/)).toBeVisible();
    await expect(page.getByText(/privacy contact are not listed/)).toBeVisible();
    await capture(page, info, 'privacy');
  });

  test('static documents include titles, descriptions and readable notices', async ({ browser, baseURL }) => {
    const page = await browser.newPage({ javaScriptEnabled: false, baseURL });
    try {
      for (const path of ['about/data', 'about/coverage', 'privacy', 'safety']) {
        await page.goto('/' + path);
        const heading = await page.getByRole('heading', { level: 1 }).innerText();
        await expect(page).toHaveTitle(heading + ' | Landas');
        await expect(page.locator('meta[name=description]')).toHaveAttribute(
          'content',
          await page.locator('article header p').innerText(),
        );
        await expect(page.locator('summary').first()).toBeVisible();
      }
      await expect(page.locator('a[href="tel:911"]')).toBeVisible();
    } finally {
      await page.close();
    }
  });
});
