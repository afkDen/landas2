// Same output as docs/design/lab/shoot.mjs, but it first waits for this direction's screen to mount, then for the
// map gate (.c-gate, set once tiles and routes have drawn). The lab script can pass before the lazy screen mounts,
// because `every()` over zero maps is true.
// Usage: node docs/design/directions/c-habi/shoot-c.mjs [screen ...] [--theme dark]
//        node docs/design/directions/c-habi/shoot-c.mjs --record   (shots/motion-settle.webm, the signature move)
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
if (args.includes('--record')) {
  const { renameSync, readdirSync, rmSync } = await import('node:fs');
  const dir = 'docs/design/directions/c-habi/shots/.video';
  const b = await chromium.launch();
  // Warm the server first (separate, unrecorded) so the clip shows the motion, not module and tile loading.
  const warm = await b.newPage({ viewport: { width: 1440, height: 900 } });
  for (const s of ['route', 'home']) {
    await warm.goto(`http://127.0.0.1:3101/docs/design/lab/index.html?d=c-habi&s=${s}`);
    await warm.waitForFunction(() => document.querySelector('.c-gate')?.getAttribute('data-ready') === 'true', null, { timeout: 60_000 });
  }
  await warm.close();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir, size: { width: 1440, height: 900 } } });
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:3101/docs/design/lab/index.html?d=c-habi&s=route&play=1');
  await page.waitForTimeout(4600);
  await page.goto('http://127.0.0.1:3101/docs/design/lab/index.html?d=c-habi&s=home&play=1');
  await page.waitForTimeout(3600);
  await ctx.close();
  await b.close();
  const f = readdirSync(dir).find((n) => n.endsWith('.webm'));
  renameSync(`${dir}/${f}`, 'docs/design/directions/c-habi/shots/motion-settle.webm');
  rmSync(dir, { recursive: true, force: true });
  console.log('docs/design/directions/c-habi/shots/motion-settle.webm');
  process.exit(0);
}
const themeAt = args.indexOf('--theme');
const theme = themeAt >= 0 ? args.splice(themeAt, 2)[1] : null;
const screens = args.length ? args : ['home', 'search', 'route', 'status', 'account'];
const base = 'http://127.0.0.1:3101/docs/design/lab/index.html?d=c-habi';
const out = 'docs/design/directions/c-habi/shots';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const sizes = { phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, desktop: { width: 1440, height: 900, deviceScaleFactor: 1 } };
for (const [size, vp] of Object.entries(sizes)) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: vp.deviceScaleFactor, isMobile: vp.isMobile, hasTouch: vp.hasTouch, colorScheme: theme === 'dark' ? 'dark' : 'light' });
  for (const s of screens) {
    const page = await ctx.newPage();
    await page.goto(`${base}&s=${s}${theme ? `&theme=${theme}` : ''}`);
    await page.waitForSelector('.c-app, .c-page', { timeout: 60_000 });
    await page.waitForFunction(() => [...document.querySelectorAll('.c-gate')].every((m) => m.getAttribute('data-ready') === 'true'), null, { timeout: 40_000 }).catch(() => console.warn(`map not ready: ${s} ${size}`));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    const file = join(out, `${s}${theme ? `-${theme}` : ''}-${size}.png`);
    await page.screenshot({ path: file });
    console.log(file);
    await page.close();
  }
  await ctx.close();
}
await browser.close();
