import AxeBuilder from '@axe-core/playwright';
import { neon } from '@neondatabase/serverless';
import { expect, test, type BrowserContext, type CDPSession, type Page, type TestInfo } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

/**
 * Backup of needs and saved places across two devices (SPEC AC5, AC25, AC30): signing in alone never backs anything
 * up; a separate yes names what is kept; two browser contexts with the same passkey end with the same needs and
 * places; a change made without signal on one device that clashes with the other is kept as a copy; turning backup
 * off deletes the copy in the account and says so, while both devices keep their own items.
 * Needs the Neon dev branch and a build (`npx vite build`, or E2E_DIST for a separate folder).
 */
const evidenceDir = 'docs/evidence/sync';
mkdirSync(evidenceDir, { recursive: true });
const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));

if (!process.env.DATABASE_URL_APP && existsSync('.env.local')) process.loadEnvFile('.env.local');
const sql = process.env.DATABASE_URL_APP ? neon(process.env.DATABASE_URL_APP) : null;

test.use({ serviceWorkers: 'block' });

const clientIp = () => `10.${rnd(250)}.${rnd(250)}.${rnd(250) + 1}`;
function rnd(n: number) {
  return Math.floor(Math.random() * n);
}

async function authenticator(page: Page): Promise<{ cdp: CDPSession; id: string }> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true,
    },
  });
  return { cdp, id: authenticatorId };
}

