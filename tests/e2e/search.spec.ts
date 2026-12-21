import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';

/**
 * search (SPEC AC4, AC30): search on the map home (/?find=1) at phone and desktop size.
 * Data: tests/fixtures/search (the national gazetteer plus central-Manila shards, cut from the national build) is
 * served for every `/data/search/…` request, so the run is the same on any machine. The last group runs against the
 * full national build in data/build/search when it exists (local evidence), through the dev data route.
 */
const FIXTURE = 'tests/fixtures/search';
const NATIONAL = 'data/build/search/gazetteer.json.gz';
const evidence = 'docs/evidence/search';
mkdirSync(evidence, { recursive: true });

async function useFixture(context: BrowserContext) {
  await context.route('**/data/search/*', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!;
    const file = `${FIXTURE}/${name}`;
    if (!existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ status: 200, body: readFileSync(file), contentType: 'application/octet-stream' });
  });
}

const field = (page: Page) => page.getByRole('combobox', { name: 'Search for a place' });
const listbox = (page: Page) => page.getByRole('listbox');
const options = (page: Page) => page.getByRole('option');
const status = (page: Page) => page.getByRole('region', { name: 'Find a place' }).getByRole('status');

async function shot(page: Page, name: string, project: string) {
  await page.screenshot({ path: `${evidence}/${name}-${project}.png`, fullPage: true });
}

test.describe('@search entry focus', () => {
  for (const entry of ['field', 'shortcut'] as const) {
    test(`home search ${entry} focuses the field for typing`, async ({ page }) => {
      await page.goto('/');
      await expect(field(page)).toBeVisible();
      if (entry === 'field') await field(page).click();
      else await page.keyboard.press('/');
      await expect(page).toHaveURL(/\/\?find=1/);
      await expect(field(page)).toBeFocused();
      await page.keyboard.type('Quiapo');
      await expect(field(page)).toHaveValue('Quiapo');
    });
  }
});

