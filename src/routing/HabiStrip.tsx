import { useId, useMemo, useRef, useState } from 'react';
import { m } from '../i18n';
import { formatDistance } from '../i18n/format';
import { buildHabiStrip, type HabiCell } from './habi';
import type { LngLat, Route, SegmentRef } from './types';

function habiHazard(cell: HabiCell): 'steps' | 'steep' | 'rough' | null {
  if (cell.steepness === 'steps') return 'steps';
  if (cell.steepness === 'steep') return 'steep';
  if (cell.surface === 'rough') return 'rough';
  return null;
}

function habiDetail(cell: HabiCell): string {
  const parts: string[] = [];
  if (cell.steepness === 'steps') parts.push(m.planner_habi_steps());
  else if (cell.steepness === 'steep') parts.push(m.planner_habi_steep());
  if (cell.surface === 'rough') parts.push(m.planner_habi_rough());
  if (parts.length > 0) return parts.join(' ');
  if (cell.steepness === 'flat' && cell.surface === 'smooth') return m.planner_habi_flat();
  if (cell.steepness === 'flat') return `${m.map_street_why_incline_ok()} ${m.map_street_why_surface_unknown()}`;
  if (cell.surface === 'smooth') return `${m.map_street_why_surface_ok()} ${m.map_street_why_incline_unknown()}`;
  return m.planner_habi_unknown();
}

/** Slope and ground along the walk as one strip to slide a finger over; the map shows the part it is on. */
export function HabiStrip({
  route,
  onFocusCell,
  onInspectCell,
}: {
  route: Route;
  onFocusCell?: (at: LngLat | null) => void;
  onInspectCell?: (target: { at: LngLat; segment: SegmentRef }) => void;
}) {
  const cells = useMemo(() => buildHabiStrip(route), [route]);
  const [activeIdx, setActiveIdx] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const hintId = useId();
  const labelId = useId();

  if (cells.length === 0) return null;

  const safeIdx = Math.min(activeIdx, cells.length - 1);
  const activeCell = cells[safeIdx]!;
  const distance = formatDistance(activeCell.midM);
  const where = activeCell.street
    ? m.planner_habi_where({ distance, street: activeCell.street })
    : m.planner_habi_where_unnamed({ distance });
  const readout = `${where} ${habiDetail(activeCell)}`;

  const activate = (next: number) => {
    const clamped = Math.max(0, Math.min(cells.length - 1, next));
    setActiveIdx(clamped);
    const cell = cells[clamped];
    if (cell) onFocusCell?.(cell.at);
  };

  const pickFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(0.999999, (clientX - rect.left) / rect.width));
    activate(Math.floor(ratio * cells.length));
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        event.preventDefault();
        activate(safeIdx + 1);
        return;
      case 'ArrowLeft':
      case 'ArrowDown':
        event.preventDefault();
        activate(safeIdx - 1);
        return;
      case 'Home':
        event.preventDefault();
        activate(0);
        return;
      case 'End':
        event.preventDefault();
        activate(cells.length - 1);
        return;
      case 'PageUp':
        event.preventDefault();
        activate(safeIdx + Math.max(1, Math.round(cells.length / 5)));
        return;
      case 'PageDown':
        event.preventDefault();
        activate(safeIdx - Math.max(1, Math.round(cells.length / 5)));
        return;
    }
  };

  return (
    <div className="habi" role="group" aria-labelledby={labelId}>
      <div className="habi-head">
        <span id={labelId} className="habi-label">
          {m.planner_habi_label()}
        </span>
        <span id={hintId} className="habi-hint">
          {m.planner_habi_hint()}
        </span>
      </div>
      <div
        ref={trackRef}
        className="habi-track"
        role="slider"
        tabIndex={0}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        aria-valuemin={0}
        aria-valuemax={cells.length - 1}
        aria-valuenow={safeIdx}
        aria-valuetext={readout}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button > 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          dragging.current = true;
          pickFromClientX(event.clientX);
        }}
        onPointerMove={(event) => {
          if (!dragging.current) return;
          pickFromClientX(event.clientX);
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
        onKeyDown={onKeyDown}
      >
        {cells.map((cell, i) => {
          const hazard = habiHazard(cell);
          return (
            <span
              key={cell.index}
              className="habi-cell"
              data-known={cell.known ? 'true' : 'false'}
              data-hazard={hazard ?? undefined}
              data-active={i === safeIdx ? 'true' : undefined}
            />
          );
        })}
      </div>
      <div className="habi-foot">
        <p className="habi-readout" aria-live="off">
          {readout}
        </p>
        {onInspectCell && (
          <button
            type="button"
            className="r2-link habi-inspect"
            onClick={() => {
              onFocusCell?.(activeCell.at);
              onInspectCell({ at: activeCell.at, segment: activeCell.segment });
            }}
          >
            {m.planner_habi_inspect()}
          </button>
        )}
      </div>
    </div>
  );
}
