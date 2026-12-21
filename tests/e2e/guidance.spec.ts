import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openPlan, startButton, startWalking } from './walking';

type Point = [number, number];
declare global {
  interface Window {
    trail: Point[];
    watches: number;
    releaseCount: number;
    fixes: (points: Point[], interval?: number) => void;
    lose: () => void;
    spoken: string[];
    voices: SpeechSynthesisVoice[];
    buzzes: VibratePattern[];
    delayRoute: boolean;
    resumeRoute?: () => void;
    delayed: Point[];
    stale: () => void;
  }
}

test.use({
  geolocation: { longitude: 120.98196, latitude: 14.58937 },
  permissions: ['geolocation'],
  serviceWorkers: 'block',
});
test.beforeEach(async ({ page }) => {
  test.setTimeout(75000);
  await page.addInitScript(() => {
    // Observe the actual router's reply. Never substitute a route fixture.
    window.Worker = class extends Worker {
      constructor(url: URL | string, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener('message', (e) => {
          const line = e.data?.value?.routes?.[0]?.geometry;
          if (!line) return;
          if (window.delayRoute) {
            window.delayed = line;
            e.stopImmediatePropagation();
            window.resumeRoute = () => {
              window.delayRoute = false;
              this.dispatchEvent(new MessageEvent('message', { data: e.data }));
            };
          } else window.trail = line;
        });
      }
    };
    window.watches = window.releaseCount = 0;
    window.buzzes = [];
    window.spoken = [];
    window.voices = [];
    let now = Date.now();
    const actual = Date.now;
    Date.now = () => Math.max(now, actual());
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () =>
          Object.assign(new EventTarget(), {
            release: async () => {
              window.releaseCount++;
            },
          }),
      },
    });
    Object.defineProperty(navigator, 'vibrate', {
      value: (v: VibratePattern) => {
        window.buzzes.push(v);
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
        window.spoken.push(u.voice?.lang + ' ' + u.text);
        u.onstart?.call(u, new Event('start') as SpeechSynthesisEvent);
      },
      cancel: () => {},
    });
    Object.defineProperty(window, 'speechSynthesis', { value: speech });
    navigator.geolocation.watchPosition = (success, error) => {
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
      window.stale = () =>
        success({
          timestamp: now - 20000,
          coords: { longitude: 0, latitude: 0, accuracy: 2, speed: 1 },
        } as GeolocationPosition);
      window.lose = () => error?.({ code: 1 } as GeolocationPositionError);
      return 1;
    };
    navigator.geolocation.clearWatch = () => {
      window.watches--;
    };
  });
});

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
/** Voice, sound and vibration are behind More while walking. */
async function options(page: Page) {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Walk options' });
  await expect(dialog).toBeVisible();
  return { dialog, close: () => dialog.getByRole('button', { name: 'Close' }).click() };
}
async function confirmVoice(page: Page, langs: string[]) {
  const { dialog, close } = await options(page);
  await dialog.getByLabel('Voice and sounds').check();
  await dialog.getByText('Test voice').click();
  await voices(page, langs);
  await dialog.getByText('I heard it').click({ timeout: 5000 });
  await close();
}
async function vibrate(page: Page) {
  const { dialog, close } = await options(page);
  await dialog.getByLabel('Vibration').check();
  await close();
}
async function voices(page: Page, langs: string[]) {
  await page.evaluate((list) => {
    window.voices = list.map((lang) => ({ lang, localService: lang !== 'en-GB' }) as SpeechSynthesisVoice);
    speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  }, langs);
}
async function start(page: Page) {
  await openPlan(page);
  await startWalking(page);
  await expect.poll(() => page.evaluate(() => window.watches)).toBe(1);
  await page.evaluate(() => window.fixes([window.trail[0]!]));
  await expect(page.getByText(/to go$/)).toBeVisible();
}

