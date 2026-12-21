/** The shape of the walk as a small drawing: start dot, the line, the place's pin. No map needed. */
export function RouteSketch({ geometry, label }: { geometry: Array<[number, number]>; label: string }) {
  if (geometry.length < 2) return null;
  const W = 320;
  const H = 120;
  const pad = 14;
  const k = Math.cos((geometry[0]![1] * Math.PI) / 180);
  const xs = geometry.map(([x]) => x * k);
  const ys = geometry.map(([, y]) => y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((W - 2 * pad) / Math.max(maxX - minX, 1e-9), (H - 2 * pad) / Math.max(maxY - minY, 1e-9));
  const ox = (W - (maxX - minX) * scale) / 2;
  const oy = (H - (maxY - minY) * scale) / 2;
  const pts = geometry.map(([x, y]) => [ox + (x * k - minX) * scale, H - (oy + (y - minY) * scale)] as const);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const [sx, sy] = pts[0]!;
  const [ex, ey] = pts[pts.length - 1]!;
  return (
    <svg className="plc-sketch" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
      <path d={d} className="plc-sketch-casing" />
      <path d={d} className="plc-sketch-line" />
      <circle cx={sx} cy={sy} r="6" className="plc-sketch-start" />
      <circle cx={ex} cy={ey} r="7" className="plc-sketch-end" />
    </svg>
  );
}
