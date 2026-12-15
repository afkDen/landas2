/**
 * The pedestrian fit for the active profile, computed in the map style (DESIGN.md §10): each street of the
 * `pedestrian.pmtiles` layer `ways` is "fits", "likely", "blocked" or "unknown" for the profile, from its raw values and
 * `<attr>_state` properties (pipeline/maptiles/props.py; an absent property means unknown). The profile's limits
 * reach the style through MapLibre global state, so switching profile restyles without downloading tiles again.
 *
 * The rules mirror the router's cost model (src/routing/cost.ts): only a known value can block; an inferred value
 * is unknown; a detail counts only when the profile has a limit or preference for it; a quiet unknown (no steps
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
}

export const DEFAULT_FIT_STATE: FitState = {
  fitStairs: true, fitMaxIncline: -1, fitInclineMatters: false, fitMinWidth: -1, fitSurfaceMatters: false,
  fitLitMatters: false, fitWheelchair: false,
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
  };
}

const gs = (k: keyof FitState): ExpressionSpecification => ['global-state', k];
const get = (k: string): ExpressionSpecification => ['get', k];
const NOT_A_NUMBER = 1e9;
const asNumber = (k: string): ExpressionSpecification => ['to-number', get(k), NOT_A_NUMBER];
const isNumber = (k: string): ExpressionSpecification => ['all', ['has', k], ['!=', asNumber(k), NOT_A_NUMBER]];
const inferred = (attr: string): ExpressionSpecification => ['in', attr, ['to-string', ['coalesce', get('inferred'), '']]];

/** True when a known value breaks one of the profile's hard limits. */
export const BLOCKED: ExpressionSpecification = [
  'any',
  ['all', ['!', gs('fitStairs')], ['any', ['==', get('kind'), 'steps'], ['==', get('steps'), 'yes']]],
  ['all', ['>=', gs('fitMaxIncline'), 0], isNumber('incline'), ['>', ['abs', asNumber('incline')], gs('fitMaxIncline')]],
  ['all', ['>=', gs('fitMinWidth'), 0], isNumber('width'), ['!', inferred('width')], ['<', asNumber('width'), gs('fitMinWidth')]],
  ['==', get('smoothness'), 'impassable'],
  ['all', ['!', gs('fitStairs')], ['in', ['coalesce', get('smoothness'), ''], ['literal', ['horrible', 'very_horrible']]]],
  ['==', get('crossing'), 'prohibited'],
  ['==', get('access'), 'no'],
  ['all', gs('fitWheelchair'), ['==', get('wheelchair'), 'no']],
];

/** True when a detail the profile needs is not known (or only inferred). */
export const UNKNOWN: ExpressionSpecification = [
  'any',
  ['all', gs('fitInclineMatters'), ['!', isNumber('incline')]],
  ['all', ['>=', gs('fitMinWidth'), 0], ['any', ['!', isNumber('width')], inferred('width')]],
  ['all', gs('fitSurfaceMatters'), ['any', ['!', ['has', 'surface']], inferred('surface')]],
  ['all', gs('fitLitMatters'), ['!', ['has', 'lit']], ['!=', get('covered'), 'yes'], ['!=', get('structure'), 'indoor']],
  ['all', ['==', get('kind'), 'crossing'], ['!', ['has', 'crossing']]],
];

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
