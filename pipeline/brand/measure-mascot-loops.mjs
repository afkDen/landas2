// rendered mascot: measure what a mascot loop costs to play, per format, on a throttled phone-sized Chromium.
// Run from the app root after build-mascot-v3.mjs:  node pipeline/brand/measure-mascot-loops.mjs
// For each variant one 120 px mascot plays for 8 s under a 4x CPU throttle (DESIGN section 13's mid-range Android
// stand-in). A Chromium trace sums image decode, paint and raster time; CDP metrics give main-thread task time.
// Variants: a still (baseline), a sprite strip moved by CSS transform with steps() (AVIF and WebP), animated WebP.
// Writes docs/brand/mascot/drafts-v3/final/loop-cost.json. Starts and stops its own static server.
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const types = { '.html': 'text/html', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png' };
const LOOP = 'breathe', FRAMES = 12, DUR = 4000;
const page = v => `<!doctype html><meta name="viewport" content="width=device-width"><style>
body{margin:0;background:#ECEFE6;display:grid;place-items:center;height:100vh}
.box{width:120px;height:120px;overflow:hidden}.strip{display:block;height:120px;width:${120 * FRAMES}px;animation:s ${DUR}ms steps(${FRAMES}) infinite}
@keyframes s{to{transform:translateX(-${120 * FRAMES}px)}}</style>
${v === 'still' ? `<img src="/src/ui/mascot/pawikan-rest-light-128.webp" width="120" height="120" alt="">`
  : v === 'anim-webp' ? `<img src="/docs/brand/mascot/drafts-v3/final/${LOOP}-light-animated.webp" width="120" height="120" alt="">`
  : `<div class="box"><img class="strip" src="/src/ui/mascot/pawikan-${LOOP}-light-sprite.${v === 'sprite-avif' ? 'avif' : 'webp'}" alt=""></div>`}`;

const server = createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/t') { res.writeHead(200, { 'content-type': 'text/html' }).end(page(u.searchParams.get('v'))); return; }
  const path = normalize(join(root, decodeURIComponent(u.pathname)));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try { res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(path)); }
  catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
const out = {};
for (const v of ['still', 'sprite-avif', 'sprite-webp', 'anim-webp']) {
  const runs = [];
  for (let run = 0; run < 3; run++) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Performance.enable');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await p.goto(`${base}/t?v=${v}`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(1000);
    const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
    await browser.startTracing(p, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink', 'cc'] });
    await p.waitForTimeout(8000);
    const trace = JSON.parse((await browser.stopTracing()).toString());
    const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
    const sum = re => trace.traceEvents.filter(e => re.test(e.name) && e.dur).reduce((a, e) => a + e.dur, 0) / 1000;
    runs.push({
      taskMs: Math.round((m1.TaskDuration - m0.TaskDuration) * 1000),
      decodeMs: Math.round(sum(/^(Decode Image|ImageDecodeTask|Decode LazyPixelRef)$/)),
      paintMs: Math.round(sum(/^Paint$/)), rasterMs: Math.round(sum(/^(RasterTask|TileManager::RasterTask)$/)),
    });
    await ctx.close();
  }
  const med = k => runs.map(r => r[k]).sort((a, b) => a - b)[1];
  out[v] = { taskMs: med('taskMs'), decodeMs: med('decodeMs'), paintMs: med('paintMs'), rasterMs: med('rasterMs'), runs };
  console.log(v, JSON.stringify(out[v]));
}
await browser.close();
server.close();
await writeFile('docs/brand/mascot/drafts-v3/final/loop-cost.json', JSON.stringify({ loop: LOOP, seconds: 8, cpuThrottle: 4, dpr: 2, medianOf: 3, ...out }, null, 1) + '\n');
