import AxeBuilder from '@axe-core/playwright';
import { neon } from '@neondatabase/serverless';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';

/**
 * The LGU/PDAO console in a real browser (SPEC AC21, AC30; critical flow 7): an officer opens the console for their
 * area, sees busy squares only where 5 or more people met problems (the rest counted), plans a repair, says the
 * work is done, and downloads the labelled evidence files. Admin tools and the link to the report queue are checked
 * at phone and desktop size. Uses a demo area (area numbers starting 9, which no real place has) and test accounts,
 * all made here and deleted at the end. Needs the dev database and its owner role (`npm run build` first).
 */

const evidenceDir = 'docs/evidence/console';
mkdirSync(evidenceDir, { recursive: true });
// Console words officers should never meet (non-negotiable #7): data jargon and privacy-engineering terms.
const jargon = /\b(k-anonymity|psgc|segments?|nodes?|osm|pmtiles|heatmap cell|suppress(ed|ion)|null|undefined|NaN)\b/i;

if (!process.env.DATABASE_URL_APP && existsSync('.env.local')) process.loadEnvFile('.env.local');
const sql = process.env.DATABASE_URL_APP ? neon(process.env.DATABASE_URL_APP) : null;
const owner = process.env.DATABASE_URL_UNPOOLED ? neon(process.env.DATABASE_URL_UNPOOLED) : null;

test.use({ serviceWorkers: 'block' });
test.describe.configure({ mode: 'serial' });

const D = 0.0025;
const rnd = (n: number) => Math.floor(Math.random() * n);

