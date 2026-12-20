// Milestone persona walkthroughs (SPEC AC27, AC30; Standing Rules 7, 8, 11, 12) in real Chromium.
//
// Six personas walk simulated trips in Metro Manila and Cebu City at phone (390x844, touch) and desktop (1440x900)
// size: turn-by-turn directions on a simulated walk, the connection cut mid-walk, a problem report, a Hatid share
// watched from a second browser, a station page and the LGU console. Every screen gets the cross-cutting checks
// (horizontal overflow, at most one primary button, banned terms, axe) and a JPEG screenshot.
//
// Run against the built app served locally (it uses the Neon dev branch from .env.local):
//   npm run build && npm run serve:local -- --port 3101
//   node docs/walkthroughs/m2/run.mjs [persona ...]          (default: all six; WALKTHROUGH_SIZES=phone,desktop)
// Results merge into walkthrough-results.json, so one persona can be re-run alone.
// Test accounts, demo areas (area numbers starting 9x, flagged is_demo) and reports made here are deleted at the end.
import AxeBuilder from '@axe-core/playwright';
import { neon } from '@neondatabase/serverless';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bannedHits, bannedRules } from '../../../src/i18n/plain-language.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
if (!process.env.DATABASE_URL_APP && existsSync(path.join(root, '.env.local'))) process.loadEnvFile(path.join(root, '.env.local'));
const sql = process.env.DATABASE_URL_APP ? neon(process.env.DATABASE_URL_APP) : null;
const owner = process.env.DATABASE_URL_UNPOOLED ? neon(process.env.DATABASE_URL_UNPOOLED) : null;

const BASE_URL = process.env.WALKTHROUGH_BASE_URL ?? 'http://localhost:3101';
const RULES = bannedRules(JSON.parse(readFileSync(path.join(root, 'src/i18n/banned-terms.json'), 'utf8')));
const SIZES = (process.env.WALKTHROUGH_SIZES ?? 'phone,desktop').split(',');
const ALL = ['wheelchair', 'blind', 'senior', 'night-shift', 'caregiver', 'lgu'];
const ONLY = process.argv.slice(2).length ? process.argv.slice(2) : ALL;

const MANILA = { latitude: 14.58937, longitude: 120.98196 }; // beside Manila City Hall
const CEBU = { latitude: 10.2929, longitude: 123.9022 }; // beside Cebu City Hall
const rnd = (n) => Math.floor(Math.random() * n);

function contextOptions(size, geolocation) {
  const phone = size === 'phone';
  return {
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone,
    hasTouch: phone,
    deviceScaleFactor: phone ? 2 : 1,
    locale: 'en-US',
    geolocation,
    permissions: ['geolocation'],
    serviceWorkers: 'block',
  };
}

/** The walker's phone: the real router's reply is observed (never replaced), positions are scripted, speech is muted. */
function walkerInit() {
  localStorage.setItem('landas.map.seen.v1', '1');
  localStorage.setItem('landas.legend.seen.v1', '1');
  window.__trail = null;
  window.__routes = 0;
  window.__signs = [];
  window.__sawNewWay = false;
  let now = Date.now();
  const actual = Date.now;
  Date.now = () => Math.max(now, actual());
  window.Worker = class extends Worker {
    constructor(url, options) {
      super(url, options);
      this.addEventListener('message', (e) => {
        const line = e.data?.value?.routes?.[0]?.geometry;
        if (!line) return;
        window.__trail = line;
        window.__routes++;
      });
    }
  };
  const watchers = new Map();
  let nextId = 1;
  let last = null;
  navigator.geolocation.watchPosition = (success) => {
    const id = nextId++;
    watchers.set(id, success);
    if (last) setTimeout(() => success(last), 0);
    return id;
  };
  navigator.geolocation.clearWatch = (id) => watchers.delete(id);
  window.__watchCount = () => watchers.size;
  window.__fixes = (points, interval = 250) => {
    for (const [longitude, latitude] of points) {
      now = Date.now() + interval;
      last = { timestamp: now, coords: { longitude, latitude, accuracy: 4, speed: 1.1 } };
      for (const w of [...watchers.values()]) w(last);
    }
  };
  Object.defineProperty(navigator, 'wakeLock', {
    value: { request: async () => Object.assign(new EventTarget(), { release: async () => {} }) },
  });
  Object.defineProperty(window, 'speechSynthesis', {
    value: Object.assign(new EventTarget(), { getVoices: () => [], speak: () => {}, cancel: () => {} }),
  });
  new MutationObserver(() => {
    const sign = document.querySelector('.guide-sign h1')?.textContent?.trim();
    if (sign && window.__signs.at(-1) !== sign) window.__signs.push(sign);
    if (document.body?.innerText.includes('New route found.')) window.__sawNewWay = true;
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

/** Visible text outside "Why?" / "More info" panels, credits and screen-reader-only text. */
async function visibleText(page) {
  return page.evaluate(() => {
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('[data-disclosure], [data-scope="credits"], .maplibregl-ctrl-attrib, .trip-credit, script, style')) continue;
      if (!el.checkVisibility?.() || el.closest('.sr')) continue;
      const t = n.textContent?.trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  });
}

async function settle(page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page
    .waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity), null, { timeout: 4000 })
    .catch(() => undefined);
}

