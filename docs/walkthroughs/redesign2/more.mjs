// What each person does besides walking, signed out on the live site. Nothing is sent.
// Usage: npx tsx docs/walkthroughs/redesign2/more.mjs <person|all> <phone|desktop|all>
import { BASE, launch, person, report, walkAlong } from './lib.mjs';

const go = async (p, to) => {
  await p.page.goto(BASE + to);
  await p.page.locator('h1').first().waitFor({ state: 'attached' });
};
const light = { theme: 'light' };
const place = (name, lat, lon) => `/place/${encodeURIComponent('t:' + name)}?${new URLSearchParams({ name, kind: 'place', at: `${lat},${lon}` })}`;

async function walk(p, to) {
  await go(p, to);
  await p.page.locator('.find-foot').first().click();
  const start = p.page.getByRole('button', { name: /^(Start walking|Simulan ang lakad)$/ });
  await start.click({ timeout: 40_000 });
  await p.page.waitForFunction(() => window.fix);
  await walkAlong(p.page, 0, 0.2);
}

const PEOPLE = {
  wheelchair: {
    city: 'cebu', needs: 'wheelchair', display: light,
    async run(p) {
      await go(p, '/profiles');
      await p.shot('a-needs');
      await go(p, '/station/lrt1-united-nations');
      await p.page.waitForTimeout(1500);
      await p.shot('b-station');
      await go(p, '/#18/10.29615/123.8985');
      await p.page.getByRole('button', { name: /^Look at this street/ }).click();
      await p.page.waitForTimeout(1500);
      await p.shot('c-look-at-street');
      await go(p, '/report/new#lat=10.29615&lng=123.8985');
      await p.shot('d-report');
    },
  },
  blind: {
    city: 'cebu', needs: 'blind_low_vision', display: { theme: 'light', highContrast: true },
    async run(p) {
      await go(p, '/settings');
      await p.shot('a-settings');
      await walk(p, place('Basilica Minore del Santo Niño', 10.2941, 123.9021));
      await p.page.getByRole('button', { name: 'More', exact: true }).click();
      await p.shot('b-walk-options');
      await p.page.locator('dialog').getByRole('button', { name: 'Lock the screen for your pocket' }).click();
      await p.shot('c-pocket');
    },
  },
  senior: {
    city: 'manila', needs: 'cane_senior', display: { theme: 'light', doubleText: true },
    async run(p) {
      for (const [name, to] of [['a-saved', '/saved'], ['b-you', '/you'], ['c-settings', '/settings'], ['d-help', '/help'], ['e-report', '/report/new#lat=14.5894&lng=120.982'], ['f-safety', '/safety']]) {
        await go(p, to);
        await p.shot(name);
      }
    },
  },
  'night-shift': {
    city: 'cebu', needs: 'ligtas_night', display: { theme: 'night' }, locale: 'fil',
    async run(p) {
      await go(p, '/#16/10.2949/123.8998');
      await p.shot('a-home-fil');
      await walk(p, place('Colon Street', 10.2963, 123.8993));
      await p.shot('b-walking-fil');
      for (const [name, to] of [['c-offline-fil', '/offline'], ['d-download-fil', '/offline/new'], ['e-saved-fil', '/saved']]) {
        await go(p, to);
        await p.shot(name);
      }
      if (p.phone) {
        await p.page.evaluate(() => navigator.serviceWorker?.ready.then(() => true));
        await p.page.waitForTimeout(5000);
        await p.ctx.setOffline(true);
        await go(p, '/');
        await p.shot('f-no-signal-fil');
        await go(p, '/saved');
        await p.shot('g-no-signal-saved-fil');
      }
    },
  },
  caregiver: {
    city: 'manila', display: light,
    async run(p) {
      for (const [name, to] of [['a-hatid-signed-out', '/hatid/new'], ['b-old-link', '/h/AAAAAAAAAAAAAAAAAAAAAA#k=' + 'A'.repeat(43)], ['c-sign-in', '/signin'], ['d-privacy', '/privacy']]) {
        await go(p, to);
        await p.page.waitForTimeout(1200);
        await p.shot(name);
      }
    },
  },
  lgu: {
    city: 'manila', display: light,
    async run(p) {
      for (const [name, to] of [['a-console-public', '/console'], ['b-community', '/community'], ['c-coverage', '/about/coverage'], ['d-data', '/about/data'], ['e-help', '/help']]) {
        await go(p, to);
        await p.page.waitForTimeout(1500);
        await p.shot(name);
      }
    },
  },
};

const [who = 'all', size = 'all'] = process.argv.slice(2);
const browser = await launch();
for (const w of who === 'all' ? Object.keys(PEOPLE) : who.split(','))
  for (const s of size === 'all' ? ['phone', 'desktop'] : [size]) {
    const { run, ...setup } = PEOPLE[w];
    const p = await person(browser, { who: w, size: s, ...setup });
    try {
      await run(p);
    } catch (e) {
      console.log(`${p.name} STOPPED at ${p.page.url()}: ${e.message.split('\n').slice(0, 3).join(' ')}`);
      await p.shot('stopped').catch(() => {});
    }
    report(p);
    await p.ctx.close();
  }
await browser.close();