test.describe('@search place search', () => {
  test.beforeEach(async ({ context, page }) => {
    await useFixture(context);
    await page.goto('/?find=1');
  });
  // The search worker may still be fetching shards when a test ends; drop the fixture route without waiting for it,
  // or closing the context can hang on an unfinished route handler.
  test.afterEach(async ({ context }) => {
    await context.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('@search empty screen: one heading, one field, a plain hint, no axe violations', async ({ page }, info) => {
    await expect(page.getByRole('heading', { level: 1, name: 'Find a place' })).toBeAttached();
    await expect(field(page)).not.toBeFocused();
    await expect(field(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Try a name, a street, or a word like palengke.')).toBeVisible();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await shot(page, 'empty', info.project.name);
  });

  test('@search a Filipino place word finds markets, and the count is announced in words', async ({ page }, info) => {
    await field(page).fill('palengke');
    await expect(listbox(page)).toBeVisible();
    await expect(field(page)).toHaveAttribute('aria-expanded', 'true');
    const n = await options(page).count();
    expect(n).toBeGreaterThanOrEqual(5);
    for (let i = 0; i < 5; i++) await expect(options(page).nth(i)).toContainText('Market');
    await expect(status(page)).toHaveText(`${n} places found.`);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await shot(page, 'filipino-place-word', info.project.name);
  });

  test('@search typing results: Quiapo Church first, also with typos', async ({ page }, info) => {
    await field(page).fill('Quiapo church');
    await expect(options(page).first()).toContainText('Quiapo Church');
    await expect(options(page).first()).toContainText('Quiapo, Manila');
    await shot(page, 'typing-results', info.project.name);
    await field(page).fill('Quaipo chruch');
    await expect(options(page).first()).toContainText('Quiapo Church');
  });

  test('@search matches without accents: Paranaque finds Parañaque, Las Pinas finds Las Piñas', async ({ page }, info) => {
    await field(page).fill('Paranaque');
    await expect(options(page).first()).toContainText('Parañaque');
    await expect(options(page).first()).toContainText('City');
    await shot(page, 'accent-free', info.project.name);
    await field(page).fill('Las Pinas');
    await expect(options(page).first()).toContainText('Las Piñas');
  });

  test('@search stations and everyday names: LRT Pedro Gil, Taft', async ({ page }) => {
    await field(page).fill('LRT Pedro Gil');
    await expect(options(page).first()).toContainText('Pedro Gil');
    await expect(options(page).first()).toContainText('Train station');
    await field(page).fill('Taft');
    await expect(options(page).first()).toContainText('Taft Avenue');
  });

  test('@search keyboard: arrows move, Escape steps back then clears, Enter picks; focus stays in the field', async ({ page }) => {
    const input = field(page);
    await expect(input).toBeVisible();
    await expect(input).not.toBeFocused();
    await input.focus();
    await page.keyboard.type('palengke');
    await expect(options(page).first()).toBeVisible();
    const n = await options(page).count();

    await page.keyboard.press('ArrowDown');
    const first = options(page).first();
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await expect(input).toHaveAttribute('aria-activedescendant', (await first.getAttribute('id'))!);
    await expect(input).toBeFocused();

    await page.keyboard.press('ArrowUp'); // wraps to the last
    await expect(options(page).nth(n - 1)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown'); // wraps to the first
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown');
    await expect(options(page).nth(1)).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('Escape');
    await expect(input).not.toHaveAttribute('aria-activedescendant', /./);
    await expect(input).toHaveValue('palengke');
    await page.keyboard.press('Escape');
    await expect(input).toHaveValue('');
    await expect(listbox(page)).toBeHidden();

    await input.fill('Quiapo church');
    await expect(options(page).first()).toContainText('Quiapo Church');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/place\//);
  });

  test('@search no match: says what happened and what to do, Search again returns to the field', async ({ page }, info) => {
    await field(page).fill('zzqxv');
    await expect(page.getByText("No match for 'zzqxv'. Check the spelling, or try a nearby landmark.")).toBeVisible();
    await expect(status(page)).toHaveText("No match for 'zzqxv'. Check the spelling, or try a nearby landmark.");
    await expect(field(page)).toHaveAttribute('aria-expanded', 'false');
    await shot(page, 'no-results', info.project.name);
    await page.getByRole('button', { name: 'Search again' }).click();
    await expect(field(page)).toBeFocused();
  });

  test('@search every target is at least 44 px (DESIGN asks 48, 56 for the field)', async ({ page }) => {
    await field(page).fill('palengke');
    await expect(options(page).first()).toBeVisible();
    const field56 = await page.locator('.srch-field').boundingBox();
    expect(field56!.height).toBeGreaterThanOrEqual(56);
    for (const el of await options(page).all()) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(56);
    const clear = await page.getByRole('button', { name: 'Clear search' }).boundingBox();
    expect(Math.min(clear!.width, clear!.height)).toBeGreaterThanOrEqual(48);
  });

  test('@search works with the network off once the area is saved on the device', async ({ page, context }, info) => {
    // What the offline-area download does: fetch the area's files and store them through the data seam's
    // layout (OPFS: landas-data/<path relative to the data root>).
    const files = readdirSync(FIXTURE).filter((f) => f.endsWith('.json.gz'));
    await page.evaluate(async (names) => {
      const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('landas-data', { create: true });
      const dir = await root.getDirectoryHandle('search', { create: true });
      for (const name of names) {
        const bytes = new Uint8Array(await (await fetch(`/data/search/${name}`)).arrayBuffer());
        const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
        await w.write(bytes);
        await w.close();
      }
    }, files);

    const dataRequests: string[] = [];
    // context-level: this also sees the search worker's requests
    context.on('request', (r) => r.url().includes('/data/search/') && dataRequests.push(r.url()));
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));

    await field(page).fill('palengke');
    await expect(options(page).first()).toContainText('Market');
    await expect(options(page).first()).toContainText('From your downloaded area');
    await field(page).fill('Paranaque');
    await expect(options(page).first()).toContainText('Parañaque');
    await shot(page, 'offline', info.project.name);
    expect(dataRequests).toEqual([]); // everything came from the device
    await context.setOffline(false);
  });
});

test.describe('@search national data (local build)', () => {
  test.skip(!existsSync(NATIONAL), 'needs the national build in data/build/search');

  test('@search the full national index answers across the Philippines', async ({ page }, info) => {
    await page.goto('/?find=1');
    for (const [q, want] of [
      ['SM Lanang Davao', 'SM Lanang Premier'],
      ['Session Road', 'Session Road'],
      ['simbahan quiapo', 'Quiapo Church'],
      ['Paranaque', 'Parañaque'],
    ] as const) {
      await field(page).fill(q);
      await expect(options(page).first()).toContainText(want);
    }
    await field(page).fill('palengke cubao');
    await expect(options(page).first()).toContainText('Market');
    await shot(page, 'national-palengke-cubao', info.project.name);
  });
});
