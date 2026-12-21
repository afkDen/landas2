import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';
import { openPlan, startWalking } from './walking';

const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));

async function walkerText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('[data-disclosure], [data-scope="credits"], .maplibregl-ctrl-attrib, .trip-credit, script, style')) {
        continue;
      }
      if (!el.checkVisibility?.() || el.closest('.sr')) continue;
      const t = n.textContent?.trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  });
}

async function expectCleanNotice(page: Page) {
  const noticeText = 'Keep your screen on in the browser. For screen-off walking, use the Android app.';
  await expect(page.getByText(noticeText)).toBeVisible();

  const link = page.getByRole('link', { name: 'Get Android app' });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('href', 'https://github.com/afkDen/landas2/releases');
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');

  expect(await page.locator(':is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  const text = await walkerText(page);
  expect(bannedHits(text.replace(/\b\d+\.\d+ km\b/g, ''), ['walker'], banned), text).toEqual([]);

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}

test.describe('@android-notice /go release notice on web browser', () => {
  test.use({
    geolocation: { longitude: 120.98196, latitude: 14.58937 },
    permissions: ['geolocation'],
    serviceWorkers: 'block',
  });

  test('@android-notice shows plain screen-off notice on /go empty state', async ({ page }) => {
    await page.goto('/go');
    await expect(page.getByRole('heading', { level: 1, name: 'No walk yet' })).toBeVisible();
    await expectCleanNotice(page);
  });

  test('@android-notice shows plain screen-off notice behind More while walking', async ({ page }) => {
    test.setTimeout(60_000);
    await openPlan(page);
    await startWalking(page);
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await expectCleanNotice(page);
  });
});
