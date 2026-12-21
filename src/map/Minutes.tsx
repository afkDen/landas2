import { m } from '../i18n';
import { formatDistance, formatWalkTime } from '../i18n/format';

/** The value at the end of a place's row: its walking minutes, or how far it is while there is no time for it. */
export function Minutes({ min, metres }: { min?: number; metres?: number }) {
  if (min === undefined) return metres === undefined ? null : <span className="end">{formatDistance(metres)}</span>;
  if (min >= 60) return <span className="end">{formatWalkTime(min)}</span>;
  return <span className="end find-min"><span className="num">{min}</span> {m.find_min()}</span>;
}
