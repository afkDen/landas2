// usage (from the app root, with npm run serve:local on :4173): node docs/evidence/T022/shoot-evidence.mjs http://localhost:4173 docs/evidence/T022
import { chromium } from '@playwright/test';
const [base, out] = process.argv.slice(2);
const themes = { light: 'theme=light', dark: 'theme=dark', night: 'theme=night', 'high-contrast': 'theme=light&contrast=high' };
const sizes = { '390x844': [390, 844], '1440x900': [1440, 900] };
const views = {
  philippines: { q: 'profile=standard', hash: '' },
  'manila-street': { q: 'profile=wheelchair', hash: '#16/14.5785/120.9845' },
  'no-street-detail': { q: 'profile=wheelchair', hash: '#15/14.5785/120.9845', block: true },
};
const browser = await chromium.launch();
async function shoot(name, w, h, url, { block = false, seen = true, after } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  if (seen) await ctx.addInitScript(() => localStorage.setItem('landas.legend.seen.v1', '1'));
  if (block) await ctx.route('**/data/pedestrian.pmtiles', (r) => r.abort());
  const page = await ctx.newPage();
  const logs = [];
  const foreign = new Set();
  page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && logs.push(`console: ${m.text().slice(0, 120)}`));
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol.startsWith('http') && !['localhost', '127.0.0.1'].includes(u.hostname)) foreign.add(u.origin);
  });
  await page.goto(url);
  await page.waitForSelector('[data-testid=map][data-idle=true]', { timeout: 60000 }).catch(() => logs.push('TIMEOUT idle'));
  if (after) await after(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(name, foreign.size ? `FOREIGN ${[...foreign]}` : 'own-origin', logs.slice(0, 3).join(' | '));
  await ctx.close();
}
for (const [t, tq] of Object.entries(themes))
  for (const [s, [w, h]] of Object.entries(sizes))
    for (const [v, { q, hash, block }] of Object.entries(views))
      await shoot(`${v}-${t}-${s}`, w, h, `${base}/?${tq}&${q}${hash}`, { block });
// extras: More info open, first-use legend, flood layer
await shoot('extra-more-info-light-390x844', 390, 844, `${base}/?theme=light&profile=wheelchair#16/14.5785/120.9845`, {
  after: (p) => p.getByRole('button', { name: /checked/ }).click(),
});
await shoot('extra-first-use-legend-light-390x844', 390, 844, `${base}/?theme=light&profile=standard#15/14.5785/120.9845`, { seen: false });
await shoot('extra-layers-flood-dark-1440x900', 1440, 900, `${base}/?theme=dark&profile=standard#15/14.65/121.1`, {
  after: async (p) => {
    await p.getByRole('button', { name: 'Map layers' }).click();
    await p.getByRole('checkbox', { name: 'Flood areas' }).check();
    await p.waitForSelector('[data-testid=map][data-idle=true]', { timeout: 60000 });
  },
});
await browser.close();
