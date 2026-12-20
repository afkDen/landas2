/** Zoom expressions shared by the base style (style.ts) and the pedestrian layers (street.ts). */
import type { ExpressionSpecification } from 'maplibre-gl';

type Interp = ExpressionSpecification;
/** A zoom curve (zoom expressions must stay top-level, so scale and offset are applied to the stops). */
export const zoomInterp = (stops: Array<[number, number]>, k = 1, add = 0): Interp =>
  ['interpolate', ['linear'], ['zoom'], ...stops.flatMap(([z, v]) => [z, v * k + add])] as Interp;

/**
 * Width in pixels for a real width in metres at Manila's latitude (px = m × 2^(z−16) / 2.31), never thinner than `min`
 * px. One top-level exponential interpolation (MapLibre allows only one zoom curve per expression), so any addition is
 * folded into the stops (`add`). Below z12 the line keeps its minimum width.
 */
export function metres(m: ExpressionSpecification | number, min: number, add: (z: number) => number = () => 0, floor = true): Interp {
  const scaled = (z: number) => ['*', m, 2 ** (z - 16) / 2.31];
  const at = (z: number) => ['+', add(z), floor ? ['max', min, scaled(z)] : scaled(z)];
  return ['interpolate', ['exponential', 2], ['zoom'], 12, floor ? min + add(12) : 0, 15, at(15), 22, at(22)] as unknown as Interp;
}
