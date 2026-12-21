import AxeBuilder from '@axe-core/playwright';
import { neon } from '@neondatabase/serverless';
import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { validateTaskFile } from '../../src/community/export';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

/**
 * Mapathons and guided street checks in a real browser (SPEC AC18, AC19, AC30): an organiser starts a mapathon over
 * a box on the map, two volunteers check the same street (one of them without signal, sent when it comes back),
 * they disagree, a moderator decides, and the organiser downloads the map-editor file. No request ever goes to
 * OpenStreetMap or MapRoulette. Needs the Neon dev branch, its owner role (to grant roles) and `npm run build`.
 * Every account and row it makes is removed at the end.
 */
const evidenceDir = 'docs/evidence/community';
mkdirSync(evidenceDir, { recursive: true });

if (!process.env.DATABASE_URL_APP && existsSync('.env.local')) process.loadEnvFile('.env.local');
const sql = process.env.DATABASE_URL_APP ? neon(process.env.DATABASE_URL_APP) : null;
const owner = process.env.DATABASE_URL_UNPOOLED ? neon(process.env.DATABASE_URL_UNPOOLED) : null;
const rules = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));
// Terms a volunteer must never see outside "More info" (DESIGN.md §0, Standing Rules non-negotiable #7).
const technical = /\b(segments?|nodes?|osm|tags?|kerbs?|ways?\/\d|moderat\w*|sync\w*|api|server)\b|\d+\s?%/i;

test.use({ serviceWorkers: 'block' });

function rnd(n: number) {
  return Math.floor(Math.random() * n);
}

async function shot(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${evidenceDir}/${name}-${info.project.name}.png`, fullPage: true });
}

/** Axe, the banned-terms list, the volunteer word list and the one-primary rule on the settled screen. */
async function checkScreen(page: Page, opts: { console?: boolean } = {}) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`)).toEqual([]);
  const { walker, consoleText } = await page.locator('main').evaluate((main) => {
    const clone = main.cloneNode(true) as HTMLElement;
    // Read from the live page: a detached clone's innerText runs blocks together ("day.9 streets").
    const consoleText = [...main.querySelectorAll('[data-scope="console"]')].map((n) => (n as HTMLElement).innerText).join('\n');
    clone.querySelectorAll('[data-disclosure], [data-scope="console"], .maplibregl-ctrl-attrib, script, style').forEach((n) => n.remove());
    // innerText needs layout, so measure the trimmed copy in the page, off screen, then drop it.
    clone.style.cssText = 'position:absolute;left:-99999px;top:0;width:800px';
    clone.removeAttribute('id');
    document.body.append(clone);
    const walker = clone.innerText;
    clone.remove();
    return { walker, consoleText };
  });
  expect(bannedHits(walker, [], rules)).toEqual([]);
  if (!opts.console) expect(walker).not.toMatch(technical);
  expect(bannedHits(consoleText, ['console'], rules)).toEqual([]);
  expect(await page.locator('main :is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
}

async function theme(page: Page, t: 'light' | 'night') {
  await page.evaluate((v) => localStorage.setItem('landas.display.v1', JSON.stringify({ theme: v })), t);
}

const handleOf = async (p: Page) => (await p.getByTestId('handle').innerText()).trim();

/** A passkey account in its own browser context (virtual authenticator), optionally with a role. */
async function person(browser: Browser, info: TestInfo, role?: 'organiser' | 'moderator', serviceWorkers: 'allow' | 'block' = 'block') {
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport: info.project.name === 'phone' ? { width: 360, height: 780 } : { width: 1440, height: 900 },
    serviceWorkers, locale: 'en-US',
  });
  const page = await context.newPage();
  await page.setExtraHTTPHeaders({ 'x-test-client-ip': `10.${rnd(250)}.${rnd(250)}.${rnd(250) + 1}` });
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await page.goto('/signin');
  await page.getByRole('button', { name: 'Make an account' }).click();
  await page.getByRole('button', { name: 'I saved my codes' }).click();
  await expect(page).toHaveURL(/\/account$/);
  const [row] = await sql!`select id from users where handle = ${await handleOf(page)}`;
  if (role) {
    // Grants apply at sign-in: give the role as `npm run db:bootstrap-admin` would, then sign in again.
    await owner!.transaction([
      owner!`insert into roles (user_id, role, psgc_code) values (${row!.id}, ${role}, null)`,
      owner!`delete from sessions where user_id = ${row!.id}`,
    ]);
    await page.goto('/signin');
    await page.getByRole('button', { name: 'Sign in with passkey' }).click();
    await expect(page).toHaveURL(/\/account$/);
  }
  return { page, context, id: row!.id as string };
}

