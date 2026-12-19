// icons: screenshot the icon contact sheet and the MapLibre sprite test (Playwright, Chromium).
// Run from the app root: node pipeline/brand/shoot-icons.mjs  (starts and stops its own static server)
//
// Writes docs/brand/icons/shots/:
//   contact-{light,dark,night}.png         1280 wide, device scale 1 (true 16/24/32 px rendering), full page: the 2.5D
//                                          masters beside the pawikan, paired with their flat glyphs, then every glyph
//   contact-{light,dark,night}-390.png     phone, 390 wide, device scale 3
//   map-{light,dark,night}-{1280,390}.png  the sprite on a real MapLibre map, desktop (scale 1) and phone (scale 3)
// Fails (exit 1) on console errors, failed requests or a sprite image the map could not find.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const types = { '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const path = normalize(join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!path.startsWith(root)) { res.writeHead(403).end(); return; }
  try { const body = await readFile(path); res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body); }
  catch { res.writeHead(404).end(); }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const dir = 'docs/brand/icons/shots';
await mkdir(dir, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const problems = [];
async function shoot(path, file, { width, height, scale, full }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  page.on('console', (m) => m.type() === 'error' && problems.push(`${file}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${file}: pageerror ${e.message}`));
  page.on('requestfailed', (r) => problems.push(`${file}: failed ${r.url()}`));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${file}: ${r.status()} ${r.url()}`));
  await page.goto(origin + path, { waitUntil: 'networkidle' });
  try { await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 30000 }); }
  catch (e) { console.log(problems.join('\n')); throw e; }
  const missing = await page.evaluate(() => document.documentElement.dataset.missing);
  if (missing) problems.push(`${file}: missing sprite images ${missing}`);
  await page.screenshot({ path: `${dir}/${file}`, fullPage: !!full });
  await page.close();
}
for (const theme of ['light', 'dark', 'night']) {
  await shoot(`/docs/brand/icons/index.html?theme=${theme}`, `contact-${theme}.png`, { width: 1280, height: 900, scale: 1, full: true });
  await shoot(`/docs/brand/icons/index.html?theme=${theme}`, `contact-${theme}-390.png`, { width: 390, height: 844, scale: 3, full: false });
  await shoot(`/docs/brand/icons/map-test.html?theme=${theme}`, `map-${theme}-1280.png`, { width: 1280, height: 800, scale: 1 });
  await shoot(`/docs/brand/icons/map-test.html?theme=${theme}`, `map-${theme}-390.png`, { width: 390, height: 844, scale: 3 });
}
await browser.close();
server.close();
if (problems.length) { console.log('PROBLEMS:\n' + problems.join('\n')); process.exit(1); }
console.log('12 screenshots in ' + dir + '; no console errors, no failed requests, no missing sprite images');
