/**
 * Shape of the curated station dataset, data/stations/stations.json (built by scripts/build-stations.mjs from
 * data/stations/curated.json and the local map extract). Every fact names its sources; "unknown" is a real value.
 */
export type LineId = 'lrt1' | 'lrt2' | 'mrt3';
export type Known = 'yes' | 'no' | 'unknown';
export type FacilityKind = 'elevator' | 'escalator' | 'ramp' | 'toilet';

export interface StationSource {
  title: string;
  publisher: string;
  url: string;
  /** When the source was published or the map data was extracted (YYYY-MM-DD); null when the page shows no date. */
  date: string | null;
  /** What the source says that this dataset uses (curator note; kept for review, not shown to walkers). */
  note?: string;
}

export interface StationEntrance {
  id: string;
  /** A plain place description from the source ("EDSA corner Quezon Avenue"), or null. */
  label: string | null;
  lon: number;
  lat: number;
  /** Step-free entry from the street: yes, no or unknown. */
  stepFree: Known;
  sources: string[];
  /** The map element it came from (data only; never shown to walkers). */
  osm?: string;
}

export interface StationFacility {
  /** Stable within the station ("elevator-1"); the status key is `${station.id}/${id}`. */
  id: string;
  kind: FacilityKind;
  /** Where it is, in words from the source ("Southbound platform"), or null. */
  where: string | null;
  lon: number | null;
  lat: number | null;
  sources: string[];
  /** Toilets: usable by a wheelchair user (yes, no, unknown). */
  stepFree?: Known;
  osm?: string;
}

export interface Station {
  id: string;
  line: LineId;
  name: string;
  /** Other names people use ("Roosevelt" for Fernando Poe Jr.). */
  alt: string[];
  lon: number;
  lat: number;
  /** City (PSGC 10-digit code): the scope a venue manager needs. */
  psgc: string;
  /** The city's everyday name ("Quezon City"). */
  city: string;
  /** The map element whose position is used (data only). */
  osm: string;
  /** Position along the line, from its first station. */
  order: number;
  /** Step-free from street to platform: yes (elevators recorded), no (reported without), unknown. */
  stepFree: Known;
  entrances: StationEntrance[];
  facilities: StationFacility[];
  /** Sources for the station as a whole (its existence, step-free status). */
  sources: string[];
}

export interface StationLine {
  name: string;
  operator: string;
  sources: string[];
}

export interface StationsData {
  version: number;
  /** When the dataset was last checked against its sources (YYYY-MM-DD). */
  checked: string;
  /** Date of the map extract the station features came from. */
  extract_date: string | null;
  lines: Record<LineId, StationLine>;
  stations: Station[];
  sources: Record<string, StationSource>;
}

export const facilityKey = (stationId: string, facilityId: string) => `${stationId}/${facilityId}`;
