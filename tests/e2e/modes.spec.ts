import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';
import type { WeatherReport } from '../../src/modes/weather-types';

/**
 * Night, rain and flood modes on the map home (SPEC AC9, AC30). Runs against the built app on server/dev/serve.ts,
 * whose /api/weather answers "dry" from a fixture (no weather-service calls); rain, overrides and reported floods are
 * set by answering the browser's /api/weather request. The clock is fixed so the tests do not depend on the time of day.
 */
const ERMITA = '#16/14.5785/120.9845';
const NOON = new Date('2026-12-14T12:00:00+08:00');
const EVENING = new Date('2026-12-14T19:00:00+08:00');
const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));
const evidence = 'docs/evidence/modes';
mkdirSync(evidence, { recursive: true });

async function snap(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: `${evidence}/${name}-${info.project.name}.png` });
}

function report(over: Partial<WeatherReport> = {}): WeatherReport {
  return {
    cell: '145_1209', rain: true, heavy: false, source: 'weather',
    observedAt: new Date(NOON.getTime() - 6 * 60_000).toISOString(), override: null, floods: [], ...over,
  };
}

/** Answers the browser's weather request (and records what it asked for). */
async function answerWeather(page: Page, body: WeatherReport, asked: string[] = []) {
  await page.route('**/api/weather?**', (route) => {
    asked.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
}

async function openMap(page: Page, at: Date, query = '') {
  await page.clock.setFixedTime(at);
  await page.addInitScript(() => {
    localStorage.setItem('landas.legend.seen.v1', '1');
    localStorage.setItem('landas.map.seen.v1', '1');
  });
  await page.goto(`/${query}${ERMITA}`);
  await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
}

/** Text a walker reads: everything outside More info / Why? panels and the licence credits. */
async function walkerText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('[data-disclosure], [data-scope=credits], .maplibregl-ctrl-attrib, script, style')) continue;
      if (!el.checkVisibility?.() || el.closest('.sr')) continue;
      const t = n.textContent?.trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  });
}

