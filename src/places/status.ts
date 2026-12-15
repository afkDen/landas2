/**
 * Live status of station elevators, escalators and other facilities (SPEC AC17, docs/VOICE.md §7.3).
 * Pure and shared by the API (server/places) and the station page, so both read a status the same way.
 *
 * - A "working" or "not working" report lasts 24 hours. After that it reads as unknown, and a route that needs
 *   the facility carries a caution ("Not checked today. It may not be working.").
 * - Planned repairs (a from/until window set by a venue manager) read as closed while the window lasts.
 * - Nothing reported at all reads as unknown ("We don't know if it is working.").
 */
export const FRESH_MS = 24 * 3600 * 1000;

export type StoredStatus = 'working' | 'out_of_order' | 'unknown';
export type StatusSource = 'walker' | 'venue_manager';

/** One facility's row as the API returns it. Times are ISO strings. */
export interface FacilityStatus {
  status: StoredStatus;
  updatedAt: string | null;
  plannedFrom: string | null;
  plannedUntil: string | null;
  source: StatusSource | null;
}

/** What a walker is told. `stale`: there was a report, but it is too old to trust. */
export type FacilityState =
  | { state: 'working' }
  | { state: 'not_working' }
  | { state: 'closed'; until: Date }
  | { state: 'unknown'; stale: boolean };

const time = (iso: string | null): number | null => {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
};

export function readStatus(s: FacilityStatus | undefined, now: Date): FacilityState {
  if (!s) return { state: 'unknown', stale: false };
  const at = now.getTime();
  const from = time(s.plannedFrom);
  const until = time(s.plannedUntil);
  if (until !== null && until > at && (from === null || from <= at)) return { state: 'closed', until: new Date(until) };
  const updated = time(s.updatedAt);
  if (s.status === 'unknown' || updated === null) return { state: 'unknown', stale: false };
  if (at - updated > FRESH_MS) return { state: 'unknown', stale: true };
  return s.status === 'working' ? { state: 'working' } : { state: 'not_working' };
}

/** Planned repairs that have not started yet (shown under More info). */
export function upcomingRepair(s: FacilityStatus | undefined, now: Date): { from: Date; until: Date } | null {
  const from = time(s?.plannedFrom ?? null);
  const until = time(s?.plannedUntil ?? null);
  if (from === null || until === null || from <= now.getTime()) return null;
  return { from: new Date(from), until: new Date(until) };
}

/**
 * Does a walk that needs this facility need a caution? True when it is not known to be working right now
 * (stale, unknown, not working or closed). Used by the station page and handed to the plan screen.
 */
export function needsCaution(state: FacilityState): boolean {
  return state.state !== 'working';
}
