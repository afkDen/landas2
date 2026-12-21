/**
 * Public types of the routing engine. The UI (plan screen planning, guidance guidance, map inspect) talks to the engine
 * only through these, via the Comlink client in `client.ts`. Everything here is structured-clone safe.
 *
 * Plain-language contract (SPEC AC6, AC30): fields whose name starts with `_` are
 * internal ranking numbers. They exist only so the engine and tests can order routes. No screen may render them,
 * format them, read them aloud or turn them into words like "92 % sure". Walker-facing text comes only from the
 * message keys in `reasons`, `headline`, `nameKey` and the no-route blockers, rendered with `messages/en.json`.
 */
import type { CrossingFacts } from './crossing-facts';
import type messages from '../../messages/en.json';

/** A key of `messages/en.json` (the UI renders it with Paraglide: `m[key](params)`). */
export type MessageKey = Exclude<keyof typeof messages, '$schema'>;

export interface LngLat {
  lon: number;
  lat: number;
}

/** "When data is missing": cautious = "Be careful", optimistic = "Be hopeful" (docs/VOICE.md §7.2). */
export type MissingData = 'cautious' | 'optimistic';

export type BaseProfileId = 'wheelchair' | 'cane_senior' | 'blind_low_vision' | 'ligtas_night' | 'standard';

/** One attribute the engine checks against a profile. */
export type CheckId =
  | 'steps' | 'incline' | 'width' | 'kerb' | 'surface' | 'crossing' | 'barrier' | 'access' | 'lit' | 'road'
  | 'wheelchair_tag' | 'avoided'
  /** Modes (src/modes): covered in rain, a pass-through venue's opening hours, a reported flood. */
  | 'covered' | 'hours' | 'flood'
  /** A problem people reported that closes the way for this profile (src/modes/reports.ts). */
  | 'reported';

/** Three states relative to the active profile (ARCHITECTURE §4.2). */
export type CheckState = 'ok' | 'bad' | 'unknown';

export interface SourceRef {
  /** Key in src/profiles/standards.json, e.g. "bp344_2024", or "landas" for a LANDAS proposal. */
  standard: string;
  /** Item inside that standard, e.g. "ramp_gradient". */
  item: string;
}

export interface Limit<T> {
  value: T;
  source: SourceRef;
}

/** Hard limits a walker can adjust (SPEC AC5). `null` = no limit. */
export interface HardLimits {
  /** Steepest slope allowed, per mille (50 = 1 in 20). */
  maxInclinePermille: Limit<number | null>;
  /** Narrowest clear width allowed, cm. */
  minWidthCm: Limit<number | null>;
  /** Highest curb allowed, mm. */
  maxKerbMm: Limit<number | null>;
  stairsAllowed: Limit<boolean>;
  /** Walking speed used for times until the walker's own speed is measured, m/s. */
  speedMps: Limit<number>;
}

/** Soft preferences (costs, never exclusions). Internal tuning; not shown as numbers. */
export interface Preferences {
  /** Slopes above this cost extra (per mille); null = no preference. */
  gentleInclinePermille: number | null;
  /** Extra cost of one flight of steps, in metres of walking (only when stairs are allowed). */
  stepsPenaltyM: number;
  /** Extra cost per crossing type, metres. */
  crossingPenaltyM: { signals: number; marked: number; unmarked: number; unknown: number };
  /** How much busy roads without known sidewalks cost (0 = ignore, 1 = full table). */
  roadWeight: number;
  /** Night walking (Ligtas): prefer lit streets and main roads, objective factors only. */
  night: boolean;
  /** Cost of unpaved or rough ground (factor added per metre). */
  roughSurface: number;
  /** Profile cares about curbs at corners even without a limit (counts unknown curbs). */
  caresAboutKerbs: boolean;
  /** Rain mode (src/modes): prefer covered paths and indoor pass-throughs; underpasses cost more. Set by applyModes. */
  rain?: boolean;
  /**
   * Local time of the walk (Monday = 0, minutes since midnight, rounded to 15 min), set by applyModes. When set, a
   * way with readable opening hours that is closed then is blocked, and an open one is a known fit.
   */
  passage?: { closedWays: number[] };
  hoursAt?: { day: number; minute: number } | null;
}