const checks = [];
async function check(page, label, { scopes = ['walker'] } = {}) {
  await settle(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  const primaryCount = await page.locator('.btn-primary:visible').count();
  const h1Count = await page.locator('h1:visible').count();
  const text = (await visibleText(page)).replace(/\b\d+(\.\d+)?\s*km\b/g, '');
  const banned = bannedHits(text, scopes, RULES);
  // Brand names carry their English gloss on every screen that shows them (docs/VOICE.md §10).
  if (/\bHatid\b/.test(text) && !/safe-walk sharing/i.test(text)) banned.push('gloss missing: Hatid');
  if (/\bLigtas\b/.test(text) && !/night walking/i.test(text)) banned.push('gloss missing: Ligtas');
  const axe = await new AxeBuilder({ page }).exclude('.maplibregl-canvas').analyze();
  const result = {
    label,
    path: new URL(page.url()).pathname,
    overflow,
    primaryCount,
    h1Count,
    banned,
    axe: axe.violations.map((v) => ({ id: v.id, impact: v.impact, targets: v.nodes.map((n) => n.target.join(' ')).slice(0, 5) })),
  };
  checks.push(result);
  const flags = [overflow && 'OVERFLOW', primaryCount > 1 && `PRIMARY x${primaryCount}`, banned.length && `BANNED ${banned}`, result.axe.length && `AXE ${result.axe.map((a) => a.id)}`].filter(Boolean);
  console.log(`  check ${label}: ${flags.length ? flags.join(' | ') : 'clean'}`);
  return result;
}

async function snap(page, name) {
  await settle(page);
  const file = `${name}.jpg`;
  await page.screenshot({ path: path.join(here, file), type: 'jpeg', quality: 72, scale: 'css' });
  console.log(`  shot ${file}`);
  return file;
}

let shotNo = 0;
const shotName = (persona, size, city, what) => `${String(++shotNo).padStart(2, '0')}-${persona}-${size}-${city}-${what}`;

async function pickProfile(page, nameRegex) {
  await page.goto(`${BASE_URL}/profiles`);
  await page.getByRole('radio', { name: nameRegex }).check();
  await page.getByRole('button', { name: 'Use this profile' }).click();
  await page.waitForURL((u) => new URL(u).pathname === '/');
}

async function makeAccount(page) {
  await page.setExtraHTTPHeaders({ 'x-test-client-ip': `10.${rnd(250)}.${rnd(250)}.${rnd(250) + 1}` });
  await page.goto(`${BASE_URL}/`);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await page.goto(`${BASE_URL}/signin`);
  await page.getByRole('button', { name: 'Make an account' }).click();
  await page.getByRole('button', { name: 'I saved my codes' }).click();
  await page.waitForURL(/\/account$/, { timeout: 20_000 });
  return (await page.getByTestId('handle').innerText()).trim();
}

async function deleteAccount(handle) {
  if (!sql || !handle) return;
  const [u] = await sql`select id from users where handle = ${handle}`;
  if (!u) return;
  await sql`delete from reports where reporter_id = ${u.id}`;
  await sql`delete from users where id = ${u.id}`;
}

/** Plan from "Use my location" (the context's position) to a searched place; returns the chosen route card text. */
async function planFromHere(page, toText, toOptRegex) {
  await page.goto(`${BASE_URL}/plan`);
  const to = page.getByRole('group', { name: 'To', exact: true });
  await to.getByRole('combobox').fill(toText);
  const opt = toOptRegex ? to.getByRole('option', { name: toOptRegex }).first() : to.getByRole('option').first();
  await opt.waitFor({ timeout: 20_000 });
  await opt.click();
  await page.getByRole('button', { name: 'Use my location' }).first().click();
  const chosen = page.locator('.trip-option[aria-pressed="true"]');
  await chosen.waitFor({ state: 'visible', timeout: 30_000 });
  await page.locator('.trip-map[data-ready]').waitFor({ state: 'visible', timeout: 30_000 }).catch(() => undefined);
  return (await chosen.innerText()).replace(/\s+/g, ' ');
}

async function openWalk(page) {
  await page.getByRole('link', { name: 'View walk' }).click({ timeout: 20_000 });
  await page.waitForURL(/\/go$/);
  await page.getByRole('button', { name: 'Start directions' }).waitFor();
  await page.waitForFunction(() => Array.isArray(window.__trail) && window.__trail.length > 3);
}

async function startDirections(page) {
  await page.getByRole('button', { name: 'Start directions' }).click();
  await page.waitForFunction(() => window.__watchCount() >= 1);
  await page.evaluate(() => window.__fixes([window.__trail[0]]));
  await page.getByText(/to go$/).waitFor({ state: 'visible' });
}

/** Walks the observed route from fraction a to fraction b of its vertices, about one fix per metre. */
async function walk(page, a, b, interval = 250) {
  await page.evaluate(
    ([a, b, interval]) => {
      const t = window.__trail;
      const from = Math.max(1, Math.floor((t.length - 1) * a));
      const to = Math.max(from, Math.ceil((t.length - 1) * b));
      for (let i = from; i <= to; i++) {
        const [x0, y0] = t[i - 1];
        const [x1, y1] = t[i];
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 110_000));
        for (let j = 1; j <= n; j++) window.__fixes([[x0 + ((x1 - x0) * j) / n, y0 + ((y1 - y0) * j) / n]], interval);
      }
      if (b >= 1) window.__fixes([t.at(-1)], interval);
    },
    [a, b, interval],
  );
}

