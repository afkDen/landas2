// usage (from the app root, with npm run serve:local on :4173): node docs/evidence/T022/perf-panzoom.mjs http://localhost:4173 <w> <h> <hash> <query> [rate]
// Measures frame intervals (rAF) and long tasks while panning and wheel-zooming under CDP CPU throttling.
import { chromium } from '@playwright/test';
const [base, w, h, hash, query, rate = '4'] = process.argv.slice(2);
const browser = await chromium.launch({ headless: process.env.HEADED !== '1', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] });
const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +(process.env.DPR ?? 1) });
await ctx.addInitScript(() => localStorage.setItem('landas.legend.seen.v1', '1'));
const page = await ctx.newPage();
await page.goto(`${base}/?${query}${hash}`);
await page.waitForSelector('[data-testid=map][data-idle=true]', { timeout: 60000 });
const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: +rate });
const renderer = await page.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2');
  const d = gl?.getExtension('WEBGL_debug_renderer_info');
  return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'unknown';
});
await page.evaluate(() => {
  const w = window;
  w.__frames = [];
  w.__long = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__long.push(e.duration))).observe({ type: 'longtask', buffered: false });
  let last = performance.now();
  const tick = (t) => {
    w.__frames.push(t - last);
    last = t;
    if (!w.__stop) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const box = await page.locator('.maplibregl-canvas').boundingBox();
const cx = box.x + box.width / 2;
const cy = box.y + box.height / 2;
const t0 = Date.now();
// Pan: three drags of ~300 px, 30 steps each.
for (let i = 0; i < 3; i++) {
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 150 + (i % 2) * 300, cy - 100, { steps: 30 });
  await page.mouse.up();
  await page.waitForTimeout(300);
}
// Zoom: wheel in then out.
await page.mouse.move(cx, cy);
for (let i = 0; i < 10; i++) {
  await page.mouse.wheel(0, -120);
  await page.waitForTimeout(60);
}
for (let i = 0; i < 10; i++) {
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(60);
}
await page.waitForTimeout(800);
const { frames, long } = await page.evaluate(() => {
  window.__stop = true;
  return { frames: window.__frames.slice(2), long: window.__long };
});
const secs = (Date.now() - t0) / 1000;
const sorted = [...frames].sort((a, b) => a - b);
const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))].toFixed(1);
const mean = frames.reduce((a, b) => a + b, 0) / frames.length;
console.log(JSON.stringify({
  viewport: `${w}x${h}`, hash, query, cpuThrottle: `${rate}x`, renderer, seconds: secs.toFixed(1), frames: frames.length,
  meanFrameMs: mean.toFixed(1), fps: (1000 / mean).toFixed(1), p50: pct(0.5), p95: pct(0.95), p99: pct(0.99),
  maxMs: sorted.at(-1).toFixed(1), over50ms: frames.filter((f) => f > 50).length, longTasks: long.length,
  longestTaskMs: long.length ? Math.max(...long).toFixed(0) : 0,
}));
await browser.close();
