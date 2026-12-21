// The plan's less used choices: leave later, look at one street of the way, and stay off it.
// Usage: npx tsx docs/walkthroughs/redesign2/plan-choices.mjs
import { BASE, launch, person, report } from './lib.mjs';

const PLACE = `/place/${encodeURIComponent('t:Quiapo Church')}?${new URLSearchParams({ name: 'Quiapo Church', kind: 'place', at: '14.59887,120.98376' })}`;
const browser = await launch();
for (const size of ['phone', 'desktop']) {
  const p = await person(browser, { who: 'criteria', city: 'manila', size, display: { theme: 'light' } });
  const { page } = p;
  await page.goto(BASE + PLACE);
  await page.locator('.find-foot').first().click();
  await page.getByRole('button', { name: 'Start walking', exact: true }).waitFor({ timeout: 40_000 });
  await page.getByRole('button', { name: 'Leave now' }).click();
  await page.getByLabel('Departure in the Philippines').fill('2032-04-10T10:30');
  await page.waitForTimeout(3000);
  await p.shot('leave-later');
  await page.locator('.r2-btn-primary').getByText('Leave now').click();
  await page.getByRole('button', { name: 'Start walking', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Why this route?' }).click();
  await page.getByText('Check a street').click();
  await page.locator('.walk-parts button').nth(2).click();
  await page.getByText('Avoid this part').scrollIntoViewIfNeeded();
  await p.shot('street-on-the-way');
  await page.getByText('Avoid this part').click();
  const back = page.locator('.walk-sub-head').getByRole('button', { name: 'Back', exact: true });
  await page.waitForTimeout(3000);
  if (await back.isVisible()) await back.click();
  await page.getByText('Avoiding parts', { exact: false }).scrollIntoViewIfNeeded();
  await p.shot('avoiding');
  report(p);
  await p.ctx.close();
}
await browser.close();
