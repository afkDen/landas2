import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openPlan } from './walking';

/** The page as the Android app shows it: the phone's side answers `passkeys` as given and remembers what was called. */
async function inTheApp(page: Page, passkeys: boolean) {
  await page.addInitScript((available) => {
    const methods = ['passkeys', 'openInBrowser', 'saveFile'];
    const called: string[] = [];
    Object.assign(window, {
      called,
      androidBridge: { postMessage: () => undefined },
      Capacitor: {
        PluginHeaders: [{ name: 'LandasGuidance', methods: methods.map((name) => ({ name, rtype: 'promise' })) }],
        nativePromise: async (_plugin: string, method: string) => {
          called.push(method);
          return { available, opened: true, saved: true };
        },
      },
    });
  }, passkeys);
}
const called = (page: Page) => page.evaluate(() => (window as unknown as { called: string[] }).called);
const clean = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);

test.use({ serviceWorkers: 'block' });

test('@android a phone without passkeys in the app gets the browser, and no button that cannot work', async ({ page }) => {
  await inTheApp(page, false);
  await page.goto('/signin');
  await expect(page.getByRole('heading', { name: 'Sign in from your browser' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in with passkey' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Make an account' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open your browser' }).click();
  expect(await called(page)).toContain('openInBrowser');
  await clean(page);
  await page.goto('/signin/recovery');
  await expect(page.getByRole('button', { name: 'Open your browser' })).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

test('@android a phone with passkeys in the app gets both ways', async ({ page }) => {
  await inTheApp(page, true);
  await page.goto('/signin');
  await expect(page.getByRole('button', { name: 'Open your browser' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in with passkey' })).toBeVisible();
  await clean(page);
});

test('@android the website itself never offers the browser', async ({ page }) => {
  await page.goto('/signin');
  await expect(page.getByRole('button', { name: 'Sign in with passkey' })).toBeVisible();
  await expect(page.getByTestId('browser-sign-in')).toHaveCount(0);
});

test.describe('a place no street reaches', () => {
  test.use({ geolocation: { longitude: 120.98196, latitude: 14.58937 }, permissions: ['geolocation'] });

  test('the plan says how far from it the way ends', async ({ page }) => {
    // In Manila Bay, off the Baywalk.
    await openPlan(page, { name: 'The bay', lon: 120.9803, lat: 14.57 });
    await expect(page.getByText(/^This path ends about \d+ m from The bay\.$/)).toBeVisible({ timeout: 25_000 });
  });
});