export interface Profile {
  id: string;
  base: BaseProfileId;
  /** Message key of the profile's plain name ("Wheelchair & stroller"). */
  nameKey: MessageKey;
  limits: HardLimits;
  missingData: MissingData;
  /**
   * Checks whose *unknown* values are excluded in cautious mode (SPEC AC6). Kept narrow on purpose: OSM records
   * width and slope on under 2 % of streets, so excluding those unknowns would refuse almost every route (the
   * "imaginary barriers" failure, Tannert et al. 2019). Unknowns on every other check add cost and are listed.
   */
  safetyCritical: CheckId[];
  prefs: Preferences;
}

/** (OSM way id, index of the first node in the way): the stable key of one part of a street. */
export interface SegmentRef {
  way: number;
  seq: number;
}

/** A personal "avoid this" override (SPEC AC8). Stays on the device with the profile. */
export type AvoidOverride =
  | { type: 'street'; way: number }
  | { type: 'segment'; way: number; seq: number }
  /** A crossing or corner: the point's position in 1e-7 degrees (stable across builds while the node does not move). */
  | { type: 'point'; x: number; y: number }
  /**
   * Not the walker's choice: an area the modes close for everyone (an active reported flood, SPEC AC9). Every part of
   * a street within `radiusM` of the point (1e-7 degrees) is excluded for every profile. Built by src/modes.
   */
  | { type: 'closure'; cause: 'flood'; x: number; y: number; radiusM: number }
  /**
   * A problem people reported that closes the way for this walker's profile (a confirmed blocked sidewalk for a
   * wheelchair, a verified missing curb ramp). Same geometry rule as a flood. Built by src/modes/reports.ts.
   */
  | { type: 'closure'; cause: 'report'; hazard: string; x: number; y: number; radiusM: number }
  /**
   * A problem people reported that the router should go around when it can, without closing the way: every part of a
   * street within `radiusM` costs `extraM` more metres for this profile. Built by src/modes/reports.ts.
   */
  | { type: 'penalty'; cause: 'report'; hazard: string; x: number; y: number; radiusM: number; extraM: number };

export interface Reason {
  key: MessageKey;
  params?: Record<string, string | number>;
}

export interface Issue {
  check: CheckId;
  state: CheckState;
  /** A known value that does not block but costs (unmarked crossing, steps for a cane user). */
  caution?: boolean;
  /** The value is the pipeline's inference (docs/graph-format.md I1–I5); never counted as known-ok. */
  inferred?: boolean;
  /** Not listed as "not checked" on its own (steps known only by the way's class, see DECISIONS routing). */
  quiet?: boolean;
  /** In cautious mode this unknown blocks. */
  blocksWhenCautious?: boolean;
}

export interface RouteStep {
  crossing?: CrossingFacts;
  segment: SegmentRef;
  /** Street name as mapped (NFC), or null. */
  name: string | null;
  /** Edge kind name from docs/graph-format.md ("sidewalk", "crossing", "steps"…). */
  kind: string;
  lengthM: number;
  /** Index of this step's first point in Route.geometry. */
  startIndex: number;
  /** Issues on this part of the street (only those relevant to the profile). */
  issues: Issue[];
  /** Slope and ground as mapped, whatever the profile checks (the habi strip reads these when issues are silent). */
  ground?: GroundFacts;
}

/** Explicitly mapped slope and surface of one part of a street; inferred values stay "unknown". */
export interface GroundFacts {
  incline: 'flat' | 'steep' | 'unknown';
  surface: 'smooth' | 'rough' | 'unknown';
}

/** Something at a point the route passes: a crossing, a curb, a gate. */
export type BarrierName = 'gate' | 'bollard' | 'turnstile' | 'stile' | 'cycle_barrier';

export interface RoutePoint {
  crossing?: CrossingFacts;
  /** What stands in the way, when the map says: a gate reads differently from a turnstile. */
  barrier?: BarrierName;
  /** Index in Route.geometry. */
  index: number;
  x: number;
  y: number;
  /** Node kind name ("crossing", "kerb", "barrier"…) or "corner" for a sidewalk-to-road junction. */
  kind: string;
  issues: Issue[];
}

