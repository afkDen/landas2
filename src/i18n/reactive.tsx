/**
 * Makes route screens follow the language, including a change made in another tab.
 * React Router's <Outlet /> hands back the same page element on every render, so a locale change that re-renders the
 * layout never reaches the page below it. Wrapping each route's Component in a `useLocale()` subscriber renders the
 * page again in place: its state, scroll position and map camera stay, and every `m.*()` call reads the new locale.
 */
import type { ComponentType } from 'react';
import { messagesReady, useLocale } from './locale';

const wrapped = new WeakMap<ComponentType, ComponentType>();

/** A component that renders `Page` again whenever the app locale changes. */
export function withLocale(Page: ComponentType): ComponentType {
  const known = wrapped.get(Page);
  if (known) return known;
  function Localized() {
    useLocale();
    return <Page />;
  }
  Localized.displayName = `withLocale(${Page.displayName ?? Page.name ?? 'Page'})`;
  wrapped.set(Page, Localized);
  return Localized;
}

type RouteModule = { Component?: ComponentType | null } & Record<string, unknown>;

/** Loads a screen together with every word of the language in use. */
export async function withMessages<T>(load: () => Promise<T>): Promise<T> {
  const [mod] = await Promise.all([load(), messagesReady()]);
  return mod;
}

/**
 * Wraps a lazy route loader so the screen it loads follows the app locale. `first` marks the map home, whose words are
 * in the start download (split-messages.ts); every other screen waits for the rest of the language.
 */
export function localized<T extends RouteModule>(load: () => Promise<T>, first = false): () => Promise<T> {
  return async () => {
    const mod = await (first ? load() : withMessages(load));
    return mod.Component ? { ...mod, Component: withLocale(mod.Component) } : mod;
  };
}
