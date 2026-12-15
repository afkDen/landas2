import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const evidenceDir = 'docs/evidence/scaffold';

test('@smoke shell loads and has no axe violations', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Where are you going?' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'LANDAS' })).toBeVisible();

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);

  mkdirSync(evidenceDir, { recursive: true });
  await page.screenshot({ path: `${evidenceDir}/home-${testInfo.project.name}.png`, fullPage: true });
});

test('@smoke an unknown address shows the not-found screen', async ({ page }) => {
  await page.goto('/no-such-screen');
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
});

test('@smoke the web manifest names the app', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const manifest = (await res.json()) as { name: string; short_name: string };
  expect(manifest.name).toBe('LANDAS');
  expect(manifest.short_name).toBe('LANDAS');
});

test('@smoke the production security policy blocks nothing the app itself uses', async ({ page }) => {
  // The local server applies vercel.json's headers, so a style or script the policy does not allow shows up here.
  const violations: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) violations.push(m.text());
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(violations).toEqual([]);
});
