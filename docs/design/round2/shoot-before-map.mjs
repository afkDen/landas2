// Round 2 audit: the live map zoomed to street level (Ermita, Manila and Colon, Cebu), light and night, phone and desktop.
import { chromium } from '@playwright/test';
const base = process.argv[2] ?? 'https://landas2.vercel.app';
const out = 'docs/design/round2/before';
const views = [['27-map-manila-z16', '/?theme=light#16/14.5826/120.984'], ['28-map-manila-z16-night', '/?theme=night#16/14.5826/120.984'],
  ['29-map-cubao-z17-wheelchair', '/?theme=light&profile=wheelchair#17/14.6205/121.0527'], ['30-map-cebu-z16', '/?theme=light#16/10.2963/123.8997']];
const browser = await chromium.launch();
for (const [size, o] of Object.entries({ phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, desktop: { viewport: { width: 1440, height: 900 } } })) {
  const ctx = await browser.newContext(o);
  for (const [name, path] of views) {
    const page = await ctx.newPage();
    try { await page.goto(base + path, { waitUntil: 'load', timeout: 60000 }); await page.waitForTimeout(9000);
      await page.screenshot({ path: `${out}/${name}-${size}.png` }); console.log('ok', name, size);
    } catch (e) { console.log('FAIL', name, e.message.split('\n')[0]); }
    await page.close();
  }
  await ctx.close();
}
await browser.close();
