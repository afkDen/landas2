import { expect, test } from '@playwright/test';

// This coordinate sits inside the mis-tagged health department polygon in the December extract.
test('@map @boundaries show the city, even inside a health facility in old map packs', async ({ page }, info) => {
  for (const [area, city, center] of [
    ['cebu', 'Cebu City', '10.30805/123.90915'],
    ['manila', 'Manila', '14.5785/120.9845'],
  ] as const) {
    await page.goto('/?theme=light&profile=wheelchair#16/' + center);
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    const note = page.getByRole('region', { name: 'This area' });
    await expect(note).toContainText(city + ' ·');
    await expect(note).not.toContainText('Health Department');
    await note.scrollIntoViewIfNeeded();
    await page.screenshot({ animations: 'disabled', path: `docs/evidence/boundaries/${area}-${info.project.name}.png` });
    await page.goto('about:blank');
  }
});