test.describe('@modes night, rain and flood modes', () => {
  test('@modes night mode turns on by itself after sunset, with the night display', async ({ page }, info) => {
    await answerWeather(page, report({ rain: false }));
    await openMap(page, EVENING);
    const chip = page.locator('.mode-chip[data-mode=night]');
    await expect(chip).toHaveText(/Ligtas \(night walking\) is on/);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
    await snap(page, info, '01-night-auto');
    await chip.click();
    const panel = page.locator('.mode-card');
    await expect(panel).toContainText('Routes favor streets with lights');
    await expect(panel).toContainText(/turns on at sunset \(5:2\d pm\) and off at sunrise \(6:1\d am\)/);
    await expect(panel).toHaveAttribute('data-disclosure', 'more');
    await snap(page, info, '02-night-more-info');
    expect(bannedHits(await walkerText(page), ['walker'], banned)).toEqual([]);
  });

  test('@modes night mode can be switched on by day, and by day the display stays light', async ({ page }, info) => {
    await answerWeather(page, report({ rain: false }));
    await openMap(page, NOON);
    await expect(page.locator('[data-testid=mode-status]')).toHaveCount(0);
    expect(await page.locator('html').getAttribute('data-theme')).not.toBe('night');
    await page.getByRole('button', { name: 'Map layers' }).click();
    await page.getByRole('checkbox', { name: 'Ligtas (night walking)' }).check();
    await expect(page.locator('.mode-chip[data-mode=night]')).toHaveText(/you turned it on/);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'night');
    await snap(page, info, '03-night-manual');
  });

  test('@modes rain mode turns on from the weather, says how fresh it is, and asks only for a coarse area', async ({ page }, info) => {
    const asked: string[] = [];
    const foreign: string[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (['http:', 'https:'].includes(u.protocol) && !['localhost', '127.0.0.1'].includes(u.hostname)) foreign.push(r.url());
    });
    await answerWeather(page, report(), asked);
    await openMap(page, NOON);
    const chip = page.locator('.mode-chip[data-mode=rain]');
    await expect(chip).toHaveText(/Rain mode · updated a few minutes ago/);
    // Rain mode shows the modelled flood areas and explains them in the legend.
    await expect(page.locator('.panel-legend, .legend').filter({ hasText: 'May flood in heavy rain' }).first()).toBeAttached();
    await snap(page, info, '04-rain-weather');
    await chip.click();
    const panel = page.locator('.mode-card');
    await expect(panel).toContainText('Routes favor covered paths');
    await expect(panel).toContainText('may flood in heavy rain. They are a model, not live water.');
    await expect(panel.locator('[data-scope=credits] a')).toHaveAttribute('href', 'https://open-meteo.com/');
    await snap(page, info, '05-rain-more-info');

    expect(asked.length).toBeGreaterThan(0);
    for (const u of asked) {
      const q = new URL(u).searchParams;
      expect([...q.keys()]).toEqual(['cell']);
      expect(q.get('cell')).toMatch(/^\d{2,3}_\d{4}$/);
    }
    expect(foreign, 'the browser never calls the weather service itself').toEqual([]);
    expect(bannedHits(await walkerText(page), ['walker'], banned)).toEqual([]);
  });

  test('@modes rain mode turned on by the city shows who set it and until when', async ({ page }, info) => {
    const until = new Date(NOON.getTime() + 3 * 3600_000).toISOString();
    await answerWeather(page, report({ rain: true, source: 'override', override: { mode: 'rain', by: 'lgu', until } }));
    await openMap(page, NOON);
    const chip = page.locator('.mode-chip[data-mode=rain]');
    await expect(chip).toHaveText(/Rain mode · turned on for this area/);
    await chip.click();
    await expect(page.locator('.mode-card')).toContainText('Your city or barangay turned rain mode on until 3:00 pm.');
    await snap(page, info, '06-rain-override');
  });

  test('@modes a reported flood is shown as closed, apart from the modelled flood areas', async ({ page }, info) => {
    await answerWeather(page, report({ rain: true, floods: [{ lon: 120.9845, lat: 14.5785 }] }));
    await openMap(page, NOON);
    const chip = page.locator('.mode-chip[data-mode=flood]');
    await expect(chip).toHaveText('Flooding reported nearby');
    await snap(page, info, '07-reported-flood');
    await chip.click();
    await expect(page.locator('.mode-card')).toContainText('Every route goes around it until it clears.');
    await expect(page.locator('.mode-card')).toContainText('not where it is flooded now');
    await snap(page, info, '08-reported-flood-more-info');
  });

  test('@modes the flood areas layer is explained as a model, not live water', async ({ page }, info) => {
    await answerWeather(page, report({ rain: false }));
    await openMap(page, NOON);
    await page.getByRole('button', { name: 'Map layers' }).click();
    await page.getByRole('checkbox', { name: 'Flood areas' }).check();
    await expect(page.locator('.layers-card')).toContainText('May flood in heavy rain. This is a model, not live water.');
    await snap(page, info, '09-flood-areas-modelled');
  });

  test('@modes the walker can turn rain mode off; it stays off while the rain lasts', async ({ page }) => {
    await answerWeather(page, report());
    await openMap(page, NOON);
    await page.locator('.mode-chip[data-mode=rain]').click();
    await page.getByRole('button', { name: 'Turn off rain mode' }).click();
    await expect(page.locator('.mode-chip[data-mode=rain]')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.mode-chip[data-mode=rain]')).toHaveCount(0);
  });

  test('@modes the real local /api/weather answers for a cell id and refuses positions', async ({ request }) => {
    const ok = await request.get('/api/weather?cell=145_1209', { headers: { 'x-test-client-ip': '10.9.9.9' } });
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toMatchObject({ cell: '145_1209', source: 'weather', rain: false });
    const bad = await request.get('/api/weather?lat=14.58&lon=120.98', { headers: { 'x-test-client-ip': '10.9.9.9' } });
    expect(bad.status()).toBe(422);
  });
});