async function shot(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${evidenceDir}/${name}-${info.project.name}.png`, fullPage: true });
}

async function checkScreen(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const axe = await new AxeBuilder({ page }).exclude('.maplibregl-canvas').analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`)).toEqual([]);
  expect(await page.locator('h1').count()).toBe(1);
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(jargon);
  expect(await page.locator('main :is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
}

async function theme(page: Page, value: 'light' | 'dark') {
  await page.evaluate((t) => localStorage.setItem('landas.display.v1', JSON.stringify({ theme: t })), value);
}

// Clean-up runs in afterEach, which Playwright still runs when a test times out.
let cleanup: (() => Promise<unknown>) | null = null;
test.afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function mapReady(page: Page) {
  // The basemap may be missing in a bare checkout; the squares and the list never depend on it.
  await page.locator('[data-testid="console-map"][data-idle="true"]').waitFor({ timeout: 20_000 }).catch(() => undefined);
}

test('@console an officer reads their area, plans a repair and downloads labelled evidence', async ({ page }, info) => {
  test.skip(!sql || !owner, 'needs the dev database and its owner role');
  test.setTimeout(300_000);
  const tag = String(rnd(1e8)).padStart(8, '0');
  const city = `99${tag}`;
  const north = `98${tag}`;
  const south = `97${tag}`;
  const users: string[] = [];
  const reportIds: string[] = [];
  // A 6 x 6 square patch of central Manila streets, under a demo name, so the map has real streets under it.
  // The database is shared, so take a patch that nobody else's reports are in: they would change the counts.
  let gx = 0;
  let gy = 0;
  for (let i = 0; i < 40; i++) {
    gx = Math.floor((120.985 + (info.project.name === 'phone' ? 0 : 0.03) + rnd(4) * 6 * D) / D);
    gy = Math.floor((14.585 + rnd(4) * 6 * D) / D);
    const taken = await sql!`select 1 from reports
      where geom && st_makeenvelope(${(gx - 1) * D}, ${(gy - 1) * D}, ${(gx + 7) * D}, ${(gy + 7) * D}, 4326) limit 1`;
    if (!taken.length) break;
  }
  const at = (dx: number, dy: number) => [(gx + dx + 0.5) * D, (gy + dy + 0.5) * D] as const;
  const rect = (x0: number, y0: number, x1: number, y1: number) =>
    `MULTIPOLYGON(((${x0} ${y0},${x1} ${y0},${x1} ${y1},${x0} ${y1},${x0} ${y0})))`;
  const person = async () => {
    const [u] = await sql!`insert into users (handle, trust, created_at)
      values (${'e2e_' + Math.random().toString(36).slice(2, 10)}, 10, now() - interval '40 days') returning id`;
    users.push(u!.id);
    return u!.id as string;
  };
  const report = async (dx: number, dy: number, category: string, opts: { status?: string; tier?: string; reporter?: string } = {}) => {
    const [lon, lat] = at(dx, dy);
    const [r] = await sql!`insert into reports (reporter_id, category, tier, status, geom, created_at, verified_at, expires_at)
      values (${opts.reporter ?? (await person())}, ${category}, ${opts.tier ?? 'permanent'}, ${opts.status ?? 'pending'},
        st_setsrid(st_makepoint(${lon + (Math.random() - 0.5) * D * 0.6}, ${lat + (Math.random() - 0.5) * D * 0.6}), 4326),
        now() - interval '5 days', ${opts.status === 'verified' || opts.status === 'cleared' ? new Date(Date.now() - 4 * 864e5).toISOString() : null},
        ${opts.tier === 'temporary' ? new Date(Date.now() + 3 * 3600e3).toISOString() : null})
      returning id`;
    reportIds.push(r!.id);
    return r!.id as string;
  };

  cleanup = async () => {
    if (reportIds.length) await sql!`delete from reports where id = any(${reportIds})`;
    if (users.length) await sql!`delete from users where id = any(${users})`;
    await owner!`delete from jurisdictions where psgc_code in (${north}, ${south})`;
    await owner!`delete from jurisdictions where psgc_code = ${city}`;
  };
  {
    const x0 = gx * D, y0 = gy * D;
    await owner!.transaction([
      owner!`insert into jurisdictions (psgc_code, name, level, parent, geom, is_demo) values
        (${city}, 'Demo City (test)', 'city', null, st_geomfromtext(${rect(x0, y0, x0 + 6 * D, y0 + 6 * D)}, 4326), true),
        (${north}, 'Demo Barangay Hilaga (test)', 'bgy', ${city}, st_geomfromtext(${rect(x0, y0 + 3 * D, x0 + 6 * D, y0 + 6 * D)}, 4326), true),
        (${south}, 'Demo Barangay Timog (test)', 'bgy', ${city}, st_geomfromtext(${rect(x0, y0, x0 + 6 * D, y0 + 3 * D)}, 4326), true)`,
    ]);
    // Busy squares: 32, 13 and 8 different people (shown as about 30, 15 and 10); four quiet squares stay hidden.
    for (let i = 0; i < 32; i++) await report(1, 4, i % 3 ? 'no_curb_ramp' : 'broken_surface');
    for (let i = 0; i < 13; i++) await report(4, 4, 'blocked_sidewalk', { tier: 'temporary', status: 'open' });
    for (let i = 0; i < 7; i++) await report(2, 1, 'broken_surface');
    for (let i = 0; i < 3; i++) await report(5, 0, 'flooding', { tier: 'temporary', status: 'open' });
    for (let i = 0; i < 3; i++) await report(0, 2, 'light_out', { tier: 'temporary', status: 'open' });
    // Confirmed barriers at each repair step.
    const open = await report(3, 2, 'no_curb_ramp', { status: 'verified' });
    await report(3, 2, 'broken_surface', { status: 'verified' });
    const planned = await report(2, 1, 'broken_surface', { status: 'verified' });
    const fixed = await report(4, 1, 'no_curb_ramp', { status: 'cleared' });
    await sql!`update reports set closed_at = now() - interval '2 days' where id = ${fixed}`;
    await sql!`insert into repairs (report_id, psgc_code, status, note, updated_at) values
      (${planned}, ${south}, 'scheduled', 'Work order 18, target March', now() - interval '3 days'),
      (${fixed}, ${south}, 'resolved', null, now() - interval '2 days')`;

    // The officer: a passkey account given an officer role on the demo city and the admin role, then signed in again.
    // Each run signs up from its own test address, so the sign-up limit per address is never shared between runs.
    await page.setExtraHTTPHeaders({ 'x-test-client-ip': `10.${rnd(250)}.${rnd(250)}.${rnd(250) + 1}` });
    await page.goto('/');
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
    });
    await page.goto('/signin');
    await page.getByRole('button', { name: 'Make an account' }).click();
    await page.getByRole('button', { name: 'I saved my codes' }).click();
    await expect(page).toHaveURL(/\/account$/, { timeout: 20_000 });
    const handle = (await page.getByTestId('handle').innerText()).trim();
    const [me] = await sql!`select id from users where handle = ${handle}`;
    users.push(me!.id);
    await owner!.transaction([
      owner!`insert into roles (user_id, role, psgc_code) values (${me!.id}, 'lgu_officer', ${city}), (${me!.id}, 'moderator', ${city}), (${me!.id}, 'admin', null)`,
      owner!`delete from sessions where user_id = ${me!.id}`,
    ]);
    await page.goto('/signin');
    await page.getByRole('button', { name: 'Sign in with passkey' }).click();
    await expect(page).toHaveURL(/\/account$/);
    if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 780 });

    const main = page.locator('main');
    for (const look of ['light', 'dark'] as const) {
      await theme(page, look);
      await page.goto(`/console?area=${city}`);
      await expect(main.getByRole('heading', { level: 1, name: 'Accessibility console' })).toBeVisible();
      await expect(main.getByText('Demo area with test data.')).toBeVisible({ timeout: 20_000 });
      // Three busy squares, rounded; four quiet squares counted and never drawn.
      const cells = main.locator('.console-cell');
      await expect(cells).toHaveCount(3);
      await expect(cells.nth(0)).toContainText('About 30 people met problems here. Most often: No curb ramp.');
      await expect(cells.nth(1)).toContainText('About 15 people');
      await expect(cells.nth(2)).toContainText('About 10 people');
      await expect(main.getByText('4 more areas have too few reports to show.')).toBeVisible();
      await expect(page.getByTestId('console-map')).toHaveAttribute('data-cells', '3');
      await mapReady(page);
      await checkScreen(page);
      await shot(page, info, `01-overview-${look}`);

      await main.getByRole('link', { name: 'See barriers' }).click();
      await expect(main.getByRole('heading', { name: 'Confirmed barriers in Demo City (test)' })).toBeVisible();
      await expect(main.locator('[data-group="open"] .console-row')).toHaveCount(2);
      await expect(main.locator('[data-group="planned"]')).toContainText('Your note: Work order 18, target March');
      await expect(main.locator('[data-group="fixed"] .console-row')).toHaveCount(1);
      await checkScreen(page);
      await shot(page, info, `02-barriers-${look}`);

      await page.getByRole('navigation', { name: 'Console sections' }).getByRole('link', { name: 'Evidence files' }).click();
      await expect(main.getByText('BP 344 benchmark evidence (not a compliance certificate)')).toBeVisible();
      await checkScreen(page);
      await shot(page, info, `03-exports-${look}`);

      await page.getByRole('navigation', { name: 'Console sections' }).getByRole('link', { name: 'Admin' }).click();
      await expect(main.getByRole('heading', { name: handle }).first()).toBeVisible({ timeout: 20_000 });
      await checkScreen(page);
      await shot(page, info, `04-admin-roles-${look}`);
      await main.getByRole('button', { name: 'Activity log' }).click();
      await expect(main.getByText('The log is complete and unchanged.')).toBeVisible({ timeout: 20_000 });
      await expect(main.getByRole('rowheader', { name: 'Opened the console' }).first()).toBeVisible();
      await checkScreen(page);
      await shot(page, info, `05-admin-log-${look}`);
    }
    await theme(page, 'light');

    // A role gets its area by name; what is sent is still the area's number.
    await page.goto(`/console/admin?area=${city}`);
    const sent: Array<{ handle: string; role: string; psgcCode: string }> = [];
    await page.route('**/api/admin/roles', (r) => {
      if (r.request().method() !== 'POST') return r.continue();
      sent.push(r.request().postDataJSON());
      return r.fulfill({ json: { ok: true } });
    });
    await main.getByLabel('Account name').fill('someone_else');
    await main.getByRole('button', { name: 'Give role' }).click();
    await expect(main.getByText('Pick an area first.')).toBeVisible();
    await expect(main.getByRole('searchbox', { name: 'Area' })).toBeFocused();
    expect(sent).toEqual([]);
    const [place] = await owner!`select name from jurisdictions where psgc_code = ${city}`;
    await main.getByRole('searchbox', { name: 'Area' }).fill(place!.name);
    await main.getByRole('list', { name: 'Areas to pick from' }).getByRole('button', { name: `${place!.name} (demo)` }).first().click();
    await expect(main.getByRole('button', { name: 'Change area' })).toBeFocused();
    await checkScreen(page);
    await main.getByRole('button', { name: 'Give role' }).click();
    await expect(main.getByText('Role given. They sign in again to use it.')).toBeVisible();
    // Another test area may carry the same name, so the number is looked up instead of assumed.
    expect(sent).toMatchObject([{ handle: 'someone_else', role: 'lgu_officer' }]);
    expect(await owner!`select name from jurisdictions where psgc_code = ${sent[0]!.psgcCode}`).toEqual([{ name: place!.name }]);
    await page.unroute('**/api/admin/roles');

    // The report queue is linked, not rebuilt.
    await page.goto(`/console?area=${city}`);
    await page.getByRole('navigation', { name: 'Console sections' }).getByRole('link', { name: 'Review reports' }).click();
    await expect(page).toHaveURL(/\/moderation$/);

    // Plan a repair for the open barrier on the curb ramp square, then say the work is done.
    await page.goto(`/console/barriers?area=${city}`);
    const row = main.locator('.console-row').filter({ has: page.locator(`a[href="/report/${open}"]`) });
    await row.getByRole('button', { name: 'Plan a repair' }).click();
    await row.getByLabel('Note for your team (optional)').fill('Ramp crew, January');
    await row.getByRole('button', { name: 'Save plan' }).click();
    const planned2 = main.locator('[data-group="planned"] .console-row').filter({ has: page.locator(`a[href="/report/${open}"]`) });
    await expect(planned2).toContainText('Your note: Ramp crew, January');
    await planned2.getByRole('button', { name: 'Work is done' }).click();
    await expect(planned2.getByText('It shows as fixed only after they confirm.')).toBeVisible();
    await shot(page, info, '06-work-done-ask-light');
    await planned2.getByRole('button', { name: 'Yes, ask walkers' }).click();
    const checking = main.locator('[data-group="checking"] .console-row');
    await expect(checking).toHaveCount(1);
    await expect(checking).toContainText('Work done, walkers are checking');
    // Nothing an officer can press makes it fixed.
    await expect(checking.getByRole('button')).toHaveText(['Show on map']);
    const [state] = await sql!`select r.status, p.status as repair from reports r join repairs p on p.report_id = r.id where r.id = ${open}`;
    expect(state).toMatchObject({ status: 'pending', repair: 'scheduled' });

    // Evidence files: both carry the label and the file number.
    await page.goto(`/console/exports?area=${city}`);
    for (const [button, ext] of [['Download PDF', 'pdf'], ['Download CSV', 'csv']] as const) {
      const [download] = await Promise.all([page.waitForEvent('download'), main.getByRole('button', { name: button }).click()]);
      expect(download.suggestedFilename()).toMatch(new RegExp(`^landas-evidence-${city}-[\\d-]+-[0-9a-f]{8}\\.${ext}$`));
      const body = readFileSync((await download.path())!).toString(ext === 'pdf' ? 'latin1' : 'utf8');
      expect(body).toContain(ext === 'pdf' ? 'BP 344 benchmark evidence \\(not a compliance certificate\\)' : 'BP 344 benchmark evidence (not a compliance certificate)');
      expect(body).not.toContain(handle);
      for (const id of users) expect(body).not.toContain(id);
    }
    await expect(main.getByText('Your file is in your downloads.')).toBeVisible();
  }
});

test('@console a signed-out visitor sees public coverage only, never area tools', async ({ page }) => {
  await page.goto('/console');
  await expect(page.getByRole('heading', { level: 1, name: 'Accessibility console' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Console sections' })).toHaveCount(0);
  expect((await page.request.get('/api/console/areas')).status()).toBe(401);
  await checkScreen(page);
});
