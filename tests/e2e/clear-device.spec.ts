import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

const EVIDENCE_DIR = 'docs/evidence/clear-device';
mkdirSync(EVIDENCE_DIR, { recursive: true });
const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));

async function checkAccessibilityAndPlainCopy(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  // The map's credit is required on every map, the one in the settings preview included.
  const text = (await page.evaluate(() => document.body.innerText)).replaceAll('© OpenStreetMap', '');
  expect(bannedHits(text, ['walker'], banned), text).toEqual([]);
  expect(await page.locator(':is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}

async function seedDeviceStorage(page: Page) {
  await page.evaluate(async () => {
    localStorage.setItem(
      'landas.profile.active.v1',
      JSON.stringify({
        id: 'custom:1',
        saved: [
          {
            id: 'custom:1',
            name: 'Family walk',
            base: 'wheelchair',
            missingData: 'cautious',
            limits: {
              stairsAllowed: false,
              maxInclinePermille: 50,
              minWidthCm: 90,
              maxKerbMm: 0,
              speedMps: 0.9,
            },
          },
        ],
      }),
    );
    localStorage.setItem(
      'landas.display.v1',
      JSON.stringify({ theme: 'dark', highContrast: true, largerText: true }),
    );
    localStorage.setItem(
      'landas:plan:saved',
      JSON.stringify([
        {
          id: 'place:1',
          name: 'Pedro Gil Station',
          area: 'Manila',
          kind: 'station',
          lon: 120.994,
          lat: 14.576,
          fromDevice: false,
          approx: false,
        },
      ]),
    );
    localStorage.setItem(
      'landas.search.recent',
      JSON.stringify([{ id: 'place:1', name: 'Pedro Gil Station' }]),
    );
    localStorage.setItem('landas.map.view.v1', JSON.stringify({ lon: 120.985, lat: 14.583, zoom: 16 }));
    sessionStorage.setItem('landas.session.note', 'draft');

    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('landas-offline', 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('areas')) d.createObjectStore('areas', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('outbox')) {
          d.createObjectStore('outbox', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
        }
      };
      req.onsuccess = () => {
        const d = req.result;
        const tx = d.transaction(['areas', 'outbox'], 'readwrite');
        tx.objectStore('areas').put({
          id: 'pateros',
          name: 'Pateros',
          kind: 'city',
          bbox: [121.06, 14.54, 121.08, 14.55],
          bytes: 1024,
          dataVersion: 1,
          latest: null,
          prefix: '',
          archives: [],
          files: [],
          savedAt: Date.now(),
        });
        const now = Date.now();
        tx.objectStore('outbox').put({
          id: 'pin-1',
          kind: 'quick_pin',
          hazard: 'blocked_sidewalk',
          lon: 121.07,
          lat: 14.545,
          createdAt: now,
          tries: 0,
        });
        tx.objectStore('outbox').put({
          id: 'pin-2',
          kind: 'quick_pin',
          hazard: 'no_curb_ramp',
          lon: 121.071,
          lat: 14.546,
          createdAt: now - 1000,
          tries: 0,
        });
        tx.oncomplete = () => {
          d.close();
          resolve();
        };
        tx.onerror = () => {
          d.close();
          reject(tx.error);
        };
      };
      req.onerror = () => reject(req.error);
    });

    const root = await navigator.storage.getDirectory();
    const areasDir = await root.getDirectoryHandle('landas-areas', { create: true });
    const areaFile = await areasDir.getFileHandle('sample.bin', { create: true });
    const writer = await areaFile.createWritable();
    await writer.write(new Uint8Array([1, 2, 3, 4]));
    await writer.close();

    const dataDir = await root.getDirectoryHandle('landas-data', { create: true });
    const dataFile = await dataDir.getFileHandle('sample.json', { create: true });
    const dataWriter = await dataFile.createWritable();
    await dataWriter.write('{"ok":true}');
    await dataWriter.close();

    const cache = await caches.open('landas-data');
    await cache.put('/data/sample.json', new Response('{"ok":true}'));
  });
}

async function readStorageSnapshot(page: Page) {
  return page.evaluate(async () => {
    const localKeys = Object.keys(localStorage).sort();
    const sessionKeys = Object.keys(sessionStorage).sort();
    const dbs = (await indexedDB.databases()).map((d) => d.name).filter((n): n is string => Boolean(n));
    const root = await navigator.storage.getDirectory();
    const opfsDirs: string[] = [];
    for await (const name of (root as unknown as { keys(): AsyncIterable<string> }).keys()) {
      opfsDirs.push(name);
    }
    const cacheKeys = await caches.keys();
    const swCount = (await navigator.serviceWorker?.getRegistrations?.())?.length ?? 0;
    return {
      localKeys,
      sessionKeys,
      dbs,
      opfsDirs: opfsDirs.sort(),
      cacheKeys: cacheKeys.sort(),
      swCount,
    };
  });
}

test.describe('@clear-device local data removal', () => {
  test('@clear-device confirmation, unsent reports warning, Keep cancels safely, full wipe without account calls', async ({
    page,
    context,
  }, info) => {
    const accountCalls: string[] = [];
    await context.route(/\/api\/(me|auth\/logout)/, (route) => {
      accountCalls.push(route.request().url());
      return route.abort();
    });

    await page.goto('/settings');
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30_000 });
    await seedDeviceStorage(page);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 30_000 });

    await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');

    const trigger = page.getByRole('button', { name: 'Clear this device' });
    await trigger.click();

    const dialog = page.getByRole('dialog', { name: 'Clear this device?' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('This cannot be undone.');
    await expect(dialog).toContainText('profiles, saved places, settings and offline maps');
    await expect(dialog).toContainText('Your online account stays as it is.');
    await expect(dialog).toContainText('2 unsent reports');
    await expect(dialog.getByRole('link', { name: 'Check My reports' })).toHaveAttribute('href', '/me/reports');

    await checkAccessibilityAndPlainCopy(page);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Keep my data' }).click();
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    const afterKeep = await readStorageSnapshot(page);
    expect(afterKeep.localKeys).toEqual([
      'landas.display.v1',
      'landas.map.view.v1',
      'landas.profile.active.v1',
      'landas.search.recent',
      'landas:plan:saved',
    ]);
    expect(afterKeep.sessionKeys).toEqual(['landas.session.note']);
    expect(afterKeep.dbs).toContain('landas-offline');
    expect(afterKeep.opfsDirs).toEqual(['landas-areas', 'landas-data']);
    expect(afterKeep.cacheKeys).toContain('landas-data');

    await trigger.click();
    await expect(dialog).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `${EVIDENCE_DIR}/dialog-${info.project.name}.png`, fullPage: true });

    await dialog.getByRole('button', { name: 'Clear this device' }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });
    await expect(trigger).toBeFocused();

    const status = page.locator('.device-settings').getByRole('status');
    await expect(status).toHaveText('Data cleared from this device. Your online account stays as it is.', { timeout: 10_000 });
    await expect(page.locator('.device-settings').getByRole('alert')).toHaveCount(0);

    const afterClear = await readStorageSnapshot(page);
    expect(afterClear.localKeys).toEqual([]);
    expect(afterClear.sessionKeys).toEqual([]);
    expect(afterClear.dbs).not.toContain('landas-offline');
    expect(afterClear.opfsDirs).not.toContain('landas-areas');
    expect(afterClear.opfsDirs).not.toContain('landas-data');
    expect(afterClear.cacheKeys).toEqual([]);
    expect(afterClear.swCount).toBe(0);

    await expect(page.getByRole('radio', { name: 'Automatic' })).toBeChecked();
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).not.toHaveAttribute('data-contrast', 'high');
    await expect(page.locator('html')).not.toHaveAttribute('data-text', /.*/);
    expect(accountCalls).toEqual([]);

    await checkAccessibilityAndPlainCopy(page);
    await page.screenshot({ path: `${EVIDENCE_DIR}/cleared-${info.project.name}.png`, fullPage: true });
  });

  test('@clear-device blocked IndexedDB by another tab shows alert and succeeds once closed', async ({
    page,
    context,
  }) => {
    await page.goto('/settings');

    const page2 = await context.newPage();
    await page2.goto('/privacy');
    await page2.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const req = indexedDB.open('landas-offline', 1);
          req.onupgradeneeded = () => {
            const d = req.result;
            if (!d.objectStoreNames.contains('areas')) d.createObjectStore('areas', { keyPath: 'id' });
            if (!d.objectStoreNames.contains('outbox')) {
              d.createObjectStore('outbox', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
            }
          };
          req.onsuccess = () => {
            const hold = req.result;
            hold.onversionchange = () => {
              /* Intentionally left open to simulate an unclosed peer handle. */
            };
            (window as unknown as { __holdDb?: IDBDatabase }).__holdDb = hold;
            resolve();
          };
          req.onerror = () => reject(req.error);
        }),
    );

    const trigger = page.getByRole('button', { name: 'Clear this device' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Clear this device?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Clear this device' }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    const deviceSection = page.locator('.device-settings');
    await expect(deviceSection.getByRole('alert')).toContainText(
      'Another tab is using data on this device. Close other tabs and try again.',
      { timeout: 10_000 },
    );
    await expect(deviceSection.getByRole('status')).toHaveText('');
    await expect(page.getByText('Data cleared from this device')).toHaveCount(0);

    await page2.close();

    await trigger.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Clear this device' }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    await expect(deviceSection.getByRole('alert')).toHaveCount(0);
    await expect(deviceSection.getByRole('status')).toHaveText(
      'Data cleared from this device. Your online account stays as it is.',
      { timeout: 10_000 },
    );
    const afterRetry = await readStorageSnapshot(page);
    expect(afterRetry.dbs).not.toContain('landas-offline');
  });

  test('@clear-device blocked storage SecurityError shows partial failure alert', async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.clear = () => {
        throw new DOMException('Blocked', 'SecurityError');
      };
    });

    await page.goto('/settings');
    await page.getByRole('button', { name: 'Clear this device' }).click();
    const dialog = page.getByRole('dialog', { name: 'Clear this device?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Clear this device' }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    const deviceSection = page.locator('.device-settings');
    await expect(deviceSection.getByRole('alert')).toContainText(
      'Some data on this device could not be cleared. Try again, or clear site data in your browser.',
      { timeout: 10_000 },
    );
    await expect(deviceSection.getByRole('status')).toHaveText('');
    await expect(page.getByText('Data cleared from this device')).toHaveCount(0);
  });
});
