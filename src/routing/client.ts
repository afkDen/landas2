/**
 * Main-thread client for the router worker: typed calls, abort support, one worker per app.
 *
 *   const router = createRouter({ dataBaseUrl });
 *   const result = await router.route({ from, to, profile, avoid }, { signal });
 *
 * Aborting rejects at once with an AbortError and tells the worker to stop the search at its next yield point.
 */
import * as Comlink from 'comlink';
import type { RouterApi, RouterConfig } from './api';
import type { AvoidOverride, LngLat, Profile, RouteRequest, RouteResult, SegmentExplanation, SegmentRef, WhyNot } from './types';

export interface Router {
  route(req: RouteRequest, opts?: { signal?: AbortSignal }): Promise<RouteResult>;
  explainSegment(ref: SegmentRef & { at: LngLat }, profile: Profile, avoid?: AvoidOverride[]): Promise<SegmentExplanation | null>;
  explainPoint(at: LngLat, profile: Profile, avoid?: AvoidOverride[]): Promise<(SegmentExplanation & { x: number; y: number }) | null>;
  inspect(at: LngLat, profile: Profile, avoid?: AvoidOverride[]): Promise<WhyNot | null>;
  whyNot(ref: SegmentRef & { at: LngLat }, profile: Profile, avoid?: AvoidOverride[]): Promise<WhyNot | null>;
  /** The name of the street closest to a spot. */
  streetAt(at: LngLat): Promise<string | null>;
  terminate(): void;
}

export function abortError(): Error {
  return new DOMException('The route request was cancelled.', 'AbortError');
}

/** Wrap any Comlink endpoint (a Worker, or a MessagePort in tests). */
export function wrapRouter(remote: Comlink.Remote<RouterApi>, terminate: () => void): Router {
  let nextId = 1;
  return {
    async route(req, opts = {}) {
      const { signal } = opts;
      if (signal?.aborted) throw abortError();
      const id = nextId++;
      const work = remote.route(req, id);
      if (!signal) return work;
      return new Promise<RouteResult>((resolve, reject) => {
        const onAbort = () => {
          void remote.cancel(id);
          reject(abortError());
        };
        signal.addEventListener('abort', onAbort, { once: true });
        work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
      });
    },
    explainSegment: (ref, profile, avoid) => remote.explainSegment(ref, profile, avoid),
    explainPoint: (at, profile, avoid) => remote.explainPoint(at, profile, avoid),
    inspect: (at, profile, avoid) => remote.inspect(at, profile, avoid),
    whyNot: (ref, profile, avoid) => remote.whyNot(ref, profile, avoid),
    streetAt: (at) => remote.streetAt(at),
    terminate,
  };
}

export function createRouter(config: RouterConfig): Router {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'landas-router' });
  const remote = Comlink.wrap<RouterApi>(worker);
  void remote.init(config);
  return wrapRouter(remote, () => {
    remote[Comlink.releaseProxy]();
    worker.terminate();
  });
}
