import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

/**
 * map home (SPEC AC1, AC2, AC3, AC30). Runs against the built app served by server/dev/serve.ts, which serves the
 * local data/build tiles and coverage under /data (Range requests), so it needs a local data build. Every wait on the
 * map uses `[data-testid=map][data-idle=true]`, set by MapView once all tiles and glyphs have drawn.
 */
const MANILA = '#16/14.5785/120.9845';
const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));

async function openMap(page: Page, query: string, hash = '') {
  // The first-use legend card is shown once; tests that need it clear the flag themselves. These tests are a returning
  // walker (the map was seen before), so the live map loads at once; the first visit has its own test below.
  await page.addInitScript(() => {
    localStorage.setItem('landas.legend.seen.v1', '1');
    localStorage.setItem('landas.map.seen.v1', '1');
  });
  await page.goto(`/${query}${hash}`);
  await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
}

/** Text a walker reads: everything outside More info / Why? panels and the licence credit. */
async function walkerText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('[data-disclosure], .maplibregl-ctrl-attrib, script, style')) continue;
      if (!el.checkVisibility?.() || el.closest('.sr')) continue;
      const t = n.textContent?.trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  });
}

test.describe('@map home', () => {
  test('@map a first visit shows the country at once and loads the live map when the walker reaches for it', async ({ page }) => {
    const mapCode: string[] = [];
    page.on('request', (r) => {
      if (/\/assets\/MapView-|\.pmtiles/.test(r.url())) mapCode.push(r.url());
    });
    await page.addInitScript(() => localStorage.setItem('landas.legend.seen.v1', '1'));
    await page.goto('/?theme=light');
    const preview = page.getByTestId('map-preview');
    await expect(preview).toBeVisible();
    await expect(page.getByText('Zoom in to see how well streets are checked')).toBeVisible();
    await page.waitForTimeout(1000);
    expect(mapCode, 'no map code or tiles before the walker reaches for the map').toEqual([]);

    await preview.click();
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
    expect(await page.evaluate(() => localStorage.getItem('landas.map.seen.v1'))).toBe('1');

    // The next visit goes straight to the live map.
    await page.reload();
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
  });


  test('@map the whole country loads from own-origin data, with the credit shown', async ({ page }) => {
    const foreign: string[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (!['http:', 'https:'].includes(u.protocol)) return; // data: and blob: stay in the page
      if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') foreign.push(r.url());
    });
    await openMap(page, '?theme=light');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('LANDAS');
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
    await expect(page.getByText('Zoom in to see how well streets are checked')).toBeVisible();
    const zoom = Number(new URL(page.url()).hash.slice(1).split('/')[0]);
    expect(zoom).toBeLessThan(7);
    expect(foreign, 'no third-party font, glyph, sprite or tile requests').toEqual([]);
  });

  test('@map the legend names all three line kinds in words', async ({ page }) => {
    await openMap(page, '?theme=light&profile=wheelchair', MANILA);
    await page.getByRole('button', { name: 'Map layers' }).click();
    const layers = page.getByRole('region', { name: 'Map layers' });
    for (const word of ['Fits you', 'Blocked for you', 'Not checked yet']) await expect(layers.getByText(word)).toBeVisible();
    await expect(layers.getByRole('checkbox', { name: 'Streets that fit you' })).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(layers).toBeHidden();
  });

  test('@map the first-use legend shows once on a phone', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone', 'the phone shows it as a card; the desktop panel always has it');
    await page.goto(`/?theme=light${MANILA}`);
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Got it' }).click();
    await page.reload();
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Got it' })).toHaveCount(0);
  });

  test('@map Manila shows a plain checked note with details behind More info', async ({ page }) => {
    await openMap(page, '?theme=light&profile=wheelchair', MANILA);
    const badge = page.getByRole('button', { name: /Manila · (Well|Partly|Not) checked/ });
    await expect(badge).toBeVisible();
    await expect(badge).toHaveAttribute('aria-expanded', 'false');
    await badge.click();
    await expect(badge).toHaveAttribute('aria-expanded', 'true');
    const more = page.locator('[data-disclosure=more]');
    await expect(more).toContainText('About Manila');
    await expect(more.getByRole('link', { name: 'Help check streets' })).toBeVisible();
    await page.getByRole('button', { name: 'Close more info' }).click();
    await expect(more).toBeHidden();
  });

  test('@map at street zoom the fit layer draws, with no notice', async ({ page }) => {
    await openMap(page, '?theme=light&profile=wheelchair', MANILA);
    await expect(page.locator('.map-notice')).toHaveCount(0);
  });

  test('@map where street detail is missing the map says so', async ({ page }) => {
    await page.route('**/data/pedestrian.pmtiles', (route) => route.abort());
    await openMap(page, '?theme=light', MANILA);
    await expect(page.getByRole('status').filter({ hasText: 'Street details are not ready for this area yet.' })).toBeVisible();
  });

  test('@map a search entry opens /search, by tap and by the / key', async ({ page }, info) => {
    await openMap(page, '?theme=light');
    await page.getByRole('link', { name: 'Where are you going?' }).click();
    await expect(page).toHaveURL(/\/search$/);
    if (info.project.name === 'desktop') {
      await page.goBack();
      await expect(page.locator('[data-testid=map]')).toBeVisible();
      await page.locator('body').press('/');
      await expect(page).toHaveURL(/\/search$/);
    }
  });

  for (const query of ['?theme=light', '?theme=dark', '?theme=night', '?theme=light&contrast=high']) {
    test(`@map plain, calm and accessible: ${query}`, async ({ page }) => {
      await openMap(page, `${query}&profile=wheelchair`, MANILA);
      const text = await walkerText(page);
      expect(bannedHits(text, ['walker'], banned), text).toEqual([]);
      expect(text, 'no numbers on the walker screen').not.toMatch(/\d/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      expect(await page.locator('.btn-primary:visible').count()).toBeLessThanOrEqual(1);
      const results = await new AxeBuilder({ page }).exclude('.maplibregl-canvas').analyze();
      expect(results.violations).toEqual([]);
    });
  }

  test('@map theme follows the display choice', async ({ page }) => {
    await openMap(page, '?theme=night&contrast=high');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
  });
});
