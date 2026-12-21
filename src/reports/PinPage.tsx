import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { m } from '../i18n';
import type { QueuedReport } from '../offline/db';
import { getPin } from '../offline/outbox';
import type { SheetRest } from '../ui/Sheet';
import { LoadingRows } from '../ui/States';
import { hazardUi } from './hazards';
import { MapTask, SpotPin, TaskMap } from './MapTask';
import { Queue } from './Queue';
import { ReportFlow, type Step } from './ReportFlow';
import { ReportSteps } from './ReportSteps';
import './report.css';

/** A saved pin on this phone (/report/pin/:id): finish it (problem, photo, check, send), or follow one already chosen for sending. */
export function Component() {
  const { id } = useParams();
  return <Pin key={id} id={id ?? ''} />;
}

function Pin({ id }: { id: string }) {
  const [pin, setPin] = useState<QueuedReport | null>();
  const [step, setStep] = useState<Step>('send');
  const [expired, setExpired] = useState(false);
  const [rest, setRest] = useState<SheetRest>('half');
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
  const onStep = useCallback((next: Step) => {
    setStep(next);
    // Checking the photo needs the room; the other steps keep the place in sight.
    setRest(next === 'check' || next === 'kind' ? 'full' : 'half');
  }, []);
  const onExpired = useCallback(() => setExpired(true), []);

  const drafting = pin && !pin.publisher && !expired;
  const sent = step === 'done';
  const title = !drafting ? m.route_report() : sent ? m.report_done_title() : m.report_flow_title();
  return (
    <MapTask
      label={title}
      back={{ to: '/me/reports', label: m.route_my_reports() }}
      className="rp-pin"
      rest={rest}
      onRest={setRest}
      map={pin && (
        <>
          <TaskMap center={{ lon: pin.lon, lat: pin.lat, zoom: 17 }} still />
          <SpotPin icon={hazardUi(pin.hazard)?.icon ?? 'report'} />
        </>
      )}
    >
      <h1 tabIndex={-1}>{title}</h1>
      {pin === undefined ? (
        <LoadingRows count={2} />
      ) : drafting ? (
        <>
          <ReportFlow pin={pin} onStep={onStep} onExpired={onExpired} />
          {(step === 'send' || step === 'later' || sent) && <ReportSteps />}
        </>
      ) : (
        <Queue id={id} />
      )}
    </MapTask>
  );
}
