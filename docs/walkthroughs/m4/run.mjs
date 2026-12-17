import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bannedHits, bannedRules } from '../../../src/i18n/plain-language.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
mkdirSync(here, { recursive: true });

const BASE_URL = process.env.WALKTHROUGH_BASE_URL ?? 'http://127.0.0.1:4175';
const RULES = bannedRules(JSON.parse(readFileSync(path.resolve(here, '../../../src/i18n/banned-terms.json'), 'utf8')));

const MANILA_COORDS = { latitude: 14.58937, longitude: 120.98196 };
const CEBU_COORDS = { latitude: 10.2929, longitude: 123.9022 };
const MANILA_HASH = '#16/14.5900/120.9820';
const CEBU_HASH = '#16/10.2950/123.9020';

const M_PER_DEG = 111_000;

function viewportOptions(size) {
  const phone = size === 'phone';
  return {
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone,
    hasTouch: phone,
    deviceScaleFactor: phone ? 2 : 1,
    locale: 'en-US',
  };
}

async function walkerText(page) {
  return page.evaluate(() => {
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('[data-disclosure], [data-scope="credits"], .maplibregl-ctrl-attrib, .trip-credit, script, style')) {
        continue;
      }
      if (!el.checkVisibility?.() || el.closest('.sr')) continue;
      const t = n.textContent?.trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  });
}

async function checkScreen(page, label, { checkEnglishBanned = true, scopes = ['walker'] } = {}) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  const primaryCount = await page.locator('.btn-primary:visible').count();
  let banned = [];
  if (checkEnglishBanned) {
    const raw = await walkerText(page);
    const cleaned = raw.replace(/\b\d+\.\d+\s*km\b/g, '');
    banned = bannedHits(cleaned, scopes, RULES);
  }
  const axe = await new AxeBuilder({ page }).analyze();
  const axeViolations = axe.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    targets: v.nodes.map((n) => n.target.join(' ')),
  }));
  return {
    label,
    url: page.url(),
    overflow,
    primaryCount,
    banned,
    axeViolations,
  };
}

async function snap(page, filename) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const out = path.join(here, filename);
  await page.screenshot({ path: out, fullPage: false });
  return filename;
}

async function pickProfile(page, nameRegex) {
  await page.goto(`${BASE_URL}/profiles`);
  await page.getByRole('radio', { name: nameRegex }).check();
  await page.getByRole('button', { name: 'Use this profile' }).click();
  await page.waitForURL((u) => new URL(u).pathname === '/');
}

async function planRoute(page, { fromText, fromOptRegex, toText, toOptRegex, useMyLocation = false }) {
  await page.goto(`${BASE_URL}/plan`);
  const to = page.getByRole('group', { name: 'To', exact: true });
  await to.getByRole('combobox').fill(toText);
  const toOpt = toOptRegex ? to.getByRole('option', { name: toOptRegex }).first() : to.getByRole('option').first();
  await toOpt.waitFor({ timeout: 20_000 });
  await toOpt.click();

  if (useMyLocation) {
    await page.getByRole('button', { name: 'Use my location' }).first().click();
  } else {
    const from = page.getByRole('group', { name: 'From', exact: true });
    await from.getByRole('combobox').fill(fromText);
    const fromOpt = fromOptRegex ? from.getByRole('option', { name: fromOptRegex }).first() : from.getByRole('option').first();
    await fromOpt.waitFor({ timeout: 20_000 });
    await fromOpt.click();
  }

  const chosen = page.locator('.trip-option[aria-pressed="true"]');
  await chosen.waitFor({ state: 'visible', timeout: 25_000 });
  await page.locator('.trip-map[data-ready]').waitFor({ state: 'visible', timeout: 25_000 });
  return chosen.innerText();
}

function cumulative(line) {
  const out = [0];
  for (let i = 1; i < line.length; i++) {
    out.push(
      out[i - 1] +
        Math.hypot((line[i][0] - line[i - 1][0]) * M_PER_DEG * 0.99, (line[i][1] - line[i - 1][1]) * M_PER_DEG),
    );
  }
  return out;
}

