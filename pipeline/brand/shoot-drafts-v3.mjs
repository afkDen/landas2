// rendered mascot: screenshot the round 3 drafts page at 1440x900 and 390x844 (Playwright, Chromium).
// Run from the app root: node pipeline/brand/shoot-drafts-v3.mjs  (starts and stops its own static server)
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const types = { '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.css': 'text/css', '.js': 'text/javascript',
  '.webp': 'image/webp', '.avif': 'image/avif', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try { const body = await readFile(path); res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body); }
  catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const url = `http://127.0.0.1:${server.address().port}/docs/brand/mascot/drafts-v3/index.html`;
const dir = 'docs/brand/mascot/drafts-v3';
const browser = await chromium.launch();
const errors = [];
for (const [w, h, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  page.on('requestfailed', r => errors.push('failed ' + r.url()));
  await page.goto(url + '?capture', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
  await page.screenshot({ path: `${dir}/v3-${tag}-top.png` });
  for (const id of ['feel', 'drafts', 'sizes', 'ui', 'icon', 'final', 'finalloops', 'finalicons', 'finalnums', 'rec']) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    await page.evaluate(i => document.getElementById(i).scrollIntoView({ block: 'start' }), id);
    await page.screenshot({ path: `${dir}/v3-${tag}-${id}.png` });
  }
  await page.screenshot({ path: `${dir}/v3-${tag}-full.png`, fullPage: true });
  await page.close();
}
// Reduced motion: with motion allowed the loops play; with prefers-reduced-motion only the stills show.
const motion = {};
for (const reducedMotion of ['no-preference', 'reduce']) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
  await page.evaluate(() => document.getElementById('finalloops').scrollIntoView({ block: 'start' }));
  motion[reducedMotion] = await page.evaluate(() => ({
    runningAnimations: document.getAnimations().filter(a => a.playState === 'running').length,
    loopStripsPlaying: [...document.querySelectorAll('img.play')].filter(i => i.getAnimations().some(a => a.playState === 'running')).length,
    zzzAnimated: [...document.querySelectorAll('.zzz span')].filter(s => getComputedStyle(s).animationName !== 'none').length,
  }));
  await page.screenshot({ path: `${dir}/v3-390-finalloops-${reducedMotion === 'reduce' ? 'reduced' : 'motion'}.png` });
  await page.close();
}
await writeFile(`${dir}/final/reduced-motion.json`, JSON.stringify(motion, null, 1) + '\n');
console.log('motion check', JSON.stringify(motion));
await browser.close();
server.close();
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no console errors, no failed requests');
