import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

type Point = [number, number];

declare global {
  interface Window {
    wpTrail: Point[];
    wpWatches: number;
    wpReleaseCount: number;
    wpFixes: (points: Point[], interval?: number) => void;
  }
}

const EVIDENCE_DIR = 'docs/evidence/m4-walk';
mkdirSync(EVIDENCE_DIR, { recursive: true });
const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));

async function walkerText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('[data-disclosure], .maplibregl-ctrl-attrib, .trip-credit, script, style')) continue;
      if (!el.checkVisibility?.() || el.closest('.sr')) continue;
      const t = n.textContent?.trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  });
}

async function checkScreen(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const text = await walkerText(page);
  expect(bannedHits(text.replace(/\b\d+\.\d+ km\b/g, ''), ['walker'], banned), text).toEqual([]);
  expect(await page.locator('.btn-primary:visible').count()).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}

test.describe('@walk-places mid-walk pin a problem', () => {
  test.use({
    geolocation: { longitude: 120.98196, latitude: 14.58937 },
    permissions: ['geolocation'],
    serviceWorkers: 'block',
  });

  test.beforeEach(async ({ page }) => {
    test.setTimeout(75_000);
    await page.addInitScript(() => {
      window.Worker = class extends Worker {
        constructor(url: URL | string, options?: WorkerOptions) {
          super(url, options);
          this.addEventListener('message', (e) => {
            const line = e.data?.value?.routes?.[0]?.geometry;
            if (line) window.wpTrail = line;
          });
        }
      };
      window.wpWatches = 0;
      window.wpReleaseCount = 0;
      let now = Date.now();
      const actual = Date.now;
      Date.now = () => Math.max(now, actual());
      Object.defineProperty(navigator, 'wakeLock', {
        value: {
          request: async () =>
            Object.assign(new EventTarget(), {
              release: async () => {
                window.wpReleaseCount++;
              },
            }),
        },
      });
      navigator.geolocation.watchPosition = (success) => {
        window.wpWatches++;
        window.wpFixes = (points, interval = 1000) => {
          for (const [longitude, latitude] of points) {
            now = Date.now() + interval;
            success({
              timestamp: now,
              coords: { longitude, latitude, accuracy: 4, speed: 1 },
            } as GeolocationPosition);
          }
        };
        return 1;
      };
      navigator.geolocation.clearWatch = () => {
        window.wpWatches--;
      };
    });
  });

  test('@walk-places queues pin at current position without interrupting guidance', async ({ page }, info: TestInfo) => {
    await page.goto('/plan?profile=standard');
    const to = page.getByRole('group', { name: 'To', exact: true });
    await to.getByRole('combobox').fill('Quiapo Church');
    await to.getByRole('option').first().click();
    await page.getByText('Use my location').click();
    await page.getByRole('link', { name: 'View walk' }).click({ timeout: 20_000 });
    await expect(page.getByText('Start directions')).toBeVisible();
    await page.getByText('Start directions').click();

    await expect.poll(() => page.evaluate(() => window.wpWatches)).toBe(1);
    const trail = await page.evaluate(() => window.wpTrail);
    expect(trail.length).toBeGreaterThan(4);

    // Walk along the first quarter of the route to establish active progress.
    const quarterIdx = Math.max(2, Math.floor(trail.length / 4));
    const currentCoord = await page.evaluate((stopIdx) => {
      const line = window.wpTrail;
      let last = line[0]!;
      window.wpFixes([last]);
      for (let i = 1; i <= stopIdx; i++) {
        const [a, b] = [line[i - 1]!, line[i]!];
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 110_000));
        for (let j = 1; j <= n; j++) {
          last = [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n];
          window.wpFixes([last]);
        }
      }
      return last;
    }, quarterIdx);

    const remainingLocator = page.getByText(/to go$/);
    await expect(remainingLocator).toBeVisible();
    const remainingBefore = (await remainingLocator.textContent()) ?? '';

    const pinButton = page.getByRole('button', { name: 'Pin a problem' });
    await expect(pinButton).toBeVisible();
    const pinBox = await pinButton.boundingBox();
    expect(pinBox!.height).toBeGreaterThanOrEqual(44);

    // Escape closes the dialog without disturbing the walk or wake lock.
    await pinButton.click();
    const dialog = page.getByRole('dialog', { name: 'Pin a problem' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(pinButton).toBeFocused();
    expect(await page.evaluate(() => [window.wpWatches, window.wpReleaseCount])).toEqual([1, 0]);

    // Open again, audit accessibility while open, and pick a hazard.
    await pinButton.click();
    await expect(dialog).toBeVisible();
    await checkScreen(page);
    await dialog.getByRole('button', { name: 'Blocked sidewalk' }).click();

    await expect(dialog).toBeHidden();
    await expect(pinButton).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: 'Problem saved on this device' })).toBeVisible();
    expect(await page.evaluate(() => [window.wpWatches, window.wpReleaseCount])).toEqual([1, 0]);

    const queued = await page.evaluate(
      () =>
        new Promise<Array<{ hazard: string; kind: string; lon: number; lat: number }>>((resolve, reject) => {
          const req = indexedDB.open('landas-offline', 1);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction('outbox', 'readonly');
            const getAll = tx.objectStore('outbox').getAll();
            getAll.onsuccess = () => {
              db.close();
              resolve(getAll.result);
            };
            getAll.onerror = () => {
              db.close();
              reject(getAll.error);
            };
          };
          req.onerror = () => reject(req.error);
        }),
    );
    expect(queued).toHaveLength(1);
    expect(queued[0]!.kind).toBe('quick_pin');
    expect(queued[0]!.hazard).toBe('blocked_sidewalk');
    expect(queued[0]!.lon).toBeCloseTo(currentCoord[0], 5);
    expect(queued[0]!.lat).toBeCloseTo(currentCoord[1], 5);

    // Continue walking and confirm guidance continues without losing progress.
    const halfIdx = Math.max(quarterIdx + 1, Math.floor(trail.length * 0.65));
    await page.evaluate(
      ({ startIdx, endIdx }) => {
        const line = window.wpTrail;
        for (let i = startIdx + 1; i <= endIdx; i++) {
          const [a, b] = [line[i - 1]!, line[i]!];
          const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 110_000));
          for (let j = 1; j <= n; j++) {
            window.wpFixes([[a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]]);
          }
        }
      },
      { startIdx: quarterIdx, endIdx: halfIdx },
    );

    const remainingAfter = (await remainingLocator.textContent()) ?? '';
    expect(remainingAfter).not.toBe(remainingBefore);
    await checkScreen(page);
    await page.screenshot({ path: `${EVIDENCE_DIR}/live-pin-${info.project.name}.png`, fullPage: true });

    // Reach arrival and confirm secondary link to finish pinned problems sits below primary button.
    await page.evaluate((startIdx) => {
      const line = window.wpTrail;
      for (let i = startIdx + 1; i < line.length; i++) {
        const [a, b] = [line[i - 1]!, line[i]!];
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 110_000));
        for (let j = 1; j <= n; j++) {
          window.wpFixes([[a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]]);
        }
      }
      window.wpFixes([line.at(-1)!]);
    }, halfIdx);

    await expect(page.getByRole('heading', { level: 1, name: 'You’ve arrived.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Finish walk' })).toBeVisible();
    const finishPins = page.getByRole('link', { name: 'Finish pinned problems' });
    await expect(finishPins).toBeVisible();
    await expect(finishPins).toHaveAttribute('href', '/me/reports');
    await checkScreen(page);
  });
});

