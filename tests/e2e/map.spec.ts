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
  test('@map a first visit opens on real streets, and the next one where the walker left off', async ({ page }) => {
    await page.goto('/?theme=light');
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenStreetMap');
    expect(Number(new URL(page.url()).hash.slice(1).split('/')[0])).toBeGreaterThan(15);

    await page.goto(`/?theme=light${MANILA}`);
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await page.goto('about:blank');
    await page.goto('/?theme=light');
    await expect(page).toHaveURL(/#16\/14\.57\d*\/120\.98/, { timeout: 30_000 });
  });

  test('@map everything loads from own-origin data, with the credit shown', async ({ page }) => {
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
    expect(foreign, 'no third-party font, glyph, sprite or tile requests').toEqual([]);
  });

  test('@map options control the drawing and explain the marks', async ({ page }) => {
    await openMap(page, '?theme=light&profile=wheelchair', MANILA);
    const toggle = page.getByRole('button', { name: 'Map options', exact: true });
    await toggle.click();
    const options = page.getByRole('region', { name: 'Map options' });
    await expect(options.getByRole('checkbox', { name: 'Streets that fit you' })).toBeChecked();
    // Quiet by default: train stations on, bus and jeepney stops off; rest stops on because this profile plans around them.
    await expect(options.getByRole('checkbox', { name: 'Flood areas' })).not.toBeChecked();
    await expect(options.getByRole('checkbox', { name: 'Train stations' })).toBeChecked();
    await expect(options.getByRole('checkbox', { name: 'Bus and jeepney stops' })).not.toBeChecked();
    const rest = options.getByRole('checkbox', { name: 'Rest stops' });
    await expect(rest).toBeChecked();
    await expect(rest).toHaveAccessibleDescription(/your needs include places to sit and rest/);
    // A choice is kept on this device.
    await options.getByRole('checkbox', { name: 'Bus and jeepney stops' }).check();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('landas.map.layers.v1') ?? '{}').stops)).toBe(true);
    await options.getByRole('button', { name: 'What the marks mean' }).click();
    for (const word of ['Fits your current needs', 'Blocked for you', 'Not checked yet']) {
      await expect(options.getByRole('listitem').filter({ hasText: word }).first()).toBeVisible();
    }
    await page.keyboard.press('Escape');
    await expect(options).toBeHidden();
    await expect(toggle).toBeFocused();
  });

  test('@map stops and rest stops are off until someone asks for them', async ({ page }) => {
    await openMap(page, '?theme=light&profile=standard', MANILA);
    await page.getByRole('button', { name: 'Map options', exact: true }).click();
    for (const name of ['Bus and jeepney stops', 'Rest stops']) await expect(page.getByRole('checkbox', { name })).not.toBeChecked();
  });

  test('@map the main navigation reaches Saved, Help out and You', async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link', { name: 'Map', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('main a[href="/console"]')).toHaveCount(0);
    await nav.getByRole('link', { name: 'You', exact: true }).click();
    await expect(page).toHaveURL(/\/you$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await page.goBack();
    await expect(page).toHaveURL(/\/(#.*)?$/);
    await nav.getByRole('link', { name: 'Help out' }).click();
    await expect(page).toHaveURL(/\/help$/);
    await expect(nav.getByRole('link', { name: 'Help out' })).toHaveAttribute('aria-current', 'page');
  });

  test('@map Manila says in plain words how well it is checked', async ({ page }) => {
    await openMap(page, '?theme=light&profile=wheelchair', MANILA);
    const area = page.getByRole('region', { name: 'This area' });
    await expect(area.getByRole('link', { name: /Manila \u00b7 (Most|Some|Few) streets checked/ })).toHaveAttribute('href', '/about/coverage');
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
    await page.goto(`/?theme=light${MANILA}`);
    await expect(page.getByRole('region', { name: 'This area' })).toContainText(/Manila · (Most|Some|Few) streets checked/, { timeout: 15_000 });
    await expect(page.locator('[data-testid=map][data-idle=true]')).toHaveCount(0);
    release();
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.map-notice')).toHaveCount(0);
  });

  test.describe('without the street archive', () => {
    // The service worker would fetch the archive itself, past the page's blocked route.
    test.use({ serviceWorkers: 'block' });
    test('@map where street detail is missing the map says so', async ({ page }) => {
      await page.route('**/data/pedestrian.pmtiles', (route) => route.abort());
      await openMap(page, '?theme=light', MANILA);
      await expect(page.getByRole('status').filter({ hasText: 'Street details are not ready for this area yet.' })).toBeVisible();
    });
  });

  for (const query of ['?theme=light', '?theme=dark', '?theme=night', '?theme=light&contrast=high']) {
    test(`@map plain, calm and accessible: ${query}`, async ({ page }) => {
      await openMap(page, `${query}&profile=wheelchair`, MANILA);
      const text = await walkerText(page);
      expect(bannedHits(text, ['walker'], banned), text).toEqual([]);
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
