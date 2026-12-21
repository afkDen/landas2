import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { openPlan } from './walking';
import { mkdirSync, readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

const evidenceDir = 'docs/evidence/m4-a11y';
mkdirSync(evidenceDir, { recursive: true });

const MANILA = '#16/14.5900/120.9820';
const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));

async function walkerText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('[data-disclosure], [data-scope="credits"], .maplibregl-ctrl-attrib, script, style')) continue;
      if (!el.checkVisibility?.() || el.closest('.sr')) continue;
      const t = n.textContent?.trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  });
}

async function openManilaMap(page: Page, display: Record<string, unknown> = { theme: 'light' }) {
  await page.addInitScript((d) => {
    localStorage.setItem('landas.display.v1', JSON.stringify(d));
  }, display);
  await page.goto(`/${MANILA}`);
  await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
}

const ROUTES: { path: string; scopes: string[]; wait: (page: Page) => Promise<void> }[] = [
  {
    path: '/',
    scopes: ['walker'],
    wait: async (page) => {
      await expect(page.getByRole('heading', { level: 1, name: 'Where to?' })).toBeVisible();
    },
  },
  {
    path: '/?find=1',
    scopes: ['walker'],
    wait: async (page) => {
      await expect(page.getByRole('combobox', { name: 'Search for a place' })).toBeVisible();
    },
  },
  {
    path: '/go',
    scopes: ['walker'],
    wait: async (page) => {
      await expect(page.getByRole('heading', { level: 1, name: 'No walk yet' })).toBeVisible();
    },
  },
  {
    path: '/station/lrt1-fernando-poe-jr',
    scopes: ['walker'],
    wait: async (page) => {
      await expect(page.getByRole('heading', { level: 1, name: 'Fernando Poe Jr.' })).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('station-headline')).toBeVisible();
    },
  },
  {
    path: '/offline',
    scopes: ['walker'],
    wait: async (page) => {
      await expect(page.getByRole('heading', { level: 1, name: 'Downloaded areas' })).toBeVisible();
    },
  },
  {
    path: '/profiles',
    scopes: ['walker'],
    wait: async (page) => {
      await expect(page.getByRole('heading', { level: 1, name: 'Your needs' })).toBeVisible();
    },
  },
  {
    path: '/settings',
    scopes: ['walker'],
    wait: async (page) => {
      await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    },
  },
  {
    path: '/about/coverage',
    scopes: ['walker', 'coverage'],
    wait: async (page) => {
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('searchbox', { name: 'City or town' })).toBeVisible({ timeout: 20_000 });
    },
  },
  {
    path: '/about/data',
    scopes: ['walker', 'credits'],
    wait: async (page) => {
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    },
  },
  {
    path: '/privacy',
    scopes: ['walker'],
    wait: async (page) => {
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    },
  },
  {
    path: '/safety',
    scopes: ['walker', 'safety'],
    wait: async (page) => {
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    },
  },
];

async function expectMinTargets(page: Page, selector: string) {
  const boxes = await page.locator(selector).evaluateAll((els) =>
    els
      .filter((el) => (el as HTMLElement).checkVisibility?.())
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          text: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      }),
  );
  expect(boxes.length).toBeGreaterThan(0);
  for (const box of boxes) {
    expect(box.width, `${box.text} width >= 44`).toBeGreaterThanOrEqual(44);
    expect(box.height, `${box.text} height >= 44`).toBeGreaterThanOrEqual(44);
  }
}