const sign = (page) => page.locator('.guide-sign h1').innerText().catch(() => '');
const remaining = (page) => page.getByText(/to go$/).innerText().catch(() => '');

async function pinProblem(page) {
  await page.getByRole('button', { name: 'Pin a problem' }).click();
  const dialog = page.getByRole('dialog', { name: 'Pin a problem' });
  if (await dialog.isVisible().catch(() => false)) await dialog.getByRole('button', { name: 'Blocked sidewalk' }).click();
  const status = page.locator('.guide-pin-status');
  await status.waitFor({ state: 'visible', timeout: 10_000 });
  return (await status.innerText()).trim();
}

async function openViewer(browser, size, link) {
  const ctx = await browser.newContext({ ...contextOptions(size), geolocation: undefined, permissions: [] });
  const viewer = await ctx.newPage();
  viewer.setDefaultTimeout(25_000);
  await viewer.goto(link);
  return { ctx, viewer };
}

async function shareHatid(page, name) {
  await page.getByRole('link', { name: 'Share with Hatid' }).click();
  await page.getByRole('heading', { name: /Share your walk with Hatid/ }).waitFor();
  const startText = await page.locator('main').innerText();
  await page.getByLabel('Your name').fill(name);
  await page.getByRole('button', { name: 'Share my walk' }).click();
  await page.getByRole('heading', { name: 'Your walk is shared' }).waitFor({ timeout: 20_000 });
  const link = await page.getByLabel('Your Hatid link').inputValue();
  return { link, startText };
}

// ---------------------------------------------------------------------------------------------------------------
// 1. Wheelchair user, Cebu City: plans a step-free walk, follows turn-by-turn directions, pins a blocked sidewalk on
//    the way and finishes the report after arriving.
async function wheelchair(browser, size) {
  const ctx = await browser.newContext(contextOptions(size, CEBU));
  const page = await ctx.newPage();
  page.setDefaultTimeout(25_000);
  await page.addInitScript(walkerInit);
  let handle = '';
  const out = { persona: 'wheelchair', city: 'Cebu City', size, shots: [] };
  try {
    handle = await makeAccount(page);
    await pickProfile(page, /^Wheelchair/);
    out.route = await planFromHere(page, 'Cebu Metropolitan Cathedral', /Church/);
    await check(page, `wheelchair-${size}-cebu-plan`);
    out.shots.push(await snap(page, shotName('wheelchair', size, 'cebu', 'plan')));
    await openWalk(page);
    await startDirections(page);
    await walk(page, 0, 0.35, 200);
    out.signMid = await sign(page);
    out.remainingMid = await remaining(page);
    await check(page, `wheelchair-${size}-cebu-walking`);
    out.shots.push(await snap(page, shotName('wheelchair', size, 'cebu', 'walking')));
    out.pinStatus = await pinProblem(page);
    assert.ok(/to go$/.test(await remaining(page)), 'directions keep going after a pin');
    out.shots.push(await snap(page, shotName('wheelchair', size, 'cebu', 'pinned')));
    await walk(page, 0.35, 1, 200);
    await page.getByText('You’ve arrived.').waitFor({ timeout: 20_000 });
    out.signs = await page.evaluate(() => window.__signs);
    await check(page, `wheelchair-${size}-cebu-arrived`);
    out.shots.push(await snap(page, shotName('wheelchair', size, 'cebu', 'arrived')));
    await page.getByRole('link', { name: 'Finish your report' }).click();
    await page.getByRole('heading', { level: 1, name: 'Finish your report' }).waitFor();
    await check(page, `wheelchair-${size}-cebu-report-kind`);
    await page.getByRole('button', { name: /Blocked sidewalk/ }).click();
    await page.getByRole('heading', { name: 'Add a photo?' }).waitFor();
    await page.getByRole('button', { name: 'Skip photo' }).click();
    await page.getByRole('heading', { name: 'Ready to send' }).waitFor();
    await check(page, `wheelchair-${size}-cebu-report-ready`);
    out.shots.push(await snap(page, shotName('wheelchair', size, 'cebu', 'report-ready')));
    await page.getByRole('button', { name: 'Send report' }).click();
    await page.getByRole('heading', { name: 'Report sent' }).waitFor({ timeout: 20_000 });
    out.sent = (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 300);
    await check(page, `wheelchair-${size}-cebu-report-sent`);
    out.shots.push(await snap(page, shotName('wheelchair', size, 'cebu', 'report-sent')));
    out.ok = true;
  } catch (e) {
    out.error = String(e?.message ?? e).split('\n')[0];
    out.shots.push(await snap(page, shotName('wheelchair', size, 'cebu', 'error')).catch(() => null));
  } finally {
    await deleteAccount(handle).catch(() => undefined);
    await ctx.close();
  }
  return out;
}