test('@guidance confirmed local voice, pocket lock, real walk to arrival', async ({ page }) => {
  await start(page);
  await vibrate(page);
  await confirmVoice(page, ['en-GB', 'en-US', 'en-PH']);
  await fits(page);
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
  const { dialog } = await options(page);
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
  await dialog.getByRole('button', { name: 'Lock the screen for your pocket' }).click();
  const unlock = page.getByText('Hold to unlock');
  await unlock.click();
  await expect(unlock).toBeVisible();
  await unlock.click({ delay: 1550 });
  await expect(unlock).toBeHidden();
  await page.context().setOffline(true);
  await page.evaluate(() => {
    for (const [i, [x, y]] of window.trail.entries()) {
      const [a, b] = window.trail[i - 1] ?? [x, y];
      const n = Math.ceil(Math.hypot(x - a, y - b) * 110000);
      for (let j = 1; j <= n; j++) window.fixes([[a + ((x - a) * j) / n, b + ((y - b) * j) / n]]);
    }
    window.fixes([window.trail.at(-1)!]);
  });
  await expect(page.getByText('You’ve arrived.')).toBeVisible();
  // Arriving says how far it was and offers what is left to do; nothing is scored.
  await expect(page.getByText(/^That was about [\d.,]+ k?m\./)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Was anything in the way?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finish walk' })).toBeVisible();
  const spoken = await page.evaluate(() => window.spoken);
  expect(spoken.every((s) => s.startsWith('en-PH '))).toBeTruthy();
  expect(spoken.join(' ')).toMatch(/Turn (left|right)/);
  expect(spoken.join(' ')).toMatch(/crossing/i);
  expect(spoken.at(-1)).toContain('arrived');
  expect(await page.evaluate(() => [window.watches, window.releaseCount, window.buzzes.at(-1)])).toEqual([
    0,
    1,
    [100, 80, 100, 80, 500],
  ]);
  await fits(page);
});

test('@guidance missing clips preserve vibration, drift reroutes, ending releases sensors', async ({ page }) => {
  await page.route('**/guidance/*.mp3', (route) => route.abort());
  await start(page);
  await voices(page, ['en-GB']);
  const { dialog, close } = await options(page);
  await dialog.getByLabel('Voice and sounds').check();
  await dialog.getByLabel('Vibration').check();
  await dialog.getByText('Test voice').click();
  await expect(dialog.getByText(/Voice unavailable/)).toBeVisible();
  expect(await page.evaluate(() => window.buzzes.at(-1))).toEqual([60]);
  expect(await page.evaluate(() => window.spoken)).toEqual([]);
  await close();
  const away: Point = [120.9883936, 14.5769264];
  await page.evaluate((p) => window.fixes([p]), away);
  await expect(page.getByText('Repeat')).toBeDisabled();
  await page.evaluate((p) => window.fixes([p], 10000), away);
  await expect(page.getByText('New route found.')).toBeVisible({ timeout: 15000 });
  await fits(page);
  await page.getByRole('button', { name: 'End', exact: true }).click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(startButton(page)).toBeVisible({ timeout: 15000 });
  await expect.poll(() => page.evaluate(() => [window.watches, window.releaseCount])).toEqual([0, 1]);
});

test('@guidance closure offer, delayed reroute cannot restore lost position', async ({ page }) => {
  let floods: { lon: number; lat: number }[] = [];
  await page.route('**/api/weather?**', (route) =>
    route.fulfill({
      json: {
        cell: new URL(route.request().url()).searchParams.get('cell'),
        rain: false,
        heavy: false,
        source: 'weather',
        observedAt: new Date().toISOString(),
        override: null,
        floods,
      },
    }),
  );
  await start(page);
  await vibrate(page);
  const [lon, lat] = await page.evaluate(() => window.trail[Math.floor(window.trail.length / 2)]!);
  floods = [{ lon, lat }];
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('Flood reported ahead.')).toBeVisible();
  await fits(page);
  await page.evaluate(() => {
    window.delayRoute = true;
  });
  await page.getByText('Find another way').click();
  await page.waitForFunction(() => !!window.resumeRoute);
  const newBlock = await page.evaluate(() => window.delayed[Math.floor(window.delayed.length / 2)]!);
  floods.push({ lon: newBlock[0], lat: newBlock[1] });
  const refreshed = page.waitForResponse((r) => r.url().includes('/api/weather?'));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await refreshed;
  await page.waitForFunction(
    () => JSON.parse(localStorage.getItem('landas.weather.v1')!).report.floods.length === 2,
  );
  await page.evaluate(() => window.resumeRoute!());
  await expect(page.getByText(/find another way. Check/)).toBeVisible();
  await expect(page.getByText('New route found.')).toHaveCount(0);
  await page.evaluate(() => {
    window.resumeRoute = undefined;
    window.delayRoute = true;
  });
  await page.getByRole('button', { name: 'Find a route' }).click();
  await page.waitForFunction(() => !!window.resumeRoute);
  await page.evaluate(() => {
    window.lose();
    window.resumeRoute!();
  });
  await expect(page.getByText(/Allow location access/)).toBeVisible();
  await expect(page.getByText('Repeat')).toBeDisabled();
  await expect(page.getByText('New route found.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again' }).click();
  expect(await page.evaluate(() => window.watches)).toBe(1);
  await page.evaluate(() => window.fixes([window.trail[0]!]));
  await expect(page.getByText(/Allow location access/)).toHaveCount(0);
});

