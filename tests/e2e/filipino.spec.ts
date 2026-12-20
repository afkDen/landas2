import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const EVIDENCE_DIR = 'docs/evidence/m4-filipino';
mkdirSync(EVIDENCE_DIR, { recursive: true });

type Point = [number, number];

declare global {
  interface Window {
    trail: Point[];
    watches: number;
    fixes: (points: Point[], interval?: number) => void;
    spoken: string[];
    voices: SpeechSynthesisVoice[];
    buzzes: VibratePattern[];
    audioRequests: string[];
  }
}

async function assertAccessibleAndNoOverflow(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await page.locator(':is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
  const axe = await new AxeBuilder({ page }).exclude('.maplibregl-canvas').analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

async function saveEvidence(page: Page, filename: string) {
  await assertAccessibleAndNoOverflow(page);
  await page.screenshot({ path: `${EVIDENCE_DIR}/${filename}`, fullPage: true });
}

async function planFilipinoWalk(page: Page) {
  await page.goto('/plan?profile=standard');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
  await expect(page.getByRole('heading', { level: 1, name: 'Magplano ng lakad' })).toBeVisible();

  const to = page.getByRole('group', { name: 'Papunta sa', exact: true });
  await to.getByRole('combobox').fill('Quiapo Church');
  await to.getByRole('option').first().click();

  await page.getByRole('button', { name: 'Gamitin ang lokasyon ko' }).first().click();
  await expect(page.getByRole('link', { name: 'Tingnan ang lakad' })).toBeVisible({ timeout: 20_000 });
}

test.describe('@filipino switching, core routes, and clear-device reset', () => {
  test.use({
    geolocation: { longitude: 120.98196, latitude: 14.58937 },
    permissions: ['geolocation'],
  });

  test('@filipino settings switch persists across reload, updates routes cleanly, and resets on clear device', async ({
    page,
  }, info: TestInfo) => {
    test.setTimeout(90_000);

    await page.goto('/settings');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

    const filRadio = page.getByRole('radio', { name: 'Filipino' });
    await filRadio.focus();
    await filRadio.check();

    await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
    await expect(filRadio).toBeFocused();
    await expect(page.getByRole('heading', { level: 1, name: 'Mga setting' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Pangunahin' }).getByRole('link', { name: 'Mapa', exact: true })).toBeVisible();
    await expect(page.locator('legend', { hasText: 'Wika' })).toBeVisible();
    await expect(page.locator('legend', { hasText: 'Tema' })).toBeVisible();

    if (info.project.name === 'phone') {
      await saveEvidence(page, 'settings-fil-phone.png');
    } else {
      await assertAccessibleAndNoOverflow(page);
    }

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
    await expect(page.getByRole('radio', { name: 'Filipino' })).toBeChecked();
    await expect(page.getByRole('heading', { level: 1, name: 'Mga setting' })).toBeVisible();

    // Navigate from Settings to Home via the main navigation and confirm live Filipino rendering.
    await page.getByRole('navigation', { name: 'Pangunahin' }).getByRole('link', { name: 'Mapa', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
    await expect(page.getByRole('heading', { level: 1, name: 'Saan ka pupunta?' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Pangunahin' }).getByRole('link', { name: 'Ikaw' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Magplano ng lakad/ })).toBeVisible();
    if (info.project.name === 'phone') {
      await saveEvidence(page, 'home-fil-phone.png');
    } else {
      await assertAccessibleAndNoOverflow(page);
    }

    // Check /offline, /profiles, and /privacy in Filipino.
    await page.goto('/offline');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
    await expect(page.getByRole('heading', { level: 1, name: 'Mga na-download na lugar' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Mag-download ng lugar' })).toBeVisible();
    await assertAccessibleAndNoOverflow(page);

    await page.goto('/profiles');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
    await expect(page.getByRole('heading', { level: 1, name: 'Mga kailangan mo' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Gamitin ang profile' })).toBeVisible();
    if (info.project.name === 'phone') {
      await saveEvidence(page, 'profiles-fil-phone.png');
    } else {
      await assertAccessibleAndNoOverflow(page);
    }

    await page.goto('/privacy');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
    await expect(page.getByRole('heading', { level: 1, name: 'Pribasiya' })).toBeVisible();
    await assertAccessibleAndNoOverflow(page);

    // Plan a walk in Filipino and verify route cards + disclosure panel.
    await planFilipinoWalk(page);
    await page.getByText('Bakit ang rutang ito?').click();
    await expect(page.locator('.trip-map')).toHaveAttribute('data-ready', '', { timeout: 15_000 });
    if (info.project.name === 'desktop') {
      await saveEvidence(page, 'plan-fil-desktop.png');
    } else {
      await assertAccessibleAndNoOverflow(page);
    }

    // Clear this device in Settings and verify locale resets back to English.
    await page.goto('/settings');
    await expect(page.getByRole('heading', { level: 1, name: 'Mga setting' })).toBeVisible();
    await page.getByRole('button', { name: 'Burahin ang device na ito' }).click();
    const dialog = page.getByRole('dialog', { name: 'Burahin ang device na ito?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Burahin ang device na ito' }).click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
    await expect(page.locator('.device-settings').getByRole('status')).toHaveText(
      'Data cleared from this device. Your online account stays as it is.',
    );
    expect(await page.evaluate(() => localStorage.getItem('PARAGLIDE_LOCALE'))).toBeNull();
  });
});

test.describe('@filipino Filipino voice guidance and honest fallback', () => {
  test.use({
    geolocation: { longitude: 120.98196, latitude: 14.58937 },
    permissions: ['geolocation'],
    serviceWorkers: 'block',
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.Worker = class extends Worker {
        constructor(url: URL | string, options?: WorkerOptions) {
          super(url, options);
          this.addEventListener('message', (e) => {
            const line = e.data?.value?.routes?.[0]?.geometry;
            if (line) window.trail = line;
          });
        }
      };
      window.watches = 0;
      window.buzzes = [];
      window.spoken = [];
      window.voices = [];
      window.audioRequests = [];

      const NativeAudio = window.Audio;
      window.Audio = class extends NativeAudio {
        constructor(src?: string) {
          super(src);
          if (src) window.audioRequests.push(src);
        }
      } as typeof Audio;

      let now = Date.now();
      const actual = Date.now;
      Date.now = () => Math.max(now, actual());

      Object.defineProperty(navigator, 'vibrate', {
        value: (pattern: VibratePattern) => {
          window.buzzes.push(pattern);
          return true;
        },
      });
      Object.defineProperty(window, 'SpeechSynthesisUtterance', {
        value: class extends EventTarget {
          text: string;
          constructor(text: string) {
            super();
            this.text = text;
          }
        },
      });
      const speech = Object.assign(new EventTarget(), {
        getVoices: () => window.voices,
        speak: (u: SpeechSynthesisUtterance) => {
          window.spoken.push(`${u.voice?.lang ?? ''} ${u.text}`);
          u.onstart?.call(u, new Event('start') as SpeechSynthesisEvent);
        },
        cancel: () => {},
      });
      Object.defineProperty(window, 'speechSynthesis', { value: speech });

      navigator.geolocation.watchPosition = (success) => {
        window.watches++;
        window.fixes = (points, interval = 1000) => {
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
        window.watches--;
      };
    });
  });

  test('@filipino speaks Filipino prompts when fil-PH voice exists and falls back honestly without English MP3s', async ({
    page,
  }, info: TestInfo) => {
    test.setTimeout(90_000);
    const mp3Requests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/guidance/') && req.url().endsWith('.mp3')) {
        mp3Requests.push(req.url());
      }
    });

    await page.goto('/settings');
    await page.getByRole('radio', { name: 'Filipino' }).check();

    // Case 1: local fil-PH voice exists -> speaks Filipino cues.
    await planFilipinoWalk(page);
    await page.getByRole('link', { name: 'Tingnan ang lakad' }).click();
    await expect(page).toHaveURL(/\/go$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Ang lakad mo' })).toBeVisible();

    await page.evaluate(() => {
      window.voices = [
        { lang: 'en-PH', localService: true },
        { lang: 'fil-PH', localService: true },
      ] as SpeechSynthesisVoice[];
      speechSynthesis.dispatchEvent(new Event('voiceschanged'));
    });

    await page.getByRole('button', { name: 'Subukan ang boses' }).click();
    expect(await page.evaluate(() => window.spoken)).toContain('fil-PH Ito ay halimbawa ng gabay sa paglakad.');
    await page.getByRole('button', { name: 'Narinig ko' }).click();
    await expect(page.getByText('Babasahin nang malakas ng telepono mo ang mga direksyon.')).toBeVisible();

    await page.getByRole('button', { name: 'Simulan ang gabay' }).click();
    await expect.poll(() => page.evaluate(() => window.watches)).toBe(1);
    await page.evaluate(() => {
      for (const [i, [x, y]] of window.trail.entries()) {
        const [a, b] = window.trail[i - 1] ?? [x, y];
        const n = Math.ceil(Math.hypot(x - a, y - b) * 110000);
        for (let j = 1; j <= n; j++) window.fixes([[a + ((x - a) * j) / n, b + ((y - b) * j) / n]]);
      }
      window.fixes([window.trail.at(-1)!]);
    });
    await expect(page.getByRole('heading', { level: 1, name: 'Nakarating ka na.' })).toBeVisible();
    const spoken = await page.evaluate(() => window.spoken);
    expect(spoken.every((line) => line.startsWith('fil-PH '))).toBe(true);
    expect(spoken.at(-1)).toContain('Nakarating ka na.');
    expect(mp3Requests).toEqual([]);
    expect(await page.evaluate(() => window.audioRequests)).toEqual([]);

    // Case 2: missing local Filipino voice -> honest fallback notice, vibration/tones, zero MP3s.
    await planFilipinoWalk(page);
    await page.getByRole('link', { name: 'Tingnan ang lakad' }).click();
    await expect(page).toHaveURL(/\/go$/);

    await page.evaluate(() => {
      window.spoken = [];
      window.buzzes = [];
      window.audioRequests = [];
      window.voices = [
        { lang: 'en-PH', localService: true },
        { lang: 'fil-PH', localService: false },
      ] as SpeechSynthesisVoice[];
      speechSynthesis.dispatchEvent(new Event('voiceschanged'));
    });

    await page.getByLabel('Panginginig').check();
    await page.getByRole('button', { name: 'Subukan ang boses' }).click();
    await expect(
      page.getByText('Walang boses na Filipino dito. Teksto, tunog, at panginginig ang gamit.'),
    ).toBeVisible();
    expect(await page.evaluate(() => window.spoken)).toEqual([]);
    expect(await page.evaluate(() => window.buzzes.length)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.audioRequests)).toEqual([]);
    expect(mp3Requests).toEqual([]);

    if (info.project.name === 'phone') {
      await saveEvidence(page, 'guide-fil-fallback-phone.png');
    } else {
      await assertAccessibleAndNoOverflow(page);
    }

    await page.getByRole('button', { name: 'Simulan ang gabay' }).click();
    await expect.poll(() => page.evaluate(() => window.watches)).toBe(1);
    await page.evaluate(() => window.fixes([window.trail[0]!]));
    await expect(page.getByText(/\d\s*(?:m|km)\s+pa$/)).toBeVisible();
    await page.getByRole('button', { name: 'Ulitin' }).click();
    await expect(
      page.getByText('Walang boses na Filipino dito. Teksto, tunog, at panginginig ang gamit.'),
    ).toBeVisible();
    expect(await page.evaluate(() => window.audioRequests)).toEqual([]);
    expect(mp3Requests).toEqual([]);
    await page.getByRole('button', { name: 'Ihinto ang gabay' }).click();
  });

  test('@filipino a language change in another tab updates the open page body, not only the header', async ({
    page,
    context,
  }) => {
    await page.goto('/plan');
    await expect(page.getByRole('heading', { level: 1, name: 'Plan a walk' })).toBeVisible();
    await page.getByRole('group', { name: 'To', exact: true }).getByRole('combobox').fill('Quiapo');

    const other = await context.newPage();
    await other.goto('/settings');
    await other.getByRole('radio', { name: 'Filipino' }).check();
    await expect(other.locator('html')).toHaveAttribute('lang', 'fil');

    await expect(page.locator('html')).toHaveAttribute('lang', 'fil');
    await expect(page.getByRole('heading', { level: 1, name: 'Magplano ng lakad' })).toBeVisible();
    // The page renders again in place: what the walker typed stays.
    await expect(page.getByRole('combobox').nth(1)).toHaveValue('Quiapo');

    await other.getByRole('radio', { name: 'English' }).check();
    await expect(page.getByRole('heading', { level: 1, name: 'Plan a walk' })).toBeVisible();
    await other.close();
  });
});
