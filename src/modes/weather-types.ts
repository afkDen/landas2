/**
 * The /api/weather answer, shared by the server (server/weather) and the browser (src/modes). One answer per coarse
 * grid cell (grid.ts): the browser never sends its position, only the cell id.
 */

export type OverrideMode = 'rain' | 'typhoon' | 'flood';
/** Who turned rain mode on for an area: a local government officer or a community moderator. */
export type OverrideBy = 'lgu' | 'moderator';

export interface WeatherOverrideInfo {
  mode: OverrideMode;
  by: OverrideBy;
  /** ISO time it ends. */
  until: string;
}

export interface ReportedFlood {
  lon: number;
  lat: number;
}

export interface WeatherReport {
  cell: string;
  /** Rain mode should be on for this cell. null = we don't know (no reading and no override). */
  rain: boolean | null;
  /** Heavy rain (PAGASA yellow-warning rate or more), or a typhoon or flood override. */
  heavy: boolean;
  /** What decided `rain`: an active override wins over the weather reading. */
  source: 'override' | 'weather' | 'none';
  /** ISO time of the weather reading (null when there is none). */
  observedAt: string | null;
  override: WeatherOverrideInfo | null;
  /** Floods walkers reported in and near this cell that are still active. Excluded from every route. */
  floods: ReportedFlood[];
}
