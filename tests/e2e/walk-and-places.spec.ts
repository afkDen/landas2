import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';
import { changeStop, openPlan, startButton, startWalking } from './walking';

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
  expect(await page.locator(':is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}

test.describe('@walk-places mid-walk report a problem', () => {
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
    await openPlan(page);
    await startWalking(page);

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

    const pinButton = page.getByRole('button', { name: 'Report a problem' });
    await expect(pinButton).toBeVisible();
    const pinBox = await pinButton.boundingBox();
    expect(pinBox!.height).toBeGreaterThanOrEqual(44);

    // One tap saves the place on this phone: no dialog and no speech, so the next direction is never cut off. The
    // walker says what the problem was after arriving.
    await pinButton.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Reported. Finish it after you arrive.' })).toBeVisible();
    // Keyboard and switch users keep their place on the button.
    await expect(pinButton).toBeFocused();
    expect(await page.evaluate(() => [window.wpWatches, window.wpReleaseCount])).toEqual([1, 0]);
    await checkScreen(page);

    const queued = await page.evaluate(
      () =>
        new Promise<Array<{ id: string; hazard: string; kind: string; lon: number; lat: number }>>((resolve, reject) => {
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
    expect(queued[0]!.hazard).toBe('');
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

    // Reach arrival and finish the pinned problem from there.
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
    // The pin waits as a draft: ending the walk is the main action, finishing the report is offered above it.
    await expect(page.getByText('You reported a problem on the way.')).toBeVisible();
    const finishPin = page.getByRole('button', { name: 'Finish your report' });
    await expect(finishPin).toBeVisible();
    await expect(page.getByRole('button', { name: 'Finish walk' })).toBeVisible();
    await checkScreen(page);
    await finishPin.click();
    await expect(page).toHaveURL(new RegExp('/report/' + encodeURIComponent(queued[0]!.id) + '$'));
  });
});

test.describe('@walk-places home, work, recent trips and clear device', () => {
  test.use({
    geolocation: { longitude: 120.98196, latitude: 14.58937 },
    permissions: ['geolocation'],
  });

  test('@walk-places saves Home and Work, records recent trips, and clears on device wipe', async ({ page }) => {
    test.setTimeout(90_000);
    await openPlan(page);
    await changeStop(page, 'from', 'Manila City Hall');

    // Each end can be kept as Home or Work from the screen that changes it.
    await page.locator('.walk-stop[data-side=from]').click();
    await page.getByRole('button', { name: 'Set as Home' }).click();
    await expect(page.getByRole('button', { name: 'Set as Home' })).toHaveAttribute('aria-pressed', 'true');
    await checkScreen(page);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await page.locator('.walk-stop[data-side=to]').click();
    await page.getByRole('button', { name: 'Set as Work' }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();

    await checkScreen(page);
    await startWalking(page);

    // A new plan offers Home, Work and the last walk under "Your places", one tap each.
    await openPlan(page, { name: 'Somewhere else', lat: 14.5955, lon: 120.984 });
    await page.locator('.walk-stop[data-side=from]').click();
    const places = page.getByRole('region', { name: 'Your places' });
    await expect(places.getByRole('button', { name: /^Home/ })).toBeVisible();
    await expect(places.getByRole('button', { name: /^Work/ })).toBeVisible();
    await places.getByRole('button', { name: /^Home/ }).click();
    await expect(page.locator('.walk-stop[data-side=from]')).toContainText('Manila City Hall');
    await page.locator('.walk-stop[data-side=to]').click();
    await places.getByRole('button', { name: /^Work/ }).click();
    await expect(page.locator('.walk-stop[data-side=to]')).toContainText('Quiapo Church');
    await expect(startButton(page)).toBeVisible({ timeout: 20_000 });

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

    await openPlan(page);
    await page.locator('.walk-stop[data-side=from]').click();
    await expect(page.getByRole('button', { name: 'Use my location' })).toBeVisible();
    await expect(places).toHaveCount(0);
    const keys = await page.evaluate(() => Object.keys(localStorage));
    expect(keys).not.toContain('landas:places:shortcuts.v1');
    expect(keys).not.toContain('landas:trips:recent.v1');
  });
});

test.describe('@walk-places unknown entrance and one main action', () => {
  test('@walk-places says an entrance is not known yet, with Directions as the one main action', async ({ page }, info) => {
    await page.goto('/?find=1');
    await page.getByRole('combobox', { name: 'Search for a place' }).fill('Quiapo Church');
    const first = page.getByRole('option').filter({ hasText: 'Quiapo Church' }).first();
    await expect(first).toBeVisible({ timeout: 20_000 });
    await first.click();

    await expect(page).toHaveURL(/\/place\//);
    await expect(page.getByRole('heading', { level: 1, name: 'Quiapo Church' })).toBeVisible();
    const entrance = page.getByTestId('place-entrance-state');
    await expect(entrance).toHaveAttribute('data-step', 'unknown');
    await expect(entrance).toContainText('Accessible entrance not known yet.');
    await expect(page.locator('.r2-btn-primary:visible')).toHaveText('Directions');
    await checkScreen(page);
    await page.screenshot({ path: `${EVIDENCE_DIR}/place-${info.project.name}.png`, fullPage: true });

    await page.goto('/station/lrt1-fernando-poe-jr');
    await expect(page.getByRole('heading', { level: 1, name: 'Fernando Poe Jr.' })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.r2-btn-primary:visible')).toHaveText('Directions');
    await checkScreen(page);
    await page.screenshot({ path: `${EVIDENCE_DIR}/station-${info.project.name}.png`, fullPage: true });
  });
});
