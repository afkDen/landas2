import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { eq, inArray } from 'drizzle-orm';
import { mkdirSync, readFileSync } from 'node:fs';
import { facilities, roles, stations, users } from '../../db/schema';
import { createSession } from '../../server/auth/sessions';
import { newHandle } from '../../server/crypto';
import { appDb, hasOwner, rawAs } from '../../server/test/env';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

/**
 * Stations and places (SPEC AC17, AC22, AC30). Station pages read the curated dataset in data/stations; live status
 * comes from the API on the Neon dev branch (.env.local). Each project (phone, desktop) changes its own stations so
 * the two can run side by side. Screenshots go to docs/evidence/stations.
 */
const evidence = 'docs/evidence/stations';
mkdirSync(evidence, { recursive: true });
const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));
const data = JSON.parse(readFileSync('data/stations/stations.json', 'utf8')) as {
  stations: { id: string; line: string; name: string; lon: number; lat: number; psgc: string; facilities: { id: string; kind: string; where: string | null }[] }[];
};
const byId = (id: string) => data.stations.find((s) => s.id === id)!;

/** Stations each project may change (all in Quezon City, where the test venue manager is scoped). The stale ones have
 * entrances on the map, so the walk there has a place to end. */
const MINE = {
  phone: { stale: 'lrt2-katipunan', walker: 'lrt2-anonas', manager: 'mrt3-santolan-annapolis' },
  desktop: { stale: 'mrt3-araneta-center-cubao', walker: 'lrt2-betty-go-belmonte', manager: 'lrt2-gilmore' },
} as const;
const mine = (info: TestInfo) => MINE[info.project.name as keyof typeof MINE];
const NCR = '1300000000';
const QC = '1381300000';

async function walkerText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('[data-disclosure], .maplibregl-ctrl-attrib, script, style')) continue;
      if (!el.checkVisibility?.() || el.closest('.sr')) continue;
      const t = n.textContent?.trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  });
}

