import { useEffect, useRef } from 'react';
import { m } from '../i18n';

/** A dark screen that ignores touch while the phone is in a pocket; directions go on by voice, sound and vibration. */
export function Pocket({ unlock }: { unlock: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef<number | undefined>(undefined);
  function cancel() {
    clearTimeout(timer.current);
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      cancel();
      el.close();
    };
  }, []);
  return (
    <dialog ref={dialog} className="guide-pocket" aria-label={m.guide_pocket()} onCancel={unlock}>
      <p>
        {m.guide_lock()}
        <br />
        <small>{m.guide_tap()}</small>
      </p>
      <button
        type="button"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          cancel();
          timer.current = window.setTimeout(unlock, 1400);
        }}
        onPointerCancel={cancel}
        onPointerUp={cancel}
        onLostPointerCapture={cancel}
        onContextMenu={(event) => event.preventDefault()}
        onClick={(event) => {
          if (event.detail === 0) unlock();
        }}
      >
        {m.guide_unlock()}
      </button>
    </dialog>
  );
}
