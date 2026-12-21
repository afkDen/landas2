import AxeBuilder from '@axe-core/playwright';
import { neon } from '@neondatabase/serverless';
import { expect, test, type CDPSession, type Page, type TestInfo } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';

/**
 * Closing the report loop in a real browser (AC15, AC30): a second person near a report answers "Still there" from
 * its page, a far-away answer is turned away, anyone can flag a public photo, the reporter sees the change in My
 * reports and can turn on messages, and a moderator merges a duplicate and takes down a flagged photo.
 * Needs the dev database (`npm run build` or an E2E_DIST build first); photo steps also need the public Blob store,
 * moderator steps the database owner role. Everything created here is deleted at the end.
 */

const evidenceDir = 'docs/evidence/report-loop';
mkdirSync(evidenceDir, { recursive: true });
const technical = /\b(hazard|exif|gps|metadata|blob|upload(ed)?|api|server|trust|weight|score|segment|node|osm|id|push|endpoint)\b|\d+\s?%/i;

if (!process.env.DATABASE_URL_APP && existsSync('.env.local')) process.loadEnvFile('.env.local');
const sql = process.env.DATABASE_URL_APP ? neon(process.env.DATABASE_URL_APP) : null;
const owner = process.env.DATABASE_URL_UNPOOLED ? neon(process.env.DATABASE_URL_UNPOOLED) : null;
const publicToken = process.env.BLOB_READ_WRITE_TOKEN?.trim();

test.use({ permissions: ['geolocation'], serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial' });

const rnd = (n: number) => Math.floor(Math.random() * n);
const ip = () => `10.${rnd(250)}.${rnd(250)}.${rnd(250) + 1}`;
/** Each run works in its own spot, so runs never meet each other's reports. */
const newSpot = () => ({ latitude: 14.62 + Math.random() * 0.02, longitude: 121.03 + Math.random() * 0.02 });
const north = (s: { latitude: number; longitude: number }, m: number) => ({ ...s, latitude: s.latitude + m / 111_320 });

async function shot(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${evidenceDir}/${name}-${info.project.name}.png`, fullPage: true });
}

async function checkScreen(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`)).toEqual([]);
  const text = await page.locator('main').evaluate((main) => {
    const clone = main.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-disclosure], script, style').forEach((n) => n.remove());
    return clone.innerText;
  });
  expect(text).not.toMatch(technical);
  // No times, dates or long numbers on walker screens.
  expect(text).not.toMatch(/\d{1,2}:\d{2}|\b20\d\d\b|[0-9a-f]{8}-[0-9a-f]{4}/i);
  expect(await page.locator('main :is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
}

async function theme(page: Page, value: 'light' | 'night') {
  await page.evaluate((t) => localStorage.setItem('landas.display.v1', JSON.stringify({ theme: t })), value);
}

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
const accountId = async (page: Page) =>
  (await sql!`select id from users where handle = ${(await page.getByTestId('handle').innerText()).trim()}`)[0]!.id as string;

/** A real JPEG drawn in the browser: a sidewalk with a cone and a barrier. No people, no plates. */
async function scenePhoto(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(async () => {
    const c = new OffscreenCanvas(960, 640);
    const g = c.getContext('2d')!;
    g.fillStyle = '#c9d3de'; g.fillRect(0, 0, 960, 640);
    g.fillStyle = '#9aa1a8'; g.beginPath(); g.moveTo(0, 640); g.lineTo(380, 260); g.lineTo(620, 260); g.lineTo(960, 640); g.fill();
    g.fillStyle = '#7b8189'; for (let i = 0; i < 9; i++) g.fillRect(0, 300 + i * 40, 960, 2);
    g.fillStyle = '#e8672a'; g.beginPath(); g.moveTo(470, 300); g.lineTo(410, 520); g.lineTo(530, 520); g.fill();
    g.fillStyle = '#f4f1ea'; g.fillRect(430, 400, 80, 22);
    g.fillStyle = '#d9a400'; g.fillRect(560, 380, 260, 40); g.fillStyle = '#222'; for (let x = 580; x < 820; x += 60) g.fillRect(x, 380, 30, 40);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin);
  });
  return Buffer.from(b64, 'base64');
}

