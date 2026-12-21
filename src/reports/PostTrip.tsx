import { useEffect, useRef, useState } from 'react';
import { m } from '../i18n';
import { cellAt } from '../modes/grid';
import { reportsChanged } from '../modes/store';
import { mine } from '../offline/outbox';
import { ASK } from './hazards';
import { pickQuestions, type Candidate, type Fix, type Question } from './post-trip';
import { isHazard } from './rules';
import './report.css';

const request: RequestInit = { credentials: 'same-origin', cache: 'no-store', redirect: 'error' };

/** Live reports near the walk: the coarse cells it crossed, never the walk itself. */
async function candidates(track: readonly Fix[]): Promise<Candidate[]> {
  const cells = new Set<string>();
  for (const fix of track) {
    const cell = cellAt(fix.lat, fix.lon);
    if (cell) cells.add(cell.id);
    if (cells.size >= 4) break;
  }
  // The cells are independent: ask for them together, not one after another.
  const lists = await Promise.all(
    [...cells].map(async (id) => {
      const res = await fetch('/api/reports?cell=' + encodeURIComponent(id), request).catch(() => null);
      if (!res?.ok) return [];
      return ((await res.json()) as { reports?: Candidate[] }).reports ?? [];
    }),
  );
  return lists.flat();
}

/**
 * After arrival: at most two yes/no questions about problems reported on the streets just walked (AC16). Asked only
 * when signed in and online; answers carry the one recorded position nearest to the problem, and the server ignores
 * answers from too far away or from the person who reported it.
 */
export function PostTrip({ walked }: { walked: () => readonly Fix[] }) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [thanks, setThanks] = useState(false);
  const [failed, setFailed] = useState(false);
  const snapshot = useRef<Fix[]>([]);

  useEffect(() => {
    snapshot.current = walked().slice();
    if (navigator.onLine === false || snapshot.current.length < 2) return;
    let live = true;
    (async () => {
      // Ask only signed-in walkers, but start both requests at once.
      const [who, found] = await Promise.all([fetch('/api/reports/publisher', request), candidates(snapshot.current)]);
      if (!who.ok) return;
      const picked = pickQuestions(snapshot.current, found, mine());
      if (live) setQuestions(picked.filter((q) => isHazard(q.hazard)));
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [walked]);

  if (!questions.length) return null;
  const q = questions[index];

  async function answer(value: 'yes' | 'no' | 'skip') {
    if (!q) return;
    setFailed(false);
    if (value !== 'skip') {
      setBusy(true);
      try {
        const res = await fetch('/api/reports/' + encodeURIComponent(q.id) + '/votes', {
          ...request,
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answer: value, lon: q.at.lon, lat: q.at.lat }),
        });
        if (!res.ok && res.status !== 404) {
          setFailed(true);
          return;
        }
        if (res.ok) reportsChanged();
      } catch {
        setFailed(true);
        return;
      } finally {
        setBusy(false);
      }
    }
    if (index + 1 < questions.length) setIndex(index + 1);
    else setThanks(true);
  }

  return (
    <section className="rp-ask" aria-labelledby="rp-ask-title">
      <h2 id="rp-ask-title">{m.report_ask_title()}</h2>
      {thanks || !q ? (
        <p role="status">{m.report_ask_thanks()}</p>
      ) : (
        <>
          <p className="rp-ask-question" aria-live="polite">
            {ASK[q.hazard as keyof typeof ASK]()}
          </p>
          <div className="rp-answers">
            <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => void answer('yes')}>
              {m.report_ask_yes()}
            </button>
            <button type="button" className="r2-btn r2-btn-secondary" disabled={busy} onClick={() => void answer('no')}>
              {m.report_ask_no()}
            </button>
            <button type="button" className="r2-link" disabled={busy} onClick={() => void answer('skip')}>
              {m.report_ask_skip()}
            </button>
          </div>
          {failed && <p role="alert">{m.report_ask_failed()}</p>}
          <details className="rp-more" data-disclosure="why">
            <summary>{m.report_ask_why()}</summary>
            <p>{m.report_ask_why_body()}</p>
          </details>
        </>
      )}
    </section>
  );
}
