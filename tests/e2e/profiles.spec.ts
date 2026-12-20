import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';
import { test, expect, type Page, type TestInfo } from '@playwright/test';

const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));
async function evidence(page: Page, info: TestInfo, screen: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(bannedHits(await page.locator('main').innerText(), ['walker'], banned)).toEqual([]);
  expect(await page.locator(':is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
  await page.screenshot({ path: `docs/evidence/profiles/${screen}-${info.project.name}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test('@profiles welcome, local limits, planning and switching', async ({ page }, info) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const radio = (name: RegExp) => page.getByRole('radio', { name });
  await page.goto('/profiles?profile=wheelchair');
  await expect(radio(/^Wheelchair/)).toBeChecked();
  await expect(page.getByRole('radio')).toHaveCount(5);
  await evidence(page, info, 'welcome');
  await page.getByRole('link', { name: 'Skip to map' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/profiles');
  await expect(page.getByRole('heading', { name: 'Your needs' })).toBeVisible();
  await expect(page.getByText('Skip to map')).toHaveCount(0);
  await radio(/^Wheelchair/).check();
  await page.getByText('More info', { exact: true }).click();
  await expect(page.getByText(/page 35/)).toBeVisible();
  await expect(page.getByText(/page 40/)).toBeVisible();
  await button('Make a copy with my limits').click();
  await page.getByLabel('Profile name').fill('Family');
  await page.getByLabel(/^Steepest slope/).fill('5.3');
  await page.getByLabel(/^Narrowest path/).fill('95');
  await page.getByLabel(/^Highest curb/).fill('0');
  await page.getByLabel(/^Travel speed/).fill('0.8');
  await radio(/^Skip streets/).check();
  await evidence(page, info, 'limits');
  await button('Save and use').click();
  await expect(page.locator('.r2-needs .text > b')).toHaveText('Family', { timeout: 15000 });
  await page.goto('/plan?profile=standard');
  await page.getByRole('link', { name: /Family/ }).click();
  await expect(radio(/^Family/)).toBeChecked();
  await button('Edit this profile').click();
  await expect(page.getByLabel(/^Highest curb/)).toHaveValue('0');
  await expect(page.getByLabel(/^Steepest slope/)).toHaveValue('5.3');
  await expect(page.getByLabel(/^Travel speed/)).toHaveValue('0.8');
  await expect(radio(/^Skip streets/)).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Allow stairs/ })).not.toBeChecked();
  await page.getByLabel(/^Narrowest path/).fill('120');
  await button('Save and use').click();
  await expect(page).toHaveURL(/\/plan$/);
  await page.goto('/profiles');
  await radio(/^Standard/).check();
  await button('Make a copy with my limits').click();
  await page.getByLabel('Profile name').fill('Family');
  await button('Save and use').click();
  await expect(page.getByRole('alert')).toContainText('different name');
  await page.getByLabel('Profile name').fill('Work');
  await button('Save and use').click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/profiles');
  await expect(radio(/^Work/)).toBeChecked();
  await radio(/^Family/).check();
  await page.getByText('More info', { exact: true }).click();
  await expect(page.getByText('120 cm', { exact: true })).toBeVisible();
  await button('Use this profile').click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/profiles');
  await expect(radio(/^Family/)).toBeChecked();
  await button('Edit this profile').click();
  await button('Delete profile').click();
  await expect(page.getByText(/Delete Family/)).toBeVisible();
  await button('Delete profile').click();
  await expect(radio(/^Standard/)).toBeChecked();
  await page.reload();
  await expect(radio(/^Work/)).toBeVisible();
  await expect(radio(/^Family/)).toHaveCount(0);
});

test('@profiles device preferences persist at double text size', async ({ page }, info) => {
  await page.goto('/settings');
  const toggle = (name: string) => page.getByRole('switch', { name });
  for (const name of ['High contrast', 'Voice directions', 'Vibration']) await toggle(name).check();
  await page.getByRole('radio', { name: 'Twice as large' }).check();
  await page.reload();
  for (const name of ['High contrast', 'Voice directions', 'Vibration']) await expect(toggle(name)).toBeChecked();
  await expect(page.locator('html')).toHaveCSS('font-size', '32px');
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  await evidence(page, info, 'double');
  await page.getByRole('radio', { name: 'Usual' }).check();
  await evidence(page, info, 'settings');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'vibrate', { value: undefined });
    Object.defineProperty(window, 'speechSynthesis', { value: undefined });
  });
  await page.getByRole('button', { name: 'Try my alerts' }).click();
  await expect(page.getByText(/could not vibrate.*Voice is unavailable/)).toBeVisible();
  for (const width of [360, 768]) {
    await page.setViewportSize({ width, height: 840 });
    await expect(page.getByRole('radio', { name: 'Usual' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
