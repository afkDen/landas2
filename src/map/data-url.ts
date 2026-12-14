/**
 * Root of the published map data (GitHub Pages, publishing), from VITE_DATA_BASE_URL. Unset, the app reads `/data` on its
 * own origin: the dev server and the e2e server map that to the local pipeline output (server/dev/data-files.ts).
 */
export function dataBaseUrl(env: string | undefined = import.meta.env.VITE_DATA_BASE_URL as string | undefined, origin = globalThis.location?.origin ?? 'http://localhost'): string {
  const raw = (env ?? '').trim() || '/data';
  return new URL(raw, `${origin}/`).href.replace(/\/+$/, '');
}

/** Absolute origin of the app's own static assets (/glyphs, /sprites, /fonts). */
export function assetBaseUrl(origin = globalThis.location?.origin ?? 'http://localhost'): string {
  return origin.replace(/\/+$/, '');
}
