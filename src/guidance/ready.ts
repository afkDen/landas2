import { getActiveProfile } from '../app/active-profile';
import { getDisplay } from '../app/display';
import { spokenFor } from '../profiles/spoken';
import { Alerts } from './alerts';

/**
 * The voice, sounds and vibration for the next walk. The plan screen makes them inside its Start tap, because a browser
 * lets sound play only when it is asked for in a tap; the guidance screen then uses them and lets them go.
 */
let current: Alerts | undefined;
const listeners = new WeakMap<Alerts, (message: string) => void>();

export function readyAlerts(): Alerts {
  current?.close();
  const { voice, haptics } = spokenFor(getDisplay(), getActiveProfile().base);
  const alerts: Alerts = new Alerts(voice, haptics, (message) => listeners.get(alerts)?.(message));
  current = alerts;
  return alerts;
}

/** The alerts from the Start tap, or new ones when the walk was opened another way (back from sharing). */
export function takeAlerts(feedback: (message: string) => void): Alerts {
  const alerts = current ?? readyAlerts();
  listeners.set(alerts, feedback);
  return alerts;
}

export function dropAlerts(alerts: Alerts): void {
  alerts.close();
  if (current === alerts) current = undefined;
}
