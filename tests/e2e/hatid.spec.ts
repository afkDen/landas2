import AxeBuilder from '@axe-core/playwright';
import { neon } from '@neondatabase/serverless';
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { existsSync, mkdirSync } from 'node:fs';

/**
 * Hatid safe walk in real browsers (SPEC AC20, AC30) @hatid
 * A signed-in walker plans a walk and shares it; a second browser with no account opens the link, sees the walk and
 * the walker's dot move; the walker stops sharing, or walks to the end, and the contact reads which, with the time,
 * while the server keeps no position. Positions are checked to leave
 * the walker's browser sealed, and the link key never reaches the server. Needs the Neon dev branch and a build.
 */
type Point = [number, number];
declare global {
  interface Window {
    trail: Point[];
    walkTo: (points: Point[], interval?: number) => void;
    sentBodies: string[];
    requested: string[];
  }
}

const evidenceDir = 'docs/evidence/hatid';
mkdirSync(evidenceDir, { recursive: true });
// Words a walker or contact must never see on these screens (outside More info).
const technical = /\b(segment|node|osm|api|server error|token|cipher\w*|encrypt\w*|session|gps|coordinates?|eta|id)\b|\d+\s?%/i;

if (!process.env.DATABASE_URL_APP && existsSync('.env.local')) process.loadEnvFile('.env.local');
const sql = process.env.DATABASE_URL_UNPOOLED ? neon(process.env.DATABASE_URL_UNPOOLED) : null;

test.use({ geolocation: { longitude: 120.98196, latitude: 14.58937 }, permissions: ['geolocation'], serviceWorkers: 'block' });

function rnd(n: number) {
  return Math.floor(Math.random() * n);
}

/** The walker's phone: a scripted position feed every watcher hears, and a copy of what leaves the page. */
async function prepareWalker(page: Page) {
  await page.setExtraHTTPHeaders({ 'x-test-client-ip': `10.${rnd(250)}.${rnd(250)}.${rnd(250) + 1}` });
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      constructor(url: URL | string, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener('message', (e) => {
          const line = e.data?.value?.routes?.[0]?.geometry;
          if (line) window.trail = line;
        });
      }
    };
    window.sentBodies = [];
    window.requested = [];
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      window.requested.push(url);
      if (typeof init?.body === 'string') window.sentBodies.push(init.body);
      return realFetch(input, init);
    };
    const watchers: PositionCallback[] = [];
    let last: GeolocationPosition | null = null;
    navigator.geolocation.watchPosition = (success) => {
      watchers.push(success);
      if (last) setTimeout(() => success(last!), 0);
      return watchers.length;
    };
    navigator.geolocation.clearWatch = (id) => {
      watchers[id - 1] = () => {};
    };
    // `interval` keeps each fix's time after the last one (ms), so guidance takes every step in order.
    let clock = 0;
    window.walkTo = (points, interval = 0) => {
      for (const [longitude, latitude] of points) {
        clock = Math.max(Date.now(), clock + interval);
        last = { timestamp: clock, coords: { longitude, latitude, accuracy: 6, speed: 1.2 } } as GeolocationPosition;
        for (const w of watchers) w(last);
      }
    };
    Object.defineProperty(navigator, 'wakeLock', {
      value: { request: async () => Object.assign(new EventTarget(), { release: async () => {} }) },
    });
    Object.defineProperty(window, 'speechSynthesis', {
      value: Object.assign(new EventTarget(), { getVoices: () => [], speak: () => {}, cancel: () => {} }),
    });
  });
}

async function sizeFor(page: Page, info: TestInfo) {
  // Evidence at 360 px (the smallest common Android width) and 1440 px.
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 780 });
}

async function shot(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const size = info.project.name === 'phone' ? '360' : '1440';
  await page.screenshot({ path: `${evidenceDir}/${name}-${size}.png`, fullPage: true });
}

