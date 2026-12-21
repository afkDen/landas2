/**
 * Where the current map data lives, for downloads and for the search and router workers.
 *
 * The published root (GitHub Pages) has `latest.json`, which names the versioned folder (`data/v{n}/`) and the three
 * national archives. The local stand-in (`/data` on the dev and e2e servers) has the flat pipeline output instead.
 * Everything saved on the phone is keyed by its path relative to the data root, so a saved file keeps the version
 * folder in its name and two data versions never mix (`data/v202612141143/graph/12/3420/1935.bin`).
 *
 * Offline, the service worker answers `latest.json` with the copy of the newest saved area (src/sw.ts), so this
 * resolves to the version that is on the phone.
 */
import { flatArchives, latestJson, parseLatest, type MapArchives } from '../map/archives';
import { dataBaseUrl } from '../map/data-url';

export interface DataSource {
  /** The data root, e.g. https://afkden.github.io/landas2 or http://localhost:4173/data. */
  root: string;
  /** The folder that holds graph/, search/, coverage.json and packs/ (the versioned folder when published). */
  folder: string;
  /** Path of `folder` relative to `root` ('' for the flat local layout, 'data/v202612141143' when published). */
  prefix: string;
  /** `data_version` from latest.json; null for the flat local layout. */
  dataVersion: number | null;
  archives: MapArchives;
  /** The latest.json this source was read from (kept with a saved area so the phone can find its version offline). */
  latest: unknown;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** Path of an absolute URL under the data root, or null when it is outside it. */
export function relativeToRoot(root: string, url: string): string | null {
  const base = root.replace(/\/+$/, '') + '/';
  return url.startsWith(base) ? decodeURIComponent(url.slice(base.length).split(/[?#]/)[0]!) : null;
}

export function sourceFromLatest(root: string, json: unknown): DataSource | null {
  const archives = parseLatest(json, root);
  if (!archives) return null;
  const j = json as { path: string; data_version?: number };
  const prefix = j.path.replace(/^\/+|\/+$/g, '');
  return {
    root,
    folder: `${root}/${prefix}`,
    prefix,
    dataVersion: typeof j.data_version === 'number' ? j.data_version : null,
    archives,
    latest: json,
  };
}

export function flatSource(root: string): DataSource {
  return { root, folder: root, prefix: '', dataVersion: null, archives: flatArchives(root), latest: null };
}

async function readLatest(root: string, ownFetch?: Fetch): Promise<unknown> {
  if (!ownFetch) return latestJson(root);
  const res = await ownFetch(`${root}/latest.json`, { cache: 'no-cache' });
  return res.ok && /json/i.test(res.headers.get('content-type') ?? '') ? res.json() : null;
}

let shared: Promise<DataSource> | null = null;

/** Reads latest.json once per page; falls back to the flat local layout. Never throws. */
export function resolveDataSource(root = dataBaseUrl(), ownFetch?: Fetch): Promise<DataSource> {
  if (root === dataBaseUrl() && shared) return shared;
  const p = (async () => {
    try {
      const src = sourceFromLatest(root, await readLatest(root, ownFetch));
      if (src) return src;
    } catch {
      /* no signal and nothing saved: the flat layout is the only guess left */
    }
    return flatSource(root);
  })();
  if (root === dataBaseUrl()) {
    shared = p;
    // A failed guess is not kept: the next call reads latest.json again.
    void p.then((s) => {
      if (!s.latest) shared = null;
    });
  }
  return p;
}

/** Joins a folder-relative path onto the source: the path relative to the root, used as the key on the phone. */
export function rootPath(src: DataSource, folderPath: string): string {
  return src.prefix ? `${src.prefix}/${folderPath}` : folderPath;
}
