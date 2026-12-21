import { useId } from 'react';
import { m } from '../i18n';
import { setLowData, useLowData } from './low-data';
import './low-data.css';

/** Low-data mode, with what it does beside it. Shown with the downloaded areas and in Settings. */
export function LowDataSwitch() {
  const on = useLowData();
  const id = useId();
  return (
    <div className="low-data">
      <div>
        <label htmlFor={id}>{m.offline_lowdata_label()}</label>
        <p id={`${id}-hint`}>{m.offline_lowdata_hint()}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={`${id}-hint`}
        className="r2-toggle"
        onClick={() => setLowData(!on)}
      />
    </div>
  );
}
