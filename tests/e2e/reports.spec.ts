import AxeBuilder from '@axe-core/playwright';
import { neon } from '@neondatabase/serverless';
import { expect, test, type CDPSession, type Page, type TestInfo } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';

/**
 * Problem reports in a real browser (AC14, AC15, AC16, AC30): a one-tap pin while walking, finishing it after
 * arrival with a photo whose location data never leaves the phone and whose face is covered, the honest answer when
 * photos can't be stored, and the post-trip question. Needs the Neon dev branch and `npm run build`.
 */
type Point = [number, number];
declare global {
  interface Window {
    trail: Point[];
    watches: number;
    fixes: (points: Point[], interval?: number) => void;
    sentPhoto?: { type: string; b64: string };
  }
}

const evidenceDir = 'docs/evidence/reports';
mkdirSync(evidenceDir, { recursive: true });
const portrait = 'tests/e2e/fixtures/portrait-with-gps.jpg';
// Words a walker must never see on these screens (VOICE.md, src/i18n/banned-terms.json covers the rest in unit tests).
const technical = /\b(hazard|exif|gps|metadata|blob|upload(ed)?|api|server|moderat\w*|trust|weight|score|segment|node|osm|id)\b|\d+\s?%/i;

if (!process.env.DATABASE_URL_APP && existsSync('.env.local')) process.loadEnvFile('.env.local');
const sql = process.env.DATABASE_URL_APP ? neon(process.env.DATABASE_URL_APP) : null;

test.use({
  geolocation: { longitude: 120.98196, latitude: 14.58937 },
  permissions: ['geolocation'],
  serviceWorkers: 'block',
});

test.beforeEach(async ({ page }) => {
  const ip = `10.${rnd(250)}.${rnd(250)}.${rnd(250) + 1}`;
  await page.setExtraHTTPHeaders({ 'x-test-client-ip': ip });
  await page.addInitScript(() => {
    // Observe the real router's reply to learn the walked line. Never substitute a route fixture.
    window.Worker = class extends Worker {
      constructor(url: URL | string, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener('message', (e) => {
          const line = e.data?.value?.routes?.[0]?.geometry;
          if (line) window.trail = line;
        });
      }
    };
    // Keep a copy of the exact photo body the page hands to the network (Chromium does not expose Blob bodies).
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (init?.method === 'PUT' && /\/photo$/.test(url) && init.body instanceof Blob) {
        const bytes = new Uint8Array(await init.body.arrayBuffer());
        let bin = '';
        for (const b of bytes) bin += String.fromCharCode(b);
        window.sentPhoto = { type: init.body.type || new Headers(init.headers).get('content-type') || '', b64: btoa(bin) };
      }
      return realFetch(input, init);
    };
    window.watches = 0;
    let now = Date.now();
    const actual = Date.now;
    Date.now = () => Math.max(now, actual());
    Object.defineProperty(navigator, 'wakeLock', {
      value: { request: async () => Object.assign(new EventTarget(), { release: async () => {} }) },
    });
    Object.defineProperty(window, 'speechSynthesis', {
      value: Object.assign(new EventTarget(), { getVoices: () => [], speak: () => {}, cancel: () => {} }),
    });
    navigator.geolocation.watchPosition = (success) => {
      window.watches++;
      window.fixes = (points, interval = 1000) => {
        for (const [longitude, latitude] of points) {
          now = Date.now() + interval;
          success({ timestamp: now, coords: { longitude, latitude, accuracy: 4, speed: 1 } } as GeolocationPosition);
        }
      };
      return 1;
    };
    navigator.geolocation.clearWatch = () => {
      window.watches--;
    };
  });
});

function rnd(n: number) {
  return Math.floor(Math.random() * n);
}

async function shot(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForTimeout(250); // let the step's 6 px rise settle
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${evidenceDir}/${name}-${info.project.name}.png`, fullPage: true });
}

async function checkScreen(page: Page) {
  // Measure contrast on the settled screen, not halfway through a step's fade-in.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`)).toEqual([]);
  // Only the walker-facing text: "More info" and "Why?" panels may explain more.
  const text = await page.locator('main').evaluate((main) => {
    const clone = main.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-disclosure], script, style').forEach((n) => n.remove());
    return clone.innerText;
  });
  expect(text).not.toMatch(technical);
  // At most one primary action on a screen.
  expect(await page.locator('main :is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
}

const handleOf = async (p: Page) => (await p.getByTestId('handle').innerText()).trim();

async function makeAccount(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true,
    },
  });
  await page.goto('/signin');
  await page.getByRole('button', { name: 'Make an account' }).click();
  await page.getByRole('button', { name: 'I saved my codes' }).click();
  await expect(page).toHaveURL(/\/account$/);
  return cdp;
}