/** "Look at this street": the map in words. */
async function openInWords(page: Page) {
  await page.getByRole('button', { name: /^Look at this street/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Look at this street' })).toBeFocused();
  await expect(page.getByRole('region', { name: 'On the street' }).getByRole('button').first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('region', { name: 'Stops and places to rest' }).getByRole('link').first()).toBeVisible({ timeout: 15_000 });
}

test.describe('@a11y gate and the map in words', () => {
  test('@a11y main routes have zero axe violations and zero banned terms', async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      localStorage.setItem('landas.display.v1', JSON.stringify({ theme: 'light' }));
    });
    for (const route of ROUTES) {
      await page.goto(route.path);
      await route.wait(page);
      const text = await walkerText(page);
      expect(bannedHits(text, route.scopes, banned), `${route.path}: ${text}`).toEqual([]);
      const axe = await new AxeBuilder({ page }).analyze();
      expect(
        axe.violations.map((v) => `${route.path} ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
      ).toEqual([]);
    }
  });

  test('@a11y 200% text scaling wraps cleanly with zero axe violations', async ({ page }, info: TestInfo) => {
    await page.addInitScript(() => {
      localStorage.setItem('landas.display.v1', JSON.stringify({ theme: 'light', doubleText: true }));
    });

    await page.goto(`/${MANILA}`);
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('html')).toHaveCSS('font-size', '32px');
    await page.evaluate(() => document.fonts.ready.then(() => true));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    if (info.project.name === 'phone') {
      await page.screenshot({ path: `${evidenceDir}/text-200-phone.png`, fullPage: true });
    }

    for (const [path, title] of [
      ['/go', 'No walk yet'],
      ['/settings', 'Settings'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    }
  });

  test('@a11y high-contrast mode keeps the map in words legible with zero axe violations', async ({ page }, info: TestInfo) => {
    await openManilaMap(page, { theme: 'light', highContrast: true });
    await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high');
    await openInWords(page);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    if (info.project.name === 'phone') {
      await page.screenshot({ path: `${evidenceDir}/high-contrast-phone.png`, fullPage: true });
    }
  });

  test('@a11y minimum 44px touch targets across map controls, the map in words, and folio screens', async ({ page }) => {
    await openManilaMap(page, { theme: 'light' });
    await expectMinTargets(page, '.map-side button');
    await openInWords(page);
    await expectMinTargets(page, '.find-body button, .find-body a');

    await page.goto('/station/lrt1-fernando-poe-jr');
    await expect(page.getByRole('heading', { level: 1, name: 'Fernando Poe Jr.' })).toBeVisible({ timeout: 20_000 });
    await expectMinTargets(page, '.find-body button, .find-foot');

    for (const [path, heading] of [
      ['/settings', 'Settings'],
      ['/profiles', 'Your needs'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible({ timeout: 20_000 });
      await expectMinTargets(page, 'main button, main .btn, main summary, main a.info-next');
    }
  });

  test('@a11y keyboard pan/zoom, the map in words, and "Say what I pass" work without duplicates', async ({
    page,
  }, info: TestInfo) => {
    await page.addInitScript(() => {
      let nextId = 1;
      const watchers = new Map<number, PositionCallback>();
      const w = window as unknown as {
        __pushGeo: (lon: number, lat: number) => void;
        __watchCount: () => number;
      };
      w.__pushGeo = (longitude, latitude) => {
        const pos = {
          coords: { longitude, latitude, accuracy: 5 } as GeolocationCoordinates,
          timestamp: Date.now(),
        } as GeolocationPosition;
        for (const cb of watchers.values()) cb(pos);
      };
      w.__watchCount = () => watchers.size;
      navigator.geolocation.watchPosition = (success) => {
        const id = nextId++;
        watchers.set(id, success);
        return id;
      };
      navigator.geolocation.clearWatch = (id) => {
        watchers.delete(id);
      };
    });

    await openManilaMap(page, { theme: 'light' });
    const canvas = page.locator('[data-testid=map] canvas');
    const describedId = await canvas.getAttribute('aria-describedby');
    expect(describedId).toBeTruthy();
    await expect(page.locator(`#${describedId}`)).toHaveText(
      'Use arrow keys to move the map, plus or minus to zoom.',
    );

    await canvas.focus();
    await expect(canvas).toBeFocused();
    await page.keyboard.press('ArrowRight');
    const live = page.getByTestId('map-live-announce');
    await expect(live).toContainText(/Moved east\. Manila/);

    await page.keyboard.press('+');
    await expect(live).toHaveText('Zoomed in to street view.');

    await openInWords(page);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.screenshot({ path: `${evidenceDir}/in-words-${info.project.name}.png`, fullPage: true });

    const say = page.getByRole('switch', { name: /Say what I pass/ });
    await say.check();
    const callout = page.getByTestId('around-callout');
    await expect(callout).toHaveText('Around me is on. We will name nearby stops as you move.');
    await expect.poll(() => page.evaluate(() => (window as unknown as { __watchCount: () => number }).__watchCount())).toBe(1);

    // Step 1: arrive near Manila City Hall bus stops.
    await page.evaluate(() => (window as unknown as { __pushGeo: (lon: number, lat: number) => void }).__pushGeo(120.98082, 14.58981));
    await expect(callout).toContainText('Manila City Hall');
    const firstCallout = await callout.innerText();

    // Step 2: move a couple of meters while still near the same stops -> no repeated announcement.
    await page.evaluate(() => (window as unknown as { __pushGeo: (lon: number, lat: number) => void }).__pushGeo(120.98084, 14.58983));
    await expect(callout).toHaveText(firstCallout);

    // Step 3: advance north to Central Terminal -> only newly reached stops are called out.
    await page.evaluate(() => (window as unknown as { __pushGeo: (lon: number, lat: number) => void }).__pushGeo(120.981705, 14.59282));
    await expect(callout).toContainText('Central Terminal');
    await expect(callout).not.toContainText('Manila City Hall');

    // Turning off clears the geolocation watch.
    await say.uncheck();
    await expect(callout).toHaveText('Around me is off.');
    await expect.poll(() => page.evaluate(() => (window as unknown as { __watchCount: () => number }).__watchCount())).toBe(0);

    // Escape closes it, and reading goes on from the home's title.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { level: 1, name: 'Where to?' })).toBeFocused();
  });

  test('@a11y "Say what I pass" falls back to the map center when location is denied', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.geolocation.watchPosition = (_success, error) => {
        queueMicrotask(() => error?.({ code: 1, message: 'denied' } as GeolocationPositionError));
        return 1;
      };
      navigator.geolocation.clearWatch = () => undefined;
    });
    await openManilaMap(page, { theme: 'light' });
    await openInWords(page);
    await page.getByRole('switch', { name: /Say what I pass/ }).check();
    await expect(page.getByTestId('around-callout')).toContainText(
      'Location is off. Showing stops near the map center.',
    );
  });
  test('@a11y headings keep full contrast on the first frame and 200% text keeps the sheet handle whole', async ({
    page,
  }, info: TestInfo) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('display-set')) {
        localStorage.setItem('landas.display.v1', JSON.stringify({ theme: 'light' }));
        sessionStorage.setItem('display-set', '1');
      }
    });

    // Axe runs the moment the title shows, inside the heading's arrival motion: secondary text must already pass.
    for (const [path, name] of [
      ['/offline', 'Downloaded areas'],
      ['/station/lrt1-fernando-poe-jr', /Fernando Poe/],
      ['/place/n7841782562', 'Mabini & Padre Faura'],
    ] as const) {
      await page.goto(path);
      await page.reload();
      await expect(page.getByRole('heading', { level: 1, name })).toBeVisible({ timeout: 20_000 });
      const axe = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(axe.violations.map((v) => `${path} ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    }

    // No word in the /offline title breaks across lines.
    await page.goto('/offline');
    const brokenWords = await page.getByRole('heading', { level: 1 }).evaluate((h1) => {
      const text = h1.firstChild as Text;
      const top = (i: number) => {
        const r = document.createRange();
        r.setStart(text, i);
        r.setEnd(text, i + 1);
        return Math.round(r.getBoundingClientRect().top);
      };
      const s = text.data;
      const broken: string[] = [];
      for (let i = 0; i < s.length - 1; i++)
        if (/\p{L}/u.test(s[i]!) && /\p{L}/u.test(s[i + 1]!) && top(i) !== top(i + 1)) broken.push(s.slice(0, i + 1));
      return broken;
    });
    expect(brokenWords).toEqual([]);

    // 200% text: Start and the sheet handle stay in reach, the header stays on one row, and axe passes.
    await page.evaluate(() => localStorage.setItem('landas.display.v1', JSON.stringify({ theme: 'light', doubleText: true })));
    await openPlan(page);
    await expect(page.locator('html')).toHaveCSS('font-size', '32px');
    if (info.project.name === 'phone') await expect(page.getByRole('button', { name: 'Show more' })).toBeInViewport();
    // Planning hides the bottom bar; on a page that shows it, the four tabs stay on one row at 200% text.
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    if (info.project.name === 'phone') {
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
      await page.goto('/settings');
      const rows = await page.locator('.app-nav-tab').evaluateAll(
        (links) => new Set(links.map((a) => Math.round((a.getBoundingClientRect().top + a.getBoundingClientRect().bottom) / 32))).size,
      );
      expect(rows, 'tabs share one row').toBe(1);
    }
  });
});
