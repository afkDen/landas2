/**
 * The five base profiles of SPEC AC5, as data. Every hard limit names its source in src/profiles/standards.json
 * (ADR-4); the profile screens show each limit in plain words with that source behind More info.
 * Soft preferences (`prefs`) are internal costs; they never exclude a street.
 *
 * Default "When details are missing" is optimistic ("Be hopeful") for every base profile: the 2026-12-13 spike found
 * sidewalk, lighting and curb details missing on most streets outside a few Manila districts, so a cautious default
 * would refuse most routes. Unknowns still cost extra and are always listed (docs/DECISIONS.md, routing).
 */
import standards from '../profiles/standards.json';
import type { BaseProfileId, HardLimits, Profile, SourceRef } from './types';

type Standards = typeof standards.standards;

/** Plain number of a standard item, so profiles stay in step with standards.json. */
function std<S extends keyof Standards>(standard: S, item: keyof Standards[S]['items'] & string): SourceRef {
  if (!(item in standards.standards[standard].items)) throw new Error(`unknown standard item ${standard}.${item}`);
  return { standard, item };
}

const NO_LIMIT = std('landas', 'no_limit');

function limits(l: {
  incline: [number | null, SourceRef];
  width: [number | null, SourceRef];
  kerb: [number | null, SourceRef];
  stairs: [boolean, SourceRef];
  speed: [number, SourceRef];
}): HardLimits {
  return {
    maxInclinePermille: { value: l.incline[0], source: l.incline[1] },
    minWidthCm: { value: l.width[0], source: l.width[1] },
    maxKerbMm: { value: l.kerb[0], source: l.kerb[1] },
    stairsAllowed: { value: l.stairs[0], source: l.stairs[1] },
    speedMps: { value: l.speed[0], source: l.speed[1] },
  };
}

export const BASE_PROFILES: Readonly<Record<BaseProfileId, Profile>> = {
  wheelchair: {
    id: 'wheelchair',
    base: 'wheelchair',
    nameKey: 'profile_base_wheelchair_name',
    limits: limits({
      incline: [83, std('landas', 'wheelchair_max_slope')],
      width: [90, std('bp344_2024', 'obstruction_clearance')],
      kerb: [19, std('bp344_2024', 'dropped_curb_lip')],
      stairs: [false, std('landas', 'stairs_policy')],
      speed: [1.0, std('landas', 'wheelchair_speed')],
    }),
    missingData: 'optimistic',
    safetyCritical: ['kerb'],
    prefs: {
      gentleInclinePermille: 50,
      stepsPenaltyM: 0,
      crossingPenaltyM: { signals: 10, marked: 15, unmarked: 40, unknown: 25 },
      roadWeight: 1,
      night: false,
      roughSurface: 0.6,
      caresAboutKerbs: true,
    },
  },
  cane_senior: {
    id: 'cane_senior',
    base: 'cane_senior',
    nameKey: 'profile_base_cane_senior_name',
    limits: limits({
      incline: [null, NO_LIMIT],
      width: [null, NO_LIMIT],
      kerb: [null, NO_LIMIT],
      stairs: [true, std('landas', 'stairs_policy')],
      speed: [0.9, std('mutcd', 'walking_speed_slower')],
    }),
    missingData: 'optimistic',
    safetyCritical: ['crossing'],
    prefs: {
      gentleInclinePermille: 50,
      stepsPenaltyM: 60,
      crossingPenaltyM: { signals: 10, marked: 20, unmarked: 60, unknown: 35 },
      roadWeight: 1,
      night: false,
      roughSurface: 0.3,
      caresAboutKerbs: false,
    },
  },
  blind_low_vision: {
    id: 'blind_low_vision',
    base: 'blind_low_vision',
    nameKey: 'profile_base_blind_low_vision_name',
    limits: limits({
      incline: [null, NO_LIMIT],
      width: [null, NO_LIMIT],
      kerb: [null, NO_LIMIT],
      stairs: [true, std('landas', 'stairs_policy')],
      speed: [1.0, std('landas', 'blind_speed')],
    }),
    missingData: 'optimistic',
    safetyCritical: ['crossing'],
    prefs: {
      gentleInclinePermille: null,
      stepsPenaltyM: 25,
      crossingPenaltyM: { signals: 5, marked: 25, unmarked: 90, unknown: 45 },
      roadWeight: 1,
      night: false,
      roughSurface: 0.2,
      caresAboutKerbs: false,
    },
  },
  ligtas_night: {
    id: 'ligtas_night',
    base: 'ligtas_night',
    nameKey: 'profile_base_ligtas_night_name',
    limits: limits({
      incline: [null, NO_LIMIT],
      width: [null, NO_LIMIT],
      kerb: [null, NO_LIMIT],
      stairs: [true, std('landas', 'stairs_policy')],
      speed: [1.2, std('mutcd', 'walking_speed_normal')],
    }),
    missingData: 'optimistic',
    safetyCritical: [],
    prefs: {
      gentleInclinePermille: null,
      stepsPenaltyM: 10,
      crossingPenaltyM: { signals: 0, marked: 5, unmarked: 20, unknown: 10 },
      roadWeight: 0.5,
      night: true,
      roughSurface: 0.1,
      caresAboutKerbs: false,
    },
  },
  standard: {
    id: 'standard',
    base: 'standard',
    nameKey: 'profile_base_standard_name',
    limits: limits({
      incline: [null, NO_LIMIT],
      width: [null, NO_LIMIT],
      kerb: [null, NO_LIMIT],
      stairs: [true, std('landas', 'stairs_policy')],
      speed: [1.2, std('mutcd', 'walking_speed_normal')],
    }),
    missingData: 'optimistic',
    safetyCritical: [],
    prefs: {
      gentleInclinePermille: null,
      stepsPenaltyM: 5,
      crossingPenaltyM: { signals: 0, marked: 2, unmarked: 10, unknown: 5 },
      roadWeight: 0.4,
      night: false,
      roughSurface: 0.05,
      caresAboutKerbs: false,
    },
  },
};