async function runWheelchair(browser, size) {
  const context = await browser.newContext({
    ...viewportOptions(size),
    geolocation: CEBU_COORDS,
    permissions: ['geolocation'],
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25_000);
  await page.addInitScript(() => {
    localStorage.setItem('landas.map.seen.v1', '1');
    window.__trail = null;
    window.__watches = 0;
    let now = Date.now();
    const actual = Date.now;
    Date.now = () => Math.max(now, actual());
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options);
        this.addEventListener('message', (e) => {
          const line = e.data?.value?.routes?.[0]?.geometry;
          if (line) window.__trail = line;
        });
      }
    };
    navigator.geolocation.watchPosition = (success) => {
      window.__watches++;
      window.__fixes = (points, interval = 1000) => {
        for (const [longitude, latitude] of points) {
          now = Date.now() + interval;
          success({ timestamp: now, coords: { longitude, latitude, accuracy: 4, speed: 1 } });
        }
      };
      return 1;
    };
    navigator.geolocation.clearWatch = () => {
      window.__watches--;
    };
  });

  const checks = [];
  const shots = [];
  try {
    await pickProfile(page, /^Wheelchair/);

    // 1. Manila trip + HabiStrip slider synced to map focus pin
    const manilaCard = await planRoute(page, {
      fromText: 'Manila City Hall',
      toText: 'Quiapo Church',
    });
    const slider = page.getByRole('slider', { name: 'Route slope and surface' });
    await slider.waitFor({ state: 'visible' });
    const initialReadout = await page.locator('.habi-readout').innerText();
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    const afterKeyReadout = await page.locator('.habi-readout').innerText();
    const box = await slider.boundingBox();
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.72, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    const afterDragReadout = await page.locator('.habi-readout').innerText();
    const focusAttr = await page.locator('.trip-map').getAttribute('data-focus');
    assert.ok(afterKeyReadout !== initialReadout);
    assert.match(focusAttr ?? '', /^-?\d+\.\d+,-?\d+\.\d+$/);
    checks.push(await checkScreen(page, `wheelchair-${size}-manila-plan`));
    if (size === 'phone') {
      shots.push(await snap(page, '01-wheelchair-phone-manila-habi.png'));
    }

    // 2. Inspect hollow unknown entrance badge on Manila & Cebu place cards
    await page.goto(`${BASE_URL}/search`);
    await page.getByRole('combobox', { name: 'Search for a place' }).fill('Quiapo Church');
    await page.getByRole('option').filter({ hasText: 'Quiapo Church' }).first().click();
    await page.waitForURL(/\/place\//);
    const manilaEntrance = await page.getByTestId('place-entrance-state').innerText();
    const manilaBorder = await page.getByTestId('place-entrance-state').evaluate((el) => getComputedStyle(el).borderTopStyle);
    assert.equal(manilaBorder, 'dashed');
    checks.push(await checkScreen(page, `wheelchair-${size}-manila-place`));

    await page.goto(`${BASE_URL}/search`);
    await page.getByRole('combobox', { name: 'Search for a place' }).fill('Cebu Metropolitan Cathedral');
    await page.getByRole('option', { name: /Church/ }).first().click();
    await page.waitForURL(/\/place\//);
    const cebuEntrance = await page.getByTestId('place-entrance-state').innerText();
    const cebuBorder = await page.getByTestId('place-entrance-state').evaluate((el) => getComputedStyle(el).borderTopStyle);
    assert.equal(cebuBorder, 'dashed');
    checks.push(await checkScreen(page, `wheelchair-${size}-cebu-place`));

    // 3. Cebu step-free trip + HabiStrip + mid-walk barrier pin on /go
    const cebuCard = await planRoute(page, {
      fromText: 'Cebu City Hall',
      toText: 'Cebu Metropolitan Cathedral',
      toOptRegex: /Church/,
    });
    const cebuSlider = page.getByRole('slider', { name: 'Route slope and surface' });
    await cebuSlider.focus();
    await page.keyboard.press('ArrowRight');
    const cebuFocus = await page.locator('.trip-map').getAttribute('data-focus');
    assert.match(cebuFocus ?? '', /^-?\d+\.\d+,-?\d+\.\d+$/);
    checks.push(await checkScreen(page, `wheelchair-${size}-cebu-plan`));

    await page.getByRole('link', { name: 'View walk' }).click();
    await page.waitForURL(/\/go$/);
    await page.getByRole('button', { name: 'Start directions' }).click();
    await page.waitForFunction(() => window.__watches === 1 && Array.isArray(window.__trail) && window.__trail.length > 3);
    await page.evaluate(() => {
      const line = window.__trail;
      const stopIdx = Math.max(2, Math.floor(line.length / 3));
      let last = line[0];
      window.__fixes([last]);
      for (let i = 1; i <= stopIdx; i++) {
        const [a, b] = [line[i - 1], line[i]];
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 110_000));
        for (let j = 1; j <= n; j++) {
          last = [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n];
          window.__fixes([last]);
        }
      }
    });
    await page.getByText(/to go$/).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Pin a problem' }).click();
    const dialog = page.getByRole('dialog', { name: 'Pin a problem' });
    await dialog.waitFor({ state: 'visible' });
    await dialog.getByRole('button', { name: 'Blocked sidewalk' }).click();
    const pinNotice = await page.getByRole('status').filter({ hasText: 'Problem saved on this device' }).innerText();
    const outboxCount = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('landas-offline', 1);
          req.onsuccess = () => {
            const db = req.result;
            const g = db.transaction('outbox', 'readonly').objectStore('outbox').getAll();
            g.onsuccess = () => {
              db.close();
              resolve(g.result.length);
            };
            g.onerror = () => {
              db.close();
              reject(g.error);
            };
          };
          req.onerror = () => reject(req.error);
        }),
    );
    assert.equal(outboxCount, 1);
    checks.push(await checkScreen(page, `wheelchair-${size}-cebu-go-pin`));
    if (size === 'desktop') {
      shots.push(await snap(page, '02-wheelchair-desktop-cebu-pin.png'));
    }

    return {
      persona: 'wheelchair',
      size,
      manilaCard: manilaCard.replace(/\s+/g, ' '),
      cebuCard: cebuCard.replace(/\s+/g, ' '),
      habiReadouts: { initialReadout, afterKeyReadout, afterDragReadout, focusAttr, cebuFocus },
      places: { manilaEntrance, cebuEntrance },
      pinNotice,
      outboxCount,
      checks,
      shots,
    };
  } finally {
    await context.close();
  }
}

