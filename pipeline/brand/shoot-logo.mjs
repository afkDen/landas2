// Screenshots of the logo sheet and the splash, and the splash timing test. Run after build-logo.mjs and
// build-logo-sheet.mjs:   node pipeline/brand/shoot-logo.mjs
//
// Starts its own static server on 127.0.0.1:3102 (stopped at the end) and uses Playwright's Chromium.
// Splash test: the real React 19 runtime from node_modules is bundled once into data/build/splash-proof/ (Vite, no
// app config) and mounted into #root, with and without the inline splash, under a slow network and a 4x CPU throttle.
// It records first contentful paint, the moment the app's first render is on screen, and whether the splash is gone.
// Output: docs/brand/logo/shots/*.png and docs/brand/logo/splash-timing.json.
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { build } from 'vite';

const ROOT = process.cwd();
const OUT = 'docs/brand/logo';
const SHOTS = `${OUT}/shots`;
const PROOF = 'data/build/splash-proof';
const PORT = 3102;
mkdirSync(SHOTS, { recursive: true });
mkdirSync(PROOF, { recursive: true });

// 1. the real React runtime as "the app"
writeFileSync(`${PROOF}/entry.js`, `import { createElement, useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
function App() {
  useLayoutEffect(() => { requestAnimationFrame(() => { performance.mark('app-mounted'); window.__mounted = performance.now();
    window.__splashGone = !document.querySelector('.ls-splash'); }); }, []);
  return createElement('main', { style: { font: '600 20px system-ui', padding: 24 } }, 'App mounted');
}
createRoot(document.getElementById('root')).render(createElement(App));
`);
await build({
  configFile: false, root: resolve(PROOF), logLevel: 'warn',
  build: { outDir: resolve(PROOF, 'dist'), emptyOutDir: true, minify: true, lib: false,
    rollupOptions: { input: resolve(PROOF, 'entry.js'), output: { entryFileNames: 'app.js', format: 'es' } } },
  define: { 'process.env.NODE_ENV': '"production"' },
});
const appJs = readFileSync(`${PROOF}/dist/app.js`);

// 2. server
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json', '.webp': 'image/webp', '.avif': 'image/avif' };
const variant = (file) => readFileSync(`${OUT}/${file}`, 'utf8').replace('./splash-test-app.js', '/__app.js');
const server = createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const send = (body, type) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
  if (url.pathname === '/__app.js') return send(appJs, types['.js']);
  if (url.pathname === '/__t/splash.html') return send(variant('splash-test.html'), types['.html']);
  if (url.pathname === '/__t/baseline.html') return send(variant('splash-test-baseline.html'), types['.html']);
  const p = join(ROOT, decodeURIComponent(url.pathname));
  if (!p.startsWith(ROOT) || !existsSync(p) || statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  send(readFileSync(p), types[extname(p)] ?? 'application/octet-stream');
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const base = `http://127.0.0.1:${PORT}`;
const browser = await chromium.launch();
try {
  // 3. the sheet at desktop and phone width
  for (const [w, h, dpr] of [[1440, 900, 1], [390, 844, 2]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    await page.goto(`${base}/${OUT}/index.html`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${SHOTS}/sheet-${w}.png`, fullPage: true });
    const broken = await page.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src));
    if (broken.length) console.log(`sheet ${w}: images that did not load:`, broken);
    await page.close();
  }
  // 4. the splash itself, held open, light and dark, phone and desktop
  for (const scheme of ['light', 'dark']) for (const [w, h, dpr] of [[390, 844, 2], [1440, 900, 1]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, colorScheme: scheme });
    await page.goto(`${base}/${OUT}/splash-test.html?hold=600000`);
    await page.waitForTimeout(1300);
    await page.screenshot({ path: `${SHOTS}/splash-${scheme}-${w}.png` });
    await page.close();
  }
  // the favicon as a browser draws it, at 16, 32 and 64 px, with the system light and dark
  for (const scheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 200, height: 72 }, deviceScaleFactor: 2, colorScheme: scheme });
    await page.setContent(`<body style="margin:0;padding:4px;display:flex;gap:12px;align-items:end;background:${scheme === 'dark' ? '#35363A' : '#FFFFFF'}">` +
      [16, 32, 64].map((s) => `<img src="${base}/public/favicon.svg" width="${s}" height="${s}">`).join('') + '</body>');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${SHOTS}/favicon-${scheme}.png` });
    await page.close();
  }
  // reduced motion: no animation, shown at once
  let reduced;
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await page.goto(`${base}/${OUT}/splash-test.html?hold=600000`);
    reduced = await page.evaluate(() => ({ animations: document.getAnimations().length, opacity: getComputedStyle(document.querySelector('.ls-turtle')).opacity }));
    await page.close();
  }
  // 5. timing: slow network (150 ms RTT, 1.6 Mbps down) and 4x CPU, no cache; alternate the two pages
  const runs = { splash: [], baseline: [] };
  for (let i = 0; i < 7; i++) for (const v of ['baseline', 'splash']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    let htmlBytes = 0;
    cdp.on('Network.loadingFinished', (e) => { if (!htmlBytes) htmlBytes = e.encodedDataLength; });
    await page.goto(`${base}/__t/${v}.html`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__mounted !== undefined, null, { timeout: 30000 });
    await page.waitForTimeout(600);   // let the paint entries land
    const m = await page.evaluate(() => ({
      fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
      fp: performance.getEntriesByName('first-paint')[0]?.startTime ?? null,
      mounted: window.__mounted, splashGone: window.__splashGone,
      rootChildren: document.getElementById('root').children.length,
    }));
    runs[v].push({ ...m, htmlBytes });
    await ctx.close();
  }
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return +s[Math.floor(s.length / 2)].toFixed(1); };
  const summary = Object.fromEntries(Object.entries(runs).map(([v, r]) => [v, {
    firstPaintMedian: med(r.map((x) => x.fp)), fcpMedian: med(r.map((x) => x.fcp)), mountedMin: Math.min(...r.map((x) => x.mounted)), mountedMax: Math.max(...r.map((x) => x.mounted)),
    mountedMedian: med(r.map((x) => x.mounted)), htmlBytes: r[0].htmlBytes, splashGoneEveryRun: r.every((x) => x.splashGone), rootOnlyAppEveryRun: r.every((x) => x.rootChildren === 1),
  }]));
  const out = {
    conditions: 'Chromium (Playwright), 390x844 @2x, 150 ms latency, 1.6 Mbps down, 4x CPU slowdown, cache disabled, 7 runs each, alternating; the app is React 19 from node_modules (' + appJs.length + ' bytes, uncompressed)',
    reducedMotion: reduced, summary, mountDelayMs: +(summary.splash.mountedMedian - summary.baseline.mountedMedian).toFixed(1), runs,
  };
  writeFileSync(`${OUT}/splash-timing.json`, JSON.stringify(out, null, 1) + '\n');
  console.log(JSON.stringify({ reducedMotion: reduced, summary, mountDelayMs: out.mountDelayMs }, null, 1));
} finally {
  await browser.close();
  server.close();
}
