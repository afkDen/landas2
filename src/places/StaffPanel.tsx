import { useId, useState } from 'react';
import { ApiError, api } from '../account/api';
import { m } from '../i18n';
import type { FacilityKind, Station } from './stations-types';

/** A facility's plain name (the walker word is elevator, never lift). */
export const facilityLabel = (kind: FacilityKind) =>
  ({ elevator: m.station_facility_elevator, escalator: m.station_facility_escalator, ramp: m.station_facility_ramp, toilet: m.station_facility_toilet })[kind]();

/** A Manila calendar day (yyyy-mm-dd from a date input) as an instant: start of day, or end of day. */
const manilaDay = (day: string, end: boolean) => new Date(`${day}T${end ? '23:59:59' : '00:00:00'}+08:00`);

/**
 * Station staff (venue managers scoped to the station's city) set what walkers see: the status right now and any
 * planned repairs. Closed by default behind one quiet button, so walkers never meet it. The server checks the role
 * and the jurisdiction again on every save.
 */
export function StaffPanel({ station, onSaved }: { station: Station; onSaved: () => Promise<void> }) {
  const options = station.facilities.filter((f) => f.kind !== 'toilet');
  const [open, setOpen] = useState(false);
  const [facility, setFacility] = useState(options[0]?.id ?? '');
  const [status, setStatus] = useState<'' | 'working' | 'out_of_order'>('');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const [clear, setClear] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  if (!options.length) return null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setNote(null);
    const body: Record<string, unknown> = {};
    if (status) body.status = status;
    if (clear) {
      body.plannedFrom = null;
      body.plannedUntil = null;
    } else if (from || until) {
      if (!from || !until) return setNote({ ok: false, text: m.station_staff_error_dates() });
      const a = manilaDay(from, false);
      const b = manilaDay(until, true);
      const now = Date.now();
      if (!(a < b) || b.getTime() <= now || b.getTime() - now > 366 * 864e5) return setNote({ ok: false, text: m.station_staff_error_dates() });
      body.plannedFrom = a.toISOString();
      body.plannedUntil = b.toISOString();
    }
    if (!Object.keys(body).length) return setNote({ ok: false, text: m.station_staff_hint() });
    setBusy(true);
    try {
      await api('POST', `/api/stations/${encodeURIComponent(station.id)}/facilities/${encodeURIComponent(facility)}/manage`, body);
      setNote({ ok: true, text: m.station_staff_saved() });
      setStatus('');
      setFrom('');
      setUntil('');
      setClear(false);
      await onSaved();
    } catch (err) {
      setNote({ ok: false, text: err instanceof ApiError ? err.detail : m.app_error_server() });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="plc-staff">
      <button type="button" className="btn btn-secondary plc-staff-toggle" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen((v) => !v)}>
        {m.station_staff_button()}
      </button>
      {open && (
        <form id={`${id}-panel`} className="plc-staff-form" onSubmit={(e) => void save(e)} aria-labelledby={`${id}-title`} data-testid="staff-panel">
          <h2 id={`${id}-title`} className="plc-h2">{m.station_staff_title()}</h2>
          <p className="plc-quiet">{m.station_staff_hint()}</p>
          <label className="plc-field">
            <span>{m.station_staff_facility_label()}</span>
            <select value={facility} onChange={(e) => setFacility(e.target.value)} name="facility">
              {options.map((f) => (
                <option key={f.id} value={f.id}>
                  {facilityLabel(f.kind)}
                  {f.where ? ` · ${f.where}` : ''}
                </option>
              ))}
            </select>
          </label>
          <label className="plc-field">
            <span>{m.station_staff_status_label()}</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} name="status">
              <option value="">{m.station_staff_status_keep()}</option>
              <option value="working">{m.station_status_working()}</option>
              <option value="out_of_order">{m.station_status_not_working()}</option>
            </select>
          </label>
          <div className="plc-field-row">
            <label className="plc-field">
              <span>{m.station_staff_repair_from_label()}</span>
              <input type="date" name="from" value={from} disabled={clear} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="plc-field">
              <span>{m.station_staff_repair_until_label()}</span>
              <input type="date" name="until" value={until} disabled={clear} onChange={(e) => setUntil(e.target.value)} />
            </label>
          </div>
          <label className="plc-check">
            <input type="checkbox" name="clear" checked={clear} onChange={(e) => setClear(e.target.checked)} />
            <span>{m.station_staff_clear_repair_label()}</span>
          </label>
          <button type="submit" className="btn btn-secondary" disabled={busy}>
            {m.station_staff_save_button()}
          </button>
          <p role="status" className={note && !note.ok ? 'plc-error' : 'plc-quiet'}>
            {note?.text}
          </p>
        </form>
      )}
    </div>
  );
}
