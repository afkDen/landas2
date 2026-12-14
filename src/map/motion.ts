/**
 * Small helpers the home screen needs before the map library has loaded, kept apart from MapView so asking them does
 * not download it.
 */

/** The walker asked for less motion: map moves jump instead of gliding. */
export const prefersReducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** `#zoom/lat/lng` (MapLibre's hash format) → a camera, or null. */
export function parseMapHash(hash: string): { zoom: number; center: [number, number] } | null {
  const m = /^#(\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/.exec(hash);
  if (!m) return null;
  return { zoom: Number(m[1]), center: [Number(m[3]), Number(m[2])] };
}
