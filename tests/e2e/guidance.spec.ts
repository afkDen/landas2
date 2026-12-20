import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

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

async function plan(page: Page) {
  await page.goto('/plan?profile=standard');
  const to = page.getByRole('group', { name: 'To', exact: true });
  await to.getByRole('combobox').fill('Quiapo Church');
  await to.getByRole('option').first().click();
  await page.getByText('Use my location').click();
  await page.getByRole('link', { name: 'View walk' }).click({ timeout: 20000 });
  await expect(page.getByText('Start directions')).toBeVisible();
}
async function evidence(page: Page, info: TestInfo, name: string) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'docs/evidence/guidance/' + name + '-' + info.project.name + '.png' });
}
async function voices(page: Page, langs: string[]) {
  await page.evaluate((list) => {
    window.voices = list.map((lang) => ({ lang, localService: lang !== 'en-GB' }) as SpeechSynthesisVoice);
    speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  }, langs);
}
async function start(page: Page) {
  await page.getByText('Start directions').click();
  await expect.poll(() => page.evaluate(() => window.watches)).toBe(1);
  await page.evaluate(() => window.fixes([window.trail[0]!]));
  await expect(page.getByText(/to go$/)).toBeVisible();
}

test('@guidance confirmed local voice, pocket lock, real walk to arrival', async ({ page }, info) => {
  await plan(page);
  await page.getByLabel('Vibration').check();
  await page.getByText('Test voice').click();
  await voices(page, ['en-GB', 'en-US', 'en-PH']);
  await page.getByText('I heard it').click({ timeout: 5000 });
  await evidence(page, info, 'ready');
  await start(page);
  await evidence(page, info, 'walking');
  expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => v.id)).toEqual([]);
  await page.getByText('Pocket view').click();
  const unlock = page.getByText('Hold to unlock');
  await unlock.click();
  await expect(unlock).toBeVisible();
  await evidence(page, info, 'pocket');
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
  await evidence(page, info, 'arrived');
});

test('@guidance missing clips preserve vibration, drift reroutes, stop releases sensors', async ({
  page,
}, info) => {
  await page.route('**/guidance/*.mp3', (route) => route.abort());
  await plan(page);
  await voices(page, ['en-GB']);
  await page.getByLabel('Vibration').check();
  await page.getByText('Test voice').click();
  await expect(page.getByText(/Voice unavailable/)).toBeVisible();
  expect(await page.evaluate(() => window.buzzes.at(-1))).toEqual([60]);
  expect(await page.evaluate(() => window.spoken)).toEqual([]);
  await start(page);
  const away: Point = [120.9883936, 14.5769264];
  await page.evaluate((p) => window.fixes([p]), away);
  await expect(page.getByText('Repeat')).toBeDisabled();
  await page.evaluate((p) => window.fixes([p], 10000), away);
  await expect(page.getByText('New route found.')).toBeVisible({ timeout: 15000 });
  await evidence(page, info, 'rerouted');
  await page.getByText('Stop directions').click();
  await expect.poll(() => page.evaluate(() => [window.watches, window.releaseCount])).toEqual([0, 1]);
});

test('@guidance closure offer, delayed reroute cannot restore lost position', async ({ page }, info) => {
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
  await plan(page);
  await page.getByLabel('Vibration').check();
  await start(page);
  const [lon, lat] = await page.evaluate(() => window.trail[Math.floor(window.trail.length / 2)]!);
  floods = [{ lon, lat }];
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('Flood reported ahead.')).toBeVisible();
  await evidence(page, info, 'closure');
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
  await plan(page);
  await voices(page, ['en-PH']);
  await page.getByText('Test voice').click();
  await page.getByText('I heard it').click();
  await start(page);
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
  await plan(page);
  await voices(page, ['en-PH']);
  await page.getByText('Test voice').click();
  await page.getByText('I heard it').click();
  await start(page);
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
  await evidence(page, info, 'after-turn-' + width);
  // Walking hides the main navigation; the browser's back button leaves the walk without stopping it first.
  await page.goBack();
  await expect.poll(() => page.evaluate(() => [window.watches, window.releaseCount])).toEqual([0, 1]);
});
