// Robust shooter for this direction (the shared dev server reloads pages when other folders change).
// Same file names as docs/design/lab/shoot.mjs. Usage from the app root:
//   node docs/design/directions/b-gabi/shoot-gabi.mjs [--theme light|dark] [screen ...]
//   node docs/design/directions/b-gabi/shoot-gabi.mjs --record   (shots/motion-route-draw.webm, the signature move)
import { chromium } from '@playwright/test';
import { rmSync } from 'node:fs';
const args = process.argv.slice(2);
if (args[0] === '--record') {
  const dir = 'docs/design/directions/b-gabi/shots/.rec';
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark', recordVideo: { dir, size: { width: 1440, height: 900 } } });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:3101/docs/design/lab/index.html?d=b-gabi&s=route&motion=1');
  const t0 = Date.now();
  await p.waitForFunction(() => window.__gabiDone, null, { timeout: 90000 });
  await p.waitForTimeout(600);
  const start = (Date.now() - t0) / 1000 - 0.3;
  await p.evaluate(() => window.__gabiPlay());
  await p.waitForTimeout(2200);
  const v = p.video(); await ctx.close(); const raw = await v.path(); await b.close();
  // Trim to the move itself (the page load before it is not part of the motion).
  const { execFileSync } = await import('node:child_process');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(Math.max(0, start)), '-i', raw, '-t', '6', '-c:v', 'libvpx-vp9', '-b:v', '1500k', 'docs/design/directions/b-gabi/shots/motion-route-draw.webm']);
  rmSync(dir, { recursive: true, force: true }); process.exit(0);
}
const ti = args.indexOf('--theme'); const theme = ti >= 0 ? args.splice(ti, 2)[1] : null;
const screens = args.length ? args : ['home', 'search', 'route', 'status', 'account'];
const base = 'http://127.0.0.1:3101/docs/design/lab/index.html';
const sizes = { phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 } };
const b = await chromium.launch();
for (const [size, opts] of Object.entries(sizes)) {
  const ctx = await b.newContext({ ...opts, colorScheme: theme === 'light' ? 'light' : 'dark' });
  for (const s of screens) {
    for (let attempt = 1; attempt <= 4; attempt++) {
      const p = await ctx.newPage();
      await p.goto(`${base}?d=b-gabi&s=${s}${theme ? `&theme=${theme}` : ''}`);
      const ok = await p.waitForFunction(() => {
        const maps = [...document.querySelectorAll('.maplibregl-map')];
        return maps.length === 0 ? document.querySelector('.g-acct') : (window.__gabiDone && maps.every((m) => m.getAttribute('data-ready') === 'true'));
      }, null, { timeout: 60000 }).then(() => true, () => false);
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(900);
      const still = await p.evaluate(() => document.querySelectorAll('.maplibregl-map').length === 0 || window.__gabiDone === true);
      if (ok && still) {
        const file = `docs/design/directions/b-gabi/shots/${s}${theme ? `-${theme}` : ''}-${size}.png`;
        await p.screenshot({ path: file }); console.log(file); await p.close(); break;
      }
      console.warn(`retry ${s} ${size} (${attempt})`); await p.close();
    }
  }
  await ctx.close();
}
await b.close();