// 2. Blind walker, Metro Manila (high contrast): reads the steps, starts directions, and the connection drops halfway.
//    Directions keep going, a problem pinned without signal waits on the phone, and the walk ends at the door.
async function blind(browser, size) {
  const ctx = await browser.newContext(contextOptions(size, MANILA));
  const page = await ctx.newPage();
  page.setDefaultTimeout(25_000);
  await page.addInitScript(walkerInit);
  const out = { persona: 'blind', city: 'Manila', size, shots: [] };
  try {
    await pickProfile(page, /^Blind/);
    await page.goto(`${BASE_URL}/settings`);
    await page.getByRole('switch', { name: 'High contrast' }).check();
    out.route = await planFromHere(page, 'Quiapo Church');
    await check(page, `blind-${size}-manila-plan`);
    await openWalk(page);
    out.steps = await page.locator('.trip-streets li').count();
    await check(page, `blind-${size}-manila-ready`);
    out.shots.push(await snap(page, shotName('blind', size, 'manila', 'ready')));
    await startDirections(page);
    await walk(page, 0, 0.4, 200);
    out.signOnline = await sign(page);
    out.remainingOnline = await remaining(page);
    await ctx.setOffline(true);
    out.navigatorOnline = await page.evaluate(() => navigator.onLine);
    await walk(page, 0.4, 0.7, 200);
    out.signOffline = await sign(page);
    out.remainingOffline = await remaining(page);
    assert.notEqual(out.remainingOffline, out.remainingOnline, 'distance left keeps counting down without signal');
    await check(page, `blind-${size}-manila-offline-walking`);
    out.shots.push(await snap(page, shotName('blind', size, 'manila', 'offline-walking')));
    out.pinStatus = await pinProblem(page);
    out.shots.push(await snap(page, shotName('blind', size, 'manila', 'offline-pinned')));
    await walk(page, 0.7, 1, 200);
    await page.getByText('You’ve arrived.').waitFor({ timeout: 20_000 });
    out.signs = await page.evaluate(() => window.__signs);
    await check(page, `blind-${size}-manila-offline-arrived`);
    out.shots.push(await snap(page, shotName('blind', size, 'manila', 'offline-arrived')));
    await ctx.setOffline(false);
    out.ok = true;
  } catch (e) {
    out.error = String(e?.message ?? e).split('\n')[0];
    out.shots.push(await snap(page, shotName('blind', size, 'manila', 'error')).catch(() => null));
  } finally {
    await ctx.close();
  }
  return out;
}

