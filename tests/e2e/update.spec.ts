import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Moving to a new version. A small server hands out the built app and can pretend that a new build went live, by
 * changing one line of the service worker.
 */
const dist = resolve(process.env.E2E_DIST ?? 'dist');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
let server: Server;
let home = '';
let build = 1;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path.startsWith('/api/')) return void res.writeHead(404).end();
    const file = join(dist, path);
    const found = path !== '/' && existsSync(file) && statSync(file).isFile() ? file : join(dist, 'index.html');
    res.writeHead(200, { 'content-type': TYPES[extname(found)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    if (path === '/sw.js') return void res.end(`${readFileSync(found, 'utf8')}\nself.build = ${build};`);
    createReadStream(found).pipe(res);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  home = `http://localhost:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => void server.close());

const ready = (page: Page) => page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 30_000 });
const waiting = (page: Page) => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);
/** A new build goes live and this browser downloads it. */
async function publish(page: Page) {
  build += 1;
  await page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())!.update()));
  await expect.poll(() => waiting(page), { timeout: 30_000 }).toBe(true);
}

test.describe('@update new versions', () => {
  test.describe.configure({ mode: 'serial', timeout: 90_000 });

  test('@update a new version starts at the next opening, with another quiet tab open', async ({ page, context }) => {
    await page.goto(`${home}/you`);
    await ready(page);
    const other = await context.newPage();
    await other.goto(`${home}/help`);
    await publish(page);

    const otherReloads = other.waitForEvent('load');
    await page.reload();
    await otherReloads;
    await expect(page.getByRole('heading', { level: 1, name: 'You' })).toBeVisible();
    await expect(other.getByRole('heading', { level: 1 })).toBeVisible();
    await expect.poll(() => waiting(page)).toBe(false);
  });

  test('@update a tab with a form keeps the old version until the form is closed', async ({ page, context }) => {
    await page.goto(`${home}/you`);
    await ready(page);
    const form = await context.newPage();
    await form.goto(`${home}/signin`);
    // A mark on the page itself: it is gone after any reload.
    await form.evaluate(() => void document.body.setAttribute('data-kept', ''));
    await publish(page);

    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'You' })).toBeVisible();
    expect(await waiting(page)).toBe(true);
    await expect(form.locator('body[data-kept]')).toHaveCount(1);

    await form.close();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'You' })).toBeVisible();
    await expect.poll(() => waiting(page)).toBe(false);
  });

  test('@update a version that never asks is replaced once', async ({ page }) => {
    await page.goto(`${home}/you`);
    await ready(page);
    await page.evaluate(() => caches.delete('landas-switches-itself'));
    build += 1;
    const reloads = page.waitForEvent('load');
    await page.evaluate(() => void navigator.serviceWorker.getRegistration().then((r) => r!.update()));
    await reloads;
    await expect(page.getByRole('heading', { level: 1, name: 'You' })).toBeVisible();
    expect(await waiting(page)).toBe(false);
  });
});
