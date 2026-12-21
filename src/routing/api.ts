/**
 * The router worker's API (ARCHITECTURE §5), plain class so Node tests can drive it over a MessageChannel exactly as
 * the browser does over the Worker. `worker.ts` exposes one instance with Comlink.
 */
import { RoutingEngine } from './engine';
import { HttpTileSource, TileStore, type TileSource } from './tiles';
import type { AvoidOverride, LngLat, Profile, RouteRequest, RouteResult, SegmentExplanation, SegmentRef, WhyNot } from './types';

export interface RouterConfig {
  /** Root of the published data, e.g. `${VITE_DATA_BASE_URL}/v1` (holds graph/tiles.json). */
  dataBaseUrl: string;
  /** Tiles kept in memory (LRU). */
  cacheTiles?: number;
}

/** The worker's API, as the main thread sees it (every call is async across the worker boundary). */
export class RouterApi {
  private engine: RoutingEngine | null = null;
  private readonly cancelled = new Set<number>();

  /** Set the data source; call once before routing. A custom source is for tests running the worker in Node. */
  init(config: RouterConfig, source?: TileSource): void {
    this.engine = new RoutingEngine(new TileStore(source ?? new HttpTileSource(config.dataBaseUrl), config.cacheTiles ?? 48));
  }

  /** `requestId` lets the client cancel a running search with `cancel(requestId)`. */
  async route(req: RouteRequest, requestId = 0): Promise<RouteResult> {
    try {
      return await this.need().route(req, { isCancelled: () => this.cancelled.has(requestId) });
    } finally {
      this.cancelled.delete(requestId);
    }
  }

  cancel(requestId: number): void {
    this.cancelled.add(requestId);
  }

  explainSegment(ref: SegmentRef & { at: LngLat }, profile: Profile, avoid?: AvoidOverride[]): Promise<SegmentExplanation | null> {
    return this.need().explainSegment(ref, profile, avoid);
  }

  explainPoint(at: LngLat, profile: Profile, avoid?: AvoidOverride[]) {
    return this.need().explainPoint(at, profile, avoid);
  }

  async inspect(at: LngLat, profile: Profile, avoid: AvoidOverride[] = []) {
    const engine = this.need();
    try {
      const hit = await engine.snap(at, profile, avoid, true);
      if (!hit || hit.dist > 25) return null;
      const {tile:{g},edge} = hit;
      return await engine.whyNot({at,way:g.edgeWay[edge]!,seq:g.edgeSeq[edge]!},profile,avoid);
    } finally { engine.store.unpinAll(); }
  }

  streetAt(at: LngLat): Promise<string | null> {
    return this.need().streetAt(at);
  }

  whyNot(ref: SegmentRef & { at: LngLat }, profile: Profile, avoid?: AvoidOverride[]): Promise<WhyNot | null> {
    return this.need().whyNot(ref, profile, avoid);
  }

  private need(): RoutingEngine {
    if (!this.engine) throw new Error('router not initialised: call init() first');
    return this.engine;
  }
}
