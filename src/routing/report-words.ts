/**
 * Plain sentences for problems people reported on a walk (docs/VOICE.md: "Someone reported a broken sidewalk on
 * {street}."). Used by the plan cards, the walk detail and the guidance screen. Never a count, a time or an id.
 */
import { m } from '../i18n';
import { reportsAlong, type KnownReport, type ReportOnRoute } from '../modes/reports';
import type { Hazard } from '../reports/rules';
import type { Profile, Route } from './types';

const NAMED: Readonly<Record<Hazard, (p: { street: string }) => string>> = {
  blocked_sidewalk: m.route_report_blocked_sidewalk_named,
  broken_surface: m.route_report_broken_surface_named,
  no_curb_ramp: m.route_report_no_curb_ramp_named,
  flooding: m.route_report_flooding_named,
  construction: m.route_report_construction_named,
  light_out: m.route_report_light_out_named,
};
const UNNAMED: Readonly<Record<Hazard, () => string>> = {
  blocked_sidewalk: m.route_report_blocked_sidewalk,
  broken_surface: m.route_report_broken_surface,
  no_curb_ramp: m.route_report_no_curb_ramp,
  flooding: m.route_report_flooding,
  construction: m.route_report_construction,
  light_out: m.route_report_light_out,
};
const AHEAD: Readonly<Record<Hazard, () => string>> = {
  blocked_sidewalk: m.guide_report_blocked_sidewalk,
  broken_surface: m.guide_report_broken_surface,
  no_curb_ramp: m.guide_report_no_curb_ramp,
  flooding: m.guide_report_flooding,
  construction: m.guide_report_construction,
  light_out: m.guide_report_light_out,
};

/** The street the route is on at a geometry index (the last step that starts at or before it). */
export function streetAt(route: Pick<Route, 'steps'>, index: number): string | null {
  let name: string | null = null;
  for (const s of route.steps) {
    if (s.startIndex > index) break;
    name = s.name;
  }
  return name;
}

export function reportSentence(route: Pick<Route, 'steps'>, along: ReportOnRoute): string {
  const street = streetAt(route, along.index);
  return street ? NAMED[along.report.hazard]({ street }) : UNNAMED[along.report.hazard]();
}

/** What to say when the walker comes close to a reported problem ("Broken sidewalk reported ahead."). */
export function aheadSentence(hazard: Hazard): string {
  return AHEAD[hazard]();
}

/** The warnings for one route, in walking order, one sentence each (two reports of a kind on one street say it once). */
export function routeReportWarnings(route: Pick<Route, 'steps' | 'geometry'>, reports: readonly KnownReport[], profile: Profile): string[] {
  return [...new Set(reportsAlong(route.geometry, reports, profile).map((a) => reportSentence(route, a)))];
}
