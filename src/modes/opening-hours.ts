/**
 * A small, strict reader for OSM `opening_hours` values (https://wiki.openstreetmap.org/wiki/Key:opening_hours),
 * used for pass-through venues (malls, stations, covered passages) and open places at night.
 *
 * It understands the forms actually found on walking ways in the Philippine graph (2026-12-12 extract: "24/7",
 * "Mo-Su 05:00-23:00", "19:00-08:00", rules joined by ";" or ",", day lists, "off"/"closed", and spans past
 * midnight). Anything else (months, weeks, public holidays, sunrise/sunset words, comments) returns `null` = "we don't
 * know", never a guess: the router then treats the hours as not checked. Times are Philippine local time (UTC+8).
 */
import { PH_OFFSET_MIN } from './sun';

const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;
type Rule = { days: boolean[]; spans: Array<[number, number]>; off: boolean };

/** Monday = 0 … Sunday = 6, and minutes since local midnight. */
export interface WeekTime {
  day: number;
  minute: number;
}

export function weekTime(at: Date, offsetMin = PH_OFFSET_MIN): WeekTime {
  const local = new Date(at.getTime() + offsetMin * 60_000);
  return { day: (local.getUTCDay() + 6) % 7, minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

function parseDays(s: string): boolean[] | null {
  const days = new Array<boolean>(7).fill(false);
  for (const part of s.split(',')) {
    const m = /^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$/.exec(part.trim());
    if (!m) return null;
    const a = DAYS.indexOf(m[1] as (typeof DAYS)[number]);
    const b = m[2] ? DAYS.indexOf(m[2] as (typeof DAYS)[number]) : a;
    for (let i = a; ; i = (i + 1) % 7) {
      days[i] = true;
      if (i === b) break;
    }
  }
  return days;
}

function parseSpans(s: string): Array<[number, number]> | null {
  const spans: Array<[number, number]> = [];
  for (const part of s.split(',')) {
    const m = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(part.trim());
    if (!m) return null;
    const a = Number(m[1]) * 60 + Number(m[2]);
    const b = Number(m[3]) * 60 + Number(m[4]);
    if (a > 24 * 60 || b > 48 * 60 || Number(m[2]) > 59 || Number(m[4]) > 59) return null;
    spans.push([a, b <= a ? b + 24 * 60 : b]);
  }
  return spans;
}

/** Parses a value into rules; null when any part is outside the supported forms. */
export function parseOpeningHours(value: string): Rule[] | null {
  const v = value.trim();
  if (!v) return null;
  if (v === '24/7') return [{ days: new Array<boolean>(7).fill(true), spans: [[0, 24 * 60]], off: false }];
  const rules: Rule[] = [];
  for (const raw of v.split(';')) {
    const r = raw.trim();
    if (!r) continue;
    const m = /^(?:((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)(?:,(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:-(?:Mo|Tu|We|Th|Fr|Sa|Su))?)*)\s*)?(.*)$/.exec(r);
    if (!m) return null;
    const days = m[1] ? parseDays(m[1]) : new Array<boolean>(7).fill(true);
    if (!days) return null;
    const rest = (m[2] ?? '').trim();
    if (rest === 'off' || rest === 'closed') rules.push({ days, spans: [], off: true });
    else if (rest === '' && m[1]) rules.push({ days, spans: [[0, 24 * 60]], off: false });
    else {
      const spans = parseSpans(rest);
      if (!spans) return null;
      rules.push({ days, spans, off: false });
    }
  }
  return rules.length ? rules : null;
}

/**
 * Open at this moment? true / false, or null when the value cannot be read. Later rules replace earlier ones for the
 * days they name (the OSM rule), and a span past midnight keeps the place open into the next morning.
 */
export function isOpenAt(value: string | null, t: WeekTime): boolean | null {
  if (value === null) return null;
  const rules = parseOpeningHours(value);
  if (!rules) return null;
  const forDay = (day: number): Rule | null => {
    let found: Rule | null = null;
    for (const r of rules) if (r.days[day]) found = r;
    return found;
  };
  const today = forDay(t.day);
  if (today && !today.off && today.spans.some(([a, b]) => t.minute >= a && t.minute < b)) return true;
  const yesterday = forDay((t.day + 6) % 7);
  if (yesterday && !yesterday.off && yesterday.spans.some(([, b]) => b > 24 * 60 && t.minute < b - 24 * 60)) return true;
  return false;
}
