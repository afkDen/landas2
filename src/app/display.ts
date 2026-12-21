/**
 * Display settings: theme (Automatic / Light / Dark / Low glare) and the high-contrast map (DESIGN.md §2, §10).
 * Stored on this phone; the settings screen writes them with `setDisplay`. A `?theme=` or `?contrast=high`
 * address parameter overrides them for one visit (used for evidence and support links).
 * "Automatic" follows the system light/dark setting; the sunset switch to Low glare belongs to night mode.
 */
import { useSyncExternalStore } from 'react';

import { DEFAULT, KEY, OWN_ALERTS, fromAddress, resolveTheme as resolve, stored, type Display, type ResolvedTheme } from './theme';

export type { Display, ResolvedTheme, SkyChoice, ThemeChoice } from './theme';

const listeners = new Set<() => void>();

let current: Display = typeof window === 'undefined' ? DEFAULT : fromAddress(stored());
let systemDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;

/** Night mode is on (src/modes): "Automatic" then shows Low glare, the night display (DESIGN.md §2). */
let autoNight = false;

/** Dusk or dawn at the map's place (src/map/sky.ts): the light map turns warmer. */
let dusk = false;

export function resolveTheme(d: Display, dark = systemDark, night = autoNight): ResolvedTheme {
  return resolve(d, dark, night);
}

/** Called by the map when the sun at its place crosses into or out of dusk. */
export function setDusk(on: boolean): void {
  if (on === dusk) return;
  dusk = on;
  current = { ...current };
  if (typeof document !== 'undefined') applyDisplay(current);
  listeners.forEach((l) => l());
}

/** Called by the modes when night mode turns on or off; only the "Automatic" theme follows it. */
export function setAutoNight(on: boolean): void {
  if (on === autoNight) return;
  autoNight = on;
  current = { ...current };
  if (typeof document !== 'undefined') applyDisplay(current);
  listeners.forEach((l) => l());
}

/** Puts the theme on <html> (tokens.css reads data-theme) and the browser chrome colour. */
export function applyDisplay(d: Display = current): void {
  const root = document.documentElement;
  const resolved = resolveTheme(d);
  // "auto" stays on <html> while it shows light or dark, so tokens.css can follow the system setting live.
  root.dataset.theme = d.theme === 'auto' && resolved !== 'night' ? 'auto' : resolved;
  if (dusk && resolved === 'light' && (d.sky ?? 'sun') === 'sun') root.dataset.sky = 'dusk';
  else delete root.dataset.sky;
  if (d.movingPictures === false) root.dataset.motion = 'off';
  else delete root.dataset.motion;
  if (d.doubleText) root.dataset.text = 'double';
  else if (d.largerText) root.dataset.text = 'large';
  else delete root.dataset.text;
  if (d.highContrast) root.dataset.contrast = 'high';
  else delete root.dataset.contrast;
  const ground = getComputedStyle(root).getPropertyValue('--ground').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', ground || '#ECEFE6');
}

export function getDisplay(): Display {
  return current;
}

export function setDisplay(next: Partial<Display>): void {
  current = { ...current, ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...stored(), ...next, [OWN_ALERTS]: true }));
  } catch {
    /* storage full or blocked: the choice still applies for this visit */
  }
  applyDisplay(current);
  listeners.forEach((l) => l());
}

export function resetDisplay(): void {
  current = { ...DEFAULT };
  if (typeof document !== 'undefined') applyDisplay(current);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

if (typeof window !== 'undefined') {
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    systemDark = e.matches;
    current = { ...current };
    applyDisplay(current);
    listeners.forEach((l) => l());
  });
}

/** The display settings, re-rendering when they or the system theme change. */
export function useDisplay(): Display & { resolved: ResolvedTheme; dusk: boolean } {
  const d = useSyncExternalStore(subscribe, getDisplay, getDisplay);
  const resolved = resolveTheme(d);
  return { ...d, resolved, dusk: dusk && resolved === 'light' && (d.sky ?? 'sun') === 'sun' };
}
