// Screenshots of a direction's prototype screens at phone (390x844) and desktop (1440x900) size.
// Usage (dev server running on 3101): node docs/design/lab/shoot.mjs <direction> [screen ...] [--theme dark]
// Writes docs/design/directions/<direction>/shots/<screen>[-dark]-<phone|desktop>.png
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const themeAt = args.indexOf('--theme');
const theme = themeAt >= 0 ? args.splice(themeAt, 2)[1] : null;
const [dir, ...only] = args;
if (!dir) throw new Error('Usage: node docs/design/lab/shoot.mjs <direction> [screen ...] [--theme dark]');
const base = process.env.LAB_URL ?? 'http://127.0.0.1:3101/docs/design/lab/index.html';
const out = join('docs/design/directions', dir, 'shots');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const sizes = { phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, desktop: { width: 1440, height: 900, deviceScaleFactor: 1 } };

// Discover screens from the direction's index page.
const probe = await browser.newPage();
await probe.goto(`${base}?d=${dir}`);
await probe.waitForSelector('a[href*="&s="]', { timeout: 120_000 });
const screens = only.length ? only : await probe.$$eval('a', (as) => as.map((a) => new URL(a.href).searchParams.get('s')).filter(Boolean));
await probe.close();

for (const [size, vp] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor, isMobile: vp.isMobile, hasTouch: vp.hasTouch, colorScheme: theme === 'dark' ? 'dark' : 'light' });
  for (const s of screens) {
    const page = await ctx.newPage();
    await page.goto(`${base}?d=${dir}&s=${s}${theme ? `&theme=${theme}` : ''}`);
    // Wait for the lazy screen to mount, give its maps a moment to be created, then for every map to draw
    // (LabMap sets data-ready), then for fonts and a settle.
    await page.waitForFunction(() => (document.getElementById('root')?.childElementCount ?? 0) > 0, null, { timeout: 120_000 });
    await page.waitForTimeout(1500);
    await page.waitForFunction(() => [...document.querySelectorAll('.maplibregl-map')].every((m) => m.getAttribute('data-ready') === 'true'), null, { timeout: 30_000 }).catch(() => console.warn(`map not ready: ${s} ${size}`));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);
    const file = join(out, `${s}${theme ? `-${theme}` : ''}-${size}.png`);
    await page.screenshot({ path: file });
    console.log(file);
    await page.close();
  }
  await ctx.close();
}
await browser.close();
