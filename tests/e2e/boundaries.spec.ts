import { expect, test } from '@playwright/test';

// This coordinate sits inside the mis-tagged health department polygon in the December extract.
test('@map @boundaries show the city, even inside a health facility in old map packs', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('landas.map.seen.v1', '1'));
  for (const [area, city, center] of [
    ['cebu', 'Cebu City', '10.30805/123.90915'],
    ['manila', 'Manila', '14.5785/120.9845'],
  ] as const) {
    await page.goto('/?theme=light&profile=wheelchair#16/' + center);
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    const badge = page.getByTestId('map-status');
    await expect(badge).toContainText(city + ' ·');
    await expect(badge).not.toContainText('Health Department');
    await badge.click();
    const heading = page.getByRole('dialog').getByRole('heading', { name: new RegExp(city) });
    await expect(heading).toBeVisible();
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toBeInViewport();
    await page.screenshot({ animations: 'disabled', path: `docs/evidence/boundaries/${area}-${info.project.name}.png` });
    await page.goto('about:blank');
  }
});