async function checkScreen(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`)).toEqual([]);
  const text = await page.locator('main').evaluate((main) => {
    const clone = main.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-disclosure], script, style, input').forEach((n) => n.remove());
    return clone.innerText;
  });
  expect(text).not.toMatch(technical);
  expect(await page.locator('main :is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
}

async function makeAccount(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await page.goto('/signin');
  await page.getByRole('button', { name: 'Make an account' }).click();
  await page.getByRole('button', { name: 'I saved my codes' }).click();
  await expect(page).toHaveURL(/\/account$/);
  return (await page.getByTestId('handle').innerText()).trim();
}

async function planWalk(page: Page) {
  await page.goto('/plan?profile=standard');
  const to = page.getByRole('group', { name: 'To', exact: true });
  await to.getByRole('combobox').fill('Quiapo Church');
  await to.getByRole('option').first().click();
  await page.getByText('Use my location').click();
  await page.getByRole('link', { name: 'View walk' }).click({ timeout: 20000 });
  await expect(page.getByText('Start directions')).toBeVisible();
  await page.waitForFunction(() => Array.isArray(window.trail) && window.trail.length > 4);
}

async function openViewer(browser: Browser, link: string, info: TestInfo, night = false) {
  const context = await browser.newContext({
    viewport: info.project.name === 'phone' ? { width: 360, height: 780 } : { width: 1440, height: 900 },
    serviceWorkers: 'block',
  });
  const viewer = await context.newPage();
  const sent: string[] = [];
  viewer.on('request', (r) => sent.push(r.url()));
  const url = new URL(link);
  if (night) url.searchParams.set('theme', 'night');
  await viewer.goto(url.toString());
  return { viewer, context, sent };
}

test('a walker shares a walk, a contact follows it live with no account, and sees it end @hatid', async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  await prepareWalker(page);
  await sizeFor(page, info);
  let handle = '';
  try {
    handle = await makeAccount(page);
    await planWalk(page);
    const trail = await page.evaluate(() => window.trail);
    await page.evaluate((p) => window.walkTo([p]), trail[0]!);

    // The walk screen offers Hatid; the start sheet says what is shared and for how long, and that it is no 911.
    await page.getByRole('link', { name: 'Share with Hatid' }).click();
    await expect(page.getByRole('heading', { name: 'Share your walk with Hatid (safe-walk sharing)' })).toBeVisible();
    await expect(page.getByText('Anyone with the link can see where you are')).toBeVisible();
    await expect(page.getByText('In an emergency, call 911.')).toBeVisible();
    await checkScreen(page);
    await shot(page, info, '01-start');
    // No name: a plain error, focus on the field.
    await page.getByLabel('Your name').fill('');
    await page.getByRole('button', { name: 'Share my walk' }).click();
    await expect(page.getByText('Add your name so your contacts know who is walking.')).toBeVisible();
    await page.getByLabel('Your name').fill('Ana');
    await page.getByRole('button', { name: 'Share my walk' }).click();

    // Live share: the link, who opened it, how to stop. The status line shows on other screens.
    await expect(page.getByRole('heading', { name: 'Your walk is shared' })).toBeVisible({ timeout: 20_000 });
    const link = await page.getByLabel('Your Hatid link').inputValue();
    expect(link).toMatch(/\/h\/[A-Za-z0-9_-]{22}#k=[A-Za-z0-9_-]{43}$/);
    const key = link.split('#k=')[1]!;
    const sid = link.split('/h/')[1]!.split('#')[0]!;
    await expect(page.getByText('No one has opened your link yet.')).toBeVisible({ timeout: 20_000 });
    await checkScreen(page);
    await shot(page, info, '02-shared');

    // The key never left the walker's page except inside the link itself; positions leave only sealed.
    const leaked = await page.evaluate(
      ([k]) => window.sentBodies.some((b) => b.includes(k!)) || window.requested.some((u) => u.includes(k!)),
      [key],
    );
    expect(leaked).toBe(false);
    const bodies = await page.evaluate(() => window.sentBodies.join('\n'));
    expect(bodies).not.toMatch(/120\.98|14\.58|14\.59|Quiapo|"Ana"/);
    if (sql) {
      const [row] = await sql`select ciphertext, route_ciphertext from hatid_sessions where id = ${sid}`;
      expect(row?.ciphertext).toBeTruthy();
      expect(JSON.stringify(row)).not.toMatch(/120\.98|14\.5|Quiapo|Ana/);
    }

    // A contact opens the link in another browser, signed out.
    const { viewer, context, sent } = await openViewer(browser, link, info);
    await expect(viewer.getByRole('heading', { name: 'Ana is walking to Quiapo Church.' })).toBeVisible({ timeout: 20_000 });
    await expect(viewer.getByText(/Should arrive around \d{1,2}:\d{2} [ap]m\./)).toBeVisible();
    await expect(viewer.getByText('Updated just now')).toBeVisible();
    await expect(viewer.getByRole('link', { name: 'Call 911' })).toHaveAttribute('href', 'tel:911');
    expect(sent.every((u) => !u.includes(key))).toBe(true);
    const map = viewer.getByRole('img', { name: /Map of Ana's walk to Quiapo Church/ });
    const first = await map.getAttribute('data-at');
    expect(first).toBeTruthy();
    await checkScreen(viewer);
    await shot(viewer, info, '03-viewer');

    // The walker moves along the walk; the contact's dot follows.
    const ahead = trail[Math.min(trail.length - 1, Math.floor(trail.length / 2))]!;
    await page.evaluate((p) => window.walkTo([p]), ahead);
    await expect.poll(() => map.getAttribute('data-at'), { timeout: 40_000 }).not.toBe(first);
    const moved = (await map.getAttribute('data-at'))!.split(',').map(Number);
    expect(Math.abs(moved[0]! - ahead[1]) + Math.abs(moved[1]! - ahead[0])).toBeLessThan(0.0002);
    await expect(page.getByText('One person has opened your link.')).toBeVisible({ timeout: 40_000 });

    // Night display for the contact (evidence).
    const night = await openViewer(browser, link, info, true);
    await expect(night.viewer.getByRole('heading', { name: 'Ana is walking to Quiapo Church.' })).toBeVisible({ timeout: 20_000 });
    await checkScreen(night.viewer);
    await shot(night.viewer, info, '04-viewer-night');
    await night.context.close();

    // A broken link says so plainly, without asking for anything.
    const broken = await context.newPage();
    await broken.goto(link.split('#')[0]!);
    await expect(broken.getByRole('heading', { name: 'This link is not complete' })).toBeVisible();
    await broken.close();

    // Status line on another screen.
    await page.goto('/settings');
    await expect(page.getByRole('link', { name: /Hatid \(safe-walk sharing\) is on/ })).toBeVisible();
    await page.getByRole('link', { name: /Hatid \(safe-walk sharing\) is on/ }).click();

    // Stop sharing: asked once, then the contact sees that it ended and the server holds nothing.
    await page.getByRole('button', { name: 'Stop sharing' }).click();
    const dialog = page.getByRole('dialog', { name: 'Stop sharing your walk?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Stop sharing' }).click();
    await expect(page.getByRole('heading', { name: 'Hatid is off' })).toBeVisible({ timeout: 20_000 });
    await checkScreen(page);
    await shot(page, info, '05-stopped');
    if (sql) {
      expect((await sql`select count(*)::int as n from hatid_sessions where id = ${sid}`)[0]!.n).toBe(0);
      const [kept] = await sql`select reason from hatid_ended where id = ${sid}`;
      expect(kept?.reason).toBe('stopped');
    }
    // The contact is told the walker turned it off, and when; LANDAS does not claim to know more.
    await expect(viewer.getByRole('heading', { name: /^Ana stopped sharing the walk at \d{1,2}:\d{2} [ap]m\.$/ })).toBeVisible({
      timeout: 40_000,
    });
    await expect(viewer.getByText('LANDAS does not know how the walk ended.')).toBeVisible();
    await checkScreen(viewer);
    await shot(viewer, info, '06-viewer-ended');
    if (sql) await sql`delete from hatid_ended where id = ${sid}`;
    await context.close();
  } finally {
    if (sql && handle) await sql`delete from users where handle = ${handle}`;
  }
});

test('the walker arrives; a contact watching in another browser is told the time, and the walker that sharing stopped @hatid', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(240_000);
  await prepareWalker(page);
  await sizeFor(page, info);
  let handle = '';
  let sid = '';
  try {
    handle = await makeAccount(page);
    await planWalk(page);
    const trail = await page.evaluate(() => window.trail);
    await page.evaluate((p) => window.walkTo([p]), trail[0]!);
    await page.getByRole('link', { name: 'Share with Hatid' }).click();
    await page.getByLabel('Your name').fill('Tatay');
    await page.getByRole('button', { name: 'Share my walk' }).click();
    await expect(page.getByRole('heading', { name: 'Your walk is shared' })).toBeVisible({ timeout: 20_000 });
    const link = await page.getByLabel('Your Hatid link').inputValue();
    sid = link.split('/h/')[1]!.split('#')[0]!;

    const { viewer, context } = await openViewer(browser, link, info);
    await expect(viewer.getByRole('heading', { name: 'Tatay is walking to Quiapo Church.' })).toBeVisible({ timeout: 20_000 });

    // Back to the walk, directions on, and the whole way to the door: a fix about every 5 meters, then a last one
    // at the door a moment later (guidance waits a second there before it says the walk is done).
    await page.getByRole('link', { name: 'Back to your walk' }).click();
    await page.getByText('Start directions').click();
    await expect(page.getByText(/to go$/)).toBeVisible({ timeout: 20_000 });
    await page.evaluate(() => {
      const fixes: Array<[number, number]> = [];
      for (const [i, [x, y]] of window.trail.entries()) {
        const [a, b] = window.trail[i - 1] ?? [x, y];
        const n = Math.ceil((Math.hypot(x - a, y - b) * 110000) / 5);
        for (let j = 1; j <= n; j++) fixes.push([a + ((x - a) * j) / n, b + ((y - b) * j) / n]);
      }
      fixes.push(window.trail.at(-1)!);
      window.walkTo(fixes, 1);
    });
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.walkTo([window.trail.at(-1)!], 1));
    await expect(page.getByText('You’ve arrived.')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Hatid (safe-walk sharing) is off. People with your link now see that you arrived.')).toBeVisible({
      timeout: 20_000,
    });

    // The contact, still on the page, is told the walker arrived and when: not "no longer shared".
    await expect(viewer.getByRole('heading', { name: /^Tatay arrived at \d{1,2}:\d{2} [ap]m\.$/ })).toBeVisible({ timeout: 40_000 });
    await expect(viewer.getByText('Sharing stopped at the end of the walk. You can close this page.')).toBeVisible();
    await expect(viewer.getByRole('heading', { name: 'This walk is no longer shared.' })).toHaveCount(0);
    await checkScreen(viewer);

    // Someone who opens the link only now (from the arrival message) reads the same, with the name.
    const late = await context.newPage();
    await late.goto(link);
    await expect(late.getByRole('heading', { name: /^Tatay arrived at \d{1,2}:\d{2} [ap]m\.$/ })).toBeVisible({ timeout: 20_000 });
    await late.close();

    // The server holds the end only: no share row, no position, no route.
    if (sql) {
      expect((await sql`select count(*)::int as n from hatid_sessions where id = ${sid}`)[0]!.n).toBe(0);
      const [kept] = await sql`select * from hatid_ended where id = ${sid}`;
      expect(kept?.reason).toBe('arrived');
      expect(Object.keys(kept!).sort()).toEqual(['ended_at', 'id', 'name_ciphertext', 'purge_at', 'reason']);
      expect(JSON.stringify(kept)).not.toMatch(/120\.98|Quiapo|Tatay/);
    }
    await context.close();
  } finally {
    if (sql && handle) await sql`delete from users where handle = ${handle}`;
    if (sql && sid) await sql`delete from hatid_ended where id = ${sid}`;
  }
});

test('the start sheet works in the night display and at 200% text @hatid', async ({ page }, info) => {
  test.setTimeout(120_000);
  await prepareWalker(page);
  await sizeFor(page, info);
  let handle = '';
  try {
    handle = await makeAccount(page);
    await planWalk(page);
    await page.goto('/?theme=night');
    await page.evaluate(() => localStorage.setItem('landas.display.v1', JSON.stringify({ theme: 'night', doubleText: true })));
    // A walk lives in memory only, so plan it again in this display.
    await planWalk(page);
    await page.getByRole('link', { name: 'Share with Hatid' }).click();
    await expect(page.getByRole('heading', { name: 'Share your walk with Hatid (safe-walk sharing)' })).toBeVisible();
    await checkScreen(page);
    await shot(page, info, '07-start-night-200');
  } finally {
    if (sql && handle) await sql`delete from users where handle = ${handle}`;
  }
});

test('signed out, Hatid asks to sign in first; an unknown link says the walk is not shared @hatid', async ({ page }, info) => {
  await sizeFor(page, info);
  await page.goto('/hatid/new');
  await expect(page.getByRole('heading', { name: 'Sign in to share your walk' })).toBeVisible();
  await checkScreen(page);
  await page.goto('/h/AAAAAAAAAAAAAAAAAAAAAA#k=' + 'A'.repeat(43));
  await expect(page.getByRole('heading', { name: 'This walk is no longer shared.' })).toBeVisible({ timeout: 20_000 });
  await checkScreen(page);
  // No list of shares anywhere.
  const res = await page.request.get('/api/hatid');
  expect([404, 405]).toContain(res.status());
});
