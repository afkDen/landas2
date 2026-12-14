/** Small geometry helpers on 1e-7 degree integer coordinates (the graph format's unit). */

/** Metres per 1e-7 degree of latitude on the mean sphere (same constant as pipeline/graph/build.py). */
export const M_PER_E7 = (2 * Math.PI * 6371008.8) / 360 / 1e7;

export const toE7 = (deg: number): number => Math.round(deg * 1e7);

/** Equirectangular distance in metres, accurate to well under 1 % over a few kilometres. */
export function distE7(x1: number, y1: number, x2: number, y2: number): number {
  const c = Math.cos(((y1 + y2) * 0.5e-7 * Math.PI) / 180);
  return Math.hypot((x2 - x1) * c, y2 - y1) * M_PER_E7;
}

export interface Projection {
  /** Distance from the point to the polyline, metres. */
  dist: number;
  /** Distance along the polyline to the projected point, metres. */
  along: number;
  /** Total polyline length, metres. */
  total: number;
  x: number;
  y: number;
}

/** Project a point onto a polyline given as flat [x0, y0, x1, y1, …] e7 coordinates. */
export function projectOnPolyline(px: number, py: number, pts: number[]): Projection {
  const c = Math.cos((py * 1e-7 * Math.PI) / 180);
  let best: Projection = { dist: Infinity, along: 0, total: 0, x: pts[0] ?? 0, y: pts[1] ?? 0 };
  let acc = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i] as number, ay = pts[i + 1] as number, bx = pts[i + 2] as number, by = pts[i + 3] as number;
    const dx = (bx - ax) * c, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? (((px - ax) * c) * dx + (py - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t;
    const d = distE7(px, py, qx, qy);
    const seg = Math.sqrt(len2) * M_PER_E7;
    if (d < best.dist) best = { dist: d, along: acc + seg * t, total: 0, x: Math.round(qx), y: Math.round(qy) };
    acc += seg;
  }
  best.total = acc;
  return best;
}

/** Cut a flat e7 polyline between two distances along it (metres); returns flat coordinates. */
export function cutPolyline(pts: number[], from: number, to: number): number[] {
  const out: number[] = [];
  const c = Math.cos(((pts[1] ?? 0) * 1e-7 * Math.PI) / 180);
  let acc = 0;
  const push = (x: number, y: number) => {
    const n = out.length;
    if (n >= 2 && out[n - 2] === x && out[n - 1] === y) return;
    out.push(x, y);
  };
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i] as number, ay = pts[i + 1] as number, bx = pts[i + 2] as number, by = pts[i + 3] as number;
    const seg = Math.hypot((bx - ax) * c, by - ay) * M_PER_E7;
    const s0 = acc, s1 = acc + seg;
    if (s1 >= from && s0 <= to && seg > 0) {
      const t0 = Math.max(0, (from - s0) / seg), t1 = Math.min(1, (to - s0) / seg);
      push(Math.round(ax + (bx - ax) * t0), Math.round(ay + (by - ay) * t0));
      push(Math.round(ax + (bx - ax) * t1), Math.round(ay + (by - ay) * t1));
    }
    acc = s1;
  }
  if (out.length === 0 && pts.length >= 2) out.push(pts[0] as number, pts[1] as number);
  return out;
}

/** Reverse a flat [x, y, …] polyline. */
export function reversePolyline(pts: number[]): number[] {
  const out = new Array<number>(pts.length);
  for (let i = 0, j = pts.length - 2; j >= 0; i += 2, j -= 2) {
    out[i] = pts[j] as number;
    out[i + 1] = pts[j + 1] as number;
  }
  return out;
}
