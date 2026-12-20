/**
 * The pedestrian fit for the active profile, computed in the map style (DESIGN.md §10): each street of the
 * `pedestrian.pmtiles` layer `ways` is "fits", "likely", "blocked" or "unknown" for the profile, from its raw values and
 * `<attr>_state` properties (pipeline/maptiles/props.py; an absent property means unknown). The profile's limits
 * reach the style through MapLibre global state, so switching profile restyles without downloading tiles again.
 *
 * The rules mirror the router's cost model (src/routing/cost.ts): only a known value can violate a limit; an inferred value
 * is unknown and may exclude a way under a cautious safety check. A quiet unknown (no steps
 * mapped on a way) is never listed on its own.
 */
import type { ExpressionSpecification } from 'maplibre-gl';
import type { Profile } from '../routing/types';

export type Fit = 'fits' | 'likely' | 'blocked' | 'unknown';

/** Global-state values the fit expression reads. Numbers use -1 for "no limit". */
export interface FitState {
  fitStairs: boolean;
  fitMaxIncline: number;
  fitInclineMatters: boolean;
  fitMinWidth: number;
  fitSurfaceMatters: boolean;
  fitLitMatters: boolean;
  fitWheelchair: boolean;
  fitMaxKerb: number;
  fitCritical: string;
  fitCheckSteps: boolean;
  /** The profile has limits, so the map tints checked walk lines that fit (DIRECTION.md §6.3: Standard shows none). */
  fitTint: boolean;
}

export const DEFAULT_FIT_STATE: FitState = {
  fitStairs: true, fitMaxIncline: -1, fitInclineMatters: false, fitMinWidth: -1, fitSurfaceMatters: false,
  fitLitMatters: false, fitWheelchair: false, fitMaxKerb: -1, fitCritical: '', fitCheckSteps: false,
  fitTint: false,
};

/** The style's global state for a profile (limits and the preferences that make a detail matter). */
export function fitStateFor(p: Profile): FitState {
  const l = p.limits;
  return {
    fitStairs: l.stairsAllowed.value,
    fitMaxIncline: l.maxInclinePermille.value ?? -1,
    fitInclineMatters: l.maxInclinePermille.value !== null || p.prefs.gentleInclinePermille !== null,
    fitMinWidth: l.minWidthCm.value ?? -1,
    fitSurfaceMatters: p.prefs.roughSurface >= 0.25,
    fitLitMatters: p.prefs.night,
    fitWheelchair: p.base === 'wheelchair',
    fitMaxKerb: l.maxKerbMm.value ?? -1,
    fitCritical: p.missingData === 'cautious' ? p.safetyCritical.join(',') : '',
    fitCheckSteps: p.safetyCritical.includes('steps'),
    fitTint: p.base !== 'standard' || !l.stairsAllowed.value || l.maxInclinePermille.value !== null
      || l.minWidthCm.value !== null || l.maxKerbMm.value !== null,
  };
}

const gs = (k: keyof FitState): ExpressionSpecification => ['global-state', k];
const get = (k: string): ExpressionSpecification => ['get', k];
const NOT_A_NUMBER = 1e9;
const asNumber = (k: string): ExpressionSpecification => ['to-number', get(k), NOT_A_NUMBER];
const isNumber = (k: string): ExpressionSpecification => ['all', ['has', k], ['!=', asNumber(k), NOT_A_NUMBER]];
const inferred = (attr: string): ExpressionSpecification => ['in', attr, ['to-string', ['coalesce', get('inferred'), '']]];

// Tile properties use the same millimetres and nominal curb types as the graph.
const kerbMm: ExpressionSpecification = [
  'case', isNumber('kerb_mm'), asNumber('kerb_mm'),
  ['match', get('kerb'), 'flush', 0, 'lowered', 15, 'rolled', 40, 'raised', 150, -1],
];
// A marked crossing alone says nothing about the height of its curbs.
const checkKerb: ExpressionSpecification = [
  'any', ['has', 'kerb'], ['has', 'kerb_mm'], ['in', get('kind'), ['literal', ['kerb', 'crossing']]],
];
const steps: ExpressionSpecification = ['any', ['==', get('kind'), 'steps'],
  ['all', ['==', get('steps'), 'yes'], ['!', inferred('steps')]]];

