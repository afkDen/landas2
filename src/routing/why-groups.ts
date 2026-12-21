/**
 * "Why this route?" sorted into what is good about the way, what to watch for and what nobody has checked yet. Each
 * thing is said once, and the details that are missing are named together instead of one line each.
 */
import { m } from '../i18n';
import { formatList } from '../i18n/format';
import { hasLimits } from './compare';
import { reasonText } from './trip';
import type { CheckId, MessageKey, Profile, Route } from './types';

export interface WhyGroups {
  good: string[];
  watch: string[];
  unknown: string[];
}

const WATCH = new Set<MessageKey>([
  'route_why_crossings_no_signal', 'route_why_has_steps', 'route_why_unlit_parts', 'route_why_unknown_barrier', 'route_why_tradeoff_longer',
]);

/** Things met on the way that a profile can still pass, and the counted line that already says so. */
const CAUTIONS: Partial<Record<CheckId, [words: () => string, counted?: MessageKey]>> = {
  steps: [m.map_street_why_steps_caution, 'route_why_has_steps'],
  crossing: [m.map_street_why_crossing_caution, 'route_why_crossings_no_signal'],
  lit: [m.map_street_why_lit_caution, 'route_why_unlit_parts'],
  incline: [m.map_street_why_incline_caution],
  surface: [m.map_street_why_surface_caution],
  road: [m.map_street_why_road_caution],
};

const DETAIL: Record<string, () => string> = {
  slope: m.walk_why_detail_slope, width: m.walk_why_detail_width, surface: m.walk_why_detail_surface, lit: m.walk_why_detail_lit,
};

export function whyGroups(route: Pick<Route, 'reasons' | 'steps' | 'points' | 'checkedLevel'>, profile: Profile): WhyGroups {
  const groups: WhyGroups = { good: [], watch: [], unknown: [] };
  const missing = { most: [] as string[], some: [] as string[] };
  const keys = new Set(route.reasons.map((r) => r.key));
  for (const reason of route.reasons) {
    const detail = /^route_why_unknown_(\w+)_(most|some)$/.exec(reason.key);
    if (detail) missing[detail[2] as 'most' | 'some'].push(DETAIL[detail[1]!]!());
    else if (WATCH.has(reason.key)) groups.watch.push(reasonText(reason));
    else if (reason.key === 'route_why_few_checked' || reason.key.startsWith('route_why_unknown_')) groups.unknown.push(reasonText(reason));
    else if (reason.key !== 'route_why_fits') groups.good.push(reasonText(reason));
  }

  const met = new Set([...route.steps, ...route.points].flatMap((part) => part.issues.filter((i) => i.caution).map((i) => i.check)));
  for (const check of met) {
    const [words, counted] = CAUTIONS[check] ?? [m.atlas_trip_warning];
    if (!counted || !keys.has(counted)) groups.watch.push(words());
  }

  if (missing.most.length) groups.unknown.push(m.walk_why_missing_most({ things: formatList(missing.most) }));
  if (missing.some.length) groups.unknown.push(m.walk_why_missing_some({ things: formatList(missing.some) }));
  if (route.checkedLevel === 'partly' && !groups.unknown.length) groups.unknown.push(m.walk_why_missing_parts());

  if (route.checkedLevel === 'well') groups.good.push(m.walk_why_known());
  // Said when the router found nothing else to say; "nothing to watch for" only when that is so.
  if (keys.has('route_why_fits')) {
    if (hasLimits(profile)) groups.good.unshift(m.route_why_fits());
    else if (!groups.watch.length) groups.good.unshift(m.walk_why_nothing());
  }
  return { good: [...new Set(groups.good)], watch: [...new Set(groups.watch)], unknown: [...new Set(groups.unknown)] };
}