async function planWalk(page: Page) {
  await page.goto('/plan?profile=standard');
  const to = page.getByRole('group', { name: 'To', exact: true });
  await to.getByRole('combobox').fill('Quiapo Church');
  await to.getByRole('option').first().click();
  await page.getByText('Use my location').click();
  await page.getByRole('link', { name: 'View walk' }).click({ timeout: 20000 });
  await expect(page.getByText('Start directions')).toBeVisible();
}

/**
 * Walks the trail from vertex `from` to vertex `to` in steps of about a metre, 200 ms apart, so the page clock stays
 * within the server's five-minute allowance for a pin's time.
 */
async function walk(page: Page, from: number, to: number) {
  await page.evaluate(
    ([from, to]: [number, number]) => {
      const t = window.trail;
      for (let i = Math.max(1, from); i <= Math.min(to, t.length - 1); i++) {
        const [a, b] = t[i - 1]!, [x, y] = t[i]!;
        const n = Math.ceil(Math.hypot(x - a, y - b) * 110000);
        for (let j = 1; j <= n; j++) window.fixes([[a + ((x - a) * j) / n, b + ((y - b) * j) / n]], 200);
      }
    },
    [from, to] as [number, number],
  );
}

/**
 * Fine detail inside a box of an image, read by the browser's own decoder: the mean luminance step between
 * neighbouring pixels. Eyes, mouth and skin texture give large steps; a cover leaves only gentle gradients.
 */
function detail(page: Page, bytes: Buffer, type: string, box: [number, number, number, number]) {
  return page.evaluate(
    async ({ b64, type, box }) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bin], { type }));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const g = c.getContext('2d')!;
      g.drawImage(bmp, 0, 0);
      const [x, y, w, h] = box.map((v, i) => Math.round(v * (i % 2 ? bmp.height : bmp.width)));
      const d = g.getImageData(x!, y!, w!, h!).data;
      const lum = (i: number) => 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
      let sum = 0, n = 0;
      for (let row = 0; row < h!; row++) {
        for (let col = 0; col < w! - 1; col++) {
          const i = (row * w! + col) * 4;
          sum += Math.abs(lum(i + 4) - lum(i));
          if (row < h! - 1) sum += Math.abs(lum(i + w! * 4) - lum(i));
          n += row < h! - 1 ? 2 : 1;
        }
      }
      return { width: bmp.width, height: bmp.height, step: sum / n };
    },
    { b64: bytes.toString('base64'), type, box },
  );
}

// Eyes, nose and mouth of the fixture portrait, as fractions of the image.
const FACE: [number, number, number, number] = [0.56, 0.24, 0.12, 0.12];

test.describe.configure({ mode: 'serial' });

