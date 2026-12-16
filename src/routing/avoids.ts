import type { SegmentRef } from './types';

export function avoidStorageKey(id: string) {
  return 'landas:plan:avoid:' + id;
}
export function personalAvoids(id: string): SegmentRef[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(avoidStorageKey(id)) ?? '[]');
    if (Array.isArray(saved))
      return saved.filter((r) => r && Number.isSafeInteger(r.way) && Number.isSafeInteger(r.seq));
  } catch {
    /* local storage may be unavailable */
  }
  return [];
}
