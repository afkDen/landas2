/// <reference lib="webworker" />
/**
 * On-device face search for report photos (MediaPipe BlazeFace short range, Apache-2.0). Loaded only when a walker
 * adds a photo; the wasm runtime and the model are served from this site (`/vendor/mediapipe/`, `/models/`).
 *
 * The photo never leaves this worker. MediaPipe Tasks also posts usage metrics to a Google endpoint (its NOTICE file);
 * the face search refuses every request to another origin before MediaPipe loads, and the site's CSP (`connect-src 'self'`)
 * blocks it a second time. See docs/DECISIONS.md "Report photos: face detector and cover".
 */
import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';
import { fromTile, merge, tiles, type Box } from './boxes';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const origin = scope.location.origin;
const same = (url: string | URL) => {
  try {
    return new URL(String(url), scope.location.href).origin === origin;
  } catch {
    return false;
  }
};
const realFetch = scope.fetch.bind(scope);
scope.fetch = (input: RequestInfo | URL, init?: RequestInit) =>
  same(input instanceof Request ? input.url : input) ? realFetch(input, init) : Promise.reject(new TypeError('blocked'));
const realOpen = XMLHttpRequest.prototype.open;
XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
  if (!same(url)) throw new TypeError('blocked');
  return (realOpen as (...a: unknown[]) => void).call(this, method, url, ...rest);
} as typeof XMLHttpRequest.prototype.open;
const realImport = scope.importScripts.bind(scope);
scope.importScripts = (...urls: (string | URL)[]) => {
  if (!urls.every(same)) throw new TypeError('blocked');
  realImport(...urls);
};

let detector: Promise<FaceDetector> | undefined;
function load(): Promise<FaceDetector> {
  detector ??= FilesetResolver.forVisionTasks(new URL('/vendor/mediapipe', origin).href).then((files) =>
    FaceDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: new URL('/models/blaze_face_short_range.tflite', origin).href, delegate: 'CPU' },
      runningMode: 'IMAGE',
      // MediaPipe's default. Lower values covered moons, helmets and flags in tests (docs/DECISIONS.md); a missed face
      // is still caught by the walker's required check and the moderator's second search.
      minDetectionConfidence: 0.5,
    }),
  );
  return detector;
}

/** Each tile is drawn at the detector's comfortable size so small, distant faces become big enough to find. */
const WORK = 640;

async function find(bitmap: ImageBitmap): Promise<Box[]> {
  const d = await load();
  const hits: Box[] = [];
  for (const tile of tiles(bitmap.width, bitmap.height)) {
    const scale = Math.min(4, WORK / Math.max(tile.w, tile.h));
    const canvas = new OffscreenCanvas(Math.round(tile.w * scale), Math.round(tile.h * scale));
    canvas.getContext('2d')!.drawImage(bitmap, tile.x, tile.y, tile.w, tile.h, 0, 0, canvas.width, canvas.height);
    for (const det of d.detect(canvas).detections) {
      const b = det.boundingBox;
      if (b) hits.push(fromTile({ x: b.originX, y: b.originY, w: b.width, h: b.height }, tile, scale));
    }
  }
  return merge(hits);
}

scope.onmessage = async (event: MessageEvent<{ id: number; bitmap: ImageBitmap }>) => {
  const { id, bitmap } = event.data;
  try {
    scope.postMessage({ id, boxes: await find(bitmap) });
  } catch {
    scope.postMessage({ id, boxes: null });
  } finally {
    bitmap.close();
  }
};