test('@guidance losing a confirmed voice falls back to clips and stale fixes expire', async ({ page }) => {
  await page.clock.install();
  await start(page);
  await confirmVoice(page, ['en-PH']);
  await voices(page, ['en-GB']);
  await expect(page.getByText(/Using short recordings/)).toBeVisible();
  const clip = page.waitForResponse((r) => r.url().includes('/guidance/') && r.url().endsWith('.mp3'), {
    timeout: 5000,
  });
  await page.getByText('Repeat').click();
  expect((await clip).ok()).toBeTruthy();
  await page.clock.fastForward(10000);
  await page.evaluate(() => window.stale());
  await expect(page.getByText('Repeat')).toBeEnabled();
  await page.clock.fastForward(5100);
  await expect(page.getByText('Repeat')).toBeDisabled();
  await expect(page.getByText(/Location unclear/)).toBeVisible();
});

test('@guidance settings samples only local speech and retries delayed voices', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('switch', { name: 'Voice directions' }).check();
  await voices(page, ['en-GB']);
  await page.getByText('Try my alerts').click();
  await expect(page.getByText(/Voice is unavailable/)).toBeVisible();
  await voices(page, ['en-US', 'en-PH']);
  expect(await page.evaluate(() => window.spoken)).toEqual(['en-PH This is a sample walking alert.']);
  await expect(page.getByText(/Voice is unavailable/)).toHaveCount(0);
});

test('@guidance repeat looks ahead after a turn and navigation away releases the watch', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await confirmVoice(page, ['en-PH']);
  const turn = await page.evaluate(() => {
    // Measure from the spoken cue, independently of the spacing of street vertices.
    let sinceCue = 0;
    for (const [i, [x, y]] of window.trail.entries()) {
      const [a, b] = window.trail[i - 1] ?? [x, y];
      const n = Math.ceil(Math.hypot(x - a, y - b) * 110000);
      for (let j = 1; j <= n; j++) {
        const before = window.spoken.length;
        window.fixes([[a + ((x - a) * j) / n, b + ((y - b) * j) / n]]);
        const last = window.spoken.at(-1)!;
        if (window.spoken.length !== before) sinceCue = 0;
        else sinceCue += (Math.hypot(x - a, y - b) * 107000) / n;
        if (sinceCue > 6 && /Turn (left|right) now/.test(last)) return last;
      }
    }
  });
  expect(turn).toBeTruthy();
  await page.getByText('Repeat').click();
  expect(await page.evaluate(() => window.spoken.at(-1))).not.toBe(turn);
  const width = info.project.name === 'phone' ? 360 : 768;
  await page.setViewportSize({ width, height: 840 });
  await fits(page);
  // Walking hides the main navigation; the browser's back button leaves the walk without stopping it first.
  await page.goBack();
  await expect.poll(() => page.evaluate(() => [window.watches, window.releaseCount])).toEqual([0, 1]);
});
