// Round 2 lab screenshots at phone (390x844) and desktop (1440x900), in light and dark (plus street variants).
// Usage (dev server on 3101): node docs/design/round2/lab/shoot.mjs [screen ...]
// Writes docs/design/round2/after/<screen>[-variant]-<theme>-<phone|desktop>.jpg
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.env.LAB_URL ?? 'http://127.0.0.1:3101/docs/design/round2/lab/index.html';
const out = 'docs/design/round2/after';
mkdirSync(out, { recursive: true });
const only = process.argv.slice(2);
const shots = [
  ['home', 'light', ''], ['home', 'dark', ''], ['plan', 'light', ''], ['plan', 'dark', ''], ['guide', 'light', ''], ['guide', 'night', ''],
  ['station', 'light', ''], ['station', 'dark', ''], ['help', 'light', ''], ['help', 'dark', ''],
  ['street', 'light', ''], ['street', 'light', '&sky=dusk'], ['street', 'night', '&sky=night'], ['street', 'light', '&tint=1'], ['street', 'light', '&depth=1'],
].filter(([s]) => !only.length || only.includes(s));
const sizes = { phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } };
const browser = await chromium.launch();
for (const [size, opts] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ ...opts, colorScheme: 'light' });
  for (const [s, theme, extra] of shots) {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.warn('pageerror', s, e.message));
    await page.goto(`${base}?s=${s}&theme=${theme}${extra}`);
    await page.waitForFunction(() => (document.getElementById('root')?.childElementCount ?? 0) > 0, null, { timeout: 120_000 });
    await page.waitForTimeout(2500);
    await page.waitForFunction(() => [...document.querySelectorAll('.maplibregl-map')].length > 0 && [...document.querySelectorAll('.maplibregl-map')].every((m) => m.getAttribute('data-ready') === 'true'), null, { timeout: 60_000 }).catch(() => console.warn('map not ready', s, size));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(s === 'street' ? 2500 : 1200);
    const variant = extra ? '-' + extra.replace(/[&=]/g, '').replace('sky', '').replace('1', '') : '';
    const file = `${out}/${s}${variant}-${theme}-${size}.jpg`;
    await page.screenshot({ path: file, quality: 78 });
    console.log(file);
    await page.close();
  }
  await ctx.close();
}
await browser.close();
