import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const local = (path) => new URL(path, import.meta.url);
const catalog = JSON.parse(await readFile(local('phrases.json'), 'utf8'));
assert.equal(Object.keys(catalog).length, 17);
const clips = await Promise.all(
  Object.keys(catalog).map(async (id) => {
    const bytes = await readFile(local('../../public/guidance/' + id + '.mp3'));
    return {
      id,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      data: bytes.toString('base64'),
    };
  }),
);
const browser = await chromium.launch();
try {
  const runs = [];
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    const page = await browser.newPage({ viewport, offline: true, isMobile: viewport.width < 500 });
    const decoded = await page.evaluate(async (inputs) => {
      if (navigator.onLine) throw new Error('Expected offline context');
      const audio = new OfflineAudioContext(1, 1, 44100);
      return Promise.all(
        inputs.map(async ({ id, data }) => {
          const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
          const buffer = await audio.decodeAudioData(bytes.buffer);
          let peak = 0;
          let energy = 0;
          for (const sample of buffer.getChannelData(0)) {
            peak = Math.max(peak, Math.abs(sample));
            energy += sample * sample;
          }
          const rms = Math.sqrt(energy / buffer.length);
          if (!(
            buffer.numberOfChannels === 1 &&
            buffer.duration > 0.5 &&
            buffer.duration < 5 &&
            peak < 1 &&
            rms > 0.01
          )) {
            throw new Error(
              id +
                ' failed duration, channels or level check: ' +
                JSON.stringify({ duration: buffer.duration, peak, rms }),
            );
          }
          const round = (v) => Number(v.toFixed(4));
          return { id, seconds: round(buffer.duration), peak: round(peak), rms: round(rms) };
        }),
      );
    }, clips);
    runs.push({ viewport, decoded });
    await page.close();
  }
  assert.deepEqual(runs[0].decoded, runs[1].decoded);
  const evidence = {
    chromium: browser.version(),
    offline: true,
    viewports: runs.map((r) => r.viewport),
    clips: clips.map(({ id, bytes, sha256 }, i) => ({
      ...runs[0].decoded[i],
      phrase: catalog[id],
      bytes,
      sha256,
    })),
  };
  await writeFile(local('decode-results.json'), JSON.stringify(evidence, null, 2) + '\n');
  console.log(browser.version(), runs.length, 'viewports,', clips.length, 'clips each');
  console.table(runs[0].decoded);
} finally {
  await browser.close();
}
