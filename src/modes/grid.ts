/**
 * The coarse weather grid (ARCHITECTURE §2 "Weather"): 0.1° cells, about 11 km across. The browser snaps a position
 * to its cell before asking /api/weather, so only the cell id ever leaves the phone, and the server asks the weather
 * service for the cell's centre. Shared by the browser (src/modes) and the server (server/weather).
 */

export const CELL_DEG = 0.1;
/** The cells the server answers for: the Philippines and its seas (the basemap extract box). */
export const PH_BOX = { west: 116.9, south: 4.5, east: 126.7, north: 21.2 } as const;
const CELL_RE = /^(\d{2,3})_(\d{4})$/;

export interface Cell {
  id: string;
  /** Centre of the cell, rounded to the cell's own precision. */
  lat: number;
  lon: number;
  /** [west, south, east, north] */
  bbox: [number, number, number, number];
}

const round = (v: number) => Math.round(v * 100) / 100;

function fromIndex(i: number, j: number): Cell {
  const south = i * CELL_DEG, west = j * CELL_DEG;
  return {
    id: `${i}_${j}`,
    lat: round(south + CELL_DEG / 2),
    lon: round(west + CELL_DEG / 2),
    bbox: [round(west), round(south), round(west + CELL_DEG), round(south + CELL_DEG)],
  };
}

const inBox = (lat: number, lon: number) =>
  lat >= PH_BOX.south && lat <= PH_BOX.north && lon >= PH_BOX.west && lon <= PH_BOX.east;

/** The cell a position falls in, or null outside the Philippines. */
export function cellAt(lat: number, lon: number): Cell | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !inBox(lat, lon)) return null;
  // A tiny nudge keeps 14.5 in cell 145 despite floating-point (14.5 * 10 = 144.99999…).
  return fromIndex(Math.floor(lat / CELL_DEG + 1e-9), Math.floor(lon / CELL_DEG + 1e-9));
}

/** Parses a cell id from a request; null when malformed or outside the Philippines. */
export function parseCell(id: string | null | undefined): Cell | null {
  const m = CELL_RE.exec(id ?? '');
  if (!m) return null;
  const cell = fromIndex(Number(m[1]), Number(m[2]));
  return inBox(cell.lat, cell.lon) ? cell : null;
}