test('@reports pin while walking, finish after arrival with a covered photo, then one question about the walk', async ({ page }, info) => {
  test.skip(!sql, 'needs the dev database');
  test.setTimeout(240_000);
  await makeAccount(page);
  const [walker] = await sql!`select id from users where handle = ${await handleOf(page)}`;
  await planWalk(page);

  // Someone else reported a problem on this street earlier: the walker may be asked about it after arrival.
  const trail = await page.evaluate(() => window.trail);
  const mid = trail[Math.floor(trail.length / 2)]!;
  const [other] = await sql!`insert into users (handle, trust, created_at)
    values (${'e2e_' + Math.random().toString(36).slice(2, 10)}, 10, now() - interval '30 days') returning id`;
  const [seeded] = await sql!`insert into reports (reporter_id, category, tier, status, geom, expires_at)
    values (${other!.id}, 'light_out', 'temporary', 'unconfirmed', st_setsrid(st_makepoint(${mid[0]}, ${mid[1]}), 4326),
      now() + interval '24 hours') returning id`;

  try {
    await page.getByText('Start directions').click();
    await expect.poll(() => page.evaluate(() => window.watches)).toBe(1);
    await page.evaluate(() => window.fixes([window.trail[0]!]));
    await expect(page.getByText(/to go$/)).toBeVisible();
    const third = Math.floor(trail.length / 3);
    await walk(page, 1, third);

    // One tap: place and time are saved, directions keep going, nothing is spoken over them.
    await page.getByRole('button', { name: 'Pin a problem' }).click();
    await expect(page.getByText('Pinned. Finish it after you arrive.')).toBeVisible();
    await expect(page.getByText(/to go$/)).toBeVisible();
    await shot(page, info, '01-walking-pinned');

    await walk(page, third + 1, trail.length - 1);
    await page.evaluate(() => window.fixes([window.trail.at(-1)!]));
    await expect(page.getByText('You’ve arrived.')).toBeVisible();
    await expect(page.getByText('You pinned a problem on the way.')).toBeVisible();

    // After arrival: at most two yes/no questions, only about problems on the streets just walked.
    const question = page.getByRole('region', { name: 'A quick question' });
    // Reports still waiting for a check come first, so the one seeded above is asked about first.
    await expect(question.getByText('Was a street light out on your walk?')).toBeVisible({ timeout: 20000 });
    expect(await page.getByRole('button', { name: 'Yes', exact: true }).count()).toBe(1);
    await checkScreen(page);
    await shot(page, info, '02-arrived-question');
    await question.getByText('Why are we asking?').click();
    await expect(question.getByText(/only count answers from people who passed by/)).toBeVisible();
    // The phone and desktop runs walk the same street at once, so the light may be either run's seeded report.
    const answered = page.waitForResponse((r) => /\/api\/reports\/[0-9a-f-]{36}\/votes$/.test(r.url()));
    await question.getByRole('button', { name: 'Yes', exact: true }).click();
    const vote = await answered;
    expect(vote.status()).toBe(200);
    const votedOn = vote.url().split('/').at(-2)!;
    // Other live reports on this street (from other test runs) may give a second question; never a third.
    const thanks = question.getByText('Thanks. This helps the next person walking here.');
    if (!(await thanks.isVisible())) {
      await expect(question.getByRole('button', { name: 'Not sure' })).toBeVisible();
      await question.getByRole('button', { name: 'Not sure' }).click();
    }
    await expect(thanks).toBeVisible();
    // A brand-new account has no say yet, so the answer is thanked but not stored (anti-abuse; THREAT_MODEL R2).
    expect(await sql!`select 1 from report_votes where report_id = ${votedOn}`).toHaveLength(0);

    // Finish the pin: what was in the way, then a photo.
    await page.getByRole('link', { name: 'Finish your report' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Finish your report' })).toBeVisible();
    await expect(page.getByText('Step 1 of 3')).toBeVisible();
    await expect(page.getByText('You pinned this while walking. What did you see?')).toBeVisible();
    await checkScreen(page);
    await shot(page, info, '03-finish-kind');
    await page.getByRole('button', { name: /Blocked sidewalk/ }).click();

    await expect(page.getByRole('heading', { name: 'Add a photo?' })).toBeFocused();
    await checkScreen(page);
    await shot(page, info, '04-finish-photo');
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add a photo' }).click();
    await (await chooser).setFiles(portrait);

    // The phone found and covered the face; the walker must still check and tick the box.
    await expect(page.getByRole('heading', { name: 'Check the photo' })).toBeVisible({ timeout: 60000 });
    await expect(page.getByText('We covered 1 face.')).toBeVisible();
    await checkScreen(page);
    await shot(page, info, '05-check-face-covered');
    await page.getByRole('button', { name: 'Use this photo' }).click();
    await expect(page.getByText('Tick the box to say you checked the photo.')).toBeVisible();
    await expect(page.getByRole('checkbox')).toBeFocused();
    // Paint one more cover with the keyboard, then undo it: both work without a pointer.
    const canvas = page.getByRole('application');
    await canvas.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByRole('checkbox', { name: "I checked. I can't see any face or plate number." }).check();
    await page.getByRole('button', { name: 'Use this photo' }).click();

    await expect(page.getByRole('heading', { name: 'Ready to send' })).toBeVisible();
    await expect(page.getByText('Step 3 of 3')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Your photo, with faces covered' })).toBeVisible();
    await checkScreen(page);
    await shot(page, info, '06-ready-to-send');

    // Send. Capture the exact bytes that leave the phone.
    const put = page.waitForRequest((r) => r.method() === 'PUT' && /\/api\/reports\/[^/]+\/photo$/.test(r.url()));
    await page.getByRole('button', { name: 'Send report' }).click();
    const request = await put;
    await expect.poll(() => page.evaluate(() => !!window.sentPhoto)).toBe(true);
    const captured = (await page.evaluate(() => window.sentPhoto))!;
    const sent = Buffer.from(captured.b64, 'base64');
    const type = request.headers()['content-type']!;
    expect(captured.type).toBe(type);
    expect(['image/webp', 'image/jpeg']).toContain(type);
    expect(sent.length).toBeLessThanOrEqual(300 * 1024);
    const original = readFileSync(portrait);
    expect(original.includes('Exif')).toBe(true); // the fixture does carry a location
    for (const marker of ['Exif', 'TestCam', 'Fixture 1', 'home address', 'GPS']) expect(sent.includes(marker)).toBe(false);

    // The face is covered in the bytes themselves: almost no detail is left where it was.
    const before = await detail(page, original, 'image/jpeg', FACE);
    const after = await detail(page, sent, type, FACE);
    expect([after.width, after.height]).toEqual([before.width, before.height]);
    expect(after.step).toBeLessThan(before.step * 0.3);

    // The report itself is stored. The photo is refused only when this deployment has no private photo store (503),
    // or when the phone and desktop runs pinned the same street at once and the merged report already holds the
    // other run's photo (409). Either way the screen says so plainly.
    const response = await (await request.response())!;
    await expect(page.getByRole('heading', { name: 'Report sent' })).toBeVisible();
    if (response.status() === 503 || response.status() === 409) {
      await expect(page.getByText("Your report was sent. The photo couldn't go with it.")).toBeVisible();
    } else {
      expect(response.status()).toBe(201);
      await expect(page.getByText('Your photo will show after a person checks it.')).toBeVisible();
    }
    await checkScreen(page);
    await shot(page, info, '07-report-sent');

    await page.getByRole('link', { name: 'My reports' }).click();
    await expect(page.getByRole('heading', { name: 'Sent reports' })).toBeVisible();
    await expect(page.getByText('Waiting for others nearby to check it.').or(page.getByText('On the map now.')).first()).toBeVisible();
    await checkScreen(page);
    await shot(page, info, '08-my-reports');
  } finally {
    // This walker's own reports are test data too: remove them so later runs ask about the seeded report first.
    // Only rows this walker sent: when the phone and desktop runs pin the same street, one run's pin joins the
    // other's report, and that report (and its photo) belongs to the other run's cleanup.
    const { del } = await import('@vercel/blob');
    if (walker) {
      const held = await sql!`select p.private_key from photos p join reports r on r.id = p.report_id
        where r.reporter_id = ${walker.id} and p.private_key is not null`;
      for (const p of held) await del(p.private_key, { token: process.env.BLOB_PRIVATE_READ_WRITE_TOKEN, abortSignal: AbortSignal.timeout(15_000) }).catch(() => undefined);
      await sql!`delete from reports where reporter_id = ${walker.id}`;
      await sql!`delete from users where id = ${walker.id}`;
    }
    await sql!`delete from reports where id = ${seeded!.id}`;
    await sql!`delete from users where id = ${other!.id}`;
  }
});

for (const theme of ['light', 'night'] as const) {
  test(`@reports finishing a pin reads well in the ${theme} theme and at 200% text`, async ({ page }, info) => {
    test.setTimeout(120_000);
    // The narrowest phones in use (360 px wide) on the phone run.
    if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 780 });
    await page.addInitScript((t) => {
      if (!localStorage.getItem('landas.display.v1')) localStorage.setItem('landas.display.v1', JSON.stringify({ theme: t }));
    }, theme);
    await page.goto('/report/new');
    await page.getByRole('radio', { name: 'Flooding' }).check();
    await page.getByRole('button', { name: /^Pin/ }).first().click();
    await page.getByRole('link', { name: 'Review pin' }).click();
    await expect(page.getByRole('heading', { name: 'Ready to send' })).toBeVisible();
    await checkScreen(page);
    await shot(page, info, `10-send-${theme}`);

    await page.getByRole('button', { name: 'Add a photo' }).click();
    await expect(page.getByRole('heading', { name: 'Add a photo?' })).toBeVisible();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Add a photo' }).click();
    await (await chooser).setFiles(portrait);
    await expect(page.getByRole('heading', { name: 'Check the photo' })).toBeVisible({ timeout: 60000 });
    await expect(page.getByText('We covered 1 face.')).toBeVisible();
    await checkScreen(page);
    await shot(page, info, `11-check-${theme}`);

    // Reduced motion: the step change does not animate.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const animation = await page.locator('.rp-section').first().evaluate((el) => getComputedStyle(el).animationName);
    expect(animation).toBe('none');

    // 200% text: everything still wraps inside the screen and axe stays clean.
    await page.evaluate((t) => localStorage.setItem('landas.display.v1', JSON.stringify({ theme: t, doubleText: true })), theme);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Ready to send' })).toBeVisible();
    await checkScreen(page);
    await shot(page, info, `12-send-200-${theme}`);
  });
}

test('@reports the review page is closed to walkers', async ({ page }, info) => {
  await page.goto('/moderation');
  await expect(page.getByText('Sign in with a moderator account to review reports.')).toBeVisible();
  await shot(page, info, '20-moderation-signed-out');
});

/**
 * The real photo path, end to end: a walker's covered photo lands in the private Blob store, then a moderator signed
 * in with a passkey approves one (copied to the public store, private copy deleted) and rejects another (deleted).
 * Needs the dev database, its owner role (to grant the moderator role, as `npm run db:bootstrap-admin` does) and the
 * private store token. Every blob and row it makes is removed at the end.
 */
test('@reports a moderator approves and rejects real photos from the private store', async ({ page, browser }, info) => {
  const owner = process.env.DATABASE_URL_UNPOOLED ? neon(process.env.DATABASE_URL_UNPOOLED) : null;
  const privateToken = process.env.BLOB_PRIVATE_READ_WRITE_TOKEN;
  const publicToken = process.env.BLOB_READ_WRITE_TOKEN;
  test.skip(!sql || !owner || !privateToken || !publicToken, 'needs the dev database, its owner role and both Blob stores');
  test.setTimeout(240_000);
  const { head, del } = await import('@vercel/blob');
  const exists = (path: string, token: string) => head(path, { token }).then(() => true, () => false);

  // Each run pins in its own spot so it never joins another run's report.
  const spot = { latitude: 14.6 + Math.random() * 0.01, longitude: 121.0 + Math.random() * 0.01 };
  await page.context().setGeolocation(spot);
  const users: string[] = [];
  const blobs: { path: string; token: string }[] = [];

  const modContext = await browser.newContext({
    baseURL: info.project.use.baseURL, viewport: page.viewportSize(), serviceWorkers: 'block', locale: 'en-US',
  });
  const mod = await modContext.newPage();
  try {
    await makeAccount(page);
    const [walker] = await sql!`select id from users where handle = ${await handleOf(page)}`;
    users.push(walker!.id);

    for (const kind of ['Construction', 'Street light out']) {
      await page.goto('/report/new');
      await page.getByRole('radio', { name: kind }).check();
      await page.getByRole('button', { name: /^Pin/ }).first().click();
      await page.getByRole('link', { name: 'Review pin' }).click();
      await page.getByRole('button', { name: 'Add a photo' }).click();
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Add a photo' }).click();
      await (await chooser).setFiles(portrait);
      await expect(page.getByText('We covered 1 face.')).toBeVisible({ timeout: 60000 });
      await page.getByRole('checkbox', { name: "I checked. I can't see any face or plate number." }).check();
      await page.getByRole('button', { name: 'Use this photo' }).click();
      const put = page.waitForResponse((r) => r.request().method() === 'PUT' && /\/photo$/.test(r.url()));
      await page.getByRole('button', { name: 'Send report' }).click();
      expect((await put).status()).toBe(201);
      await expect(page.getByRole('heading', { level: 1, name: 'Report sent' })).toBeVisible();
      await expect(page.getByText('Your photo will show after a person checks it.')).toBeVisible();
    }
    await shot(page, info, '30-report-sent-with-photo');

    // Both photos sit in the private store only, waiting for a person.
    const rows = await sql!`select p.id, p.private_key, r.category from photos p join reports r on r.id = p.report_id
      where r.reporter_id = ${walker!.id} and p.status = 'pending' order by r.category`;
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      blobs.push({ path: r.private_key, token: privateToken! });
      expect(await exists(r.private_key, privateToken!)).toBe(true);
    }
    const approveRow = rows.find((r) => r.category === 'construction')!;
    const rejectRow = rows.find((r) => r.category === 'light_out')!;

    // A moderator: a passkey account given the role by the owner, then signed in again (grants apply at sign-in).
    await mod.setExtraHTTPHeaders({ 'x-test-client-ip': `10.${rnd(250)}.${rnd(250)}.${rnd(250) + 1}` });
    await makeAccount(mod);
    const [moderator] = await sql!`select id from users where handle = ${await handleOf(mod)}`;
    users.push(moderator!.id);
    await owner!.transaction([
      owner!`insert into roles (user_id, role, psgc_code) values (${moderator!.id}, 'moderator', null)`,
      owner!`delete from sessions where user_id = ${moderator!.id}`,
    ]);
    await mod.goto('/signin');
    await mod.getByRole('button', { name: 'Sign in with passkey' }).click();
    await expect(mod).toHaveURL(/\/account$/);

    if (info.project.name === 'phone') await mod.setViewportSize({ width: 360, height: 780 });
    for (const theme of ['light', 'night'] as const) {
      await mod.evaluate((t) => localStorage.setItem('landas.display.v1', JSON.stringify({ theme: t })), theme);
      await mod.goto('/moderation');
      const item = mod.locator(`li[data-photo-id="${approveRow.id}"]`);
      // The photo is searched again here; the walker's cover leaves no face to find.
      await expect(item.getByText('No face found. Check for faces and plate numbers yourself too.')).toBeVisible({ timeout: 60000 });
      await expect(mod.locator(`li[data-photo-id="${rejectRow.id}"]`).getByRole('img')).toBeVisible();
      await checkScreen(mod);
      await shot(mod, info, `31-moderation-photos-${theme}`);
    }

    // Approve: copied to the public store under a new name, private copy deleted.
    const approve = mod.locator(`li[data-photo-id="${approveRow.id}"]`);
    await expect(approve.getByRole('button', { name: 'Approve photo' })).toBeDisabled();
    await approve.getByRole('checkbox').check();
    await approve.getByRole('button', { name: 'Approve photo' }).click();
    await expect(approve).toBeHidden();
    const [approved] = await sql!`select status, private_key, public_url from photos where id = ${approveRow.id}`;
    expect(approved).toMatchObject({ status: 'approved', private_key: null });
    blobs.push({ path: approved!.public_url, token: publicToken! });
    expect(approved!.public_url).toMatch(/\/photos\/[0-9a-f-]{36}\.(webp|jpg)$/);
    expect(await exists(approveRow.private_key, privateToken!)).toBe(false);
    const served = await fetch(approved!.public_url);
    expect(served.status).toBe(200);
    expect(Buffer.from(await served.arrayBuffer()).includes('Exif')).toBe(false);

    // Reject: asks first, then deletes the private copy; nothing goes public.
    const reject = mod.locator(`li[data-photo-id="${rejectRow.id}"]`);
    await reject.getByRole('button', { name: 'Reject photo' }).click();
    await expect(reject.getByText('Reject this photo? It will be deleted.')).toBeVisible();
    await shot(mod, info, '32-moderation-reject-ask');
    await reject.getByRole('button', { name: 'Reject photo' }).click();
    await expect(reject).toBeHidden();
    const [rejected] = await sql!`select status, private_key, public_url from photos where id = ${rejectRow.id}`;
    expect(rejected).toMatchObject({ status: 'rejected', private_key: null, public_url: null });
    expect(await exists(rejectRow.private_key, privateToken!)).toBe(false);
    await shot(mod, info, '33-moderation-done');
  } finally {
    // A stalled request must not eat the time the database cleanup below needs.
    for (const b of blobs) await del(b.path, { token: b.token, abortSignal: AbortSignal.timeout(15_000) }).catch(() => undefined);
    for (const id of users) {
      await sql!`delete from reports where reporter_id = ${id}`;
      await sql!`delete from users where id = ${id}`;
    }
    await modContext.close();
  }
});
