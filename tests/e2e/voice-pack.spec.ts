import { expect, test } from '@playwright/test';

const prompts = [
  'left', 'right', 'u-turn', 'prepare-left', 'prepare-right', 'prepare-u-turn',
  'steps', 'elevator', 'kerb', 'ramp', 'barrier', 'crossing', 'hazard',
  'arrived', 'off-route', 'reassurance', 'test',
];

test('@voice-pack every instruction decodes on first use after going offline', async ({ page, context }) => {
  await page.goto('/settings');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }),
      );
    }
  });
  await context.setOffline(true);
  await page.reload();
  // HTML media can issue byte-range requests even for small files.
  // Exercise the same playback path as guidance before the decode checks.
  const played = await page.evaluate(async () => {
    const clip = new Audio('/guidance/test.mp3');
    clip.muted = true;
    const done = new Promise<number>((resolve, reject) => {
      clip.onended = () => resolve(clip.currentTime);
      clip.onerror = () => reject(new Error('Offline clip failed to play'));
    });
    await clip.play();
    return done;
  });
  expect(played).toBeGreaterThan(0.25);
  const results = await page.evaluate(async (names) => {
    const audio = new OfflineAudioContext(1, 1, 24000);
    return Promise.all(names.map(async (name) => {
      const response = await fetch('/guidance/' + name + '.mp3');
      const track = await audio.decodeAudioData(await response.arrayBuffer());
      const samples = track.getChannelData(0);
      return {
        name,
        type: response.headers.get('Content-Type'),
        duration: track.duration,
        audible: samples.some((n) => Math.abs(n) > 0.03),
      };
    }));
  }, prompts);
  for (const result of results) {
    expect(result.type, result.name).toContain('audio/mpeg');
    expect(result.duration, result.name).toBeGreaterThan(0.25);
    expect(result.duration, result.name).toBeLessThan(8);
    expect(result.audible, result.name).toBe(true);
  }
});
