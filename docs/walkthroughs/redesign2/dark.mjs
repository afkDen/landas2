// The main screens in the dark theme and the light one, phone and desktop: axe, sideways scroll and cut-off words.
// Usage: npx tsx docs/walkthroughs/redesign2/dark.mjs
import { BASE, launch, person, report } from './lib.mjs';

const PLACE = `/place/${encodeURIComponent('t:Quiapo Church')}?${new URLSearchParams({ name: 'Quiapo Church', kind: 'place', at: '14.59887,120.98376' })}`;
const browser = await launch();
for (const theme of ['dark', 'light'])
  for (const size of ['phone', 'desktop']) {
    const p = await person(browser, { who: `theme-${theme}`, city: 'manila', size, display: { theme } });
    for (const [name, to] of [['map', '/#16/14.5894/120.9820'], ['place', PLACE], ['saved', '/saved'], ['help', '/help'], ['you', '/you'], ['settings', '/settings'], ['needs', '/profiles'], ['report', '/report/new#lat=14.5894&lng=120.982'], ['community', '/community'], ['console', '/console'], ['offline', '/offline'], ['sign-in', '/signin'], ['safety', '/safety']]) {
      await p.page.goto(BASE + to);
      await p.page.locator('h1').first().waitFor({ state: 'attached' });
      await p.shot(name);
    }
    await p.page.goto(BASE + PLACE);
    await p.page.locator('.find-foot').first().click();
    const start = p.page.getByRole('button', { name: 'Start walking', exact: true });
    await start.waitFor({ timeout: 40_000 });
    await p.shot('plan');
    await start.click();
    await p.page.waitForURL(/\/go$/);
    await p.shot('go');
    report(p);
    await p.ctx.close();
  }
await browser.close();
