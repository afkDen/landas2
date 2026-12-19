import type { Box } from './boxes';

/**
 * Looks for faces in a photo in a worker. Resolves to the boxes found, or null when the search could not run
 * (old phone, worker blocked, slow first download): the screen then asks the walker to cover faces by hand.
 * The detector is an aid, never a guarantee; the brush step is always required.
 */
let worker: Worker | undefined;
let seq = 0;

export function detectFaces(photo: HTMLCanvasElement, timeoutMs = 45_000): Promise<Box[] | null> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (boxes: Box[] | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      worker?.removeEventListener('message', onMessage);
      resolve(boxes);
    };
    const id = ++seq;
    const onMessage = (event: MessageEvent<{ id: number; boxes: Box[] | null }>) => {
      if (event.data.id === id) finish(event.data.boxes);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    try {
      worker ??= new Worker(new URL('./face-worker.ts', import.meta.url), { name: 'landas-faces' });
      worker.addEventListener('message', onMessage);
      worker.addEventListener(
        'error',
        () => {
          worker?.terminate();
          worker = undefined;
          finish(null);
        },
        { once: true },
      );
      void createImageBitmap(photo).then(
        (bitmap) => worker!.postMessage({ id, bitmap }, [bitmap]),
        () => finish(null),
      );
    } catch {
      finish(null);
    }
  });
}