test.describe('@walk-places home, work, recent trips and clear device', () => {
  test.use({
    geolocation: { longitude: 120.98196, latitude: 14.58937 },
    permissions: ['geolocation'],
  });

  test('@walk-places saves Home and Work, records recent trips, and clears on device wipe', async ({ page }, info) => {
    test.setTimeout(90_000);
    await page.goto('/plan?profile=standard');

    const from = page.getByRole('group', { name: 'From', exact: true });
    await from.getByRole('combobox').fill('Manila City Hall');
    await from.getByRole('option').first().click();
    await from.getByRole('button', { name: 'Set as Home' }).click();
    await expect(from.getByRole('button', { name: 'Home', exact: true })).toHaveAttribute('aria-pressed', 'true');

    const to = page.getByRole('group', { name: 'To', exact: true });
    await to.getByRole('combobox').fill('Quiapo Church');
    await to.getByRole('option').first().click();
    await to.getByRole('button', { name: 'Set as Work' }).click();
    await expect(to.getByRole('button', { name: 'Work', exact: true })).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    await expect(from.getByRole('button', { name: /^Home:/ })).toBeVisible();
    await expect(to.getByRole('button', { name: /^Work:/ })).toBeVisible();

    // Pick Home and Work in two taps.
    await from.getByRole('button', { name: /^Home:/ }).click();
    await to.getByRole('button', { name: /^Work:/ }).click();
    await expect(from).toContainText('Manila City Hall');
    await expect(to).toContainText('Quiapo Church');

    const viewWalk = page.getByRole('link', { name: 'View walk' });
    await expect(viewWalk).toBeVisible({ timeout: 20_000 });
    await checkScreen(page);
    await viewWalk.click();
    await expect(page).toHaveURL(/\/go$/);
    await expect(page.getByText('Start directions')).toBeVisible();

    // Navigate back to /plan and confirm Recent trips restores the trip.
    await page.goto('/plan?profile=standard');
    await expect(page.getByRole('heading', { name: 'Recent trips' })).toBeVisible();
    const recentBtn = page.getByRole('button', { name: /Manila City Hall.*Quiapo Church/ });
    await expect(recentBtn).toBeVisible();
    await checkScreen(page);
    await page.screenshot({ path: `${EVIDENCE_DIR}/saved-places-${info.project.name}.png`, fullPage: true });

    await recentBtn.click();
    await expect(from).toContainText('Manila City Hall');
    await expect(to).toContainText('Quiapo Church');
    await expect(viewWalk).toBeVisible({ timeout: 20_000 });

    // Clear device data from /settings and verify Home, Work, and Recent trips are wiped.
    await page.goto('/settings');
    await page.getByRole('button', { name: 'Clear this device' }).click();
    const clearDialog = page.getByRole('dialog', { name: 'Clear this device?' });
    await expect(clearDialog).toBeVisible();
    await clearDialog.getByRole('button', { name: 'Clear this device' }).click();
    await expect(clearDialog).toBeHidden({ timeout: 15_000 });
    await expect(page.locator('.device-settings').getByRole('status')).toHaveText(
      'Data cleared from this device. Your online account stays as it is.',
      { timeout: 10_000 },
    );

    await page.goto('/plan?profile=standard');
    await expect(page.getByRole('heading', { name: 'Recent trips' })).toHaveCount(0);
    await expect(from.getByRole('button', { name: /^Home:/ })).toHaveCount(0);
    await expect(to.getByRole('button', { name: /^Work:/ })).toHaveCount(0);
    const keys = await page.evaluate(() => Object.keys(localStorage));
    expect(keys).not.toContain('landas:places:shortcuts.v1');
    expect(keys).not.toContain('landas:trips:recent.v1');
  });
});

