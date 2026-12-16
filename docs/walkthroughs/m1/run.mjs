import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../../src/i18n/plain-language.ts';
import { people, profiles, trips } from './trips.mjs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const rules = bannedRules(JSON.parse(readFileSync('../../../src/i18n/banned-terms.json', 'utf8')));
const browser = await chromium.launch();
const base = 'http://localhost:4198';
async function run(size, i) {
  const phone = size === 'phone',
    person = people[i],
    prefix = person + '-' + size;
  const p = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone,
    hasTouch: phone,
    locale: 'en-US',
    reducedMotion: 'reduce',
  });
  p.setDefaultTimeout(9000);
  const main = p.locator('main'),
    records = [];
  async function capture(state, shot = true) {
    await p.evaluate(() => document.fonts.ready.then(() => true));
    const text = await main.innerText();
    const copy = text
      .replace(
        await main
          .locator('.trip-credit')
          .first()
          .innerText({ timeout: 100 })
          .catch(() => ''),
        '',
      )
      .replace(/\b\d+\.\d+ km\b/g, '');
    const row = {
      state,
      text,
      hits: bannedHits(copy, ['walker'], rules),
      overflow: await p.evaluate(() => document.documentElement.scrollWidth > innerWidth),
    };
    if (shot) {
      row.file = prefix + '-' + state + '.jpg';
      await p.screenshot({ path: row.file, fullPage: true, quality: 80 });
    }
    records.push(row);
  }
  try {
    await p.goto(base + '/profiles');
    await p.getByRole('radio', { name: new RegExp('^' + profiles[i]) }).check();
    await capture('needs', i === 0);
    await p.getByText('Use this profile').click();
    await p.locator('.status-profile').filter({ hasText: profiles[i] }).waitFor();
    await capture('home', i === 0);
    if (phone) {
      await p.getByRole('button', { name: 'You', exact: true }).click();
      await capture('menu', i === 0);
    }
    await p.locator('a[href="/plan"]:visible').first().click();
    const indices = i === 5 ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [i % 2 ? 3 : 0, i % 2 ? 5 : 1, i % 2 ? 6 : 2, 10];
    for (const n of indices) {
      const [area, ...places] = trips[n],
        key = area + '-' + (n + 1);
      if (n !== indices[0]) await p.goto(base + '/plan');
      await p.getByRole('link', { name: new RegExp('Walking profile ' + profiles[i]) }).waitFor();
      if (person === 'night-shift') {
        await p.getByLabel('Leave later').check();
        await p.getByLabel('Departure in the Philippines').fill('2032-04-10T22:30');
      }
      await capture(key + '-form', i === 3 && n === 3);
      for (const [j, place] of places.entries()) {
        const field = p.getByRole('group', { name: j ? 'To' : 'From', exact: true }).getByRole('combobox');
        await field.click();
        const city = area === 'bgc' ? 'Taguig' : area === 'cubao' ? 'Cubao' : '';
        if (n === 6 && j && i === 5) {
          await field.fill(place + ' Taguig');
          await p.getByRole('option').first().waitFor();
          await capture('search-miss');
          await field.fill('');
          await p.getByRole('option').first().waitFor({ state: 'hidden' });
        }
        await field.fill((city + ' ' + place).trim());
        const option = p
          .getByRole('option', {
            name: new RegExp(
              '^' +
                place +
                (place.includes('Cathedral')
                  ? ' Church'
                  : place === 'Gateway Mall'
                    ? ' 1 Mall'
                    : place === 'Ali Mall'
                      ? ' Mall'
                      : place === 'Manila Baywalk'
                        ? ' Park'
                        : ''),
            ),
          })
          .first();
        await option.waitFor();
        await capture(key + '-search-' + j, i === 5 && j === 1 && [6, 10].includes(n));
        if (i === 1) {
          const index = (await p.getByRole('option').allInnerTexts()).indexOf(await option.innerText());
          for (let k = 0; k <= index; k++) await field.press('ArrowDown');
          assert.ok(index >= 0);
          await field.press('Enter');
        } else await option.click();
      }
      await p.locator('.trip-option[aria-pressed=true],main [role=alert]').first().waitFor({ timeout: 20000 });
      if (await p.locator('.trip-option[aria-pressed=true]').count()) {
        await p.locator('.trip-map[data-ready]').waitFor({ timeout: 16000 });
        if (person === 'blind') await p.getByText('Why this route?').press('Enter');
      }
      if (await p.locator('.trip-pin').count()) await p.locator('.trip-pin [data-ready]').waitFor({ timeout: 20000 });
      await capture(key);
      assert.ok(records.at(-1).text.includes(places[0]) && records.at(-1).text.includes(places[1]));
      console.log(
        prefix,
        key,
        await p.locator('.trip-option[aria-pressed=true],main [role=alert]').first().innerText(),
      );
    }
  } catch (e) {
    await capture('failure');
    console.log(prefix, e.message.slice(0, 300), records.at(-1).text.slice(-550));
    process.exitCode = 1;
  } finally {
    writeFileSync(prefix + '.json', JSON.stringify(records, null, 2));
    await p.close();
  }
}
try {
  for (const i of process.argv.slice(2).map(Number)) await Promise.all(['phone', 'desktop'].map((s) => run(s, i)));
} finally {
  await browser.close();
}
