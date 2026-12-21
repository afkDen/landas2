// The journeys anyone can make without an account, on the live site: search, place, plan, walk, arrive.
// Usage: npx tsx docs/walkthroughs/redesign2/run.mjs <person|all> <manila|cebu|all> <phone|desktop|all>
// Nothing is sent: no reports, accounts, mapathons or votes are made.
import { launch, person, report, walkAlong } from './lib.mjs';

const PEOPLE = {
  wheelchair: { needs: 'wheelchair', display: { theme: 'light' } },
  blind: { needs: 'blind_low_vision', display: { theme: 'light' } },
  senior: { needs: 'cane_senior', display: { theme: 'light', doubleText: true } },
  'night-shift': { needs: 'ligtas_night', display: { theme: 'night' } },
  caregiver: { needs: 'standard', display: { theme: 'light' } },
  lgu: { needs: 'standard', display: { theme: 'light' } },
};
const [who = 'all', where = 'all', size = 'all'] = process.argv.slice(2);
const pick = (arg, list) => (arg === 'all' ? list : arg.split(','));

async function trip(p) {
  const { page, shot, city } = p;
  await page.goto(`${process.env.WALK_BASE_URL ?? 'https://landas2.vercel.app'}/${city.map}`);
  await shot('1-home');
  await page.getByRole('combobox', { name: 'Search for a place' }).fill(city.to);
  const option = page.getByRole('option').filter({ hasText: city.to }).first();
  await option.waitFor();
  await shot('2-search');
  await option.click();
  await page.waitForURL(/\/place\//);
  await page.locator('.find-foot').first().waitFor();
  await shot('3-place');
  await page.locator('.find-foot').first().click();
  await page.waitForURL(/\/plan/);
  const start = page.getByRole('button', { name: 'Start walking', exact: true });
  await start.waitFor({ timeout: 40_000 }).catch(() => {});
  await shot('4-plan');
  if (!(await start.isVisible())) return;
  await page.getByRole('button', { name: /^Why/ }).first().click();
  await shot('5-why');
  await page.getByRole('button', { name: 'Back' }).first().click();
  await start.click();
  await page.waitForURL(/\/go$/);
  await page.waitForFunction(() => window.fix);
  await walkAlong(page, 0, 0.3);
  await shot('6-walking');
  await walkAlong(page, 0.3, 1);
  await page.getByText('You’ve arrived.').waitFor();
  await shot('7-arrived');
}

const browser = await launch();
for (const w of pick(who, Object.keys(PEOPLE)))
  for (const c of pick(where, ['manila', 'cebu']))
    for (const s of pick(size, ['phone', 'desktop'])) {
      const p = await person(browser, { who: w, city: c, size: s, ...PEOPLE[w] });
      try {
        await trip(p);
      } catch (e) {
        console.log(`${p.name} STOPPED at ${p.page.url()}: ${e.message.split('\n').slice(0, 3).join(' ')}`);
        await p.shot('stopped').catch(() => {});
      }
      report(p);
      await p.ctx.close();
    }
await browser.close();
