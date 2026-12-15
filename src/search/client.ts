/**
 * Main-thread client for the search worker: one worker per app, created on first use.
 *
 *   const search = getSearch();
 *   const res = await search.search('palengke', { bbox });
 */
import * as Comlink from 'comlink';
import { dataBaseUrl } from '../map/data-url';
import { resolveDataSource } from '../offline/source';
import type { SearchApi } from './api';
import type { SearchOptions, SearchResponse } from './engine';

export interface SearchClient {
  search(query: string, opts?: SearchOptions): Promise<SearchResponse & { stale: boolean; ms: number }>;
  ready(): Promise<boolean>;
}

let shared: SearchClient | null = null;

export function wrapSearch(remote: Comlink.Remote<SearchApi>): SearchClient {
  let next = 1;
  return {
    search: (query, opts = {}) => remote.search(query, opts, next++),
    ready: () => remote.ready(),
  };
}

export function getSearch(): SearchClient {
  if (shared) return shared;
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'landas-search' });
  const remote = Comlink.wrap<SearchApi>(worker);
  // The published data sits in a versioned folder named by latest.json (the flat local layout has none).
  const initialised = resolveDataSource().then(
    (src) => remote.init({ dataBaseUrl: src.folder }),
    () => remote.init({ dataBaseUrl: dataBaseUrl() }),
  );
  const client = wrapSearch(remote);
  shared = {
    search: (query, opts) => initialised.then(() => client.search(query, opts)),
    ready: () => initialised.then(() => client.ready()),
  };
  return shared;
}
