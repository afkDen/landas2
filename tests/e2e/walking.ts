/** Steps every walking test shares: open the plan for a place, change an end, start. */
import { expect, type Page } from '@playwright/test';

export interface Spot {
  name: string;
  lon: number;
  lat: number;
}
export const QUIAPO: Spot = { name: 'Quiapo Church', lon: 120.98376, lat: 14.59887 };

const WORDS = {
  en: { directions: 'Directions', start: 'Start walking' },
  fil: { directions: 'Direksyon', start: 'Simulan ang lakad' },
};
type Lang = keyof typeof WORDS;

export const startButton = (page: Page, lang: Lang = 'en') => page.getByRole('button', { name: WORDS[lang].start, exact: true });

/** The place's page, then Directions, as a walker does. With location allowed, the walk starts where they stand. */
export async function openPlan(page: Page, to: Spot = QUIAPO, query = 'profile=standard') {
  const place = new URLSearchParams({ name: to.name, kind: 'place', at: `${to.lat},${to.lon}` });
  await page.goto(`/place/${encodeURIComponent('t:' + to.name)}?${place}&${query}`);
  await page.locator('.find-foot').first().click({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/plan/);
}

/** Search for a new start or destination on the plan screen. */
export async function changeStop(page: Page, side: 'from' | 'to', text: string, area = '') {
  await page.locator(`.walk-stop[data-side=${side}]`).click();
  await page.getByRole('combobox').fill(text);
  await page.getByRole('option').filter({ hasText: text }).filter({ hasText: area }).first().click({ timeout: 20_000 });
}

/** Straight from the plan into guidance: nothing stands between Start and the first direction. */
export async function startWalking(page: Page, lang: Lang = 'en') {
  await startButton(page, lang).click({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/go$/);
}
