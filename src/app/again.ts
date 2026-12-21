/** Tries once more after each pause, for reads that fail for a moment on a weak signal. The last failure is thrown. */
export async function again<T>(work: () => Promise<T>, pauses: readonly number[], signal?: AbortSignal): Promise<T> {
  for (const pause of pauses) {
    try {
      return await work();
    } catch (error) {
      if (signal?.aborted || globalThis.navigator?.onLine === false) throw error;
    }
    await new Promise((done) => setTimeout(done, pause));
    signal?.throwIfAborted();
  }
  return work();
}