// 3. Senior, Metro Manila (text twice as large, no moving pictures, cane profile): opens the LRT-1 Central Terminal
//    station page, asks for the walk there, then follows directions to the station.
async function senior(browser, size) {
  const ctx = await browser.newContext(contextOptions(size, MANILA));
  const page = await ctx.newPage();
  page.setDefaultTimeout(25_000);
  await page.addInitScript(walkerInit);
  const out = { persona: 'senior', city: 'Manila', size, shots: [] };
  try {
    await page.goto(`${BASE_URL}/settings`);
    await page.getByRole('radio', { name: 'Twice as large' }).check();
    await page.getByRole('switch', { name: 'Moving pictures' }).uncheck();
    await pickProfile(page, /^Cane/);
    await page.goto(`${BASE_URL}/station/lrt1-central-terminal`);
    await page.getByTestId('station-headline').waitFor({ timeout: 20_000 });
    out.stationHeadline = await page.getByTestId('station-headline').innerText();
    await check(page, `senior-${size}-manila-station`);
    out.shots.push(await snap(page, shotName('senior', size, 'manila', 'station')));
    await page.getByRole('button', { name: 'Walk here' }).click();
    await page.getByTestId('walk-result').or(page.locator('.plc-walk-error')).first().waitFor({ timeout: 30_000 });
    out.walkHere = (await page.locator('#plc-walk-status').innerText()).replace(/\s+/g, ' ');
    out.walkHereNextStep = await page.locator('.plc-walk').getByRole('link').or(page.locator('.plc-walk').getByRole('button')).count();
    await check(page, `senior-${size}-manila-station-walk-here`);
    out.shots.push(await snap(page, shotName('senior', size, 'manila', 'station-walk-here')));
    out.route = await planFromHere(page, 'Central Terminal');
    await check(page, `senior-${size}-manila-plan-200pct`);
    await openWalk(page);
    await startDirections(page);
    await walk(page, 0, 0.5, 250);
    out.signMid = await sign(page);
    await check(page, `senior-${size}-manila-walking-200pct`);
    out.shots.push(await snap(page, shotName('senior', size, 'manila', 'walking-200pct')));
    await walk(page, 0.5, 1, 250);
    await page.getByText('You’ve arrived.').waitFor({ timeout: 20_000 });
    out.signs = await page.evaluate(() => window.__signs);
    await check(page, `senior-${size}-manila-arrived-200pct`);
    out.ok = true;
  } catch (e) {
    out.error = String(e?.message ?? e).split('\n')[0];
    out.shots.push(await snap(page, shotName('senior', size, 'manila', 'error')).catch(() => null));
  } finally {
    await ctx.close();
  }
  return out;
}