const unchecked = {
  incline: ['all', gs('fitInclineMatters'), ['any', ['!', isNumber('incline')], inferred('incline')]],
  width: ['all', ['>=', gs('fitMinWidth'), 0], ['any', ['!', isNumber('width')], inferred('width')]],
  kerb: ['all', ['>=', gs('fitMaxKerb'), 0], checkKerb, ['any', ['<', kerbMm, 0], inferred('kerb')]],
  steps: ['all', gs('fitCheckSteps'), ['!', steps], ['any', ['!=', get('steps'), 'no'], inferred('steps')]],
  surface: ['all', gs('fitSurfaceMatters'), ['any', ['!', ['has', 'surface']], inferred('surface')]],
  lit: ['all', gs('fitLitMatters'), ['any', ['!', ['has', 'lit']], inferred('lit')],
    ['!=', get('covered'), 'yes'], ['!=', get('structure'), 'indoor']],
  crossing: ['all', ['==', get('kind'), 'crossing'], ['any', inferred('crossing'),
    ['!', ['in', get('crossing'), ['literal', ['marked', 'unmarked', 'traffic_signals', 'prohibited']]]]]],
} satisfies Record<string, ExpressionSpecification>;

/** Known violations and the active profile's cautious exclusions outrank any paved hint. */
export const BLOCKED: ExpressionSpecification = [
  'any',
  ['all', ['!', gs('fitStairs')], steps],
  ['all', ['>=', gs('fitMaxIncline'), 0], ['!', unchecked.incline], ['>', ['abs', asNumber('incline')], gs('fitMaxIncline')]],
  ['all', ['>=', gs('fitMinWidth'), 0], ['!', unchecked.width], ['<', asNumber('width'), gs('fitMinWidth')]],
  ['all', ['>=', gs('fitMaxKerb'), 0], checkKerb, ['!', inferred('kerb')], ['>', kerbMm, gs('fitMaxKerb')]],
  ['==', get('smoothness'), 'impassable'],
  ['all', ['!', gs('fitStairs')], ['in', ['coalesce', get('smoothness'), ''], ['literal', ['horrible', 'very_horrible']]]],
  ['all', ['==', get('crossing'), 'prohibited'], ['!', inferred('crossing')]],
  ['==', get('access'), 'no'],
  ['all', gs('fitWheelchair'), ['==', get('wheelchair'), 'no']],
  ...Object.entries(unchecked).map(([check, expr]): ExpressionSpecification =>
    ['all', ['in', check, ['to-string', gs('fitCritical')]], expr]),
];

export const UNKNOWN: ExpressionSpecification = ['any', ...Object.values(unchecked)];

// A map hint only. Inferred paving can suggest a path, never satisfy a hard limit.
const sidewalk = (side: string): ExpressionSpecification =>
  ['in', get(side), ['literal', ['yes', 'separate', 'some_side']]];

export const LIKELY: ExpressionSpecification = [
  'all',
  ['any', gs('fitInclineMatters'), ['>=', gs('fitMinWidth'), 0], gs('fitSurfaceMatters')],
  ['==', get('surface'), 'paved'],
  ['!=', get('surface_state'), 'bad'],
  ['!=', get('incline_state'), 'bad'],
  ['!=', get('may_be_steep'), 'yes'],
  ['!=', get('may_be_steep'), true],
  ['!=', get('may_be_steep'), 1],
  ['any', ['!', ['has', 'incline']], isNumber('incline')],
  ['any',
    ['in', get('kind'), ['literal', ['footway', 'sidewalk', 'pedestrian', 'crossing']]],
    sidewalk('sidewalk_left'), sidewalk('sidewalk_right'),
  ],
];

export const FIT: ExpressionSpecification = [
  'case', BLOCKED, 'blocked', ['!', UNKNOWN], 'fits', LIKELY, 'likely', 'unknown',
];

export const fitIs = (fit: Fit): ExpressionSpecification => ['==', FIT, fit];
