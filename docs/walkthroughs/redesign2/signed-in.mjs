// What needs an account, on a local build with the development database, never on the live site:
// live sharing (Hatid) as the walker and as the person who follows, the officer's console, and a mapathon.
// Everything made here (accounts, areas, reports, mapathons, shares) is deleted at the end.
// Usage: npx tsx docs/walkthroughs/redesign2/signed-in.mjs <hatid|console|mapathon> <manila|cebu> <phone|desktop>
import { neon } from '@neondatabase/serverless';
import { existsSync } from 'node:fs';
import { CITIES, launch, person, report, walkAlong } from './lib.mjs';

const BASE = process.env.WALK_BASE_URL ?? 'http://localhost:4195';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(BASE)) throw new Error('Only for a local build.');
if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const sql = neon(process.env.DATABASE_URL_APP);
const owner = neon(process.env.DATABASE_URL_UNPOOLED);
const [what, city, size] = process.argv.slice(2);
const DEST = { manila: ['Quiapo Church', 14.59887, 120.98376], cebu: ['Cebu Metropolitan Cathedral', 10.2958, 123.9032] };
const undo = [];
const rnd = (n) => Math.floor(Math.random() * n);

async function account(p, roles = []) {
  const { page } = p;
  // Its own test address, sent to the local API only: the map files on another host refuse unknown headers.
  const ip = `10.${rnd(250)}.${rnd(250)}.${rnd(250) + 1}`;
  await page.route(`${BASE}/api/**`, (r) => r.continue({ headers: { ...r.request().headers(), 'x-test-client-ip': ip } }));
  const cdp = await p.ctx.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await page.goto(`${BASE}/signin`);
  await page.getByRole('button', { name: 'Make an account' }).click();
  await page.getByRole('button', { name: 'I saved my codes' }).click();
  await page.waitForURL(/\/account$/);
  const handle = (await page.getByTestId('handle').innerText()).trim();
  undo.unshift(() => sql`delete from users where handle = ${handle}`);
  if (!roles.length) return;
  const [me] = await sql`select id from users where handle = ${handle}`;
  await owner.transaction([
    ...roles.map(([role, area]) => owner`insert into roles (user_id, role, psgc_code) values (${me.id}, ${role}, ${area})`),
    owner`delete from sessions where user_id = ${me.id}`,
  ]);
  await page.goto(`${BASE}/signin`);
  await page.getByRole('button', { name: 'Sign in with passkey' }).click();
  await page.waitForURL(/\/account$/);
}

