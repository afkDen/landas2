/**
 * Makes route screens follow the language, including a change made in another tab.
 * React Router's <Outlet /> hands back the same page element on every render, so a locale change that re-renders the
 * layout never reaches the page below it. Wrapping each route's Component in a `useLocale()` subscriber renders the
 * page again in place: its state, scroll position and map camera stay, and every `m.*()` call reads the new locale.
 */
import type { ComponentType } from 'react';
import { useLocale } from './locale';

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

/** Wraps a lazy route loader so the screen it loads follows the app locale. */
export function localized<T extends RouteModule>(load: () => Promise<T>): () => Promise<T> {
  return async () => {
    const mod = await load();
    return mod.Component ? { ...mod, Component: withLocale(mod.Component) } : mod;
  };
}