/** Screenshot plus the screen checks: axe, banned words outside "More info", one primary action, no sideways scroll. */
async function evidence(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'));
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`)).toEqual([]);
  const text = await page.locator('main').evaluate((main) => {
    const clone = main.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('[data-disclosure], script, style').forEach((n) => n.remove());
    return clone.innerText;
  });
  expect(bannedHits(text, ['walker'], banned)).toEqual([]);
  expect(await page.locator('main :is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `${evidenceDir}/${name}-${info.project.name}.png`, fullPage: true });
}

/** Saved profiles and places on one device, read from its own storage. */
async function deviceItems(page: Page) {
  return page.evaluate(() => {
    const profiles = JSON.parse(localStorage.getItem('landas.profile.active.v1') ?? '{"saved":[]}').saved as { name: string; limits: { speedMps: number } }[];
    const places = JSON.parse(localStorage.getItem('landas:plan:saved') ?? '[]') as { name: string }[];
    return { profiles: profiles.map((p) => `${p.name}@${p.limits.speedMps}`).sort(), places: places.map((p) => p.name).sort() };
  });
}

async function savePlace(page: Page, place: { id: string; name: string; lon: number; lat: number }) {
  await page.evaluate((p) => {
    const list = JSON.parse(localStorage.getItem('landas:plan:saved') ?? '[]');
    list.unshift({ ...p, area: 'Manila', kind: 'church', fromDevice: false, approx: false });
    localStorage.setItem('landas:plan:saved', JSON.stringify(list));
  }, place);
}

/** One tap uses a profile and goes to the map; its limits are changed back on the needs screen. */
async function pickProfile(page: Page, name: string) {
  const tile = page.locator('.needs-tile').filter({ hasText: new RegExp(`^${name}`) });
  if ((await tile.getAttribute('aria-pressed')) === 'true') return;
  await tile.click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/profiles');
}

/** Makes a saved profile through the needs screen, as a walker would. */
async function makeProfile(page: Page, name: string, speed: string) {
  await page.goto('/profiles');
  await pickProfile(page, 'Wheelchair');
  await page.getByRole('button', { name: 'Make a copy with my limits', exact: true }).click();
  await page.getByLabel('Profile name').fill(name);
  await page.getByLabel(/^Travel speed/).fill(speed);
  await page.getByRole('button', { name: 'Save and use', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function editSpeed(page: Page, name: string, speed: string) {
  await pickProfile(page, name);
  await page.getByRole('button', { name: 'Edit this profile', exact: true }).click();
  await page.getByLabel(/^Travel speed/).fill(speed);
  await page.getByRole('button', { name: 'Save and use', exact: true }).click();
}

const backupRows = async (handle: string) =>
  (await sql!`select count(*)::int as n from synced_items i join users u on u.id = i.user_id where u.handle = ${handle}`)[0]!.n as number;
const consentRows = async (handle: string) =>
  (await sql!`select count(*)::int as n from sync_consents c join users u on u.id = c.user_id where u.handle = ${handle}`)[0]!.n as number;

test('@sync backup needs a separate yes, keeps two devices the same, keeps clashing changes, and turns off cleanly', async ({ browser, page }, info) => {
  test.skip(!sql, 'needs the dev database');
  test.setTimeout(240_000);
  if (info.project.name === 'phone') await page.setViewportSize({ width: 360, height: 800 });
  const ip = clientIp();
  await page.setExtraHTTPHeaders({ 'x-test-client-ip': ip });
  let handle = '';
  let second: BrowserContext | null = null;
  try {
    // Device A: an account, a saved profile and a saved place.
    const a = await authenticator(page);
    await page.goto('/signin');
    await page.getByRole('button', { name: 'Make an account' }).click();
    await page.getByRole('button', { name: 'I saved my codes' }).click();
    await expect(page).toHaveURL(/\/account$/);
    handle = (await page.getByTestId('handle').innerText()).trim();
    await makeProfile(page, 'Daily', '0.8');
    await savePlace(page, { id: 'e2e:quiapo', name: 'Quiapo Church', lon: 120.98375, lat: 14.59872 });

    // 1. Signed in, but nothing is backed up: backup is off until the walker says yes.
    await page.goto('/account?theme=light');
    await expect(page.getByTestId('backup-state')).toHaveText('Off. Your needs and places stay on this phone.');
    expect(await consentRows(handle)).toBe(0);
    expect(await backupRows(handle)).toBe(0);
    await evidence(page, info, '01-account-off');

    // 2. The separate yes: what is kept, that it is health information, how to stop.
    await page.getByRole('link', { name: 'Set up backup' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Back up your needs and places?' })).toBeVisible();
    await expect(page.getByText('That is private health information.')).toBeVisible();
    await expect(page.getByText('Your needs and their limits')).toBeVisible();
    await expect(page.getByText('Never your location or your walks.')).toBeVisible();
    await expect(page.getByText('You can turn it off here at any time. Then we delete the copy.')).toBeVisible();
    await evidence(page, info, '02-ask');
    await page.getByRole('button', { name: 'More info' }).click();
    await expect(page.getByText('Only you can see it. Staff and city offices cannot.')).toBeVisible();
    await page.waitForTimeout(250);
    await evidence(page, info, '02-ask-more-info');
    await page.goto('/account/backup?theme=night');
    await expect(page.getByRole('heading', { level: 1, name: 'Back up your needs and places?' })).toBeVisible();
    await evidence(page, info, '02-ask-night');
    expect(await consentRows(handle)).toBe(0);

    await page.getByRole('button', { name: 'Back up my needs' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Backup is on' })).toBeVisible();
    await expect(page.getByText('Everything is backed up.')).toBeVisible();
    expect(await consentRows(handle)).toBe(1);
    await expect.poll(() => backupRows(handle)).toBe(2);
    await evidence(page, info, '03-on-night');
    await page.goto('/account/backup?theme=light');
    await expect(page.getByText('Everything is backed up.')).toBeVisible();
    await evidence(page, info, '03-on');

    // Device B: the same passkey in a second browser, with its own saved place.
    const use = info.project.use;
    second = await browser.newContext({
      baseURL: use.baseURL,
      userAgent: use.userAgent,
      isMobile: use.isMobile,
      hasTouch: use.hasTouch,
      deviceScaleFactor: use.deviceScaleFactor,
      viewport: page.viewportSize()!,
      serviceWorkers: 'block',
    });
    const pageB = await second.newPage();
    await pageB.setExtraHTTPHeaders({ 'x-test-client-ip': ip });
    const b = await authenticator(pageB);
    const { credentials } = await a.cdp.send('WebAuthn.getCredentials', { authenticatorId: a.id });
    expect(credentials).toHaveLength(1);
    await b.cdp.send('WebAuthn.addCredential', { authenticatorId: b.id, credential: credentials[0]! });
    await pageB.goto('/');
    await savePlace(pageB, { id: 'e2e:luneta', name: 'Rizal Park', lon: 120.97939, lat: 14.58316 });
    await pageB.goto('/signin?theme=light');
    await pageB.getByRole('button', { name: 'Sign in with passkey' }).click();
    await expect(pageB).toHaveURL(/\/account$/);
    await expect(pageB.getByTestId('handle')).toHaveText(handle);

    // 3. Signing in on B does not bring A's items or send B's: B must say yes on its own.
    await expect(pageB.getByTestId('backup-state')).toHaveText('Off. Your needs and places stay on this phone.');
    expect(await deviceItems(pageB)).toEqual({ profiles: [], places: ['Rizal Park'] });
    expect(await backupRows(handle)).toBe(2);
    await pageB.getByRole('link', { name: 'Set up backup' }).click();
    await expect(pageB.getByText('Backup is already on for your account on another phone.')).toBeVisible();
    await pageB.getByRole('button', { name: 'Back up my needs' }).click();
    await expect(pageB.getByText('Everything is backed up.')).toBeVisible();
    await expect.poll(() => deviceItems(pageB)).toEqual({ profiles: ['Daily@0.8'], places: ['Quiapo Church', 'Rizal Park'] });

    // A picks up B's place when it opens again.
    await page.goto('/account/backup?theme=light');
    await expect.poll(() => deviceItems(page)).toEqual({ profiles: ['Daily@0.8'], places: ['Quiapo Church', 'Rizal Park'] });

    // 4. A changes Daily without signal; B changes Daily too and gets there first. A keeps its change as a copy.
    await page.goto('/profiles');
    await page.context().setOffline(true);
    await editSpeed(page, 'Daily', '0.5');
    await pageB.goto('/profiles');
    await editSpeed(pageB, 'Daily', '1.1');
    await pageB.goto('/account/backup?theme=light');
    await expect(pageB.getByText('Everything is backed up.')).toBeVisible();
    await expect.poll(() => sql!`select rev from synced_items i join users u on u.id = i.user_id where u.handle = ${handle} and kind = 'profile'`.then((r) => r[0]?.rev)).toBe(2);
    await page.context().setOffline(false);
    await page.goto('/account/backup?theme=light');
    await expect.poll(() => deviceItems(page), { timeout: 20_000 }).toEqual({
      profiles: ['Daily (copy)@0.5', 'Daily@1.1'],
      places: ['Quiapo Church', 'Rizal Park'],
    });
    await expect(page.getByText('Two phones changed the same thing. We kept both. Look for (copy) in the name.')).toBeVisible();
    await evidence(page, info, '04-kept-both');
    await pageB.goto('/account/backup?theme=light');
    await expect.poll(() => deviceItems(pageB)).toEqual({ profiles: ['Daily (copy)@0.5', 'Daily@1.1'], places: ['Quiapo Church', 'Rizal Park'] });

    // 5. Turning off on B deletes the copy in the account and says so; both devices keep everything.
    await pageB.getByRole('button', { name: 'Turn off backup' }).click();
    const dialog = pageB.getByRole('dialog', { name: 'Turn off backup?' });
    await expect(dialog).toBeVisible();
    await evidence(pageB, info, '05-off-confirm');
    await dialog.getByRole('button', { name: 'Turn off backup' }).click();
    await expect(pageB.getByRole('heading', { level: 1, name: 'Backup is off' })).toBeVisible();
    await expect(pageB.getByText('We deleted the copy in your account. Everything is still on this phone.')).toBeVisible();
    expect(await backupRows(handle)).toBe(0);
    expect(await consentRows(handle)).toBe(0);
    expect((await deviceItems(pageB)).places).toHaveLength(2);
    await evidence(pageB, info, '06-off-done');
    await pageB.evaluate(() => document.documentElement.setAttribute('data-theme', 'night'));
    await evidence(pageB, info, '06-off-done-night');

    // A learns backup was turned off elsewhere, stops, and keeps its items.
    await page.goto('/account/backup?theme=light');
    await expect(page.getByText('Backup was turned off on another phone. Everything is still on this phone.')).toBeVisible();
    expect((await deviceItems(page)).profiles).toHaveLength(2);
    expect(await backupRows(handle)).toBe(0);
    await evidence(page, info, '07-stopped-elsewhere');
  } finally {
    await second?.close();
    if (handle) await sql!`delete from users where handle = ${handle}`;
  }
});
