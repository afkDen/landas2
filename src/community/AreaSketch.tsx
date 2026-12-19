/**
 * A drawing of a mapathon's streets, in the atlas style (DESIGN.md §1, §11): ink lines on paper, the streets that
 * are done in indigo, the ones that still need a person dashed. No map tiles and no MapLibre: it is drawn from the
 * same street lines the checklist uses, so it costs nothing extra and works without signal.
 * The one street being checked is inked from start to end once (the app's signature move, DESIGN.md §9).
 */
import { memo } from 'react';
import type { BBox } from './split';

export type SketchState = 'done' | 'todo' | 'mine' | 'context';
export type SketchLine = { key: string; line: Array<[number, number]>; state: SketchState };

const W = 1000;

function projector([w, s, e, n]: BBox) {
  const k = Math.cos((((s + n) / 2) * Math.PI) / 180);
  const spanX = (e - w) * k;
  const spanY = n - s;
  const scale = W / Math.max(spanX, spanY);
  return {
    width: spanX * scale,
    height: spanY * scale,
    at: ([lon, lat]: [number, number]): [number, number] => [(lon - w) * k * scale, (n - lat) * scale],
  };
}

/**
 * The part of the area worth drawing: the streets themselves, not the whole box the organiser chose (a box that is
 * mostly park would leave a large empty frame). Kept between 2:3 and 3:2 so the drawing never turns into a sliver.
 */
function extentOf(bbox: BBox, lines: SketchLine[], current?: Array<[number, number]>): BBox {
  const pts = [...lines.flatMap((l) => l.line), ...(current ?? [])];
  if (!pts.length) return bbox;
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [lon, lat] of pts) {
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  const k = Math.cos((((s + n) / 2) * Math.PI) / 180);
  // At least about 60 m across, so one short street is not blown up to fill the page.
  let x = Math.max((e - w) * k, 0.00055);
  let y = Math.max(n - s, 0.00055);
  x = Math.max(x, (y * 2) / 3);
  y = Math.max(y, (x * 2) / 3);
  const [cx, cy] = [(w + e) / 2, (s + n) / 2];
  return [cx - x / k / 2, cy - y / 2, cx + x / k / 2, cy + y / 2];
}

const path = (pts: Array<[number, number]>) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

export const AreaSketch = memo(function AreaSketch({
  bbox,
  lines,
  current,
  label,
}: {
  bbox: BBox;
  lines: SketchLine[];
  /** The street being checked, drawn heavy with a start dot and an end square. */
  current?: Array<[number, number]>;
  label: string;
}) {
  const p = projector(extentOf(bbox, lines, current));
  const pad = 40;
  const order: SketchState[] = ['context', 'todo', 'mine', 'done'];
  const sorted = [...lines].sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
  const cur = current?.map(p.at);
  return (
    <svg
      className="sketch"
      viewBox={`${-pad} ${-pad} ${p.width + pad * 2} ${p.height + pad * 2}`}
      role="img"
      aria-label={label}
      preserveAspectRatio="xMidYMid meet"
    >
      <rect className="sketch-frame" x={-pad / 2} y={-pad / 2} width={p.width + pad} height={p.height + pad} rx="6" />
      {sorted.map((l) => (
        <path key={l.key} className={`sketch-line sketch-${l.state}`} d={path(l.line.map(p.at))} />
      ))}
      {cur && cur.length > 1 && (
        <g className="sketch-current">
          <path className="sketch-casing" d={path(cur)} />
          <path className="sketch-ink" d={path(cur)} pathLength={1} />
          <circle className="sketch-start" cx={cur[0]![0]} cy={cur[0]![1]} r="16" />
          <rect className="sketch-end" x={cur[cur.length - 1]![0] - 14} y={cur[cur.length - 1]![1] - 14} width="28" height="28" rx="3" />
        </g>
      )}
    </svg>
  );
});
