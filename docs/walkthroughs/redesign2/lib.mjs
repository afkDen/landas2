// Shared steps for the redesign walkthrough: open a person's browser, take a picture, check the screen, walk a route.
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { bannedHits, bannedRules } from '../../../src/i18n/plain-language.ts';

export const BASE = process.env.WALK_BASE_URL ?? 'https://landas2.vercel.app';
export const OUT = process.env.WALK_OUT ?? 'docs/evidence/redesign2';
const RULES = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));

export const CITIES = {
  manila: { at: { latitude: 14.58937, longitude: 120.98196 }, map: '#16/14.5894/120.9820', to: 'Quiapo Church' },
  cebu: { at: { latitude: 10.2949, longitude: 123.8998 }, map: '#16/10.2949/123.8998', to: 'Cebu Metropolitan Cathedral' },
};

export const launch = () => chromium.launch({ headless: true });

/** One person's browser. `needs` and `display` are what they picked on their first visit. */
export async function person(browser, { who, size, city, needs = 'standard', display, locale, context = {} }) {
  const phone = size === 'phone';
  const ctx = await browser.newContext({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 1.5 : 1,
    geolocation: CITIES[city].at, permissions: ['geolocation'], timezoneId: 'Asia/Manila', ...context,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  await page.addInitScript(({ needs, display, locale }) => {
    if (needs !== 'standard') localStorage.setItem('landas.profile.active.v1', JSON.stringify({ id: needs, saved: [] }));
    localStorage.setItem('landas.needs.welcome.v1', 'seen');
    if (display) localStorage.setItem('landas.display.v1', JSON.stringify(display));
    if (locale) localStorage.setItem('PARAGLIDE_LOCALE', locale);
    // The real router's line is kept, so the simulated position walks the route the app itself chose.
    window.Worker = class extends Worker {
      constructor(url, options) {
        super(url, options);
        this.addEventListener('message', (e) => {
          const line = e.data?.value?.routes?.[0]?.geometry;
          if (line) window.trail = line;
        });
      }
    };
    let now = Date.now();
    const real = Date.now;
    Date.now = () => Math.max(now, real());
    // Guidance and live sharing each listen, so every listener hears every position.
    const listeners = [];
    navigator.geolocation.watchPosition = (ok) => {
      window.fix = (points, interval = 1000) => {
        for (const [longitude, latitude] of points) {
          now = Date.now() + interval;
          for (const tell of listeners) tell({ timestamp: now, coords: { longitude, latitude, accuracy: 4, speed: 1 } });
        }
      };
      return listeners.push(ok);
    };
    navigator.geolocation.clearWatch = (id) => {
      listeners[id - 1] = () => {};
    };
  }, { needs, display, locale });
  const log = [];
  page.on('pageerror', (e) => log.push(`error: ${e.message}`));
  page.on('console', (msg) => msg.type() === 'error' && log.push(`console: ${msg.text().slice(0, 200)}`));
  const dir = path.join(OUT, who);
  mkdirSync(dir, { recursive: true });
  const checks = [];
  const settle = async () => {
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.locator('[data-idle="true"], [data-ready]').first().waitFor({ timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(700);
  };
  const shot = async (name, { full = false } = {}) => {
    await settle();
    const file = `${city}-${size}-${name}.jpg`;
    await page.screenshot({ path: path.join(dir, file), type: 'jpeg', quality: 68, fullPage: full });
    checks.push({ file, ...(await inspect(page, locale)) });
  };
  return { page, ctx, shot, checks, log, city: CITIES[city], phone, name: `${who}/${city}/${size}` };
}

/** What a picture can hide: sideways scrolling, cut-off words, small targets, more than one main action, jargon, axe. */
export async function inspect(page, locale) {
  const found = await page.evaluate(() => {
    const seen = (el) => el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) && !el.closest('.sr, [aria-hidden="true"], .maplibregl-canvas-container');
    const say = (el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50);
    const all = [...document.querySelectorAll('body *')].filter(seen);
    const cut = all.filter((el) => {
      const s = getComputedStyle(el);
      return el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
        && (s.overflowX !== 'visible' || s.textOverflow === 'ellipsis') && el.scrollWidth > el.clientWidth + 1 && !['auto', 'scroll'].includes(s.overflowX);
    }).map(say);
    const small = all.filter((el) => el.matches('button, a[href], input, select, [role=button], summary') && !el.closest('p, li p'))
      .map((el) => [el, el.getBoundingClientRect()]).filter(([, r]) => r.width > 0 && (r.width < 24 || r.height < 24)).map(([el, r]) => `${say(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    const words = [];
    const tree = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = tree.nextNode(); n; n = tree.nextNode()) {
      const el = n.parentElement;
      if (el && seen(el) && !el.closest('[data-disclosure], [data-scope=credits], .maplibregl-ctrl-attrib, script, style')) words.push(n.textContent.trim());
    }
    return {
      path: location.pathname, h1: [...document.querySelectorAll('h1')].map((h) => h.textContent), sideways: document.documentElement.scrollWidth > innerWidth,
      cut, small, primary: all.filter((el) => el.matches('.r2-btn-primary, .btn-primary')).map(say), words: words.filter(Boolean).join('\n'),
    };
  });
  const banned = locale === 'fil' ? [] : bannedHits(found.words.replace(/\b\d+\.\d+\s*km\b/g, ''), ['walker'], RULES);
  delete found.words;
  const axe = (await new AxeBuilder({ page }).exclude('.maplibregl-canvas').analyze()).violations
    .map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(', ')}`);
  return { ...found, banned, axe };
}

/** Every metre along the route the app chose, from one share of the way to another. */
export const walkAlong = (page, from, to) =>
  page.evaluate(({ from, to }) => {
    const pts = [];
    for (const [i, [x, y]] of window.trail.entries()) {
      const [a, b] = window.trail[i - 1] ?? [x, y];
      const n = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) * 110000));
      for (let j = 1; j <= n; j++) pts.push([a + ((x - a) * j) / n, b + ((y - b) * j) / n]);
    }
    window.fix(pts.slice(Math.floor(pts.length * from), Math.ceil(pts.length * to)));
  }, { from, to });

export function report(p) {
  for (const c of p.checks) {
    const bad = Object.entries({ sideways: c.sideways || '', cut: c.cut, small: c.small, primary: c.primary.length > 1 ? c.primary : [], banned: c.banned, axe: c.axe, h1: c.h1.length === 1 ? [] : [`${c.h1.length} titles`] })
      .filter(([, v]) => v === true || v.length).map(([k, v]) => `${k}=${JSON.stringify(v)}`);
    console.log(`${p.name} ${c.file} ${bad.join(' ') || 'ok'}`);
  }
  if (p.log.length) console.log(`${p.name} LOG`, [...new Set(p.log)].join(' | '));
}