/**
 * The browser's push service and notification prompt are out of reach in a headless run: stand in for both, so the
 * app's own sign-up path and server rows are what the test checks. The prompt is answered "Allow" only when asked.
 */
async function fakePushService(page: Page) {
  await page.addInitScript(() => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/e2e-' + Math.random().toString(36).slice(2);
    let sub: unknown = null;
    const make = () => ({ endpoint, toJSON: () => ({ endpoint, keys: { p256dh: 'BPe2eTestKey', auth: 'e2eAuth' } }) });
    const pushManager = { getSubscription: async () => sub, subscribe: async () => (sub = make()) };
    const reg = { pushManager };
    let permission: NotificationPermission = 'default';
    Object.defineProperty(Notification, 'permission', { get: () => permission });
    Notification.requestPermission = async () => (permission = 'granted');
    Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve(reg) });
    navigator.serviceWorker.getRegistration = async () => reg as unknown as ServiceWorkerRegistration;
  });
}

test('@report-loop a person nearby answers from the report page, flags the photo, and the reporter sees the change', async ({ page, browser }, info) => {
  test.skip(!sql, 'needs the dev database');
  test.setTimeout(240_000);
  const spot = newSpot();
  const users: string[] = [];
  const blobs: string[] = [];
  const { put, del, head } = await import('@vercel/blob');
  await page.setExtraHTTPHeaders({ 'x-test-client-ip': ip() });
  await page.context().setGeolocation(spot);
  await fakePushService(page);
  await page.context().grantPermissions(['geolocation', 'notifications']);
  const walkerContext = await browser.newContext({
    baseURL: info.project.use.baseURL, viewport: info.project.name === 'phone' ? { width: 360, height: 780 } : page.viewportSize(),
    isMobile: info.project.name === 'phone', hasTouch: info.project.name === 'phone',
    serviceWorkers: 'block', locale: 'en-US', permissions: ['geolocation'], geolocation: north(spot, 400),
  });
  const walker = await walkerContext.newPage();
  await walker.setExtraHTTPHeaders({ 'x-test-client-ip': ip() });
  let reportId = '';
  try {
    // The reporter: a passkey account whose report is on the map, with a photo a person approved.
    await makeAccount(page);
    const reporter = await accountId(page);
    users.push(reporter);
    const [report] = await sql!`insert into reports (reporter_id, category, tier, status, geom, expires_at)
      values (${reporter}, 'blocked_sidewalk', 'temporary', 'unconfirmed',
        st_setsrid(st_makepoint(${spot.longitude}, ${spot.latitude}), 4326), now() + interval '6 hours') returning id`;
    reportId = report!.id;
    let photoId: string | null = null;
    if (publicToken) {
      const saved = await put(`photos/${randomUUID()}.jpg`, await scenePhoto(page), {
        access: 'public', token: publicToken, contentType: 'image/jpeg', addRandomSuffix: false,
      });
      blobs.push(saved.url);
      const [photo] = await sql!`insert into photos (report_id, status, public_url, width, height, content_type)
        values (${reportId}, 'approved', ${saved.url}, 960, 640, 'image/jpeg') returning id`;
      photoId = photo!.id;
    }

    // A second person, signed in with an account old enough to have a say.
    await makeAccount(walker);
    const second = await accountId(walker);
    users.push(second);
    await sql!`update users set created_at = now() - interval '3 days', trust = 10 where id = ${second}`;

    for (const look of ['light', 'night'] as const) {
      await theme(walker, look);
      await walker.goto(`/report/${reportId}`);
      await expect(walker.getByRole('heading', { level: 1, name: 'Blocked sidewalk' })).toBeVisible();
      await expect(walker.getByText('Someone reported this. Nobody has checked it yet.')).toBeVisible();
      await expect(walker.getByRole('heading', { name: 'Is it still there?' })).toBeVisible();
      if (photoId) await expect(walker.getByRole('img', { name: 'Photo of the problem, sent by someone nearby' })).toBeVisible();
      await checkScreen(walker);
      await shot(walker, info, `01-report-page-${look}`);
    }
    await theme(walker, 'light');
    await walker.reload();

    // Too far away: turned away kindly, nothing is sent.
    const votes = walker.waitForRequest((r) => r.url().endsWith('/votes'), { timeout: 3000 }).then(() => true, () => false);
    await walker.getByRole('button', { name: 'Cleared' }).click();
    await expect(walker.getByText('You need to be near it to answer. Try again when you pass by.')).toBeVisible();
    expect(await votes).toBe(false);
    await shot(walker, info, '02-too-far');

    // Near it now: "Still there" counts and confirms the report.
    await walkerContext.setGeolocation(north(spot, 8));
    const answered = walker.waitForResponse((r) => r.url().endsWith(`/api/reports/${reportId}/votes`));
    await walker.getByRole('button', { name: 'Still there' }).click();
    expect((await answered).status()).toBe(200);
    await expect(walker.getByText('Thanks. This helps the next person walking here.')).toBeVisible();
    await expect(walker.getByText('Thanks. This helps the next person walking here.')).toBeFocused();
    await shot(walker, info, '03-thanks');
    const [state] = await sql!`select status, update_unseen from reports where id = ${reportId}`;
    expect(state).toMatchObject({ status: 'open', update_unseen: true });
    const [vote] = await sql!`select kind, weight from report_votes where report_id = ${reportId} and user_id = ${second}`;
    expect(vote).toMatchObject({ kind: 'still_there', weight: 1 });
    await walker.reload();
    await expect(walker.getByText('People nearby say it is still there.')).toBeVisible();

    // Anyone can flag the photo; one flag alone does not hide it.
    if (photoId) {
      await walker.getByRole('button', { name: 'Report this photo' }).click();
      await walker.getByRole('radio', { name: 'It shows a face or a plate number' }).check();
      await checkScreen(walker);
      await shot(walker, info, '04-flag-photo');
      const flagged = walker.waitForResponse((r) => r.url().endsWith(`/api/photos/${photoId}/flags`));
      await walker.getByRole('button', { name: 'Report photo', exact: true }).click();
      expect((await flagged).status()).toBe(202);
      await expect(walker.getByText('Thanks. A person will look at this photo.')).toBeVisible();
      expect(await sql!`select reason from photo_flags where photo_id = ${photoId}`).toEqual([{ reason: 'person' }]);
      expect((await sql!`select hidden_at from photos where id = ${photoId}`)[0]!.hidden_at).toBeNull();
    }

    // The reporter: the report says "Updated" once, and the page does not ask them to vote on their own report.
    if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 780 });
    for (const look of ['light', 'night'] as const) {
      // Opening My reports marks the change as seen; show it again for the second look.
      if (look === 'night') await sql!`update reports set update_unseen = true where id = ${reportId}`;
      await theme(page, look);
      await page.goto('/me/reports');
      const row = page.locator('.rp-sent li').filter({ has: page.getByRole('link', { name: 'Blocked sidewalk' }) });
      await expect(row.getByText('Updated')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Tell me when my reports change' })).toBeVisible();
      await checkScreen(page);
      await shot(page, info, `05-my-reports-updated-${look}`);
    }
    await theme(page, 'light');
    await page.reload();
    await expect(page.getByRole('link', { name: 'Blocked sidewalk' })).toBeVisible();
    await expect(page.getByText('Updated', { exact: true })).toHaveCount(0);

    // Messages only after an explicit tap; turning them off removes the sign-up.
    expect(await sql!`select 1 from report_push where user_id = ${reporter}`).toHaveLength(0);
    await page.getByRole('button', { name: 'Tell me when my reports change' }).click();
    await expect(page.getByText("On. We'll send a message when a report you sent changes.")).toBeVisible();
    expect(await sql!`select 1 from report_push where user_id = ${reporter}`).toHaveLength(1);
    await shot(page, info, '06-messages-on');
    await page.getByRole('button', { name: 'Stop these messages' }).click();
    await expect(page.getByRole('button', { name: 'Tell me when my reports change' })).toBeVisible();
    expect(await sql!`select 1 from report_push where user_id = ${reporter}`).toHaveLength(0);

    await page.locator('.rp-sent').getByRole('link', { name: 'Blocked sidewalk' }).click();
    await expect(page).toHaveURL(new RegExp(`/report/${reportId}$`));
    await expect(page.getByText('You sent this. People nearby will check it.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Still there' })).toHaveCount(0);
    await checkScreen(page);
    await shot(page, info, '07-report-page-yours');

    // A link to a report that does not exist says so plainly.
    await page.goto(`/report/${randomUUID()}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Report not found' })).toBeVisible();
    await checkScreen(page);
  } finally {
    for (const url of blobs) await del(url, { token: publicToken, abortSignal: AbortSignal.timeout(15_000) }).catch(() => undefined);
    for (const url of blobs) expect(await head(url, { token: publicToken }).then(() => true, () => false)).toBe(false);
    if (reportId) await sql!`delete from reports where id = ${reportId}`;
    for (const id of users) {
      await sql!`delete from reports where reporter_id = ${id}`;
      await sql!`delete from users where id = ${id}`;
    }
    await walkerContext.close();
  }
});

test('@report-loop a moderator merges a duplicate and takes down a flagged photo', async ({ page }, info) => {
  test.skip(!sql || !owner || !publicToken, 'needs the dev database, its owner role and the public Blob store');
  test.setTimeout(240_000);
  const { put, del, head } = await import('@vercel/blob');
  const spot = newSpot();
  const users: string[] = [];
  const reportIds: string[] = [];
  const blobs: string[] = [];
  const person = async (age = '30 days', trust = 10) => {
    const [u] = await sql!`insert into users (handle, trust, created_at)
      values (${'e2e_' + Math.random().toString(36).slice(2, 10)}, ${trust}, now() - ${age}::interval) returning id`;
    users.push(u!.id);
    return u!.id as string;
  };
  const report = async (reporter: string, category: string, at: { latitude: number; longitude: number }, status = 'open') => {
    const [r] = await sql!`insert into reports (reporter_id, category, tier, status, geom, expires_at, trusted_origin)
      values (${reporter}, ${category}, 'temporary', ${status}, st_setsrid(st_makepoint(${at.longitude}, ${at.latitude}), 4326),
        now() + interval '3 hours', ${status === 'open'}) returning id`;
    reportIds.push(r!.id);
    return r!.id as string;
  };
  await page.setExtraHTTPHeaders({ 'x-test-client-ip': ip() });
  try {
    // Two flooding reports 40 m apart (too far for the automatic merge), one already confirmed by a passer.
    const [alice, bob, carol, dan] = [await person(), await person(), await person(), await person()];
    const keep = await report(alice, 'flooding', spot);
    const dup = await report(bob, 'flooding', north(spot, 40), 'unconfirmed');
    await sql!`insert into report_votes (report_id, user_id, kind, distance_m, weight) values (${keep}, ${carol}, 'still_there', 5, 1)`;
    await sql!`insert into report_votes (report_id, user_id, kind, distance_m, weight) values (${dup}, ${dan}, 'still_there', 4, 1)`;
    // A public photo that people flagged enough to hide it.
    const shown = await report(carol, 'construction', north(spot, 300));
    const saved = await put(`photos/${randomUUID()}.jpg`, await scenePhoto(page), {
      access: 'public', token: publicToken, contentType: 'image/jpeg', addRandomSuffix: false,
    });
    blobs.push(saved.url);
    const [photo] = await sql!`insert into photos (report_id, status, public_url, width, height, content_type, hidden_at)
      values (${shown}, 'approved', ${saved.url}, 960, 640, 'image/jpeg', now()) returning id`;
    await sql!`insert into photo_flags (photo_id, flagger, reason, weight)
      values (${photo!.id}, ${'e2e:' + randomUUID()}, 'person', 1), (${photo!.id}, ${'e2e:' + randomUUID()}, 'unrelated', 1)`;

    // The moderator: a passkey account given the role by the owner, then signed in again.
    await makeAccount(page);
    const moderator = await accountId(page);
    users.push(moderator);
    await owner!.transaction([
      owner!`insert into roles (user_id, role, psgc_code) values (${moderator}, 'moderator', null)`,
      owner!`delete from sessions where user_id = ${moderator}`,
    ]);
    await page.goto('/signin');
    await page.getByRole('button', { name: 'Sign in with passkey' }).click();
    await expect(page).toHaveURL(/\/account$/);
    if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 780 });

    const pair = page.locator(`li[data-pair="${[keep, dup].sort().join(' ')}"]`);
    for (const look of ['light', 'night'] as const) {
      await theme(page, look);
      await page.goto('/moderation');
      await expect(pair).toBeVisible({ timeout: 20_000 });
      await expect(pair.getByText(/Two reports 4\d m apart\./)).toBeVisible();
      await pair.scrollIntoViewIfNeeded();
      await checkScreen(page);
      await shot(page, info, `10-moderation-pairs-${look}`);
    }
    await theme(page, 'light');
    await page.reload();

    // Keep the confirmed one (A or B by id order), merge the other into it.
    const keepLabel = [keep, dup].sort()[0] === keep ? 'Keep Report A' : 'Keep Report B';
    await pair.getByRole('radio', { name: keepLabel }).check();
    await pair.getByRole('button', { name: 'Merge' }).click();
    await expect(pair.getByText(/This can't be undone\./)).toBeVisible();
    await shot(page, info, '11-moderation-merge-ask');
    const merged = page.waitForResponse((r) => r.url().endsWith(`/api/moderation/reports/${dup}/merge`));
    await pair.getByRole('button', { name: 'Merge' }).click();
    expect((await merged).status()).toBe(200);
    await expect(pair).toBeHidden();
    expect((await sql!`select status, merged_into from reports where id = ${dup}`)[0]).toEqual({ status: 'merged', merged_into: keep });
    const moved = await sql!`select user_id from report_votes where report_id = ${keep} order by user_id`;
    expect(moved.map((v) => v.user_id).sort()).toEqual([bob, carol, dan].sort());
    const trail = await sql!`select action, details from audit_log_page(null, 100) where target = ${'report:' + dup}`;
    expect(trail).toEqual([expect.objectContaining({ action: 'moderation.report_merge' })]);

    // The flagged photo is hidden until someone decides; taking it down deletes the public file.
    const item = page.locator(`li[data-flagged-id="${photo!.id}"]`);
    await expect(item.getByText('Hidden until you decide.')).toBeVisible();
    await expect(item.getByText('People who flagged it: 2')).toBeVisible();
    await item.scrollIntoViewIfNeeded();
    await shot(page, info, '12-moderation-flagged');
    await item.getByRole('button', { name: 'Take it down' }).click();
    await expect(item.getByText('Take this photo down? It will be deleted.')).toBeVisible();
    await item.getByRole('button', { name: 'Take it down' }).click();
    await expect(item).toBeHidden();
    expect((await sql!`select status, public_url from photos where id = ${photo!.id}`)[0]).toEqual({ status: 'rejected', public_url: null });
    expect(await head(saved.url, { token: publicToken }).then(() => true, () => false)).toBe(false);
    await shot(page, info, '13-moderation-done');
  } finally {
    for (const url of blobs) await del(url, { token: publicToken, abortSignal: AbortSignal.timeout(15_000) }).catch(() => undefined);
    if (reportIds.length) await sql!`delete from reports where id = any(${reportIds}) or merged_into = any(${reportIds})`;
    for (const id of users) {
      await sql!`delete from reports where reporter_id = ${id}`;
      await sql!`delete from users where id = ${id}`;
    }
  }
});
