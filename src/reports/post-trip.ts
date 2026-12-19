/**
 * After arrival, at most two quick yes/no questions about reported problems on the streets just walked (AC16).
 * The walk's positions stay in memory on this phone and are dropped when the screen closes; only the one fix closest
 * to a reported place is sent with an answer, so the server can check the walker really passed by.
 */
import { distanceM, PROXIMITY_M } from './rules';

export interface Candidate {
  id: string;
  hazard: string;
  lasting: boolean;
  confirmed: boolean;
  lon: number;
  lat: number;
}
export type Fix = { lon: number; lat: number };
export type Question = Candidate & { at: Fix; distance: number };

export const MAX_QUESTIONS = 2;
/**
 * Public places are snapped to a fixed grid that can move them up to 16 m, so the phone asks only about places within
 * 30 m of the walk. The server then checks the real place against PROXIMITY_M (50 m), which a walker who passed within
 * 30 m of the snapped point almost always meets.
 */
export const ASK_M = 30;

/** Distance from a point to the walked line, and the recorded fix nearest to it. */
export function closestApproach(track: readonly Fix[], p: Fix): { distance: number; at: Fix } | null {
  if (!track.length) return null;
  const kx = 111_320 * Math.cos((p.lat * Math.PI) / 180), ky = 110_574;
  const xy = (f: Fix) => [(f.lon - p.lon) * kx, (f.lat - p.lat) * ky] as const;
  let best = Infinity;
  let at = track[0]!;
  let atD = Infinity;
  for (let i = 0; i < track.length; i++) {
    const fix = track[i]!;
    const d = distanceM(fix, p);
    if (d < atD) {
      atD = d;
      at = fix;
    }
    best = Math.min(best, d);
    if (i === 0) continue;
    const [ax, ay] = xy(track[i - 1]!), [bx, by] = xy(fix);
    const dx = bx - ax, dy = by - ay;
    const len = dx * dx + dy * dy;
    if (!len) continue;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return { distance: best, at };
}

/**
 * Picks up to two questions: never about this phone's own reports, only about places the walk passed within ASK_M,
 * reports that still need checking first, then the nearest. One question per problem kind and place.
 */
export function pickQuestions(track: readonly Fix[], candidates: readonly Candidate[], mine: ReadonlySet<string>): Question[] {
  const near: Question[] = [];
  for (const c of candidates) {
    if (mine.has(c.id)) continue;
    const pass = closestApproach(track, c);
    if (!pass || pass.distance > ASK_M || distanceM(pass.at, c) > PROXIMITY_M) continue;
    near.push({ ...c, at: pass.at, distance: pass.distance });
  }
  near.sort((a, b) => Number(a.confirmed) - Number(b.confirmed) || a.distance - b.distance);
  const picked: Question[] = [];
  for (const q of near) {
    if (picked.some((p) => p.hazard === q.hazard && distanceM(p, q) < ASK_M)) continue;
    picked.push(q);
    if (picked.length === MAX_QUESTIONS) break;
  }
  return picked;
}

/** Adds a fix to the in-memory walk, skipping fixes closer than `stepM` to the last kept one. */
export function addFix(track: Fix[], fix: Fix, stepM = 8, max = 5000): Fix[] {
  const last = track.at(-1);
  if (last && distanceM(last, fix) < stepM) return track;
  track.push(fix);
  if (track.length > max) track.splice(1, 1);
  return track;
}
