/**
 * Display settings: theme (Automatic / Light / Dark / Low glare) and the high-contrast map (DESIGN.md §2, §10).
 * Stored on this phone; the settings screen writes them with `setDisplay`. A `?theme=` or `?contrast=high`
 * address parameter overrides them for one visit (used for evidence and support links).
 * "Automatic" follows the system light/dark setting; the sunset switch to Low glare belongs to night mode.
 */
import { useSyncExternalStore } from 'react';

export type ThemeChoice = 'auto' | 'light' | 'dark' | 'night';
export type ResolvedTheme = 'light' | 'dark' | 'night';
export interface Display {
  theme: ThemeChoice;
  highContrast: boolean;
  movingPictures?: boolean;
  largerText?: boolean;
  doubleText?: boolean;
  voice?: boolean;
  haptics?: boolean;
}

const KEY = 'landas.display.v1';
const THEMES: ThemeChoice[] = ['auto', 'light', 'dark', 'night'];
const DEFAULT: Display = { theme: 'auto', highContrast: false, largerText: false };
const listeners = new Set<() => void>();

function stored(): Display {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Display> | null;
    return {
      theme: THEMES.includes(v?.theme as ThemeChoice) ? (v!.theme as ThemeChoice) : DEFAULT.theme,
      highContrast: v?.highContrast === true,
      largerText: v?.largerText === true,
      doubleText: v?.doubleText === true,
      voice: v?.voice === true,
      haptics: v?.haptics === true,
      ...(typeof v?.movingPictures === 'boolean' && { movingPictures: v.movingPictures }),
    };
  } catch {
    return DEFAULT;
  }
}

function fromAddress(base: Display): Display {
  const q = new URLSearchParams(globalThis.location?.search ?? '');
  const theme = q.get('theme') as ThemeChoice | null;
  const contrast = q.get('contrast');
  return {
    ...base,
    theme: theme && THEMES.includes(theme) ? theme : base.theme,
    highContrast: contrast === 'high' ? true : contrast === 'normal' ? false : base.highContrast,
  };
}

let current: Display = typeof window === 'undefined' ? DEFAULT : fromAddress(stored());
let systemDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;

/** Night mode is on (src/modes): "Automatic" then shows Low glare, the night display (DESIGN.md §2). */
let autoNight = false;

export function resolveTheme(d: Display, dark = systemDark, night = autoNight): ResolvedTheme {
  if (d.theme === 'auto') return night ? 'night' : dark ? 'dark' : 'light';
  return d.theme;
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
  root.dataset.theme = d.theme === 'auto' && autoNight ? 'night' : d.theme;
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
    localStorage.setItem(KEY, JSON.stringify({ ...stored(), ...next }));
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
export function useDisplay(): Display & { resolved: ResolvedTheme } {
  const d = useSyncExternalStore(subscribe, getDisplay, getDisplay);
  return { ...d, resolved: resolveTheme(d) };
}