export interface UnknownItem {
  check: CheckId;
  /** Number of separate places (runs of street, or points) where it is not checked. */
  places: number;
  lengthM: number;
  /** Up to three street names, for "Curb height not checked on Mabini Street". */
  names: string[];
}

export interface PassabilitySummary {
  /** Places that are known to fit the profile's hard limits. */
  fits: number;
  /** Places that block the profile (always 0 on a returned route; used by why-not and no-route). */
  blocks: number;
  /** Places with a relevant detail not checked yet. */
  notChecked: number;
  /** Known things that fit but cost (unmarked crossings, steps for a cane user, unlit streets at night). */
  cautions: number;
}

/** easiest, balanced, fastest that fits; 'other' ("Another way") only when the easiest is also the shortest. */
export type RouteKind = 'easiest' | 'balanced' | 'fastest' | 'other';
export type CheckedLevel = 'well' | 'partly' | 'not';

export interface Route {
  kind: RouteKind;
  /** route_card_name_easiest | _balanced | _fastest | _other */
  nameKey: MessageKey;
  distanceM: number;
  durationS: number;
  /** [lon, lat] pairs from start to end. */
  geometry: Array<[number, number]>;
  steps: RouteStep[];
  points: RoutePoint[];
  /** The one plain headline reason for the card face (DESIGN §11.3 rule). */
  headline: Reason;
  /** The "Why this route?" list, in VOICE §5.2 order. */
  reasons: Reason[];
  /** Cautions for the card face (crossings with no traffic light recorded, steps), the same sentences as in `reasons`. */
  cautions: Reason[];
  /** The street that sets this route apart from the other choices, when there is one ("Via San Andres Street"). */
  via?: string;
  summary: PassabilitySummary;
  unknowns: UnknownItem[];
  /** Shown only as "Well checked" / "Partly checked" / "Not checked yet". */
  checkedLevel: CheckedLevel;
  /** Seconds longer than the fastest returned route (0 for the fastest), for the trade-off line. */
  extraSecondsVsFastest: number;
  /** INTERNAL, never shown: profile cost / shortest fitting length (1 = best possible). Lower ranks first. */
  _rankScore: number;
  /** INTERNAL, never shown: share of the walk whose relevant details are known (0..1). */
  _confidence: number;
}

export interface Blocker {
  check: CheckId;
  /** True when the place is blocked only because the detail is not checked (cautious mode). */
  unknown: boolean;
  reason: Reason;
  at: LngLat;
  segment: SegmentRef | null;
}

export interface NoRoute {
  /** plan_no_route_* reasons, VOICE §5.2 "Why? for no route". */
  reasons: Reason[];
  blockers: Blocker[];
  /** Closest point the walker can reach within their limits, and how far it is from the destination. */
  closest: (LngLat & { distanceToDestinationM: number; street?: string }) | null;
  /** True when switching "When details are missing" to "Be hopeful" would find a route. */
  hopefulWouldWork: boolean;
}

export interface RouteRequest {
  from: LngLat;
  to: LngLat;
  profile: Profile;
  avoid?: AvoidOverride[];
}

export interface RouteResult {
  routes: Route[];
  unreachable?: NoRoute;
  /** Why no route could start: the point is not near any walkable street in the published data. */
  error?: 'no_data_at_start' | 'no_data_at_destination' | 'too_far' | 'passage_unverified';
}

export interface DetailLine {
  check: CheckId;
  state: CheckState;
  reason: Reason;
}

export interface SegmentExplanation {
  segment: SegmentRef;
  name: string | null;
  kind: string;
  lengthM: number;
  /** "Fits you" / "Blocked for you" / "Not checked yet" (app_icon_state_*). */
  state: 'fits' | 'blocked' | 'not_checked';
  avoidedByYou: boolean;
  /** The router will not use it for this profile (a known barrier, your own avoid, or an unknown in cautious mode). */
  excluded: boolean;
  details: DetailLine[];
  /** YYYYMMDD of the map data (shown only behind More info as a plain date). */
  extractDate: number;
}

export interface WhyNot {
  /** blocked = excluded by a hard limit; avoided_by_you = personal override; costlier = allowed but avoided for cost. */
  verdict: 'blocked' | 'avoided_by_you' | 'costlier' | 'fits';
  reasons: Reason[];
  explanation: SegmentExplanation;
}
