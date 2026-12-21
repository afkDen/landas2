/**
 * Reactive app locale store backed by Paraglide's localStorage/globalVariable/baseLocale runtime.
 * Keeps `<html lang>` synchronized for WCAG 3.1.1 and propagates cross-tab storage updates.
 */
import { useSyncExternalStore } from 'react';
import { loadMessages, showMessages } from './messages.full';
import { baseLocale, getLocale, isLocale, localStorageKey, setLocale } from './paraglide/runtime.js';

export type AppLocale = 'en' | 'fil';

const listeners = new Set<() => void>();
let currentLocale: AppLocale = baseLocale;
let storageAttached = false;

function normalizeLocale(value: unknown): AppLocale {
  return isLocale(value) && (value === 'en' || value === 'fil') ? value : baseLocale;
}

function readStoredLocale(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(localStorageKey);
  } catch {
    return null;
  }
}

function clearStoredLocale(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(localStorageKey);
  } catch {
    /* ignore blocked or read-only storage */
  }
}

function applyDocumentLang(locale: AppLocale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
}

/** Goes on once every word of the language is here: at once when it is, which is the usual case (prepareLocales). */
let asked = 0;
function whenSpoken(locale: AppLocale, go: () => void): void {
  const turn = ++asked;
  const wait = loadMessages(locale);
  if (!wait) return go();
  // No signal and never downloaded: the screen stays in the language it can speak.
  void wait.then(() => turn === asked && go(), () => undefined);
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

function show(locale: AppLocale): void {
  currentLocale = locale;
  showMessages(locale);
  applyDocumentLang(locale);
  notify();
}

function handleStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== localStorageKey) return;
  if (event.newValue === null) {
    whenSpoken(baseLocale, () => {
      if (currentLocale !== baseLocale || normalizeLocale(getLocale()) !== baseLocale) {
        setLocale(baseLocale, { reload: false });
        clearStoredLocale();
      }
      show(baseLocale);
    });
    return;
  }
  const next = normalizeLocale(event.newValue);
  whenSpoken(next, () => {
    if (readStoredLocale() !== next) setLocale(next, { reload: false });
    show(next);
  });
}

function ensureStorageListener(): void {
  if (storageAttached || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  window.addEventListener('storage', handleStorage);
  storageAttached = true;
}

/** Reads the active locale without persisting an unchosen default key to localStorage. */
export function getAppLocale(): AppLocale {
  const hadStored = readStoredLocale() !== null;
  const resolved = normalizeLocale(getLocale());
  // Paraglide's first getLocale() persists baseLocale as a side effect; keep storage empty until chosen.
  if (!hadStored) clearStoredLocale();
  currentLocale = resolved;
  return resolved;
}

/** Switches the active locale, persists it via Paraglide, updates <html lang>, and notifies subscribers. */
export function setAppLocale(next: AppLocale): void {
  const resolved = normalizeLocale(next);
  whenSpoken(resolved, () => {
    setLocale(resolved, { reload: false });
    show(resolved);
  });
}

/** Resets locale back to English, clears PARAGLIDE_LOCALE, updates <html lang="en">, and notifies subscribers. */
export function resetAppLocale(): void {
  whenSpoken(baseLocale, () => {
    setLocale(baseLocale, { reload: false });
    clearStoredLocale();
    show(baseLocale);
  });
}

/** Applies the stored or default locale to <html lang> before first paint and attaches cross-tab listeners. */
export function applyLocale(): AppLocale {
  ensureStorageListener();
  const locale = getAppLocale();
  showMessages(locale);
  applyDocumentLang(locale);
  return locale;
}

/** The words the screen about to open needs, in the language of this visit; null when they are here already. */
export function messagesReady(part: 'first' | 'all' = 'all'): Promise<void> | null {
  return loadMessages(currentLocale, part);
}

/** Brings both languages in, so a switch between them is instant. For the screen that holds the switch. */
export function prepareLocales(): void {
  for (const locale of ['en', 'fil'] as const) void loadMessages(locale)?.catch(() => undefined);
}

function subscribe(listener: () => void): () => void {
  ensureStorageListener();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Subscribes a React component to reactive app locale changes. */
export function useLocale(): AppLocale {
  return useSyncExternalStore(subscribe, getAppLocale, getAppLocale);
}
