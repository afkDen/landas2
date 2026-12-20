import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { m } from '../i18n';

/**
 * The phone's map sheet (DIRECTION.md §2): a non-modal surface over the map with three rest points. Peek shows the
 * search field and a first row, half is the default, full is for typing and long pages. The handle is a button that
 * steps between rest points ("Show more" / "Show less"); it can also be dragged, and a quick flick picks the next rest
 * point in that direction. Escape inside the sheet lowers it one step. Snaps take 260 ms; reduced motion makes them
 * instant (base.css). The sheet tells its container its height through `--sheet-h`, so the map controls ride above it.
 */
export type SheetRest = 'peek' | 'half' | 'full';
const ORDER: SheetRest[] = ['peek', 'half', 'full'];
const HEIGHT: Record<SheetRest, string> = { peek: 'var(--sheet-peek)', half: '48%', full: '100%' };

export interface SheetProps {
  label: string;
  children: ReactNode;
  /** Pinned under the scrolling body: the one primary action of the screen. */
  foot?: ReactNode;
  rest?: SheetRest;
  onRest?: (rest: SheetRest) => void;
  defaultRest?: SheetRest;
}

export function Sheet({ label, children, foot, rest: controlled, onRest, defaultRest = 'half' }: SheetProps) {
  const [own, setOwn] = useState<SheetRest>(defaultRest);
  const rest = controlled ?? own;
  const ref = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; h: number; t: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  const go = (next: SheetRest) => {
    if (!controlled) setOwn(next);
    onRest?.(next);
  };

  useLayoutEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    parent.style.setProperty('--sheet-h', HEIGHT[rest]);
    parent.dataset.sheet = rest;
    return () => {
      parent.style.removeProperty('--sheet-h');
      delete parent.dataset.sheet;
    };
  }, [rest]);

  /** Rest points in pixels, read from the live layout (they follow text size and the screen). */
  const snaps = (): Record<SheetRest, number> => {
    const el = ref.current!;
    const parentH = el.parentElement?.clientHeight ?? window.innerHeight;
    const max = parseFloat(getComputedStyle(el).maxHeight) || parentH;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return { peek: Math.min(14.75 * rem, max), half: Math.min(parentH * 0.48, max), full: max };
  };

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (!e.isPrimary || e.button !== 0 || !ref.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, h: ref.current.getBoundingClientRect().height, t: e.timeStamp, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || !el) return;
    const dy = d.y - e.clientY;
    if (!d.moved && Math.abs(dy) < 6) return;
    d.moved = true;
    el.dataset.dragging = '';
    const { peek, full } = snaps();
    el.style.height = `${Math.max(peek * 0.6, Math.min(full, d.h + dy))}px`;
  };
  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    const el = ref.current;
    drag.current = null;
    if (!d || !el || !d.moved) return;
    suppressClick.current = true;
    delete el.dataset.dragging;
    const h = el.getBoundingClientRect().height;
    el.style.height = '';
    const s = snaps();
    const velocity = (d.y - e.clientY) / Math.max(1, e.timeStamp - d.t); // px per ms, up is positive
    const i = ORDER.indexOf(rest);
    let next: SheetRest;
    if (Math.abs(velocity) > 0.5) next = ORDER[Math.max(0, Math.min(2, i + Math.sign(velocity)))]!;
    else next = ORDER.reduce((best, r) => (Math.abs(s[r] - h) < Math.abs(s[best] - h) ? r : best), rest);
    go(next);
  };

  const cycle = () => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    go(rest === 'full' ? 'half' : ORDER[ORDER.indexOf(rest) + 1]!);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape' || rest === 'peek') return;
    const t = e.target as HTMLElement;
    if (t.closest('[role="dialog"], dialog')) return;
    e.stopPropagation();
    go(ORDER[ORDER.indexOf(rest) - 1]!);
  };

  return (
    <section ref={ref} className="r2-sheet" aria-label={label} data-rest={rest} onKeyDown={onKeyDown}>
      <button
        type="button"
        className="r2-sheet-grab"
        aria-label={rest === 'full' ? m.shell_sheet_less() : m.shell_sheet_more()}
        onClick={cycle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null;
          if (ref.current) {
            delete ref.current.dataset.dragging;
            ref.current.style.height = '';
          }
        }}
      />
      <div className="r2-sheet-body">{children}</div>
      {foot && <div className="r2-sheet-foot">{foot}</div>}
    </section>
  );
}
