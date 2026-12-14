import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { CDPSession, Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';

/**
 * account evidence: passkey sign-up, sign-in, sign-out, recovery codes, data export and account deletion in a real
 * Chromium with a CDP virtual authenticator (a phone's screen lock), at phone and desktop size.
 * Needs the Neon dev branch (DATABASE_URL_APP in .env.local) and `npm run build`.
 */
const evidenceDir = 'docs/evidence/account';
mkdirSync(evidenceDir, { recursive: true });

// Words a walker must never see on these screens (DESIGN §12.2, the brief for account).
const technical = /webauthn|credential|authenticator|assertion|attestation|\btoken\b|\bsession\b|\bapi\b/i;

async function virtualAuthenticator(page: Page): Promise<{ cdp: CDPSession; authenticatorId: string }> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return { cdp, authenticatorId };
}

async function shot(page: Page, name: string, project: string) {
  await page.screenshot({ path: `${evidenceDir}/${name}-${project}.png`, fullPage: true });
}

async function checkScreen(page: Page) {
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(technical);
}

test.beforeEach(async ({ page }) => {
  // Each run gets its own client address so the per-address sign-up limit (5 an hour) is not shared.
  const ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
  await page.setExtraHTTPHeaders({ 'x-test-client-ip': ip });
});

test('@auth a walker makes an account, signs out and in, recovers, exports and deletes it', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const project = testInfo.project.name;
  const { cdp, authenticatorId } = await virtualAuthenticator(page);

  // 1. Sign-in screen: one primary action, plain words, "What is a passkey?" behind More info.
  await page.goto('/signin');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in with passkey' })).toBeVisible();
  await expect(page.getByText('What is a passkey?')).toBeHidden();
  await checkScreen(page);
  await shot(page, '01-signin', project);
  await page.getByRole('button', { name: 'More info' }).click();
  await expect(page.getByText('What is a passkey?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'More info' })).toHaveAttribute('aria-expanded', 'true');
  await page.waitForTimeout(250); // let the 180 ms chevron turn finish before the screenshot
  await shot(page, '02-signin-more-info', project);

  // 2. Make an account: the screen lock creates a passkey, then the recovery codes are shown once.
  await page.getByRole('button', { name: 'Make an account' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Save your recovery codes' })).toBeVisible();
  const codes = await page.getByTestId('recovery-codes').getByRole('listitem').allInnerTexts();
  expect(codes).toHaveLength(10);
  for (const c of codes) expect(c.replace(/\s/g, '')).toMatch(/^[0-9A-Z]{26}$/);
  const typedCodes = codes.map((c) => c.replace(/\s+/g, ' ').trim());
  await checkScreen(page);
  await shot(page, '03-recovery-codes', project);
  const fileDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as a file' }).click();
  expect(readFileSync(await (await fileDownload).path(), 'utf8')).toContain(typedCodes[0]!);
  await page.getByRole('button', { name: 'I saved my codes' }).click();

  // 3. Account screen.
  await expect(page).toHaveURL(/\/account$/);
  const handle = (await page.getByTestId('handle').innerText()).trim();
  expect(handle).toMatch(/^walker_[a-z0-9]{6}$/);
  await expect(page.getByText('10 codes left.')).toBeVisible();
  await checkScreen(page);
  await shot(page, '04-account', project);

  // The session cookie has the flags the threat model asks for.
  const cookie = (await page.context().cookies()).find((c) => c.name === '__Host-landas_sid');
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });

  // 4. Sign out, then sign back in with the passkey.
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(/\/signin$/);
  expect((await page.request.get('/api/me')).status()).toBe(401);
  await page.getByRole('button', { name: 'Sign in with passkey' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByTestId('handle')).toHaveText(handle);

  // 5. Lost phone: the passkey is gone from this device. A recovery code gets back in, then a new passkey.
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await cdp.send('WebAuthn.clearCredentials', { authenticatorId });
  await page.getByRole('link', { name: 'Use a recovery code' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Use a recovery code' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Recovery code' }).fill('AAAA BBBB CCCC DDDD EEEE FFFF GG');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText("That code didn't work. Check it and try again.");
  await shot(page, '05-recovery-wrong-code', project);
  await page.getByRole('textbox', { name: 'Recovery code' }).fill(typedCodes[3]!.toLowerCase());
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Add a passkey to this phone' })).toBeVisible();
  await checkScreen(page);
  await shot(page, '06-recovery-add-passkey', project);
  await page.getByRole('button', { name: 'Add a passkey' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByText('9 codes left.')).toBeVisible();

  // 6. Download my data: a screen-lock check first, then a file with everything we keep.
  const exportDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download my data' }).click();
  const data = JSON.parse(readFileSync(await (await exportDownload).path(), 'utf8'));
  expect(data.account.handle).toBe(handle);
  expect(data.passkeys).toHaveLength(2);
  expect(data.recoveryCodes).toEqual({ unused: 9, used: 1 });
  expect(JSON.stringify(data)).not.toMatch(/public_?key|code_?hash|id_?hash/i);
  await expect(page.getByRole('status').filter({ hasText: 'Your data file is downloaded.' })).toBeVisible();
  await shot(page, '07-account-data-downloaded', project);

  // 7. New recovery codes replace the old ones.
  await page.getByRole('button', { name: 'Get new codes' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Save your recovery codes' })).toBeVisible();
  await expect(page.getByText('Your old codes no longer work.')).toBeVisible();
  await page.getByRole('button', { name: 'I saved my codes' }).click();
  await expect(page.getByText('10 codes left.')).toBeVisible();

  // 8. Delete the account: a calm confirmation that says what is lost, then a screen-lock check.
  await page.getByRole('button', { name: 'Delete my account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Keep my account' })).toBeFocused();
  await shot(page, '08-delete-confirm', project);
  await dialog.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page).toHaveURL(/\/signin\?deleted=1$/);
  await expect(page.getByText('Your account is deleted.')).toBeVisible();
  await checkScreen(page);
  await shot(page, '09-deleted', project);
  expect((await page.request.get('/api/me')).status()).toBe(401);

  // 9. The passkey left on this phone no longer opens anything.
  await page.getByRole('button', { name: 'Sign in with passkey' }).click();
  await expect(page.getByRole('alert')).toHaveText("That sign-in didn't work. Try again, or use a recovery code.");
  await shot(page, '10-signin-after-delete', project);
});

test('@auth the account screen asks a signed-out visitor to sign in', async ({ page }) => {
  await page.goto('/account');
  await expect(page.getByRole('heading', { level: 1, name: 'Your account' })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/signin\?next=\/account$/);
});

test('@auth too many recovery tries get a plain wait message', async ({ page }, testInfo) => {
  await page.goto('/signin/recovery');
  for (let i = 0; i < 11; i++) {
    await page.getByRole('textbox', { name: 'Recovery code' }).fill(`ZZZZ ZZZZ ZZZZ ZZZZ ZZZZ ZZZZ ${String(i).padStart(2, '0')}`);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
  }
  await expect(page.getByRole('alert')).toHaveText('Too many tries. Wait a few minutes, then try again.');
  await shot(page, '11-too-many-tries', testInfo.project.name);
});

test('@auth a request from another site cannot sign anyone out', async ({ request }) => {
  const res = await request.post('/api/auth/logout', {
    headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
    data: {},
  });
  expect(res.status()).toBe(403);
  expect((await res.json()).detail).toBe('This came from another site, so we stopped it.');
});