// 4. Night-shift worker, Cebu City (low-glare display, Ligtas profile): shares the walk home with Hatid, a friend
//    follows it in a second browser, the connection drops on the way, directions keep going, and arriving ends the share.
async function nightShift(browser, size) {
  const ctx = await browser.newContext(contextOptions(size, CEBU));
  const page = await ctx.newPage();
  page.setDefaultTimeout(25_000);
  await page.addInitScript(walkerInit);
  let handle = '';
  let viewerCtx = null;
  const out = { persona: 'night-shift', city: 'Cebu City', size, shots: [] };
  try {
    handle = await makeAccount(page);
    await pickProfile(page, /^Ligtas/);
    await page.goto(`${BASE_URL}/settings`);
    await page.getByRole('radio', { name: 'Low glare' }).check();
    out.route = await planFromHere(page, 'Cebu Metropolitan Cathedral', /Church/);
    await check(page, `night-shift-${size}-cebu-plan`);
    out.shots.push(await snap(page, shotName('night-shift', size, 'cebu', 'plan')));
    await openWalk(page);
    await page.evaluate(() => window.__fixes([window.__trail[0]]));
    const { link, startText } = await shareHatid(page, 'Rosa');
    out.hatidStartMentions911 = /911/.test(startText);
    await check(page, `night-shift-${size}-cebu-hatid-shared`);
    out.shots.push(await snap(page, shotName('night-shift', size, 'cebu', 'hatid-shared')));

    const v = await openViewer(browser, size, link);
    viewerCtx = v.ctx;
    const viewer = v.viewer;
    await viewer.getByRole('heading', { name: /Rosa is walking to/ }).waitFor({ timeout: 25_000 });
    const map = viewer.getByRole('img', { name: /Map of Rosa's walk/ });
    out.viewerFirstAt = await map.getAttribute('data-at');
    await check(viewer, `night-shift-${size}-cebu-hatid-viewer`);
    out.shots.push(await snap(viewer, shotName('night-shift', size, 'cebu', 'hatid-viewer')));

    await page.goBack();
    await page.waitForURL(/\/go$/);
    await startDirections(page);
    await walk(page, 0, 0.4, 200);
    out.signOnline = await sign(page);
    out.remainingOnline = await remaining(page);
    const deadline = Date.now() + 40_000;
    while (Date.now() < deadline && (await map.getAttribute('data-at')) === out.viewerFirstAt) await viewer.waitForTimeout(1000);
    out.viewerMovedAt = await map.getAttribute('data-at');
    out.viewerDotMoved = out.viewerMovedAt !== out.viewerFirstAt;
    out.shots.push(await snap(viewer, shotName('night-shift', size, 'cebu', 'hatid-viewer-moved')));

    await ctx.setOffline(true);
    await walk(page, 0.4, 0.75, 200);
    out.signOffline = await sign(page);
    out.remainingOffline = await remaining(page);
    assert.notEqual(out.remainingOffline, out.remainingOnline, 'distance left keeps counting down without signal');
    await check(page, `night-shift-${size}-cebu-offline-walking`);
    out.shots.push(await snap(page, shotName('night-shift', size, 'cebu', 'offline-walking')));
    await viewer.waitForTimeout(3000);
    out.viewerWhileOffline = (await viewer.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 300);
    await ctx.setOffline(false);
    await walk(page, 0.75, 1, 200);
    await page.getByText('You’ve arrived.').waitFor({ timeout: 20_000 });
    out.signs = await page.evaluate(() => window.__signs);
    out.walkerArrived = (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 300);
    await check(page, `night-shift-${size}-cebu-arrived`);
    out.shots.push(await snap(page, shotName('night-shift', size, 'cebu', 'arrived')));
    // Arriving ends the share by itself; the friend's page finds out at its next check (every 10 s).
    await viewer.getByRole('heading', { name: 'This walk is no longer shared.' }).waitFor({ timeout: 45_000 });
    out.viewerAfterArrival = (await viewer.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 300);
    await check(viewer, `night-shift-${size}-cebu-hatid-viewer-ended`);
    out.shots.push(await snap(viewer, shotName('night-shift', size, 'cebu', 'hatid-viewer-ended')));
    out.ok = true;
  } catch (e) {
    out.error = String(e?.message ?? e).split('\n')[0];
    out.shots.push(await snap(page, shotName('night-shift', size, 'cebu', 'error')).catch(() => null));
  } finally {
    await viewerCtx?.close();
    await deleteAccount(handle).catch(() => undefined);
    await ctx.close();
  }
  return out;
}

// 5. Caregiver, Metro Manila: sets up a walk on her father's phone (cane profile) from Manila City Hall to Quiapo
//    Church, shares it with Hatid, and follows it from her own phone (a second browser, no account) until he arrives.
async function caregiver(browser, size) {
  const ctx = await browser.newContext(contextOptions(size, MANILA));
  const page = await ctx.newPage();
  page.setDefaultTimeout(25_000);
  await page.addInitScript(walkerInit);
  let handle = '';
  let viewerCtx = null;
  const out = { persona: 'caregiver', city: 'Manila', size, shots: [] };
  try {
    handle = await makeAccount(page);
    await pickProfile(page, /^Cane/);
    out.route = await planFromHere(page, 'Quiapo Church');
    await openWalk(page);
    await page.evaluate(() => window.__fixes([window.__trail[0]]));
    const { link } = await shareHatid(page, 'Tatay');
    await check(page, `caregiver-${size}-manila-hatid-shared`);
    out.shots.push(await snap(page, shotName('caregiver', size, 'manila', 'hatid-shared')));

    const v = await openViewer(browser, size, link);
    viewerCtx = v.ctx;
    const viewer = v.viewer;
    await viewer.getByRole('heading', { name: /Tatay is walking to Quiapo Church/ }).waitFor({ timeout: 25_000 });
    out.viewerArrival = await viewer.getByText(/Should arrive around/).innerText().catch(() => null);
    const map = viewer.getByRole('img', { name: /Map of Tatay's walk/ });
    out.viewerFirstAt = await map.getAttribute('data-at');
    await check(viewer, `caregiver-${size}-manila-hatid-viewer`);
    out.shots.push(await snap(viewer, shotName('caregiver', size, 'manila', 'hatid-viewer')));

    await page.goBack();
    await page.waitForURL(/\/go$/);
    await startDirections(page);
    await walk(page, 0, 0.5, 250);
    out.signMid = await sign(page);
    await check(page, `caregiver-${size}-manila-walking-shared`);
    out.shots.push(await snap(page, shotName('caregiver', size, 'manila', 'walking-shared')));
    const deadline = Date.now() + 40_000;
    while (Date.now() < deadline && (await map.getAttribute('data-at')) === out.viewerFirstAt) await viewer.waitForTimeout(1000);
    out.viewerDotMoved = (await map.getAttribute('data-at')) !== out.viewerFirstAt;
    await walk(page, 0.5, 1, 250);
    await page.getByText('You’ve arrived.').waitFor({ timeout: 20_000 });
    out.signs = await page.evaluate(() => window.__signs);
    // Arriving ends the share by itself; the caregiver's page finds out at its next check (every 10 s).
    await viewer.getByRole('heading', { name: 'This walk is no longer shared.' }).waitFor({ timeout: 45_000 });
    out.viewerAfterArrival = (await viewer.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 300);
    await check(viewer, `caregiver-${size}-manila-hatid-viewer-arrived`);
    out.shots.push(await snap(viewer, shotName('caregiver', size, 'manila', 'hatid-viewer-arrived')));
    await page.goto(`${BASE_URL}/hatid/new`);
    out.walkerHatidAfterArrival = (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 200);
    out.ok = true;
  } catch (e) {
    out.error = String(e?.message ?? e).split('\n')[0];
    out.shots.push(await snap(page, shotName('caregiver', size, 'manila', 'error')).catch(() => null));
  } finally {
    await viewerCtx?.close();
    await deleteAccount(handle).catch(() => undefined);
    await ctx.close();
  }
  return out;
}

// 6. LGU officer: a demo city laid over real streets in Manila and in Cebu City (area numbers starting 9, flagged
//    demo), test reports from test accounts. Reads the busy squares, plans a repair, says the work is done, opens the
//    evidence files. Everything made here is deleted at the end.
const D = 0.0025;
async function seedArea(cityLon, cityLat, label) {
  const tag = String(rnd(1e8)).padStart(8, '0');
  const city = `99${tag}`;
  const users = [];
  const reports = [];
  const gx = Math.floor((cityLon + rnd(3) * D) / D);
  const gy = Math.floor((cityLat + rnd(3) * D) / D);
  const at = (dx, dy) => [(gx + dx + 0.5) * D, (gy + dy + 0.5) * D];
  const x0 = gx * D;
  const y0 = gy * D;
  const rect = `MULTIPOLYGON(((${x0} ${y0},${x0 + 6 * D} ${y0},${x0 + 6 * D} ${y0 + 6 * D},${x0} ${y0 + 6 * D},${x0} ${y0})))`;
  await owner`insert into jurisdictions (psgc_code, name, level, parent, geom, is_demo)
    values (${city}, ${`${label} sample`}, 'city', null, st_geomfromtext(${rect}, 4326), true)`;
  const person = async () => {
    const [u] = await sql`insert into users (handle, trust, created_at)
      values (${'e2e_' + Math.random().toString(36).slice(2, 10)}, 10, now() - interval '40 days') returning id`;
    users.push(u.id);
    return u.id;
  };
  const report = async (dx, dy, category, status = 'pending', tier = 'permanent') => {
    const [lon, lat] = at(dx, dy);
    const [r] = await sql`insert into reports (reporter_id, category, tier, status, geom, created_at, verified_at, expires_at)
      values (${await person()}, ${category}, ${tier}, ${status},
        st_setsrid(st_makepoint(${lon + (Math.random() - 0.5) * D * 0.6}, ${lat + (Math.random() - 0.5) * D * 0.6}), 4326),
        now() - interval '5 days', ${status === 'verified' ? new Date(Date.now() - 4 * 864e5).toISOString() : null},
        ${tier === 'temporary' ? new Date(Date.now() + 3 * 3600e3).toISOString() : null}) returning id`;
    reports.push(r.id);
    return r.id;
  };
  for (let i = 0; i < 12; i++) await report(1, 4, i % 3 ? 'no_curb_ramp' : 'broken_surface');
  for (let i = 0; i < 6; i++) await report(4, 2, 'blocked_sidewalk', 'open', 'temporary');
  for (let i = 0; i < 2; i++) await report(5, 0, 'flooding', 'open', 'temporary');
  const open = await report(3, 3, 'no_curb_ramp', 'verified');
  return {
    city,
    open,
    cleanup: async () => {
      if (reports.length) await sql`delete from reports where id = any(${reports})`;
      if (users.length) await sql`delete from users where id = any(${users})`;
      await owner`delete from roles where psgc_code = ${city}`;
      await owner`delete from jurisdictions where psgc_code = ${city}`;
    },
  };
}

async function lgu(browser, size) {
  const out = { persona: 'lgu', city: 'Manila and Cebu City', size, shots: [] };
  if (!sql || !owner) return { ...out, error: 'needs the dev database (.env.local)' };
  const ctx = await browser.newContext(contextOptions(size, MANILA));
  const page = await ctx.newPage();
  page.setDefaultTimeout(25_000);
  const areas = [];
  let handle = '';
  try {
    areas.push({ key: 'manila', ...(await seedArea(120.985, 14.585, 'Manila')) });
    areas.push({ key: 'cebu', ...(await seedArea(123.895, 10.292, 'Cebu City')) });
    handle = await makeAccount(page);
    const [me] = await sql`select id from users where handle = ${handle}`;
    for (const a of areas) await owner`insert into roles (user_id, role, psgc_code) values (${me.id}, 'lgu_officer', ${a.city})`;
    await owner`delete from sessions where user_id = ${me.id}`;
    await page.goto(`${BASE_URL}/signin`);
    await page.getByRole('button', { name: 'Sign in with passkey' }).click();
    await page.waitForURL(/\/account$/);

    // The first thing an officer sees: /console with no area chosen.
    await page.goto(`${BASE_URL}/console`);
    await page.getByRole('heading', { level: 1, name: 'Accessibility console' }).waitFor();
    await page.waitForTimeout(1500);
    out.landing = (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 400);
    await check(page, `lgu-${size}-console-landing`, { scopes: ['walker', 'console'] });

    for (const a of areas) {
      await page.goto(`${BASE_URL}/console?area=${a.city}`);
      await page.getByText('Demo area with test data.').waitFor({ timeout: 20_000 });
      await page.locator('[data-testid="console-map"][data-idle="true"]').waitFor({ timeout: 20_000 }).catch(() => undefined);
      out[`${a.key}Cells`] = await page.locator('.console-cell').allInnerTexts();
      await check(page, `lgu-${size}-${a.key}-overview`, { scopes: ['walker', 'console'] });
      out.shots.push(await snap(page, shotName('lgu', size, a.key, 'overview')));
    }

    const a = areas[size === 'phone' ? 1 : 0];
    await page.goto(`${BASE_URL}/console/barriers?area=${a.city}`);
    const main = page.locator('main');
    const row = main.locator('.console-row').filter({ has: page.locator(`a[href="/report/${a.open}"]`) });
    await row.getByRole('button', { name: 'Plan a repair' }).click();
    await row.getByLabel('Note for your team (optional)').fill('Ramp crew, January');
    await check(page, `lgu-${size}-${a.key}-plan-repair`, { scopes: ['walker', 'console'] });
    out.shots.push(await snap(page, shotName('lgu', size, a.key, 'plan-repair')));
    await row.getByRole('button', { name: 'Save plan' }).click();
    const planned = main.locator('[data-group="planned"] .console-row').filter({ has: page.locator(`a[href="/report/${a.open}"]`) });
    await planned.getByRole('button', { name: 'Work is done' }).click();
    await planned.getByRole('button', { name: 'Yes, ask walkers' }).click();
    await main.locator('[data-group="checking"] .console-row').first().waitFor();
    await check(page, `lgu-${size}-${a.key}-checking`, { scopes: ['walker', 'console'] });

    await page.goto(`${BASE_URL}/console/exports?area=${a.city}`);
    await main.getByText('BP 344 benchmark evidence (not a compliance certificate)').first().waitFor();
    await check(page, `lgu-${size}-${a.key}-exports`, { scopes: ['walker', 'console'] });
    out.shots.push(await snap(page, shotName('lgu', size, a.key, 'exports')));
    out.ok = true;
  } catch (e) {
    out.error = String(e?.message ?? e).split('\n')[0];
    out.shots.push(await snap(page, shotName('lgu', size, 'console', 'error')).catch(() => null));
  } finally {
    await deleteAccount(handle).catch(() => undefined);
    for (const a of areas) await a.cleanup().catch((e) => console.error('cleanup', e.message));
    await ctx.close();
  }
  return out;
}

const RUN = { wheelchair, blind, senior, 'night-shift': nightShift, caregiver, lgu };
const resultsPath = path.join(here, 'walkthrough-results.json');
const previous = existsSync(resultsPath) ? JSON.parse(readFileSync(resultsPath, 'utf8')) : { runs: [], checks: [] };
shotNo = ALL.indexOf(ONLY[0]) * 20; // keeps file numbers stable per persona when re-run alone

const browser = await chromium.launch({ headless: true });
const runs = [];
try {
  for (const persona of ONLY) {
    shotNo = ALL.indexOf(persona) * 20;
    for (const size of SIZES) {
      console.log(`=== ${persona} (${size}) ===`);
      const r = await RUN[persona](browser, size);
      if (r.error) console.log(`  ERROR ${r.error}`);
      runs.push({ ...r, measuredAt: new Date().toISOString() });
    }
  }
} finally {
  await browser.close();
}

const keep = (r) => !runs.some((n) => n.persona === r.persona && n.size === r.size);
const merged = {
  baseUrl: BASE_URL,
  updatedAt: new Date().toISOString(),
  runs: [...previous.runs.filter(keep), ...runs],
  checks: [...previous.checks.filter((c) => !runs.some((n) => c.label.startsWith(`${n.persona}-${n.size}-`))), ...checks],
};
writeFileSync(resultsPath, JSON.stringify(merged, null, 2));
console.log(`Saved ${resultsPath}`);