/** Answers every question with the first choice, except lighting. */
async function answerAll(page: Page, lighting: 'Well lit' | 'Dark', info: TestInfo, prefix?: string) {
  for (let i = 0; i < 7; i++) {
    const step = page.getByText(/^Question \d+ of \d+$/);
    if (!(await step.isVisible().catch(() => false))) break;
    const [, n, total] = /Question (\d+) of (\d+)/.exec(await step.innerText())!;
    const legend = await page.locator('legend h2').innerText();
    if (/lit at night/.test(legend)) await page.getByLabel(lighting, { exact: true }).check();
    else await page.locator('.cm-choice').first().click();
    if (prefix && n === '1') {
      await checkScreen(page);
      await shot(page, info, `${prefix}-question`);
    }
    await page.getByRole('button', { name: 'Next' }).click();
    if (n === total) break;
  }
  await expect(page.getByRole('heading', { name: 'Check your answers' })).toBeVisible();
}

test('@community a mapathon from start to a map-editor file: offline check, disagreement, moderator', async ({ browser }, info) => {
  test.skip(!sql || !owner, 'needs the dev database and its owner role');
  test.setTimeout(300_000);
  const people: Awaited<ReturnType<typeof person>>[] = [];
  const outside: string[] = [];
  let mapathonId: string | undefined;
  const watch = (p: Page) =>
    p.on('request', (r) => {
      if (/openstreetmap\.org|maproulette/i.test(new URL(r.url()).host)) outside.push(r.url());
    });

  try {
    // 1. The organiser draws a box over Intramuros and starts a mapathon.
    const org = await person(browser, info, 'organiser');
    people.push(org);
    watch(org.page);
    await theme(org.page, 'light');
    await org.page.goto('/community');
    await expect(org.page.getByRole('link', { name: 'Start a mapathon' })).toBeVisible();
    await checkScreen(org.page);
    await shot(org.page, info, '01-community-light');
    await org.page.goto('/community/new#17.2/14.5868/120.9790');
    const use = org.page.getByRole('button', { name: 'Use this area' });
    await expect(use).toBeEnabled({ timeout: 30_000 });
    await expect(org.page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await checkScreen(org.page, { console: true });
    await shot(org.page, info, '02-new-mapathon-map');
    await use.click();
    await expect(org.page.getByText(/^\d+ streets in this area\. Two people will check each one\.$/)).toBeVisible({ timeout: 30_000 });
    await checkScreen(org.page, { console: true });
    await shot(org.page, info, '03-new-mapathon-streets');
    await org.page.getByRole('button', { name: 'Next' }).click();
    await org.page.getByLabel('Name').fill(`Intramuros check ${info.project.name}`);
    await checkScreen(org.page, { console: true });
    await shot(org.page, info, '04-new-mapathon-details');
    await org.page.getByRole('button', { name: 'Start mapathon' }).click();
    await expect(org.page).toHaveURL(/\/mapathon\/[0-9a-f-]{36}$/);
    mapathonId = org.page.url().split('/').pop()!;
    const tasks = await sql!`select count(*)::int as n from audit_tasks where mapathon_id = ${mapathonId}`;
    expect(tasks[0]!.n).toBeGreaterThan(0);

    // 2. The first volunteer checks a street, loses signal before sending, and it is sent when signal returns.
    const v1 = await person(browser, info);
    people.push(v1);
    watch(v1.page);
    for (const t of ['light', 'night'] as const) {
      await theme(v1.page, t);
      await v1.page.goto(`/mapathon/${mapathonId}`);
      await expect(v1.page.getByTestId('streets')).not.toHaveAttribute('data-count', '0', { timeout: 30_000 });
      await checkScreen(v1.page);
      await shot(v1.page, info, `10-mapathon-volunteer-${t}`);
    }
    await theme(v1.page, 'light');
    await v1.page.reload();
    await v1.page.getByRole('button', { name: 'Check a street' }).click();
    await expect(v1.page).toHaveURL(/\/audit\/[0-9a-f-]{36}\?m=/);
    const taskId = new URL(v1.page.url()).pathname.split('/').pop()!;
    await expect(v1.page.getByRole('button', { name: 'Start the questions' })).toBeVisible();
    await checkScreen(v1.page);
    await shot(v1.page, info, '11-audit-intro-light');
    await v1.page.getByRole('button', { name: 'Start the questions' }).click();
    await answerAll(v1.page, 'Well lit', info, '12-audit');
    await checkScreen(v1.page);
    await shot(v1.page, info, '13-audit-review');

    await v1.context.setOffline(true);
    await v1.page.getByRole('button', { name: 'Send answers' }).click();
    await expect(v1.page.getByRole('heading', { name: 'Saved on this phone' })).toBeVisible();
    await checkScreen(v1.page);
    await shot(v1.page, info, '14-audit-saved-offline');
    expect(await sql!`select 1 from audits where task_id = ${taskId}`).toHaveLength(0);
    await v1.context.setOffline(false);
    await expect(v1.page.getByRole('heading', { name: 'Thank you. Your answers were sent.' })).toBeVisible({ timeout: 20_000 });
    await shot(v1.page, info, '15-audit-sent');
    const [afterOne] = await sql!`select status from audit_tasks where id = ${taskId}`;
    expect(afterOne!.status).toBe('one');

    // 3. A second volunteer is sent to the same street (it needs a second person) and sees it differently.
    const v2 = await person(browser, info);
    people.push(v2);
    watch(v2.page);
    await theme(v2.page, 'night');
    await v2.page.goto(`/mapathon/${mapathonId}`);
    await v2.page.getByRole('button', { name: 'Check a street' }).click();
    await expect(v2.page).toHaveURL(new RegExp(`/audit/${taskId}\\?m=`));
    await checkScreen(v2.page);
    await shot(v2.page, info, '20-audit-intro-night');
    await v2.page.getByRole('button', { name: 'Start the questions' }).click();
    await answerAll(v2.page, 'Dark', info, '21-audit-night');
    await v2.page.getByRole('button', { name: 'Send answers' }).click();
    await expect(v2.page.getByRole('heading', { name: 'Thank you. Your answers were sent.' })).toBeVisible();
    const [afterTwo] = await sql!`select status from audit_tasks where id = ${taskId}`;
    expect(afterTwo!.status).toBe('disputed');

    // 4. A moderator settles it, seeing only "first" and "second" person.
    const mod = await person(browser, info, 'moderator');
    people.push(mod);
    watch(mod.page);
    const item = mod.page.locator(`[data-task-id="${taskId}"]`);
    // One street at a time: put others aside until this one is up.
    const reach = async () => {
      await expect(mod.page.locator('[data-task-id]')).toBeVisible({ timeout: 30_000 });
      for (let i = 0; i < 20 && !(await item.isVisible()); i++) await mod.page.getByRole('button', { name: 'Decide later' }).click();
    };
    for (const t of ['light', 'night'] as const) {
      await theme(mod.page, t);
      await mod.page.goto('/community/review');
      await reach();
      await expect(item.getByText('First person: Well lit')).toBeVisible();
      await checkScreen(mod.page, { console: true });
      await shot(mod.page, info, `30-review-${t}`);
    }
    await expect(mod.page.getByRole('button', { name: 'Save decision' })).toBeDisabled();
    await item.getByLabel('Second person: Dark').check();
    await mod.page.getByRole('button', { name: 'Save decision' }).click();
    await expect(item).toBeHidden();
    const [afterMod] = await sql!`select status from audit_tasks where id = ${taskId}`;
    expect(afterMod!.status).toBe('resolved');

    // 5. The organiser sees the numbers they act on and downloads the file for map editors.
    for (const t of ['light', 'night'] as const) {
      await theme(org.page, t);
      await org.page.goto(`/mapathon/${mapathonId}`);
      await expect(org.page.getByRole('heading', { name: 'For the organizer' })).toBeVisible();
      await expect(org.page.locator('.cm-counts > div').first().locator('.cm-num')).toHaveText('1');
      await checkScreen(org.page);
      await shot(org.page, info, `40-mapathon-organiser-${t}`);
    }
    const download = org.page.waitForEvent('download');
    await org.page.getByRole('button', { name: 'Download places to look at' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^intramuros-check-.*-places-to-look-at\.geojson$/);
    const text = readFileSync((await file.path())!, 'utf8');
    expect(validateTaskFile(text)).toEqual([]);
    const places = text.trim().split('\n').map((l) => JSON.parse(l));
    expect(places).toHaveLength(1);
    expect(places[0].id).toMatch(/^way\/\d+$/);
    expect(places[0].cooperativeWork).toBeUndefined();
    const counts = org.page.getByText(/^Suggested fixes: \d+\. Places to look at: 1\.$/);
    await expect(counts).toBeVisible();
    // The moderator's "Dark" reaches a map editor: as a tag fix when the street is a whole way, else as a note.
    let suggested = String(places[0].properties.notes);
    if (!(await counts.innerText()).startsWith('Suggested fixes: 0.')) {
      const fixes = org.page.waitForEvent('download');
      await org.page.getByRole('button', { name: 'Download suggested fixes' }).click();
      const fixText = readFileSync((await (await fixes).path())!, 'utf8');
      expect(validateTaskFile(fixText)).toEqual([]);
      suggested += fixText;
    }
    expect(suggested).toMatch(/lit=no|"lit":"no"/);
    await shot(org.page, info, '41-mapathon-exported');

    // AC19: nothing was sent to OpenStreetMap or MapRoulette at any point.
    expect(outside).toEqual([]);
  } finally {
    if (mapathonId) await sql!`delete from mapathons where id = ${mapathonId}`;
    for (const p of people) {
      await sql!`delete from users where id = ${p.id}`;
      await p.context.close();
    }
  }
});

test('@community signed-out visitors see mapathons and are asked to sign in before checking', async ({ page }, info) => {
  test.skip(!sql, 'needs the dev database');
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/community');
  await expect(page.getByRole('heading', { level: 1, name: 'Help check streets' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mapathons you can join' })).toBeVisible();
  await expect(page.getByText('Looking for mapathons')).toBeHidden({ timeout: 20_000 });
  await checkScreen(page);
  await page.goto('/audit/00000000-0000-4000-8000-000000000000');
  await expect(page.getByText("We can't find this street. Go back to the mapathon and pick another.")).toBeVisible();
  await checkScreen(page);
  await page.goto('/community/review');
  await expect(page.getByText('Sign in with a moderator account to see these answers.')).toBeVisible();
});

test('@community a started street opens, takes answers and sends after closing the app without signal', async ({ browser }, info) => {
  test.skip(!sql || !owner, 'needs the dev database and its owner role');
  test.setTimeout(240_000);
  let mapathonId: string | undefined;
  // The installed app: its service worker is what answers when there is no signal.
  const me = await person(browser, info, 'organiser', 'allow');
  const { context } = me;
  try {
    const name = `Offline check ${info.project.name}`;
    let page = me.page;
    await page.goto('/community/new#17.2/14.5868/120.9790');
    await expect(page.getByRole('button', { name: 'Use this area' })).toBeEnabled({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Use this area' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Name').fill(name);
    await page.getByRole('button', { name: 'Start mapathon' }).click();
    await expect(page).toHaveURL(/\/mapathon\/[0-9a-f-]{36}$/);
    mapathonId = page.url().split('/').pop()!;
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30_000 });
    await page.getByRole('button', { name: 'Check a street' }).click();
    await expect(page.getByRole('button', { name: 'Start the questions' })).toBeVisible();
    const audit = new URL(page.url()).pathname;
    const street = await page.locator('.cm-head h1').innerText();
    await page.close();

    // Cold start with no signal: the way back to the street is on Help out, and the questions open.
    await context.setOffline(true);
    page = await context.newPage();
    await page.goto('/help');
    const started = page.getByRole('list', { name: 'Streets you started' }).getByRole('link');
    await expect(started).toContainText(street, { timeout: 30_000 });
    await checkScreen(page);
    await started.click();
    await page.getByRole('button', { name: 'Start the questions' }).click();
    await page.locator('.cm-choice').first().click();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText(/^Question 2 of/)).toBeVisible();
    await shot(page, info, '16-audit-cold-offline');
    await page.close();

    // Closed halfway and opened again by its own address: the first answer is still there.
    page = await context.newPage();
    await page.goto(audit);
    await expect(page.getByText(/^Question 2 of/)).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Back', exact: true }).last().click();
    await expect(page.locator('.cm-choice input').first()).toBeChecked();
    await answerAll(page, 'Well lit', info);
    await page.getByRole('button', { name: 'Send answers' }).click();
    await expect(page.getByRole('heading', { name: 'Saved on this phone' })).toBeVisible();
    await page.close();

    // Closed again before the signal returns. Opening the community page with signal sends it.
    page = await context.newPage();
    await page.goto(audit);
    await expect(page.getByRole('heading', { name: 'Saved on this phone' })).toBeVisible({ timeout: 30_000 });
    expect(await sql!`select 1 from audits where auditor_id = ${me.id}`).toHaveLength(0);
    await context.setOffline(false);
    await expect(page.getByRole('heading', { name: 'Thank you. Your answers were sent.' })).toBeVisible({ timeout: 30_000 });
    expect(await sql!`select 1 from audits where auditor_id = ${me.id}`).toHaveLength(1);
  } finally {
    if (mapathonId) await sql!`delete from mapathons where id = ${mapathonId}`;
    await sql!`delete from users where id = ${me.id}`;
    await context.close();
  }
});
