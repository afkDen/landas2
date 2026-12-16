import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('@terrain data credits explain estimated hills and retain the licence', async ({ page }, info) => {
  await page.goto('/about/data');
  await page.getByText('Hills and slopes', { exact: true }).click();
  const link = page.getByRole('link', { name: 'Copernicus elevation data licence' });
  await expect(link).toHaveAttribute('href', /License-COPDEM-30\.pdf$/);
  const source = readFileSync('docs/data-terrain.md', 'utf8');
  const notices = source.split('\n').filter(line => line.startsWith('> '));
  expect(notices).toHaveLength(2);
  for (const line of notices) await expect(page.getByText(line.slice(2), { exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `docs/evidence/terrain/credits-${info.project.name}.png`, fullPage: true });
});
