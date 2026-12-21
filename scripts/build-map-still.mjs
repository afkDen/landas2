#!/usr/bin/env node
/**
 * Draws the map's first view (src/map/start.ts) as pictures, with the app's own map, so a first visit shows the map
 * before the map code has arrived. Run it again whenever the map style, its colours, the start view or the published
 * street data change:
 *
 *   npx vite build && npx vite preview --port 3110      (with VITE_DATA_BASE_URL set to the published data)
 *   node scripts/build-map-still.mjs http://localhost:3110
 *
 * Writes public/map/start/<light>[-contrast][-wide].avif: 480x480 at two dots per pixel for phones, 1600x1100 at one
 * for larger screens. Both are centred on the start, which is how the page places them.
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const base = process.argv[2] ?? 'http://localhost:3110';
const only = process.argv[3];
const OUT = 'public/map/start';
// 21 March 2027 in Manila: noon and a few minutes before sunset, so the light matches the picture's name.
const NOON = '2027-03-21T12:00:00+08:00';
const DUSK = '2027-03-21T18:00:00+08:00';
const LIGHTS = [
  { name: 'light', query: 'theme=light&night=off', at: NOON },
  { name: 'dusk', query: 'theme=light&night=off', at: DUSK },
  { name: 'dark', query: 'theme=dark&night=off', at: NOON },
  { name: 'night', query: 'theme=night&night=on', at: '2027-03-21T21:00:00+08:00' },
  { name: 'light-contrast', query: 'theme=light&night=off&contrast=high', at: NOON },
  { name: 'dark-contrast', query: 'theme=dark&night=off&contrast=high', at: NOON },
  { name: 'night-contrast', query: 'theme=night&night=on&contrast=high', at: '2027-03-21T21:00:00+08:00' },
];
const SIZES = [
  { suffix: '', width: 480, height: 480, viewport: { width: 480, height: 1000 }, dots: 2, quality: 50 },
  { suffix: '-wide', width: 1600, height: 1100, viewport: { width: 1700, height: 1200 }, dots: 1, quality: 52 },
];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
for (const size of SIZES) {
  for (const light of LIGHTS) {
    const name = `${light.name}${size.suffix}`;
    if (only && only !== name) continue;
    const context = await browser.newContext({
      viewport: size.viewport, deviceScaleFactor: size.dots, reducedMotion: 'reduce', serviceWorkers: 'block',
      colorScheme: light.name.startsWith('dark') ? 'dark' : 'light',
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date(light.at));
    // Only what is always true of this corner: no live weather, no reports.
    await page.route('**/api/**', (r) => r.fulfill({ status: 404, body: '' }));
    await page.goto(`${base}/?${light.query}`);
    await page.addStyleTag({
      content: `.map-shell, .map-shell-map { z-index: 2147483000 !important; }
        .map-shell-map { position: fixed !important; inset: 0 !important; }
        .home-map > .map-canvas.maplibregl-map { position: fixed !important; inset: auto !important; left: 0 !important; top: 0 !important;
          width: ${size.width}px !important; height: ${size.height}px !important; opacity: 1 !important; }
        .r2-sheet, .r2-panel, .map-still, .map-shell-chip, .map-shell-fabs, .map-notice, .maplibregl-control-container, .app-nav { display: none !important; }`,
    });
    await page.waitForSelector('[data-testid="map"][data-idle="true"]', { timeout: 60_000 });
    // The crossings are worked out once the streets are in, then drawn; wait for that second rest too.
    await page.waitForTimeout(2500);
    await page.waitForSelector('[data-testid="map"][data-idle="true"]');
    const box = await page.locator('.maplibregl-canvas').boundingBox();
    if (Math.round(box.width) !== size.width || Math.round(box.height) !== size.height) throw new Error(`${name}: the map is ${box.width}x${box.height}`);
    const png = await page.screenshot({ clip: { x: box.x, y: box.y, width: size.width, height: size.height } });
    const file = await sharp(png).avif({ quality: size.quality, effort: 9, chromaSubsampling: '4:4:4' }).toFile(`${OUT}/${name}.avif`);
    console.log(`${name}.avif ${file.width}x${file.height} ${(file.size / 1024).toFixed(1)} KB`);
    await context.close();
  }
}
await browser.close();