const display = { theme: 'light' };
const jobs = {
  async hatid(browser) {
    const walker = await person(browser, { who: 'caregiver', size, city, display });
    const { page } = walker;
    await account(walker);
    const [name, lat, lon] = DEST[city];
    await page.goto(`${BASE}/place/${encodeURIComponent('t:' + name)}?${new URLSearchParams({ name, kind: 'place', at: `${lat},${lon}` })}`);
    await page.locator('.find-foot').first().click();
    await page.getByRole('button', { name: 'Start walking', exact: true }).waitFor({ timeout: 40_000 });
    await page.getByRole('button', { name: 'Share this walk' }).click();
    await page.getByLabel('Your name').fill('Ana');
    await walker.shot('h1-share');
    await page.getByRole('button', { name: 'Share my walk' }).click();
    await page.getByRole('heading', { name: 'Your walk is shared' }).waitFor();
    await page.waitForFunction(() => window.fix);
    await page.evaluate(() => window.fix([window.trail[0]]));
    const link = await page.getByLabel('Your Hatid link').inputValue();
    const sid = link.split('/h/')[1].split('#')[0];
    undo.push(() => sql`delete from hatid_ended where id = ${sid}`);
    const contact = await person(browser, { who: 'caregiver', size, city, display });
    await contact.page.goto(link);
    await contact.page.getByRole('heading', { name: /^Ana is walking to/ }).waitFor();
    await contact.page.waitForFunction(() => document.querySelector('[data-at]')?.getAttribute('data-at'), null, { timeout: 40_000 });
    await walker.shot('h2-shared');
    await page.getByRole('link', { name: 'Back to your walk' }).click();
    await page.getByText(/to go$/).waitFor();
    await walkAlong(page, 0, 0.4);
    const map = contact.page.getByRole('img', { name: /Map of Ana/ });
    const before = await map.getAttribute('data-at');
    // Positions are sent every few seconds, so the walker goes on standing there until the contact's map has moved.
    for (let i = 0; i < 12 && (await map.getAttribute('data-at')) === before; i++) {
      await page.waitForTimeout(4000);
      await page.evaluate(() => window.fix([window.trail[Math.floor(window.trail.length * 0.5)]]));
    }
    await contact.shot('h3-following');
    await walkAlong(page, 0.4, 1);
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.fix([window.trail.at(-1)]));
    await page.getByText('You’ve arrived.').waitFor();
    await contact.page.getByRole('heading', { name: /^Ana arrived at/ }).waitFor({ timeout: 40_000 });
    await contact.shot('h4-arrived');
    report(walker);
    report(contact);
  },
  async console(browser) {
    const tag = String(rnd(1e8)).padStart(8, '0');
    const [all, north, south] = [`99${tag}`, `98${tag}`, `97${tag}`];
    const D = 0.0025;
    const start = { manila: [120.985, 14.585], cebu: [123.8925, 10.2925] }[city];
    let [gx, gy] = [0, 0];
    for (let i = 0; i < 40; i++) {
      gx = Math.round(start[0] / D) + rnd(4);
      gy = Math.round(start[1] / D) + rnd(3);
      const taken = await sql`select 1 from reports where geom && st_makeenvelope(${(gx - 1) * D}, ${(gy - 1) * D}, ${(gx + 7) * D}, ${(gy + 7) * D}, 4326) limit 1`;
      if (!taken.length) break;
    }
    const [x0, y0] = [gx * D, gy * D];
    const rect = (a, b, c, d) => `MULTIPOLYGON(((${a} ${b},${c} ${b},${c} ${d},${a} ${d},${a} ${b})))`;
    const town = city === 'manila' ? 'Manila' : 'Cebu';
    undo.push(async () => {
      await owner`delete from jurisdictions where psgc_code in (${north}, ${south})`;
      await owner`delete from jurisdictions where psgc_code = ${all}`;
    });
    await owner.transaction([
      owner`insert into jurisdictions (psgc_code, name, level, parent, geom, is_demo) values
        (${all}, ${`Demo ${town} (test)`}, 'city', null, st_geomfromtext(${rect(x0, y0, x0 + 6 * D, y0 + 6 * D)}, 4326), true),
        (${north}, 'Demo Barangay Hilaga (test)', 'bgy', ${all}, st_geomfromtext(${rect(x0, y0 + 3 * D, x0 + 6 * D, y0 + 6 * D)}, 4326), true),
        (${south}, 'Demo Barangay Timog (test)', 'bgy', ${all}, st_geomfromtext(${rect(x0, y0, x0 + 6 * D, y0 + 3 * D)}, 4326), true)`,
    ]);
    const spots = [[1, 4, 'no_curb_ramp', 'pending', 32], [4, 4, 'blocked_sidewalk', 'open', 13], [2, 1, 'broken_surface', 'pending', 8], [3, 2, 'no_curb_ramp', 'verified', 1], [3, 1, 'broken_surface', 'verified', 1]];
    for (const [dx, dy, category, status, n] of spots) {
      const users = await sql`insert into users (handle, trust, created_at)
        select 'e2e_' || substr(md5(random()::text), 1, 10), 10, now() - interval '40 days' from generate_series(1, ${n}) returning id`;
      const ids = users.map((u) => u.id);
      undo.push(() => sql`delete from users where id = any(${ids})`);
      const rows = await sql`insert into reports (reporter_id, category, tier, status, geom, created_at, verified_at, expires_at)
        select u, ${category}, ${status === 'open' ? 'temporary' : 'permanent'}, ${status},
          st_setsrid(st_makepoint(${(gx + dx + 0.5) * D} + (random() - 0.5) * 0.0015, ${(gy + dy + 0.5) * D} + (random() - 0.5) * 0.0015), 4326),
          now() - interval '5 days', ${status === 'verified' ? new Date(Date.now() - 4 * 864e5).toISOString() : null}::timestamptz,
          ${status === 'open' ? new Date(Date.now() + 3 * 3600e3).toISOString() : null}::timestamptz
        from unnest(${ids}::uuid[]) as u returning id`;
      undo.unshift(() => sql`delete from reports where id = any(${rows.map((r) => r.id)})`);
    }
    const p = await person(browser, { who: 'lgu', size, city, display });
    const { page } = p;
    await account(p, [['lgu_officer', all], ['moderator', all]]);
    for (const [name, to] of [['l1-overview', '/console'], ['l2-barriers', '/console/barriers'], ['l4-evidence', '/console/exports']]) {
      await page.goto(`${BASE}${to}?area=${all}`);
      await page.getByText(`Demo ${town} (test)`).first().waitFor({ state: 'attached' });
      await page.waitForTimeout(2500);
      await p.shot(name);
      if (name !== 'l2-barriers') continue;
      await page.getByRole('button', { name: 'Plan a repair' }).first().click();
      await page.getByLabel('Note for your team (optional)').fill('Ramp crew, January');
      await p.shot('l3-plan-repair');
    }
    await page.goto(`${BASE}/moderation`);
    await page.waitForTimeout(2500);
    await p.shot('l5-review-reports');
    await page.getByRole('button', { name: 'Show the map' }).first().click();
    await page.waitForTimeout(2500);
    await p.shot('l6-review-map');
    report(p);
  },
  async mapathon(browser) {
    const org = await person(browser, { who: 'lgu', size, city, display });
    const { page } = org;
    await account(org, [['organiser', null]]);
    await page.goto(`${BASE}/community/new#17.2/${city === 'manila' ? '14.5868/120.9790' : '10.2952/123.9000'}`);
    const use = page.getByRole('button', { name: 'Use this area' });
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Use this area' && !b.disabled), null, { timeout: 40_000 });
    await org.shot('m1-area');
    await use.click();
    await page.getByText(/streets in this area/).waitFor({ timeout: 40_000 });
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Name').fill(`Test street check ${CITIES[city].to.split(' ')[0]}`);
    await page.getByRole('button', { name: 'Start mapathon' }).click();
    await page.waitForURL(/\/mapathon\/[0-9a-f-]{36}$/);
    const id = page.url().split('/').pop();
    undo.unshift(() => sql`delete from mapathons where id = ${id}`);
    await page.waitForTimeout(1500);
    await org.shot('m2-mapathon');
    await page.getByRole('button', { name: 'Check a street' }).click();
    await page.getByRole('button', { name: 'Start the questions' }).waitFor();
    await org.shot('m3-street');
    await page.getByRole('button', { name: 'Start the questions' }).click();
    await org.shot('m4-question');
    report(org);
  },
};

const browser = await launch();
try {
  await jobs[what](browser);
} catch (e) {
  console.log(`${what}/${city}/${size} STOPPED: ${e.message.split('\n').slice(0, 4).join(' ')}`);
  for (const [i, c] of browser.contexts().entries()) await c.pages()[0]?.screenshot({ path: `${process.env.WALK_OUT ?? 'docs/evidence/redesign2'}/stopped-${what}-${city}-${size}-${i}.jpg`, type: 'jpeg', quality: 60 }).catch(() => {});
} finally {
  await browser.close();
  for (const f of undo) await f().catch((e) => console.log('clean-up failed:', e.message));
}
