import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { m } from '../i18n';
import { Civic, Path } from '../community/Civic';
import type { QueuedReport } from '../offline/db';
import { getPin } from '../offline/outbox';
import { Turtle } from '../ui/Turtle';
import { Queue } from './Queue';
import { ReportFlow } from './ReportFlow';
import './report.css';

/** A saved pin on this phone (/report/pin/:id): finish it (problem, photo, check, send), or follow one already chosen for sending. */
export function Component() {
  const { id } = useParams();
  return <Pin key={id} id={id ?? ''} />;
}

function Pin({ id }: { id: string }) {
  const [pin, setPin] = useState<QueuedReport | null>();
  const [sent, setSent] = useState(false);
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    let live = true;
    getPin(id).then(
      (found) => live && setPin(found ?? null),
      () => live && setPin(null),
    );
    return () => {
      live = false;
    };
  }, [id]);

  const drafting = pin && !pin.publisher && !expired;
  return (
    <Civic
      title={sent ? m.report_done_title() : drafting ? m.report_flow_title() : m.route_report()}
      intro={sent ? m.report_done_note() : drafting ? m.report_flow_intro() : m.atlas_civic_detail()}
      className="rp-page"
      note={
        <>
          <Turtle state={sent ? 'success' : 'explaining'} size={88} />
          <p>{sent ? m.report_done_follow() : m.report_flow_note()}</p>
        </>
      }
    >
      {pin === undefined ? (
        <p role="status">{m.app_loading()}</p>
      ) : drafting ? (
        <ReportFlow pin={pin} onSent={() => setSent(true)} onExpired={() => setExpired(true)} />
      ) : (
        <Queue id={id} />
      )}
      <Path to="/me/reports" icon="back">
        {m.route_my_reports()}
      </Path>
    </Civic>
  );
}
