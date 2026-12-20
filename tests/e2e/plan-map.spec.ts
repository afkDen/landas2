import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { bannedHits, bannedRules } from '../../src/i18n/plain-language';

const EVIDENCE_DIR = 'docs/evidence/m4-plan';
mkdirSync(EVIDENCE_DIR, { recursive: true });
const banned = bannedRules(JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')));

async function walkerText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const out: string[] = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('[data-disclosure], .maplibregl-ctrl-attrib, .trip-credit, script, style')) continue;
      if (!el.checkVisibility?.() || el.closest('.sr')) continue;
      const t = n.textContent?.trim();
      if (t) out.push(t);
    }
    return out.join('\n');
  });
}

async function checkScreen(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const text = await walkerText(page);
  expect(bannedHits(text.replace(/\b\d+\.\d+ km\b/g, ''), ['walker'], banned), text).toEqual([]);
  expect(await page.locator(':is(.btn-primary, .r2-btn-primary):visible').count()).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
}

test.describe('@plan-map interactive route map, responsive sheet and habi scrub', () => {
  test.use({
    geolocation: { longitude: 120.98196, latitude: 14.58937 },
    permissions: ['geolocation'],
  });

  test('@plan-map desktop two-pane layout, route switching, habi scrub and street check', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'Desktop two-pane suite');
    test.setTimeout(90_000);

    await page.goto('/plan?profile=cane_senior');
    await expect(page.getByText('Choose two places to see routes on the map.')).toBeVisible();
    await expect(page.locator('.trip-map')).toHaveAttribute('data-ready', '', { timeout: 20_000 });

    const sheetBox = await page.locator('.plan-sheet').boundingBox();
    const mapPaneBox = await page.locator('.plan-map-pane').boundingBox();
    expect(sheetBox).not.toBeNull();
    expect(mapPaneBox).not.toBeNull();
    expect(mapPaneBox!.x).toBeGreaterThanOrEqual(sheetBox!.x + sheetBox!.width - 2);
    expect(mapPaneBox!.height).toBeGreaterThan(600);
    await checkScreen(page);

    const to = page.getByRole('group', { name: 'To', exact: true });
    await to.getByRole('combobox').fill('Quiapo Church');
    await to.getByRole('option').first().click();
    await page.getByText('Use my location').click();

    const cards = page.locator('.trip-option[aria-pressed]');
    await expect(cards.first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.trip-map')).toHaveAttribute('data-ready', '', { timeout: 20_000 });
    await expect(page.locator('.trip-map canvas')).toBeInViewport();

    await checkScreen(page);
    await page.screenshot({ path: `${EVIDENCE_DIR}/plan-desktop.png` });

    const count = await cards.count();
    if (count >= 2) {
      await cards.nth(1).click();
      await expect(cards.nth(1)).toHaveAttribute('aria-pressed', 'true');
      await cards.first().click();
      await expect(cards.first()).toHaveAttribute('aria-pressed', 'true');
    }

    const slider = page.getByRole('slider', { name: 'Route slope and surface' });
    await expect(slider).toBeVisible();
    const initialText = await slider.getAttribute('aria-valuetext');
    const readout = page.locator('.habi-readout');
    await expect(readout).toHaveText(initialText!);

    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuenow', '2');
    const afterKeysText = await slider.getAttribute('aria-valuetext');
    expect(afterKeysText).not.toBe(initialText);
    await expect(readout).toHaveText(afterKeysText!);
    const focusAfterKeys = await page.locator('.trip-map').getAttribute('data-focus');
    expect(focusAfterKeys).toMatch(/^-?\d+\.\d+,-?\d+\.\d+$/);

    const sliderBox = await slider.boundingBox();
    expect(sliderBox).not.toBeNull();
    await page.mouse.move(sliderBox!.x + sliderBox!.width * 0.25, sliderBox!.y + sliderBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(sliderBox!.x + sliderBox!.width * 0.82, sliderBox!.y + sliderBox!.height / 2, { steps: 6 });
    await page.mouse.up();

    const afterDragText = await slider.getAttribute('aria-valuetext');
    expect(afterDragText).not.toBe(afterKeysText);
    await expect(readout).toHaveText(afterDragText!);
    const focusAfterDrag = await page.locator('.trip-map').getAttribute('data-focus');
    expect(focusAfterDrag).toMatch(/^-?\d+\.\d+,-?\d+\.\d+$/);
    expect(focusAfterDrag).not.toBe(focusAfterKeys);

    await page.screenshot({ path: `${EVIDENCE_DIR}/plan-habi-scrub-desktop.png` });

    await page.getByRole('button', { name: 'Check this part' }).click();
    const status = page.locator('.plan-sheet [role="status"]');
    await expect(status).toBeVisible({ timeout: 15_000 });
    await expect(status).toContainText(/This part is on your walk\.|Why not this way\?/);
    await checkScreen(page);
  });

  test('@plan-map phone sheet states, map visibility, route switch, habi scrub and street check', async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'phone', 'Phone bottom-sheet suite');
    test.setTimeout(90_000);

    await page.goto('/plan?profile=standard');
    const sheet = page.locator('.plan-sheet');
    await expect(sheet).toHaveAttribute('data-height', 'full');

    const to = page.getByRole('group', { name: 'To', exact: true });
    await to.getByRole('combobox').fill('Quiapo Church');
    const firstOpt = to.getByRole('option').first();
    await expect(firstOpt).toBeVisible({ timeout: 20_000 });
    await expect(firstOpt).toBeInViewport();
    await firstOpt.click();
    await page.getByText('Use my location').click();

    const cards = page.locator('.trip-option[aria-pressed]');
    await expect(cards.first()).toBeVisible({ timeout: 20_000 });
    await expect(sheet).toHaveAttribute('data-height', 'half');
    await expect(page.locator('.trip-map')).toHaveAttribute('data-ready', '', { timeout: 20_000 });
    await expect(page.locator('.trip-map canvas')).toBeInViewport();

    const mapHalfBox = await page.locator('.plan-map-pane').boundingBox();
    const sheetHalfBox = await sheet.boundingBox();
    expect(mapHalfBox).not.toBeNull();
    expect(sheetHalfBox).not.toBeNull();
    expect(mapHalfBox!.y + mapHalfBox!.height).toBeLessThanOrEqual(sheetHalfBox!.y + 4);

    const slider = page.getByRole('slider', { name: 'Route slope and surface' });
    await expect(slider).toBeVisible();
    await checkScreen(page);
    await page.screenshot({ path: `${EVIDENCE_DIR}/plan-phone-half.png` });

    const shrink = page.getByRole('button', { name: 'Show map' });
    const expand = page.getByRole('button', { name: 'Show more' });
    expect((await shrink.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await expand.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await shrink.click();
    await expect(sheet).toHaveAttribute('data-height', 'peek');
    const mapPeekBox = await page.locator('.plan-map-pane').boundingBox();
    expect(mapPeekBox!.height).toBeGreaterThan(mapHalfBox!.height + 80);
    await page.screenshot({ path: `${EVIDENCE_DIR}/plan-phone-peek.png` });

    await expand.click();
    await expect(sheet).toHaveAttribute('data-height', 'half');
    await expand.click();
    await expect(sheet).toHaveAttribute('data-height', 'full');
    await shrink.click();
    await expect(sheet).toHaveAttribute('data-height', 'half');

    const count = await cards.count();
    if (count >= 2) {
      await cards.nth(1).click();
      await expect(cards.nth(1)).toHaveAttribute('aria-pressed', 'true');
    }

    const initialText = await slider.getAttribute('aria-valuetext');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuenow', '2');
    const afterKeysText = await slider.getAttribute('aria-valuetext');
    expect(afterKeysText).not.toBe(initialText);
    await expect(page.locator('.habi-readout')).toHaveText(afterKeysText!);
    const focusAfterKeys = await page.locator('.trip-map').getAttribute('data-focus');
    expect(focusAfterKeys).toMatch(/^-?\d+\.\d+,-?\d+\.\d+$/);

    const sliderBox = await slider.boundingBox();
    expect(sliderBox).not.toBeNull();
    await page.mouse.click(sliderBox!.x + sliderBox!.width * 0.78, sliderBox!.y + sliderBox!.height / 2);
    const focusAfterTap = await page.locator('.trip-map').getAttribute('data-focus');
    expect(focusAfterTap).toMatch(/^-?\d+\.\d+,-?\d+\.\d+$/);
    expect(focusAfterTap).not.toBe(focusAfterKeys);

    await page.screenshot({ path: `${EVIDENCE_DIR}/plan-habi-scrub-phone.png` });

    await page.getByRole('button', { name: 'Check this part' }).click();
    const status = page.locator('.plan-sheet [role="status"]');
    await expect(status).toBeVisible({ timeout: 15_000 });
    await expect(status).toContainText(/This part is on your walk\.|Why not this way\?/);
    await checkScreen(page);
  });
});
