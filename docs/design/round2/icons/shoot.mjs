#!/usr/bin/env node
// Screenshots of the icon specimen and the before/after comparison (run from the app root):
//
//   node docs/design/round2/icons/shoot.mjs
//
// Serves the app folder on a local port, opens specimen.html at phone and desktop width, light and
// night, and at 200% text, and saves JPEGs to docs/design/round2/icons/shots/. The "before" set is
// the sprite as committed at HEAD (git show), so the comparison always shows what this round changed.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import sharp from 'sharp';

const root = process.cwd();
if (!fs.existsSync(path.join(root, 'package.json'))) throw new Error('Run from the app root.');
const out = 'docs/design/round2/icons/shots';
fs.mkdirSync(out, { recursive: true });
const ref = process.env.BEFORE_REF ?? 'HEAD';
const before = execFileSync('git', ['show', `${ref}:src/ui/icons/sprite.svg`], { encoding: 'utf8', maxBuffer: 1 << 24 });
const beforeIds = [...before.matchAll(/<symbol id="i-([^"]+)"/g)].map((m) => m[1]);

const TYPES = { '.html': 'text/html', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.webp': 'image/webp', '.js': 'text/javascript' };
const compare = () => `<!doctype html><meta charset="utf-8"><style>
  @font-face { font-family: A; src: url(/public/fonts/atkinson-hyperlegible-next-latin.woff2) format("woff2"); font-weight: 200 800; }
  body { margin: 0; padding: 28px; background: #EEEFEA; color: #1A1C23; font: 14px/1.3 A, sans-serif; }
  h1 { font-size: 22px; margin: 0 0 4px; } p { margin: 0 0 18px; color: #4C4F58; }
  .grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; }
  .c { background: #fff; border-radius: 12px; padding: 10px 8px 8px; display: grid; gap: 6px; justify-items: center; }
  .pair { display: flex; gap: 14px; align-items: center; } svg { width: 32px; height: 32px; }
  .old { color: #7D7F86; } small { font-size: 11px; color: #4C4F58; text-align: center; }
  .k { display: flex; gap: 24px; margin-bottom: 14px; font-weight: 700; } .k span:first-child { color: #7D7F86; }
</style><h1>Before and after</h1><p>Left of each pair: the previous icon. Right: the new drawing, same name, same size (32 px).</p>
<div class="k"><span>Before</span><span>After</span></div>
<div class="grid">${beforeIds.map((id) => `<div class="c"><div class="pair"><svg class="old" viewBox="0 0 24 24"><use href="/__before.svg#i-${id}"/></svg><svg viewBox="0 0 24 24"><use href="/src/ui/icons/sprite.svg#i-${id}"/></svg></div><small>${id}</small></div>`).join('')}</div>`;

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/__before.svg') { res.setHeader('content-type', 'image/svg+xml'); return res.end(before); }
  if (url === '/__compare') { res.setHeader('content-type', 'text/html'); return res.end(compare()); }
  const file = path.join(root, url);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', TYPES[path.extname(file)] ?? 'application/octet-stream');
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});

// A tall page captured in one go repeats its top once the image passes the GPU texture limit
// (about 16k device pixels), so it is captured in bands and stitched.
async function fullPage(page, file, width, scale) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const BAND = 3000, parts = [];
  for (let y = 0; y < height; y += BAND) {
    const h = Math.min(BAND, height - y);
    parts.push({ input: await page.screenshot({ clip: { x: 0, y, width, height: h }, fullPage: true, type: 'png' }), left: 0, top: y * scale });
  }
  await sharp({ create: { width: width * scale, height: height * scale, channels: 3, background: '#ffffff' } }).composite(parts).jpeg({ quality: 70, mozjpeg: true }).toFile(file);
}

const shots = [
  ['phone-light', 390, 'light', ''], ['phone-night', 390, 'night', ''], ['desktop-light', 1440, 'light', ''], ['desktop-night', 1440, 'night', ''],
  ['phone-light-text200', 390, 'light', 'double'], ['desktop-night-text200', 1440, 'night', 'double']
];
for (const [name, width, theme, text] of shots) {
  const scale = width < 800 && !text ? 2 : 1; // a phone page at 200% text runs past the JPEG height limit at 2x
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: scale });
  await page.goto(`${base}/docs/design/round2/icons/specimen.html?theme=${theme}${text ? `&text=${text}` : ''}`);
  await page.waitForSelector('body[data-ready]');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await fullPage(page, `${out}/specimen-${name}.jpg`, width, scale);
  await page.close();
}
const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });
await page.goto(`${base}/__compare`);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/before-after.jpg`, fullPage: true, type: 'jpeg', quality: 70 });
await browser.close();
server.close();
console.log(`${shots.length + 1} screenshots in ${out}`);
