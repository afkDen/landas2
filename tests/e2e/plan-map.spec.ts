import { expect, test, type Page } from '@playwright/test';
import { openPlan, startButton } from './walking';

const mapReady = (page: Page) => expect(page.locator('[data-testid=map][data-idle=true]')).toBeVisible({ timeout: 30_000 });

test.describe('@plan-map the walk on the map, the sheet and the slope strip', () => {
  test.use({ geolocation: { longitude: 120.98196, latitude: 14.58937 }, permissions: ['geolocation'] });

  test('@plan-map the map is never under the plan, at every sheet height', async ({ page }, info) => {
    await openPlan(page);
    await expect(startButton(page)).toBeVisible({ timeout: 20_000 });
    await mapReady(page);
    const map = page.locator('.map-shell-map');
    const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
    if (info.project.name === 'desktop') {
      const [panel, pane] = [await box('.r2-panel'), await box('.map-shell-map')];
      expect(pane.x).toBeGreaterThanOrEqual(panel.x + panel.width - 2);
      expect(pane.height).toBeGreaterThan(600);
      return;
    }
    const sheet = page.locator('.r2-sheet');
    await expect(sheet).toHaveAttribute('data-rest', 'half');
    // The sheet's rounded corners overlap the map's edge by a corner radius, nothing more.
    const over = async () => {
      const [s, m] = [await box('.r2-sheet'), await box('.map-shell-map')];
      return m.y + m.height - s.y;
    };
    await expect.poll(over).toBeLessThanOrEqual(30);
    const half = (await map.boundingBox())!.height;
    await page.getByRole('button', { name: 'Show more' }).focus();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveAttribute('data-rest', 'peek');
    await expect.poll(async () => (await map.boundingBox())!.height).toBeGreaterThan(half + 80);
    await expect.poll(over).toBeLessThanOrEqual(30);
    await expect(startButton(page)).toBeInViewport();
    await page.getByRole('button', { name: 'Show more' }).click();
    await expect(sheet).toHaveAttribute('data-rest', 'half');
  });

  test('@plan-map slope strip by keys and touch, then what is known about that part', async ({ page }) => {
    test.setTimeout(90_000);
    await openPlan(page, undefined, 'profile=cane_senior');
    await expect(startButton(page)).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Why this route?' }).click();
    const slider = page.getByRole('slider', { name: 'Route slope and surface' });
    const readout = page.locator('.habi-readout');
    const first = (await slider.getAttribute('aria-valuetext'))!;
    await expect(readout).toHaveText(first);
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuenow', '2');
    const keyed = (await slider.getAttribute('aria-valuetext'))!;
    expect(keyed).not.toBe(first);
    await expect(readout).toHaveText(keyed);
    await slider.scrollIntoViewIfNeeded();
    const track = (await slider.boundingBox())!;
    await page.mouse.click(track.x + track.width * 0.78, track.y + track.height / 2);
    await expect(readout).not.toHaveText(keyed);
    await page.getByRole('button', { name: 'Check this part' }).click();
    await expect(page.locator('.walk-street')).toContainText(/This part is on your walk\.|Why not this way\?/, { timeout: 15_000 });
  });

  test('@plan-map a tap on another way picks it', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'The ways are far enough apart to aim at on the large map');
    await openPlan(page);
    await expect(startButton(page)).toBeVisible({ timeout: 20_000 });
    await mapReady(page);
    const ways = page.getByRole('radio');
    test.skip((await ways.count()) < 2, 'Only one way here today');
    // Sweep a row of the map: some point of it crosses another way, whose line answers with a pointer cursor.
    const pane = (await page.locator('.map-shell-map').boundingBox())!;
    const canvas = page.locator('[data-testid=map] canvas');
    let hit = false;
    for (let x = pane.x + 20; x < pane.x + pane.width - 20 && !hit; x += 5) {
      await page.mouse.move(x, pane.y + pane.height * 0.55);
      hit = (await canvas.evaluate((el: HTMLElement) => el.style.cursor)) === 'pointer';
      if (hit) await page.mouse.click(x, pane.y + pane.height * 0.55);
    }
    expect(hit).toBe(true);
    await expect(ways.first()).toHaveAttribute('aria-checked', 'false');
  });
});
