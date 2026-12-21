// The blind walker's trip with the keyboard alone: no mouse, no touch, no screen position.
// Prints what each key press lands on (role and name) and the page as a screen reader gets it.
// Usage: npx tsx docs/walkthroughs/redesign2/keyboard.mjs <manila|cebu> [tree]
import { BASE, CITIES, launch, person, walkAlong } from './lib.mjs';

const [city = 'manila', tree] = process.argv.slice(2);
const browser = await launch();
const p = await person(browser, { who: 'blind', city, size: 'desktop', needs: 'blind_low_vision', display: { theme: 'light' } });
const { page } = p;
const here = () => page.evaluate(() => {
  const el = document.activeElement;
  if (!el || el === document.body) return 'page';
  const r = el.getBoundingClientRect();
  const s = getComputedStyle(el);
  const ring = s.outlineStyle !== 'none' && s.outlineWidth !== '0px';
  const label = el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.textContent || el.getAttribute('placeholder') || '';
  return `${el.getAttribute('role') ?? el.tagName.toLowerCase()} "${label.trim().replace(/\s+/g, ' ').slice(0, 60)}"${ring || s.boxShadow !== 'none' ? '' : ' (no visible ring)'}${r.width && r.bottom > 0 && r.top < innerHeight ? '' : ' (off screen)'}`;
});
const press = async (key) => {
  await page.keyboard.press(key);
  await page.waitForTimeout(120);
  return here();
};
/** Tab until the wanted name has focus; counts the presses. */
async function reach(name, limit = 40) {
  const seen = [];
  for (let i = 1; i <= limit; i++) {
    const at = await press('Tab');
    seen.push(at);
    if (name.test(at)) return console.log(`  ${i} x Tab: ${seen.join(' > ')}`);
  }
  throw new Error(`Never reached ${name}: ${seen.join(' > ')}`);
}
const heading = async () => console.log(`${new URL(page.url()).pathname} | title "${await page.title()}" | focus on ${await here()}`);

try {
  await page.goto(`${BASE}/${CITIES[city].map}`);
  await page.locator('h1').first().waitFor({ state: 'attached' });
  await page.waitForTimeout(2500);
  await heading();
  await reach(/Search for a place|combobox/);
  await page.keyboard.type(CITIES[city].to, { delay: 20 });
  await page.getByRole('option').first().waitFor();
  await page.waitForTimeout(800);
  console.log('  said:', await page.locator('[role=status], [aria-live]').allInnerTexts().then((t) => t.filter(Boolean)));
  await press('ArrowDown');
  console.log('  chosen:', await page.evaluate(() => document.getElementById(document.activeElement.getAttribute('aria-activedescendant'))?.innerText.replace(/\s+/g, ' ')));
  await press('Enter');
  await page.waitForURL(/\/place\//);
  await page.locator('.find-foot').first().waitFor();
  await page.waitForTimeout(1200);
  await heading();
  await reach(/Directions/);
  await press('Enter');
  await page.waitForURL(/\/plan/);
  await page.getByRole('button', { name: 'Start walking', exact: true }).waitFor({ timeout: 40_000 });
  await page.waitForTimeout(1000);
  await heading();
  console.log('  said:', await page.locator('[role=status], [aria-live]').allInnerTexts().then((t) => t.filter(Boolean)));
  if (tree) console.log(await page.locator('body').ariaSnapshot());
  await reach(/Start walking/, 60);
  await press('Enter');
  await page.waitForURL(/\/go$/);
  await page.waitForFunction(() => window.fix);
  await page.waitForTimeout(1000);
  await heading();
  await walkAlong(page, 0, 0.3);
  await page.waitForTimeout(800);
  console.log('  said:', await page.locator('[role=status], [role=alert], [aria-live]').allInnerTexts().then((t) => t.filter(Boolean)));
  if (tree) console.log(await page.locator('body').ariaSnapshot());
  await reach(/Voice/);
  await press('Enter');
  console.log('  after Enter:', await here(), await page.evaluate(() => document.activeElement.getAttribute('aria-pressed')));
  await walkAlong(page, 0.3, 1);
  await page.getByText('You’ve arrived.').waitFor();
  await page.waitForTimeout(800);
  await heading();
  await reach(/Finish walk/);
  await press('Enter');
  await page.waitForTimeout(1000);
  await heading();
} catch (e) {
  console.log('STOPPED', page.url(), e.message.slice(0, 1500));
}
await browser.close();
