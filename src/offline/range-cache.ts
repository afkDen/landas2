/**
 * A small, bounded copy of map-archive Range reads made with signal, so the parts of the map a walker has already
 * seen still draw when the signal drops outside a downloaded area (src/sw.ts).
 *
 * Safety rules:
 * - Network first, always. A stored read is used only when the network cannot answer, so a new data version or an
 *   ETag change is never hidden while online.
 * - Only an exact 206 is kept: the Content-Range must name exactly the bytes asked for, and the body must be that
 *   long. A 200 (a server that ignored Range), a short or a different range is never stored.
 * - The Cache API refuses 206 responses, so each read is stored as a 200 under its own key (URL + range) and
 *   turned back into a 206 when served.
 * - At most MAX_ENTRIES reads of at most MAX_READ_BYTES each; the oldest go first.
 */
import { parseRangeHeader } from './ranges';

export const RANGE_CACHE = 'landas-map-ranges';
export const MAX_ENTRIES = 600;
export const MAX_READ_BYTES = 1024 * 1024;

/** The part of the Cache API this module uses (a fake in tests). */
export interface RangeStore {
  match(key: string): Promise<Response | undefined>;
  put(key: string, res: Response): Promise<void>;
  keys(): Promise<ReadonlyArray<{ url: string }>>;
  delete(key: string): Promise<boolean>;
}

/** Cache key for one read. A query parameter, not a fragment: the Cache API ignores fragments when it matches. */
export function rangeKey(url: string, start: number, end: number): string {
  const base = url.split('#')[0]!;
  return `${base}${base.includes('?') ? '&' : '?'}landas-range=${start}-${end}`;
}

/** Network first; keeps exact 206 reads, answers from them when the network fails, else the network error stands. */
export async function rangeRead(
  request: Request,
  store: RangeStore,
  fetchFn: (r: Request) => Promise<Response> = fetch,
): Promise<Response> {
  const range = parseRangeHeader(request.headers.get('Range'));
  if (!range) return fetchFn(request);
  const end = range.start + range.length - 1;
  const key = rangeKey(request.url, range.start, end);
  let res: Response;
  try {
    res = await fetchFn(request);
  } catch (err) {
    const saved = await store.match(key).catch(() => undefined);
    if (!saved) throw err;
    const body = await saved.arrayBuffer();
    return new Response(body, {
      status: 206,
      headers: {
        'Content-Type': saved.headers.get('Content-Type') ?? 'application/octet-stream',
        'Content-Length': String(body.byteLength),
        'Content-Range': saved.headers.get('X-Content-Range') ?? `bytes ${range.start}-${end}/*`,
        'Accept-Ranges': 'bytes',
        ...(saved.headers.get('ETag') ? { ETag: saved.headers.get('ETag')! } : {}),
      },
    });
  }
  if (res.status !== 206 || range.length > MAX_READ_BYTES) return res;
  const cr = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(res.headers.get('Content-Range') ?? '');
  if (!cr || Number(cr[1]) !== range.start || Number(cr[2]) !== end) return res;
  const copy = res.clone();
  void keep(store, key, copy, range.length);
  return res;
}

async function keep(store: RangeStore, key: string, res: Response, length: number): Promise<void> {
  try {
    const body = await res.arrayBuffer();
    if (body.byteLength !== length) return;
    const headers: Record<string, string> = {
      'Content-Type': res.headers.get('Content-Type') ?? 'application/octet-stream',
      'X-Content-Range': res.headers.get('Content-Range')!,
    };
    const etag = res.headers.get('ETag');
    if (etag) headers.ETag = etag;
    await store.put(key, new Response(body, { status: 200, headers }));
    const keys = await store.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) await store.delete(old.url);
  } catch {
    /* storage full or unavailable: the read simply is not kept */
  }
}
