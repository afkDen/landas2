/**
 * What the search worker exposes over Comlink. Kept apart from worker.ts so tests can run it on a MessageChannel.
 * All data is read through `readDataFile` (data.ts): device copies first (downloaded areas), then the network.
 */
import { readDataFile } from './data';
import { SearchEngine, type ReadFile, type SearchOptions, type SearchResponse } from './engine';

export interface SearchConfig {
  /** Root of the published data (`dataBaseUrl()` from src/map/data-url.ts). */
  dataBaseUrl: string;
}

export class SearchApi {
  private engine: SearchEngine | null = null;
  private latest = 0;

  init(config: SearchConfig, read?: ReadFile): void {
    const reader: ReadFile = read ?? ((path, opts) => readDataFile(path, { baseUrl: config.dataBaseUrl, keep: opts.keep }));
    this.engine = new SearchEngine(reader);
  }

  async ready(): Promise<boolean> {
    if (!this.engine) throw new Error('search not initialised');
    try {
      await this.engine.ready();
      return true;
    } catch {
      return false;
    }
  }

  /** `id` orders replies: a reply to an older query than the newest one comes back as `stale`. */
  async search(query: string, opts: SearchOptions, id: number): Promise<SearchResponse & { id: number; stale: boolean; ms: number }> {
    if (!this.engine) throw new Error('search not initialised');
    this.latest = Math.max(this.latest, id);
    const t = performance.now();
    const res = await this.engine.search(query, opts);
    return { ...res, id, stale: id < this.latest, ms: Math.round(performance.now() - t) };
  }
}