test.describe('@walk-places hollow unknown entrance and clean station action', () => {
  test('@walk-places shows hollow unknown entrance on place card and single primary action on station', async ({
    page,
  }, info) => {
    await page.goto('/search');
    const searchField = page.getByRole('combobox', { name: 'Search for a place' });
    await searchField.fill('Quiapo Church');
    const first = page.getByRole('option').filter({ hasText: 'Quiapo Church' }).first();
    await expect(first).toBeVisible({ timeout: 20_000 });
    await first.click();

    await expect(page).toHaveURL(/\/place\//);
    await expect(page.getByRole('heading', { level: 1, name: 'Quiapo Church' })).toBeVisible();
    const entranceState = page.getByTestId('place-entrance-state');
    await expect(entranceState).toBeVisible();
    await expect(entranceState).toHaveClass(/plc-state-unknown/);
    await expect(entranceState).toContainText('Accessible entrance not known yet.');

    const stateStyles = await entranceState.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { borderStyle: cs.borderTopStyle, backgroundColor: cs.backgroundColor };
    });
    expect(stateStyles.borderStyle).toBe('dashed');
    expect(stateStyles.backgroundColor).toBe('rgba(0, 0, 0, 0)');

    const walkHerePlace = page.getByRole('button', { name: 'Walk here' });
    const planLinkPlace = page.getByRole('link', { name: 'Plan a walk here' });
    await expect(walkHerePlace).toBeVisible();
    await expect(planLinkPlace).toBeVisible();
    expect((await planLinkPlace.boundingBox())!.y).toBeGreaterThan((await walkHerePlace.boundingBox())!.y);

    await checkScreen(page);
    await page.screenshot({ path: `${EVIDENCE_DIR}/place-hollow-${info.project.name}.png`, fullPage: true });

    await page.goto('/station/lrt1-fernando-poe-jr');
    await expect(page.getByRole('heading', { level: 1, name: 'Fernando Poe Jr.' })).toBeVisible({ timeout: 20_000 });
    const walkHereStation = page.getByRole('button', { name: 'Walk here' });
    const planLinkStation = page.getByRole('link', { name: 'Plan a walk here' });
    const mapLinkStation = page.getByRole('link', { name: 'Show on the map' });
    await expect(walkHereStation).toBeVisible();
    await expect(planLinkStation).toBeVisible();
    await expect(mapLinkStation).toBeVisible();
    expect(await page.locator('.btn-primary:visible').count()).toBe(1);
    expect((await planLinkStation.boundingBox())!.y).toBeGreaterThan((await walkHereStation.boundingBox())!.y);

    await checkScreen(page);
    await page.screenshot({ path: `${EVIDENCE_DIR}/station-clean-${info.project.name}.png`, fullPage: true });
  });
});