/** Plain-language and clutter checks every walker screen must pass (AC30). */
async function plainAndCalm(page: Page) {
  const text = await walkerText(page);
  expect(bannedHits(text, ['walker'], banned), text).toEqual([]);
  expect(text).not.toMatch(/\blift\b/i);
  expect(text).not.toMatch(/\d+\s?%|\b\d{4}-\d{2}-\d{2}\b|\bOSM\b|OpenStreetMap/);
  expect(await page.locator(':is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}

const shot = (page: Page, name: string, info: TestInfo) => page.screenshot({ path: `${evidence}/${name}-${info.project.name}.png`, fullPage: true });

async function openStation(page: Page, id: string, query = '?theme=light') {
  await page.goto(`/station/${id}${query}`);
  await expect(page.getByRole('heading', { level: 1, name: byId(id).name })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('station-headline')).toBeVisible();
}

test.describe('@stations station pages', () => {
  test('@stations an MRT-3 station shows its elevators, entrances and today’s status in plain words', async ({ page }, info) => {
    await openStation(page, 'mrt3-north-avenue');
    await expect(page.getByText('MRT-3 · Quezon City')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Elevators and escalators' })).toBeVisible();
    await expect(page.locator('[data-facility=elevator-1]')).toContainText('Elevator');
    await expect(page.getByRole('heading', { name: 'Entrances' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Walk here' })).toBeVisible();
    await plainAndCalm(page);
    await shot(page, 'station-mrt3-north-avenue', info);

    // More info holds the sources, with no raw dates or ids.
    await page.getByRole('button', { name: 'More info' }).click();
    const more = page.locator('[data-disclosure]');
    await expect(more.getByRole('heading', { name: 'Sources' })).toBeVisible();
    await expect(more.getByRole('link').first()).toBeVisible();
    expect(await more.innerText()).not.toMatch(/\b\d{4}-\d{2}-\d{2}\b|\bOSM\b/);
    await shot(page, 'station-mrt3-north-avenue-more', info);
  });

  test('@stations an LRT-2 station shows each elevator with its status', async ({ page }, info) => {
    await openStation(page, 'lrt2-araneta-center-cubao');
    await expect(page.getByText('LRT-2 · Quezon City')).toBeVisible();
    await expect(page.locator('[data-facility^=elevator-]')).toHaveCount(2);
    await plainAndCalm(page);
    await shot(page, 'station-lrt2-araneta-center-cubao', info);
  });

  test('@stations an LRT-1 station without an elevator says so plainly', async ({ page }, info) => {
    await openStation(page, 'lrt1-baclaran');
    await expect(page.getByTestId('station-headline')).toHaveText('No elevator here. You need the stairs to reach the trains.');
    await plainAndCalm(page);
    await shot(page, 'station-lrt1-baclaran', info);
  });

  test('@stations an unknown station shows a plain not-found page', async ({ page }) => {
    await page.goto('/station/not-a-station');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await plainAndCalm(page);
  });
});

test.describe('@stations live status (dev database)', () => {
  test.skip(!hasOwner, 'needs the Neon dev branch in .env.local');
  test.describe.configure({ timeout: 90_000 });
  const db = hasOwner ? appDb() : (undefined as never);
  const owner = hasOwner ? rawAs('DATABASE_URL_UNPOOLED') : (undefined as never);
  // Each test cleans up only what it made: tests of one project run in parallel workers.
  const userIds: string[] = [];
  const slugs: string[] = [];
  const touch = (slug: string) => (slugs.push(slug), db.delete(stations).where(eq(stations.slug, slug)));

  test.afterEach(async () => {
    if (slugs.length) await db.delete(stations).where(inArray(stations.slug, slugs.splice(0))).catch(() => undefined);
    if (userIds.length) await db.delete(users).where(inArray(users.id, userIds.splice(0))).catch(() => undefined);
    // Demo jurisdictions go only when no other test still holds a role there.
    await owner`delete from jurisdictions where psgc_code = ${QC} and is_demo and not exists (select 1 from roles where psgc_code = ${QC})`.catch(() => undefined);
    await owner`delete from jurisdictions where psgc_code = ${NCR} and is_demo and not exists (select 1 from jurisdictions where parent = ${NCR})`.catch(() => undefined);
  });

  async function signIn(page: Page, role?: 'venue_manager') {
    const [u] = await db.insert(users).values({ handle: newHandle(), isDemo: true }).returning();
    userIds.push(u!.id);
    if (role) {
      await owner`insert into jurisdictions (psgc_code, name, level, parent, is_demo) values
        (${NCR}, 'Demo NCR', 'reg', null, true), (${QC}, 'Demo Quezon City', 'city', ${NCR}, true) on conflict do nothing`;
      await db.insert(roles).values({ userId: u!.id, role, psgcCode: QC });
    }
    const { cookie } = await createSession(db, u!.id, { fresh: true });
    // The session cookie as the server would set it (the page must already be open on the app's origin; localhost
    // counts as a secure context, so the __Host- cookie is accepted).
    await page.evaluate((c) => (document.cookie = `${c}; Path=/; Secure; SameSite=Lax`), cookie.split(';')[0]!);
  }

  test('@stations a status not checked today reads as unknown, with a caution for the walk', async ({ page }, info) => {
    const id = mine(info).stale;
    const st = byId(id);
    await touch(id);
    const [row] = await db
      .insert(stations)
      .values({ line: st.line, name: st.name, geom: { x: st.lon, y: st.lat }, slug: id, psgcCode: st.psgc })
      .returning();
    const old = new Date(Date.now() - 30 * 3600 * 1000);
    await db.insert(facilities).values(
      st.facilities
        .filter((f) => f.kind === 'elevator')
        .map((f) => ({ stationId: row!.id, kind: f.kind, label: f.where ?? f.kind, key: `${id}/${f.id}`, status: 'working', source: 'walker', updatedAt: old })),
    );

    await openStation(page, id);
    await expect(page.getByTestId('station-headline')).toHaveText('Elevator not checked today. It may not be working.');
    await expect(page.getByTestId('station-caution')).toContainText('Plan for stairs');
    await expect(page.locator('[data-facility=elevator-1]')).toContainText('Not checked today');
    await plainAndCalm(page);
    await shot(page, 'station-stale-unknown', info);

    // The walk to the station carries the caution.
    await page.context().grantPermissions(['geolocation']);
    await page.context().setGeolocation({ longitude: st.lon + 0.003, latitude: st.lat + 0.002 });
    await page.getByRole('button', { name: 'Walk here' }).click();
    const result = page.getByTestId('walk-result');
    await expect(result).toBeVisible({ timeout: 30_000 });
    await expect(result).toContainText('Have a plan for stairs.');
    await result.scrollIntoViewIfNeeded();
    await shot(page, 'station-stale-route-caution', info);
  });

  test('@stations a signed-in walker says whether an elevator is working', async ({ page }, info) => {
    const id = mine(info).walker;
    await touch(id);
    await page.goto('/?theme=light');
    await signIn(page);
    await openStation(page, id);
    const row = page.locator('[data-facility=elevator-1]');
    await expect(row).toContainText("Not sure it's working");
    await row.getByRole('button', { name: 'Is it working?' }).click();
    await row.getByRole('button', { name: "It's working" }).click();
    await expect(row).toContainText('Thank you. Others will see this today.');
    await expect(row).toContainText('Working');
    await expect(page.getByTestId('station-headline')).toHaveText('Elevator working');
    await expect(page.getByTestId('station-caution')).toHaveCount(0);
    await plainAndCalm(page);
    await shot(page, 'station-walker-update', info);
  });

  test('@stations signed-out walkers are asked to sign in before they report', async ({ page }) => {
    await openStation(page, 'mrt3-north-avenue');
    const row = page.locator('[data-facility=elevator-1]');
    await row.getByRole('button', { name: 'Is it working?' }).click();
    await expect(row.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/signin?next=%2Fstation%2Fmrt3-north-avenue');
    await expect(page.getByRole('button', { name: 'Update as station staff' })).toHaveCount(0);
  });

  test('@stations a venue manager sets an elevator out of order and plans repairs', async ({ page }, info) => {
    const id = mine(info).manager;
    await touch(id);
    await page.goto('/?theme=light');
    await signIn(page, 'venue_manager');
    await openStation(page, id);
    await page.getByRole('button', { name: 'Update as station staff' }).click();
    const panel = page.getByTestId('staff-panel');
    await expect(panel).toBeVisible();
    await panel.getByLabel('Which one').selectOption('elevator-1');
    await panel.getByLabel('Status now').selectOption('out_of_order');
    await panel.getByRole('button', { name: 'Save' }).click();
    await expect(panel).toContainText('Saved. Walkers see it now.');
    await expect(page.locator('[data-facility=elevator-1]')).toContainText('Not working');
    await shot(page, 'station-manager-update', info);

    // Repairs from today to the day after tomorrow (Manila dates): the elevator reads as closed until then.
    const day = (offset: number) => new Date(Date.now() + 8 * 3600e3 + offset * 864e5).toISOString().slice(0, 10);
    await panel.getByLabel('Repairs start').fill(day(0));
    await panel.getByLabel('Repairs end').fill(day(2));
    await panel.getByRole('button', { name: 'Save' }).click();
    await expect(panel).toContainText('Saved. Walkers see it now.');
    await expect(page.locator('[data-facility=elevator-1]')).toContainText('Closed for repairs until');
    await expect(page.getByTestId('station-headline')).toContainText('Elevator closed until');
    await plainAndCalm(page);
    await shot(page, 'station-manager-repairs', info);

    // A walker sees the same news.
    await page.context().clearCookies();
    await openStation(page, id);
    await expect(page.locator('[data-facility=elevator-1]')).toContainText('Closed for repairs until');
    await expect(page.getByRole('button', { name: 'Update as station staff' })).toHaveCount(0);
  });
});

test.describe('@stations rest stops and transit stops', () => {
  test.describe.configure({ timeout: 90_000 });
  async function openMap(page: Page, hash: string) {
    await page.addInitScript(() => {
      localStorage.setItem('landas.legend.seen.v1', '1');
      localStorage.setItem('landas.map.seen.v1', '1');
    });
    await page.goto(`/?theme=light${hash}`);
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
  }

  test('@stations rest stops, stops and stations show on the map and open their page', async ({ page }, info) => {
    // Rizal Park and Ermita: benches, toilets, bus and jeepney stops, and the LRT-1 United Nations station.
    await openMap(page, '#16.6/14.5826/120.9818');
    const map = page.getByTestId('map');
    await expect(map).toHaveAttribute('data-places-stops', /^[1-9]\d*$/, { timeout: 30_000 });
    await expect(map).toHaveAttribute('data-places-stations', '51');
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(500);
    await plainAndCalm(page);
    await shot(page, 'map-rest-and-transit-stops', info);

    // A station plate in the middle of the map opens its page.
    const st = byId('mrt3-north-avenue');
    await page.goto(`/?theme=light#17/${st.lat}/${st.lon}`);
    await expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });
    await expect(map).toHaveAttribute('data-places-stations', '51', { timeout: 30_000 });
    await page.waitForTimeout(500);
    const box = (await map.locator('canvas').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page).toHaveURL(/\/station\/mrt3-north-avenue/);
  });

  test('@stations a walker routes to a bus stop and sees the walk', async ({ page, context }, info) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ longitude: 120.983, latitude: 14.58 });
    await page.goto('/place/n7841782562?theme=light');
    await expect(page.getByRole('heading', { level: 1, name: 'Mabini & Padre Faura' })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Walk here' }).click();
    const result = page.getByTestId('walk-result');
    await expect(result).toBeVisible({ timeout: 30_000 });
    await expect(result).toContainText('on foot');
    await expect(result.locator('svg.plc-sketch')).toBeVisible();
    await plainAndCalm(page);
    await shot(page, 'route-to-bus-stop', info);
  });
});