export interface ProfileChanges {
  id?: string;
  missingData?: Profile['missingData'];
  /** Values only; a changed limit's source becomes "your setting" (`{ standard: 'user', item }`). */
  limits?: Partial<{ [K in keyof HardLimits]: HardLimits[K]['value'] }>;
}

/** A named custom profile: a base profile with the walker's own limits (profiles stores these on the device). */
export function makeProfile(base: BaseProfileId, changes: ProfileChanges = {}): Profile {
  const b = BASE_PROFILES[base];
  const profile = structuredClone(b);
  profile.id = changes.id ?? b.id;
  profile.missingData = changes.missingData ?? b.missingData;
  const limits = profile.limits;
  for (const k of Object.keys(limits) as (keyof HardLimits)[]) {
    const value = changes.limits?.[k];
    if (value === undefined || value === limits[k].value) continue;
    limits[k].value = value;
    limits[k].source = { standard: 'user', item: k };
  }
  // A saved copy can contain every default. Only personal restrictions expand the sparse-data policy.
  const checks = new Set(profile.safetyCritical);
  if (limits.maxInclinePermille.value !== null && limits.maxInclinePermille.source.standard === 'user') checks.add('incline');
  if (limits.minWidthCm.value !== null && limits.minWidthCm.source.standard === 'user') checks.add('width');
  if (!limits.stairsAllowed.value && limits.stairsAllowed.source.standard === 'user') checks.add('steps');
  profile.prefs.caresAboutKerbs = limits.maxKerbMm.value !== null;
  if (profile.prefs.caresAboutKerbs) checks.add('kerb');
  else checks.delete('kerb');
  if (profile.prefs.night && profile.id !== b.id) checks.add('lit');
  profile.safetyCritical = [...checks];
  return profile;
}

/** Stable key for caching per-profile cost tables. */
export function profileKey(p: Profile): string {
  const l = p.limits;
  return [
    p.base, l.maxInclinePermille.value, l.minWidthCm.value, l.maxKerbMm.value, l.stairsAllowed.value, p.missingData,
    p.safetyCritical.join('+'), JSON.stringify(p.prefs),
  ].join('|');
}
