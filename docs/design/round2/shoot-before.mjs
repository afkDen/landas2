// Round 2 audit captures: every public route of the live app at phone (390x844) and desktop (1440x900).
// Usage: node docs/design/round2/shoot-before.mjs [baseUrl]   (default https://landas2.vercel.app)
// Writes docs/design/round2/before/<name>-<phone|desktop>.png (viewport, not full page: what a person sees first).
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] ?? 'https://landas2.vercel.app';
const out = 'docs/design/round2/before';
mkdirSync(out, { recursive: true });
const routes = [
  ['01-home', '/'], ['02-search', '/search'], ['03-plan-empty', '/plan'], ['05-place', '/place/n7841782562'],
  ['06-station', '/station/lrt2-recto'], ['07-station-unknown', '/station/not-a-station'], ['08-report-new', '/report/new'],
  ['09-my-reports', '/me/reports'], ['10-hatid-new', '/hatid/new'], ['11-hatid-bad-link', '/h/AAAAAAAAAAAAAAAAAAAAAA#k=' + 'A'.repeat(43)],
  ['12-offline', '/offline'], ['13-offline-new', '/offline/new'], ['14-profiles', '/profiles'], ['15-settings', '/settings'],
  ['16-signin', '/signin'], ['17-account-signed-out', '/account'], ['18-community', '/community'], ['19-console-public', '/console'],
  ['20-coverage', '/about/coverage'], ['21-data', '/about/data'], ['22-privacy', '/privacy'], ['23-safety', '/safety'],
  ['24-not-found', '/no-such-page'], ['25-go-no-walk', '/go'], ['26-home-night', '/?theme=night'],
];
const sizes = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
const browser = await chromium.launch();
for (const [size, opts] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ ...opts, geolocation: { longitude: 120.98196, latitude: 14.58937 }, permissions: ['geolocation'] });
  for (const [name, path] of routes) {
    const page = await ctx.newPage();
    try {
      await page.goto(base + path, { waitUntil: 'load', timeout: 60000 });
      await page.waitForTimeout(path === '/' || path.startsWith('/?') ? 7000 : 3500);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: `${out}/${name}-${size}.png` });
      if (['01-home', '18-community', '15-settings', '06-station'].includes(name))
        await page.screenshot({ path: `${out}/${name}-full-${size}.png`, fullPage: true });
      console.log('ok', name, size);
    } catch (e) { console.log('FAIL', name, size, e.message.split('\n')[0]); }
    await page.close();
  }
  // Home: the "You" menu and the map status sheet.
  const page = await ctx.newPage();
  try {
    await page.goto(base + '/', { waitUntil: 'load' }); await page.waitForTimeout(6000);
    const you = page.getByRole('button', { name: /^You/ }).first();
    if (await you.count()) { await you.click(); await page.waitForTimeout(800); await page.screenshot({ path: `${out}/01b-home-you-menu-${size}.png` }); await page.keyboard.press('Escape'); await page.goto(base + '/'); await page.waitForTimeout(5000); }
    const status = page.locator('.map-status, [class*=status] button').first();
    if (await status.count()) { await status.click(); await page.waitForTimeout(800); await page.screenshot({ path: `${out}/01c-home-status-sheet-${size}.png` }); }
    console.log('ok home menus', size);
  } catch (e) { console.log('FAIL home menus', size, e.message.split('\n')[0]); }
  await page.close();
  // Plan with a destination: route choice.
  const p = await ctx.newPage();
  try {
    await p.goto(base + '/plan?profile=wheelchair', { waitUntil: 'load' });
    const to = p.getByRole('group', { name: 'To', exact: true });
    await to.getByRole('combobox').fill('Quiapo Church');
    await to.getByRole('option').first().click({ timeout: 20000 });
    await p.getByText('Use my location').click();
    await p.locator('.trip-option[aria-pressed]').first().waitFor({ timeout: 40000 });
    await p.waitForTimeout(3000);
    await p.screenshot({ path: `${out}/04-plan-routes-${size}.png` });
    await p.screenshot({ path: `${out}/04-plan-routes-full-${size}.png`, fullPage: true });
    const view = p.getByRole('link', { name: 'View walk' });
    if (await view.count()) { await view.click(); await p.waitForTimeout(3500); await p.screenshot({ path: `${out}/25b-go-walk-${size}.png` }); }
    console.log('ok plan', size);
  } catch (e) { console.log('FAIL plan', size, e.message.split('\n')[0]); }
  await p.close();
  await ctx.close();
}
await browser.close();
