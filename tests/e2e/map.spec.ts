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
  await page.addInitScript(() => {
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
    await page.goto('/?theme=light');
    const preview = page.getByTestId('map-preview');
    await expect(preview).toBeVisible();
    await expect(page.getByRole('button', { name: /^Map status, .*Zoom in for details$/ })).toBeVisible();
    await page.waitForTimeout(1000);
    expect(mapCode, 'no map code or tiles before the walker reaches for the map').toEqual([]);

    // On a phone the sheet covers the lower half: reach for the map where it shows, near the top.
    await preview.click({ position: { x: 120, y: 200 } });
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

    await expect(page.getByRole('heading', { level: 1, name: 'Where to?' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
    await expect(page.getByRole('button', { name: /^Map status, .*Zoom in for details$/ })).toBeVisible();
    const zoom = Number(new URL(page.url()).hash.slice(1).split('/')[0]);
    expect(zoom).toBeLessThan(7);
    expect(foreign, 'no third-party font, glyph, sprite or tile requests').toEqual([]);
  });

  test('@map layers control the drawing and the status sheet explains it', async ({ page }) => {
    await openMap(page, '?theme=light&profile=wheelchair', MANILA);
    const toggle = page.getByRole('button', { name: 'Map layers' });
    await toggle.click();
    const layers = page.getByRole('region', { name: 'Map layers' });
    await expect(layers.getByRole('checkbox', { name: 'Streets that fit you' })).toBeChecked();
    // Quiet by default: train stations on, bus and jeepney stops off; rest stops on because this profile plans around them.
    await expect(layers.getByRole('checkbox')).toHaveCount(5);
    await expect(layers.getByRole('checkbox', { name: 'Flood areas' })).not.toBeChecked();
    await expect(layers.getByRole('checkbox', { name: 'Train stations' })).toBeChecked();
    await expect(layers.getByRole('checkbox', { name: 'Bus and jeepney stops' })).not.toBeChecked();
    const rest = layers.getByRole('checkbox', { name: 'Rest stops' });
    await expect(rest).toBeChecked();
    await expect(rest).toHaveAccessibleDescription(/your needs include places to sit and rest/);
    // A choice is kept on this device.
    await layers.getByRole('checkbox', { name: 'Bus and jeepney stops' }).check();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('landas.map.layers.v1') ?? '{}').stops)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(layers).toBeHidden();
    await expect(toggle).toBeFocused();
    await page.getByTestId('map-status').click();
    const status = page.getByRole('dialog', { name: 'Map status' });
    for (const word of ['Fits your current needs', 'Blocked for you', 'Not checked yet']) {
      await expect(status.getByRole('listitem').filter({ hasText: word })).toBeVisible();
    }
  });

  test('@map the main navigation reaches Saved, Help out and You, and the map home offers planning', async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link', { name: 'Map', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('main').getByRole('link', { name: /^Plan a walk/ })).toHaveAttribute('href', '/plan');
    await expect(page.locator('main a[href="/console"]')).toHaveCount(0);
    await nav.getByRole('link', { name: 'You', exact: true }).click();
    await expect(page).toHaveURL(/\/you$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    for (const [name, href] of [['Settings', '/settings'], ['Downloaded areas', '/offline']] as const) {
      await expect(page.getByRole('main').getByRole('link', { name: new RegExp(`^${name}`) })).toHaveAttribute('href', href);
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/(#.*)?$/);
    await nav.getByRole('link', { name: 'Help out' }).click();
    await expect(page).toHaveURL(/\/help$/);
    await expect(nav.getByRole('link', { name: 'Help out' })).toHaveAttribute('aria-current', 'page');
  });

  test('@map Manila shows a plain checked note with details behind More info', async ({ page }) => {
    await openMap(page, '?theme=light&profile=wheelchair', MANILA);
    const badge = page.getByTestId('map-status');
    await expect(badge).toContainText(/Manila \u00b7 (Well|Partly|Not) checked/);
    await badge.click();
    const status = page.getByRole('dialog', { name: 'Map status' });
    await expect(status.getByRole('heading', { name: /Manila/ })).toBeVisible();
    const more = status.locator('details[data-disclosure=more]').filter({ hasText: 'How we check the map' });
    await more.locator('summary').click();
    await expect(more.getByRole('link')).toHaveAttribute('href', '/about/coverage');
    await status.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(status).toBeHidden();
  });

  test('@map at street zoom the fit layer draws, with no notice', async ({ page }) => {
    await openMap(page, '?theme=light&profile=wheelchair', MANILA);
    await expect(page.locator('.map-notice')).toHaveCount(0);
  });

  // On a cache miss the published data host answers the first Range read of a large archive only after many seconds
  // (measured 14.5 s for the street archive). The checked note must not wait for that, and the streets still arrive.
  test('@map a slow street archive does not hold back the checked note', async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    await page.route('**/data/pedestrian.pmtiles', async (route) => {
      await held;
      await route.fallback();
    });
    await page.addInitScript(() => localStorage.setItem('landas.map.seen.v1', '1'));
    await page.goto(`/?theme=light${MANILA}`);
    await expect(page.getByTestId('map-status')).toContainText(/Manila · (Well|Partly|Not) checked/, { timeout: 15_000 });
    await expect(page.locator('[data-testid=map][data-idle=true]')).toHaveCount(0);
    release();
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.map-notice')).toHaveCount(0);
  });

  test('@map where street detail is missing the map says so', async ({ page }) => {
    await page.route('**/data/pedestrian.pmtiles', (route) => route.abort());
    await openMap(page, '?theme=light', MANILA);
    await expect(page.getByRole('status').filter({ hasText: 'Street details are not ready for this area yet.' })).toBeVisible();
  });

  test('@map a search entry opens /search, by tap and by the / key', async ({ page }, info) => {
    await openMap(page, '?theme=light');
    await page.getByRole('link', { name: 'Search for a place' }).click();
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
      expect(await page.locator(':is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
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
