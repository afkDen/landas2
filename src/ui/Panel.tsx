import type { ReactNode } from 'react';

/**
 * The desktop task panel (DIRECTION.md §2): 420 px beside the map (wider with large text, never past half the screen),
 * a scrolling body and a pinned foot for the one primary action. Same content API as the phone's Sheet. No shadow
 * inside the panel, so its grouped cards never read as nested cards.
 */
export function Panel({ label, children, foot }: { label: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <section className="r2-panel" aria-label={label}>
      <div className="r2-panel-body">{children}</div>
      {foot && <div className="r2-panel-foot">{foot}</div>}
    </section>
  );
}
