/**
 * Numbers people can picture (docs/VOICE.md §6): rounded walking times, distances and the freshness ladder.
 * Every unit and phrase comes from messages/en.json (`fmt_*`), so other languages translate the units too.
 * Values are formatted here before they reach a message placeholder (§13.4).
 */
import { getAppLocale } from './locale';
import { m } from './paraglide/messages.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Walking minutes rounded per VOICE §6.1: exact under 10, nearest 5 above. Returns whole minutes (≥ 1). */
export function roundWalkMinutes(minutes: number): number {
  if (minutes < 10) return Math.max(1, Math.round(minutes));
  return Math.round(minutes / 5) * 5;
}

/** Walking time on screen: "Less than 1 min", "4 min", "25 min", "1 hr 20 min". */
export function formatWalkTime(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 1) return m.fmt_walk_less_than_minute();
  const total = roundWalkMinutes(minutes);
  if (total < 60) return m.fmt_walk_minutes({ minutes: total });
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? m.fmt_walk_hours({ hours }) : m.fmt_walk_hours_minutes({ hours, minutes: rest });
}

/** Walking time, spoken: "less than a minute", "about 4 minutes", "about 1 hour 20 minutes". */
export function speakWalkTime(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 1) return m.fmt_spoken_less_than_minute();
  const total = roundWalkMinutes(minutes);
  if (total < 60) return m.fmt_spoken_minutes({ minutes: total });
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest === 0 ? m.fmt_spoken_hours({ hours }) : m.fmt_spoken_hours_minutes({ hours, minutes: rest });
}

/** Distance rounded per VOICE §6.2: nearest 10 m under 100 m, nearest 50 m under 1 km, then one decimal km. */
export function roundDistance(meters: number): { unit: 'm'; value: number } | { unit: 'km'; value: string } {
  const d = Math.max(0, meters);
  if (d < 95) return { unit: 'm', value: Math.max(10, Math.round(d / 10) * 10) };
  if (d < 975) return { unit: 'm', value: Math.max(100, Math.round(d / 50) * 50) };
  return { unit: 'km', value: (Math.round(d / 100) / 10).toFixed(1) };
}

/** Distance on screen: "40 m", "350 m", "1.2 km". */
export function formatDistance(meters: number): string {
  const r = roundDistance(meters);
  return r.unit === 'm' ? m.fmt_distance_m({ meters: r.value }) : m.fmt_distance_km({ km: r.value });
}

/** Distance, spoken: "about 40 meters", "about 1.2 kilometers". */
export function speakDistance(meters: number): string {
  const r = roundDistance(meters);
  return r.unit === 'm' ? m.fmt_spoken_distance_m({ meters: r.value }) : m.fmt_spoken_distance_km({ km: r.value });
}

/** Clock time for arrival: "7:52 pm" (12-hour clock, lowercase am/pm; VOICE §6.1). */
export function formatClock(date: Date, timeZone = 'Asia/Manila'): string {
  const parts = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).formatToParts(date);
  return parts.map((p) => (p.type === 'dayPeriod' ? p.value.toLowerCase() : p.value)).join('').replace(/\u202f/g, ' ');
}

export function formatArrival(date: Date, timeZone?: string): string {
  return m.fmt_arrive({ time: formatClock(date, timeZone) });
}

/** A full date for More info: "12 December 2026" or "Disyembre 12, 2026". */
export function formatLongDate(date: Date, timeZone = 'Asia/Manila'): string {
  const tag = getAppLocale() === 'fil' ? 'fil-PH' : 'en-GB';
  return new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'long', year: 'numeric', timeZone }).format(date);
}

/** The BCP 47 tag dates and numbers are formatted in for the active app language. */
export function formatTag(): 'fil-PH' | 'en-PH' {
  return getAppLocale() === 'fil' ? 'fil-PH' : 'en-PH';
}

/** "slopes, path width, and street lights", with the joining word of the active language. */
export function formatList(items: string[]): string {
  return new Intl.ListFormat(formatTag(), { type: 'conjunction' }).format(items);
}

/** "20 December" / "20 Disyembre" in Manila time (walker screens carry no year or clock). */
export function formatDayMonth(date: Date, timeZone = 'Asia/Manila'): string {
  return new Intl.DateTimeFormat(formatTag(), { day: 'numeric', month: 'long', timeZone }).format(date);
}

/** "December 2026" / "Disyembre 2026". */
export function formatMonthYear(date: Date, timeZone = 'Asia/Manila'): string {
  return new Intl.DateTimeFormat(formatTag(), { month: 'long', year: 'numeric', timeZone }).format(date);
}

/** A short date and time for the reports queue. */
export function formatDateTime(date: Date | number): string {
  return new Intl.DateTimeFormat(formatTag(), { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** A share from 0 to 1 as a whole percent: "42%". */
export function formatPercent(share: number): string {
  return new Intl.NumberFormat(formatTag(), { style: 'percent' }).format(share);
}

export type FreshnessStep = 'today' | 'yesterday' | 'this_week' | 'last_week' | 'few_weeks' | 'few_months' | 'over_year' | 'unknown';

/** The step of the freshness ladder (VOICE §6.3) for something checked at `then`, seen at `now`. */
export function freshnessStep(then: Date | null | undefined, now: Date = new Date()): FreshnessStep {
  if (!then || Number.isNaN(then.getTime())) return 'unknown';
  const days = Math.floor((now.getTime() - then.getTime()) / DAY_MS);
  if (days < 1) return 'today';
  if (days < 2) return 'yesterday';
  if (days < 7) return 'this_week';
  if (days < 14) return 'last_week';
  if (days < 45) return 'few_weeks';
  // "12 months or more": compare calendar months so a year is a year in any month.
  const months = (now.getFullYear() - then.getFullYear()) * 12 + (now.getMonth() - then.getMonth()) - (now.getDate() < then.getDate() ? 1 : 0);
  return months >= 12 ? 'over_year' : 'few_months';
}

const CHECKED: Record<FreshnessStep, () => string> = {
  today: m.fmt_checked_today, yesterday: m.fmt_checked_yesterday, this_week: m.fmt_checked_this_week,
  last_week: m.fmt_checked_last_week, few_weeks: m.fmt_checked_few_weeks, few_months: m.fmt_checked_few_months,
  over_year: m.fmt_checked_over_year, unknown: m.fmt_checked_unknown,
};
const REPORTED: Record<FreshnessStep, () => string> = {
  today: m.fmt_reported_today, yesterday: m.fmt_reported_yesterday, this_week: m.fmt_reported_this_week,
  last_week: m.fmt_reported_last_week, few_weeks: m.fmt_reported_few_weeks, few_months: m.fmt_reported_few_months,
  over_year: m.fmt_reported_over_year, unknown: m.fmt_reported_unknown,
};

/** "Checked last week" / "Reported today": never a timestamp on walker screens. */
export function formatFreshness(then: Date | null | undefined, kind: 'checked' | 'reported' = 'checked', now?: Date): string {
  const step = freshnessStep(then, now);
  return (kind === 'checked' ? CHECKED : REPORTED)[step]();
}