async function runBlind(browser, size) {
  const context = await browser.newContext({
    ...viewportOptions(size),
    geolocation: MANILA_COORDS,
    permissions: ['geolocation'],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25_000);
  await page.addInitScript(() => {
    localStorage.setItem('landas.map.seen.v1', '1');
    const watchers = new Map();
    let nextId = 1;
    window.__pushGeo = (longitude, latitude) => {
      const pos = { coords: { longitude, latitude, accuracy: 5 }, timestamp: Date.now() };
      for (const cb of watchers.values()) cb(pos);
    };
    navigator.geolocation.watchPosition = (success) => {
      const id = nextId++;
      watchers.set(id, success);
      return id;
    };
    navigator.geolocation.clearWatch = (id) => watchers.delete(id);
  });

  const checks = [];
  const shots = [];
  try {
    await pickProfile(page, /^Blind/);
    await page.goto(`${BASE_URL}/settings`);
    await page.getByRole('switch', { name: 'High contrast' }).check();
    assert.equal(await page.locator('html').getAttribute('data-contrast'), 'high');

    // 1. Manila keyboard map nav + Around this map + Around me
    await page.goto(`${BASE_URL}/${MANILA_HASH}`);
    await page.locator('[data-testid=map][data-idle=true]').waitFor({ state: 'visible', timeout: 30_000 });
    const canvas = page.locator('[data-testid=map] canvas');
    await canvas.focus();
    await page.keyboard.press('ArrowRight');
    const live = page.getByTestId('map-live-announce');
    await live.filter({ hasText: /Moved east/ }).waitFor();
    const panText = await live.innerText();
    await page.keyboard.press('+');
    await live.filter({ hasText: /Zoomed in/ }).waitFor();
    const zoomText = await live.innerText();

    await page.getByRole('button', { name: 'Nearby' }).click();
    const twin = page.getByRole('region', { name: 'Around this map' });
    await twin.getByRole('button', { name: 'Describe area' }).click();
    await page.getByTestId('map-area-summary').filter({ hasText: /Manila/ }).waitFor({ timeout: 15_000 });
    const manilaSummary = await page.getByTestId('map-area-summary').innerText();
    await twin.locator('.map-twin-list a').first().waitFor({ timeout: 15_000 });
    await twin.getByRole('button', { name: 'Around me' }).click();
    await page.evaluate(() => window.__pushGeo(120.98082, 14.58981));
    await page.getByTestId('around-callout').filter({ hasText: /Manila City Hall/ }).waitFor({ timeout: 10_000 });
    const aroundCallout = await page.getByTestId('around-callout').innerText();
    checks.push(await checkScreen(page, `blind-${size}-manila-hc-twin`));
    if (size === 'phone') {
      shots.push(await snap(page, '03-blind-phone-manila-hc-twin.png'));
    }
    await page.keyboard.press('Escape');
    await twin.waitFor({ state: 'hidden' });

    // 2. Cebu City keyboard map nav + Around this map + step breakdown
    await page.goto('about:blank');
    await page.goto(`${BASE_URL}/${CEBU_HASH}`);
    await page.locator('[data-testid=map][data-idle=true]').waitFor({ state: 'visible', timeout: 30_000 });
    await page.locator('[data-testid=map] canvas').focus();
    await page.keyboard.press('ArrowDown');
    const cebuPan = await page.getByTestId('map-live-announce').innerText();
    await page.getByRole('button', { name: 'Nearby' }).click();
    const cebuTwin = page.getByRole('region', { name: 'Around this map' });
    await cebuTwin.getByRole('button', { name: 'Describe area' }).click();
    await page.getByTestId('map-area-summary').filter({ hasText: /Cebu/ }).waitFor({ timeout: 15_000 });
    const cebuSummary = await page.getByTestId('map-area-summary').innerText();
    const cebuStopsCount = await cebuTwin.locator('.map-twin-list a').count();
    checks.push(await checkScreen(page, `blind-${size}-cebu-hc-twin`));

    await planRoute(page, {
      fromText: 'Cebu City Hall',
      toText: 'Cebu Metropolitan Cathedral',
      toOptRegex: /Church/,
    });
    await page.getByText('Why this route?').click();
    await page.getByRole('link', { name: 'View walk' }).click();
    await page.waitForURL(/\/go$/);
    await page.getByRole('heading', { name: 'Along the way' }).waitFor({ state: 'visible' });
    const stepCount = await page.locator('.trip-streets li').count();
    assert.ok(stepCount > 0);
    checks.push(await checkScreen(page, `blind-${size}-cebu-hc-go-steps`));
    if (size === 'desktop') {
      shots.push(await snap(page, '04-blind-desktop-cebu-hc-steps.png'));
    }

    return {
      persona: 'blind',
      size,
      panText,
      zoomText,
      manilaSummary,
      aroundCallout,
      cebuPan,
      cebuSummary,
      cebuStopsCount,
      stepCount,
      checks,
      shots,
    };
  } finally {
    await context.close();
  }
}

async function runSenior(browser, size) {
  const context = await browser.newContext({
    ...viewportOptions(size),
    geolocation: MANILA_COORDS,
    permissions: ['geolocation'],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25_000);
  await page.addInitScript(() => {
    localStorage.setItem('landas.map.seen.v1', '1');
  });

  const checks = [];
  const shots = [];
  try {
    await page.goto(`${BASE_URL}/settings`);
    await page.getByRole('radio', { name: 'Twice as large' }).check();
    await page.getByRole('switch', { name: 'Moving pictures' }).uncheck();
    const htmlFont = await page.locator('html').evaluate((el) => getComputedStyle(el).fontSize);
    const motionAttr = await page.locator('html').getAttribute('data-motion');
    assert.equal(htmlFont, '32px');
    assert.equal(motionAttr, 'off');
    checks.push(await checkScreen(page, `senior-${size}-settings-200pct`));

    await pickProfile(page, /^Cane/);

    // Save and use Home shortcut on /plan in Manila
    await page.goto(`${BASE_URL}/plan`);
    const from = page.getByRole('group', { name: 'From', exact: true });
    await from.getByRole('combobox').fill('Manila City Hall');
    await from.getByRole('option').first().click();
    await from.getByRole('button', { name: 'Set as Home' }).click();
    await page.reload();
    const homeBtn = from.getByRole('button', { name: /^Home:/ });
    await homeBtn.waitFor({ state: 'visible' });
    await homeBtn.click();
    const to = page.getByRole('group', { name: 'To', exact: true });
    await to.getByRole('combobox').fill('Quiapo Church');
    await to.getByRole('option').first().click();
    await page.locator('.trip-option[aria-pressed="true"]').waitFor({ state: 'visible', timeout: 25_000 });
    await page.locator('.trip-map[data-ready]').waitFor({ state: 'visible', timeout: 25_000 });
    const manilaRoute = await page.locator('.trip-option[aria-pressed="true"]').innerText();
    checks.push(await checkScreen(page, `senior-${size}-manila-200pct-plan`));
    if (size === 'phone') {
      shots.push(await snap(page, '05-senior-phone-manila-200pct.png'));
    }

    // Cebu gentle slope route at 200% text
    const cebuRoute = await planRoute(page, {
      fromText: 'Cebu City Hall',
      toText: 'Cebu Metropolitan Cathedral',
      toOptRegex: /Church/,
    });
    const habiText = await page.locator('.habi-readout').innerText();
    checks.push(await checkScreen(page, `senior-${size}-cebu-200pct-plan`));
    if (size === 'desktop') {
      shots.push(await snap(page, '06-senior-desktop-cebu-200pct.png'));
    }

    return {
      persona: 'senior',
      size,
      htmlFont,
      motionAttr,
      manilaRoute: manilaRoute.replace(/\s+/g, ' '),
      cebuRoute: cebuRoute.replace(/\s+/g, ' '),
      habiText,
      checks,
      shots,
    };
  } finally {
    await context.close();
  }
}

async function runNight(browser, size) {
  const context = await browser.newContext({
    ...viewportOptions(size),
    geolocation: MANILA_COORDS,
    permissions: ['geolocation'],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25_000);
  await page.addInitScript(() => {
    localStorage.setItem('landas.map.seen.v1', '1');
  });

  const checks = [];
  const shots = [];
  try {
    await pickProfile(page, /^Ligtas/);
    await page.goto(`${BASE_URL}/settings`);
    await page.getByRole('radio', { name: 'Low glare' }).check();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'night');

    // Manila night map with streetlight dots
    await page.goto(`${BASE_URL}/#16/14.5895/120.9819`);
    await page.locator('[data-testid=map][data-idle=true]').waitFor({ state: 'visible', timeout: 30_000 });
    const manilaLampsText = await page.locator('.status-lamps').innerText();
    assert.equal(manilaLampsText.trim(), 'Dots show streets with lights');
    await page.getByTestId('map-status').click();
    const manilaStatusDialog = page.getByRole('dialog', { name: 'Map status' });
    await manilaStatusDialog.waitFor({ state: 'visible' });
    const legendLit = await manilaStatusDialog.getByText('Street with lights').isVisible();
    assert.ok(legendLit);
    checks.push(await checkScreen(page, `night-${size}-manila-lamps`));
    if (size === 'phone') {
      shots.push(await snap(page, '07-night-phone-manila-lamps.png'));
    }
    await page.keyboard.press('Escape');
    await manilaStatusDialog.waitFor({ state: 'hidden' });

    // Cebu night map with streetlight dots
    await page.goto('about:blank');
    await page.goto(`${BASE_URL}/#16/10.2950/123.9025`);
    await page.locator('[data-testid=map][data-idle=true]').waitFor({ state: 'visible', timeout: 30_000 });
    const cebuLampsText = await page.locator('.status-lamps').innerText();
    assert.equal(cebuLampsText.trim(), 'Dots show streets with lights');
    checks.push(await checkScreen(page, `night-${size}-cebu-lamps`));
    if (size === 'desktop') {
      shots.push(await snap(page, '08-night-desktop-cebu-lamps.png'));
    }

    return {
      persona: 'night',
      size,
      theme: await page.locator('html').getAttribute('data-theme'),
      manilaLampsText: manilaLampsText.trim(),
      cebuLampsText: cebuLampsText.trim(),
      legendLit,
      checks,
      shots,
    };
  } finally {
    await context.close();
  }
}

async function runFilipino(browser, size) {
  const context = await browser.newContext({
    ...viewportOptions(size),
    geolocation: MANILA_COORDS,
    permissions: ['geolocation'],
    serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(25_000);
  const mp3Requests = [];
  page.on('request', (req) => {
    if (req.url().includes('/guidance/') && req.url().endsWith('.mp3')) mp3Requests.push(req.url());
  });
  await page.addInitScript(() => {
    window.__voices = [
      { lang: 'en-PH', localService: true },
      { lang: 'fil-PH', localService: false },
    ];
    window.__spoken = [];
    window.__buzzes = [];
    Object.defineProperty(navigator, 'vibrate', {
      value: (pattern) => {
        window.__buzzes.push(pattern);
        return true;
      },
    });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class extends EventTarget {
        constructor(text) {
          super();
          this.text = text;
        }
      },
    });
    const speech = Object.assign(new EventTarget(), {
      getVoices: () => window.__voices,
      speak: (u) => {
        window.__spoken.push(u.text);
      },
      cancel: () => {},
    });
    Object.defineProperty(window, 'speechSynthesis', { value: speech });
  });

  const checks = [];
  const shots = [];
  try {
    await page.goto(`${BASE_URL}/settings`);
    await page.getByRole('radio', { name: 'Filipino' }).check();
    assert.equal(await page.locator('html').getAttribute('lang'), 'fil');
    checks.push(await checkScreen(page, `filipino-${size}-settings`, { checkEnglishBanned: false }));

    // Manila plan & /go fallback
    await page.goto(`${BASE_URL}/plan?profile=standard`);
    const from = page.getByRole('group', { name: 'Mula sa', exact: true });
    await from.getByRole('combobox').fill('Manila City Hall');
    await from.getByRole('option').first().click();
    const to = page.getByRole('group', { name: 'Papunta sa', exact: true });
    await to.getByRole('combobox').fill('Quiapo Church');
    await to.getByRole('option').first().click();
    await page.getByRole('link', { name: 'Tingnan ang lakad' }).waitFor({ state: 'visible', timeout: 25_000 });
    await page.getByRole('link', { name: 'Tingnan ang lakad' }).click();
    await page.waitForURL(/\/go$/);
    await page.getByLabel('Panginginig').check();
    await page.getByRole('button', { name: 'Subukan ang boses' }).click();
    const fallbackText = await page.getByText('Walang boses na Filipino dito. Teksto, tunog, at panginginig ang gamit.').innerText();
    assert.equal(mp3Requests.length, 0);
    checks.push(await checkScreen(page, `filipino-${size}-manila-go`, { checkEnglishBanned: false }));
    if (size === 'phone') {
      shots.push(await snap(page, '09-filipino-phone-manila-go.png'));
    }

    // Cebu plan in Filipino
    await page.goto(`${BASE_URL}/plan?profile=standard`);
    const fromC = page.getByRole('group', { name: 'Mula sa', exact: true });
    await fromC.getByRole('combobox').fill('Cebu City Hall');
    await fromC.getByRole('option').first().click();
    const toC = page.getByRole('group', { name: 'Papunta sa', exact: true });
    await toC.getByRole('combobox').fill('Cebu Metropolitan Cathedral');
    await toC.getByRole('option', { name: /Simbahan/ }).first().click();
    await page.locator('.trip-option[aria-pressed="true"]').waitFor({ state: 'visible', timeout: 25_000 });
    await page.locator('.trip-map[data-ready]').waitFor({ state: 'visible', timeout: 25_000 });
    const cebuFilCard = await page.locator('.trip-option[aria-pressed="true"]').innerText();
    checks.push(await checkScreen(page, `filipino-${size}-cebu-plan`, { checkEnglishBanned: false }));
    if (size === 'desktop') {
      shots.push(await snap(page, '10-filipino-desktop-cebu-plan.png'));
    }

    // Clear device resets back to English
    await page.goto(`${BASE_URL}/settings`);
    await page.getByRole('button', { name: 'Burahin ang device na ito' }).click();
    const dialog = page.getByRole('dialog', { name: 'Burahin ang device na ito?' });
    await dialog.getByRole('button', { name: 'Burahin ang device na ito' }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 15_000 });
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    assert.equal(await page.getByRole('radio', { name: 'English' }).isChecked(), true);
    const resetStatus = await page.locator('.device-settings').getByRole('status').innerText();

    return {
      persona: 'filipino',
      size,
      fallbackText,
      mp3RequestsCount: mp3Requests.length,
      cebuFilCard: cebuFilCard.replace(/\s+/g, ' '),
      resetStatus,
      checks,
      shots,
    };
  } finally {
    await context.close();
  }
}

async function runOffline(browser, size) {
  const context = await browser.newContext({
    ...viewportOptions(size),
    geolocation: CEBU_COORDS,
    permissions: ['geolocation'],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  await page.addInitScript(() => {
    localStorage.setItem('landas.map.seen.v1', '1');
    window.__trail = null;
    window.__routes = 0;
    window.__sawNewWay = false;
    new MutationObserver(() => {
      if (document.body?.innerText.includes('New route found.')) window.__sawNewWay = true;
    }).observe(document, { subtree: true, childList: true, characterData: true });
    const watch = navigator.geolocation.watchPosition.bind(navigator.geolocation);
    navigator.geolocation.watchPosition = (ok, bad, options) => {
      let held;
      return watch(
        (p) => {
          clearTimeout(held);
          ok(p);
        },
        (e) => {
          clearTimeout(held);
          held = window.setTimeout(() => bad?.(e), 400);
        },
        options,
      );
    };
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
  });

  const checks = [];
  const shots = [];
  try {
    await page.goto(`${BASE_URL}/offline`);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), null, { timeout: 30_000 });

    // Download Pateros (Metro Manila) and Cebu City
    for (const [city, readyMsg] of [
      ['Pateros', 'Pateros is ready to use without signal.'],
      ['Cebu City', 'Cebu City is ready to use without signal.'],
    ]) {
      await page.goto(`${BASE_URL}/offline/new`);
      await page.getByLabel('Find your city').fill(city);
      await page.getByRole('button', { name: new RegExp(city) }).first().click();
      await page.getByRole('heading', { name: new RegExp(`${city}: about`) }).waitFor({ timeout: 25_000 });
      await page.getByRole('button', { name: 'Download' }).click();
      await page.getByText(readyMsg).waitFor({ timeout: 90_000 });
    }

    // Warm map assets, then cut network offline
    await page.goto(`${BASE_URL}/#16/10.2950/123.9020`);
    await page.locator('[data-testid=map][data-idle=true]').waitFor({ state: 'visible', timeout: 30_000 });
    await context.setOffline(true);
    assert.equal(await page.evaluate(() => navigator.onLine), false);

    // Reload /offline offline and inspect saved areas
    await page.goto(`${BASE_URL}/offline`);
    await page.reload();
    await page.getByText('No signal. Your downloaded areas still work.').waitFor({ state: 'visible' });
    checks.push(await checkScreen(page, `offline-${size}-list`));

    // Plan and walk Cebu City offline + trigger off-route new route
    await page.goto(`${BASE_URL}/plan?profile=standard`);
    const to = page.getByRole('group', { name: 'To', exact: true });
    await to.getByRole('combobox').fill('Cebu Metropolitan Cathedral');
    await to.getByRole('option', { name: /Church/ }).first().click();
    await page.getByText('Use my location').click();
    await page.getByRole('link', { name: 'View walk' }).click({ timeout: 25_000 });
    await page.getByText('Start directions').click();
    await page.waitForFunction(() => Array.isArray(window.__trail) && window.__trail.length > 5);
    const planned = await page.evaluate(() => window.__trail);
    const along = cumulative(planned);
    const half = Math.max(1, along.findIndex((x) => x >= along.at(-1) * 0.5));
    await context.setGeolocation({ longitude: planned[0][0], latitude: planned[0][1], accuracy: 5 });
    await page.getByText(/to go$/).waitFor({ state: 'visible', timeout: 15_000 });
    for (let i = 1; i <= half; i++) {
      const [a, b] = [planned[i - 1], planned[i]];
      const n = Math.max(1, Math.ceil(Math.hypot((b[0] - a[0]) * M_PER_DEG * 0.99, (b[1] - a[1]) * M_PER_DEG) / 6));
      for (let s = 1; s <= n; s++) {
        await context.setGeolocation({
          longitude: a[0] + ((b[0] - a[0]) * s) / n,
          latitude: a[1] + ((b[1] - a[1]) * s) / n,
          accuracy: 5,
        });
        await page.waitForTimeout(110);
      }
    }
    const routesBefore = await page.evaluate(() => window.__routes);
    for (let j = 0; j < 20; j++) {
      await context.setGeolocation({ longitude: 123.90444 + (j % 4) * 0.000002, latitude: 10.29513, accuracy: 5 });
      await page.waitForTimeout(1000);
      if (await page.evaluate((n) => window.__routes > n && window.__sawNewWay, routesBefore)) break;
    }
    const sawNewWay = await page.evaluate(() => window.__sawNewWay);
    assert.equal(sawNewWay, true);
    checks.push(await checkScreen(page, `offline-${size}-cebu-reroute`));
    if (size === 'phone') {
      shots.push(await snap(page, '11-offline-phone-cebu-reroute.png'));
    }

    // Enable low-data mode offline and inspect downloaded areas + / preview
    await page.goto(`${BASE_URL}/offline`);
    const lowDataSwitch = page.getByRole('switch', { name: 'Low-data mode' });
    await lowDataSwitch.click();
    assert.equal(await page.locator('html').getAttribute('data-low-data'), '');
    await page.reload();
    await page.getByText('No signal. Your downloaded areas still work.').waitFor({ state: 'visible' });
    await page.getByRole('listitem').filter({ hasText: 'Pateros' }).waitFor({ state: 'visible' });
    await page.getByRole('listitem').filter({ hasText: 'Cebu City' }).waitFor({ state: 'visible' });
    checks.push(await checkScreen(page, `offline-${size}-areas-lowdata`));
    if (size === 'desktop') {
      shots.push(await snap(page, '12-offline-desktop-manila-lowdata.png'));
    }
    await page.goto(`${BASE_URL}/`);
    await page.reload();
    await page.getByTestId('map-preview').waitFor({ state: 'visible' });
    const lowDataNote = await page.getByText('Low-data mode: text first, fewer pictures.').innerText();
    checks.push(await checkScreen(page, `offline-${size}-home-lowdata`));

    return {
      persona: 'offline',
      size,
      sawNewWay,
      lowDataNote,
      checks,
      shots,
    };
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const size of ['phone', 'desktop']) {
    console.log(`=== Persona 1: Wheelchair (${size}) ===`);
    results.push(await runWheelchair(browser, size));
    console.log(`=== Persona 2: Blind (${size}) ===`);
    results.push(await runBlind(browser, size));
    console.log(`=== Persona 3: Senior (${size}) ===`);
    results.push(await runSenior(browser, size));
    console.log(`=== Persona 4: Night (${size}) ===`);
    results.push(await runNight(browser, size));
    console.log(`=== Persona 5: Filipino (${size}) ===`);
    results.push(await runFilipino(browser, size));
    console.log(`=== Persona 6: Offline (${size}) ===`);
    results.push(await runOffline(browser, size));
  }
} finally {
  await browser.close();
}

const outPath = path.join(here, 'walkthrough-results.json');
writeFileSync(outPath, JSON.stringify({ measuredAt: new Date().toISOString(), baseUrl: BASE_URL, results }, null, 2));
console.log(`Saved ${outPath}`);
