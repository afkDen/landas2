/**
 * Crossings mapped only as a spot on the road (most of them outside Metro Manila). The archive has no line for these,
 * so the map would show nothing a walker could find. This lays one across the road at that spot: the direction comes
 * from the road itself, the length from its width, the paint from what the crossing says. Pure; MapView feeds the
 * result to the `crossings` source and street.ts draws it like any other crossing.
 */
import { distanceM } from '../places/data';
import { type Props, type StreetFeature, type StreetGeometry, closestPoint, linesOf, streetKind } from './inspect';

/** Road classes in metres, the same as street.ts ROAD_WIDTH_M draws. */
const CLASS_M: Record<string, number> = {
  motorway: 14, trunk: 14, primary: 12, secondary: 10.5, tertiary: 9, service: 4, track: 3,
};
const M_PER_DEG = 111_320;
/** How far a crossing's spot may sit from the line it belongs to. */
const ON_LINE_M = 3;

function roadWidthM(p: Props): number {
  const cm = Number(p.road_width);
  if (cm > 0 && !String(p.inferred ?? '').includes('road_width')) return Math.max(2, Math.min(40, cm / 100));
  const lanes = Number(p.lanes);
  return lanes > 0 ? lanes * 3.2 + 0.8 : CLASS_M[String(p.kind)] ?? 6;
}

/** A line over the road at a spot on it, one step past each edge; null when no road runs there. */
export function acrossRoad(features: readonly StreetFeature[], [lon, lat]: [number, number]): StreetGeometry | null {
  const k = Math.cos((lat * Math.PI) / 180);
  let best: { d: number; ux: number; uy: number; props: Props } | null = null;
  for (const f of features) {
    if (f.layer !== 'ways' || streetKind(f.layer, f.props) !== 'road') continue;
    for (const line of linesOf(f.geometry)) {
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1]!, line[i]!];
        const at = closestPoint({ type: 'LineString', coordinates: [a, b] }, { lon, lat });
        const d = Math.hypot((at.lon - lon) * k, at.lat - lat) * M_PER_DEG;
        const [dx, dy] = [(b[0] - a[0]) * k, b[1] - a[1]];
        const len = Math.hypot(dx, dy);
        if (d < 1.5 && len && (!best || d < best.d)) best = { d, ux: dx / len, uy: dy / len, props: f.props };
      }
    }
  }
  if (!best) return null;
  const half = (roadWidthM(best.props) / 2 + 0.8) / M_PER_DEG;
  const [ex, ey] = [(-best.uy * half) / k, best.ux * half];
  return { type: 'LineString', coordinates: [[lon - ex, lat - ey], [lon + ex, lat + ey]] };
}

/** One line for every crossing that is mapped only as a spot. */
export function spotCrossings(features: readonly StreetFeature[]): StreetFeature[] {
  const crossings = features.filter((f) => streetKind(f.layer, f.props) === 'crossing');
  const lines = crossings.filter((f) => f.geometry.type !== 'Point');
  const roads = features.filter((f) => f.layer === 'ways' && streetKind(f.layer, f.props) === 'road');
  const seen = new Set<string>();
  const out: StreetFeature[] = [];
  for (const f of crossings) {
    if (f.geometry.type !== 'Point' || f.props.crossing === 'prohibited') continue;
    const [lon, lat] = f.geometry.coordinates as [number, number];
    const key = `${lon.toFixed(5)},${lat.toFixed(5)}`;
    // Tiles repeat what lies on their shared edge.
    if (seen.has(key)) continue;
    seen.add(key);
    const at = { lon, lat };
    if (lines.some((l) => distanceM(closestPoint(l.geometry, at), at) < ON_LINE_M)) continue;
    const geometry = acrossRoad(roads, [lon, lat]);
    if (geometry) out.push({ layer: 'ways', props: { ...f.props, kind: 'crossing' }, geometry });
  }
  return out;
}

/** The whole crossing a pick belongs to, as lines: the ways through its spot, or a line laid over the road. */
export function crossingShape(features: readonly StreetFeature[], g: StreetGeometry): StreetGeometry {
  const lines = features.filter((f) => f.geometry.type !== 'Point' && streetKind(f.layer, f.props) === 'crossing');
  const touches = (line: StreetGeometry, spot: [number, number]) => {
    const at = { lon: spot[0], lat: spot[1] };
    return distanceM(closestPoint(line, at), at) < ON_LINE_M;
  };
  const spot = g.type === 'Point'
    ? (g.coordinates as [number, number])
    : features.find((f) => f.geometry.type === 'Point' && streetKind(f.layer, f.props) === 'crossing' && touches(g, f.geometry.coordinates as [number, number]))
        ?.geometry.coordinates as [number, number] | undefined;
  if (!spot) return g;
  const parts = lines.filter((l) => touches(l.geometry, spot)).flatMap((l) => linesOf(l.geometry));
  const unique = [...new Map(parts.map((l) => [JSON.stringify(l), l])).values()];
  if (unique.length) return { type: 'MultiLineString', coordinates: unique };
  return g.type === 'Point' ? acrossRoad(features, spot) ?? g : g;
}
