import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { m } from '../../i18n';
import { pad, type Box } from './boxes';
import { applyCover, coverSource, encodePhoto, maskBox, maskStroke } from './scrub';

type Point = { x: number; y: number };
type Stroke = Point[];

/**
 * The required check before a photo can be used (AC14): faces the phone found are already covered, and the walker
 * paints a cover over anything else that shows who someone is (a missed face, a plate number). Works with a finger,
 * a mouse or the keyboard (arrow keys move the brush, Space paints). Nothing is sent from here: the covered copy is
 * re-encoded and saved on the phone with the pin.
 */
export function PhotoCheck({
  photo,
  faces,
  onUse,
  onDrop,
}: {
  photo: HTMLCanvasElement;
  /** Faces found on the phone; null when the search could not run. */
  faces: Box[] | null;
  onUse: (blob: Blob) => Promise<void>;
  onDrop: () => void;
}) {
  const display = useRef<HTMLCanvasElement>(null);
  const live = useRef<Stroke | null>(null);
  const frame = useRef(0);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [cursor, setCursor] = useState<Point>({ x: photo.width / 2, y: photo.height / 2 });
  const [focused, setFocused] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const help = useId();
  const confirmId = useId();
  const radius = Math.max(12, Math.round(Math.max(photo.width, photo.height) * 0.035));
  const cover = useMemo(() => coverSource(photo), [photo]);
  const covers = useMemo(() => (faces ?? []).map((f) => pad(f, photo.width, photo.height)), [faces, photo]);

  const layer = useRef<HTMLCanvasElement | null>(null);
  const work = useRef<HTMLCanvasElement | null>(null);

  /** The committed cover mask: found faces plus every finished stroke. */
  function buildMask(list: Stroke[]): HTMLCanvasElement {
    const mask = document.createElement('canvas');
    mask.width = photo.width;
    mask.height = photo.height;
    for (const box of covers) maskBox(mask, box);
    for (const stroke of list) {
      for (let i = 0; i < stroke.length; i++) maskStroke(mask, stroke[Math.max(0, i - 1)]!, stroke[i]!, radius);
    }
    return mask;
  }
  function composite(list: Stroke[]): HTMLCanvasElement {
    return applyCover(photo, cover, buildMask(list));
  }

  /** Paints the preview from a mask, reusing one layer canvas so a drag stays smooth on a mid-range phone. */
  function paint(mask: HTMLCanvasElement) {
    const canvas = display.current;
    if (!canvas) return;
    const l = (layer.current ??= Object.assign(document.createElement('canvas'), { width: photo.width, height: photo.height }));
    const lc = l.getContext('2d')!;
    lc.globalCompositeOperation = 'source-over';
    lc.clearRect(0, 0, l.width, l.height);
    lc.drawImage(cover, 0, 0);
    lc.globalCompositeOperation = 'destination-in';
    lc.drawImage(mask, 0, 0);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(photo, 0, 0);
    ctx.drawImage(l, 0, 0);
    if (focused) {
      // The keyboard brush: a ring drawn on the preview only.
      ctx.lineWidth = Math.max(3, radius / 6);
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cursor.x, cursor.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth /= 2;
      ctx.strokeStyle = '#111111';
      ctx.stroke();
    }
  }
  function draw(list: Stroke[]) {
    work.current = buildMask(list);
    paint(work.current);
  }

  useEffect(() => {
    draw(strokes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, cursor, focused, covers]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function toPhoto(event: React.PointerEvent<HTMLCanvasElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * photo.width,
      y: ((event.clientY - rect.top) / rect.height) * photo.height,
    };
  }
  /** Adds the newest segment of the live stroke to the working mask, then repaints once per frame. */
  function schedule() {
    const stroke = live.current;
    if (stroke && work.current) maskStroke(work.current, stroke[Math.max(0, stroke.length - 2)]!, stroke.at(-1)!, radius);
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => work.current && paint(work.current));
  }

  function onKey(event: React.KeyboardEvent<HTMLCanvasElement>) {
    const step = (event.shiftKey ? 0.1 : 0.03) * Math.max(photo.width, photo.height);
    const move: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step },
    };
    const d = move[event.key];
    if (d) {
      event.preventDefault();
      const next = {
        x: Math.min(photo.width, Math.max(0, cursor.x + d.x)),
        y: Math.min(photo.height, Math.max(0, cursor.y + d.y)),
      };
      setCursor(next);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      setStrokes((s) => [...s, [cursor]]);
    }
  }

  async function use() {
    if (!checked) {
      setError(m.report_check_confirm_error());
      document.getElementById(confirmId)?.focus();
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onUse(await encodePhoto(composite(strokes)));
    } catch {
      setError(m.report_photo_error_save());
      setSaving(false);
    }
  }

  const found = faces === null ? m.report_check_failed() : faces.length ? m.report_check_found({ count: faces.length }) : m.report_check_none();
  return (
    <div className="rp-check">
      <p className="rp-lead" role="status">
        {found}
      </p>
      <p id={help}>{m.report_check_brush()}</p>
      <div className="rp-photo-frame">
        <canvas
          ref={display}
          width={photo.width}
          height={photo.height}
          className="rp-canvas"
          role="application"
          aria-label={m.report_check_canvas_aria()}
          aria-describedby={help}
          tabIndex={0}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={onKey}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            live.current = [toPhoto(event)];
            schedule();
          }}
          onPointerMove={(event) => {
            if (!live.current) return;
            live.current.push(toPhoto(event));
            schedule();
          }}
          onPointerUp={() => {
            const stroke = live.current;
            live.current = null;
            if (stroke) setStrokes((s) => [...s, stroke]);
          }}
          onPointerCancel={() => {
            live.current = null;
            draw(strokes);
          }}
        />
      </div>
      <div className="rp-row">
        <button
          type="button"
          className="r2-btn r2-btn-secondary"
          disabled={!strokes.length || saving}
          onClick={() => setStrokes((s) => s.slice(0, -1))}
        >
          {m.report_check_undo()}
        </button>
      </div>
      <label className="rp-confirm">
        <input
          id={confirmId}
          type="checkbox"
          checked={checked}
          aria-invalid={!!error && !checked}
          onChange={(event) => {
            setChecked(event.target.checked);
            if (event.target.checked) setError('');
          }}
        />
        <span>{m.report_check_confirm()}</span>
      </label>
      {error && (
        <p className="rp-error" role="alert">
          {error}
        </p>
      )}
      <div className="rp-foot">
        <button type="button" className="r2-btn r2-btn-primary" disabled={saving} onClick={() => void use()}>
          {saving ? m.report_check_saving() : m.report_check_use()}
        </button>
        <button type="button" className="r2-link" disabled={saving} onClick={onDrop}>
          {m.report_check_drop()}
        </button>
      </div>
    </div>
  );
}
