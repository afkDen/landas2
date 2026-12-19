import { m } from '../i18n';
import type { Hazard } from './rules';

/** The problem kinds a walker can pick, with their glyph, name and one plain line of meaning. */
export const HAZARD_UI: readonly { id: Hazard; icon: string; label: () => string; hint: () => string }[] = [
  { id: 'blocked_sidewalk', icon: 'hazard-blocked-sidewalk', label: m.app_icon_hazard_blocked_sidewalk_aria, hint: m.report_kind_blocked_hint },
  { id: 'broken_surface', icon: 'hazard-broken-surface', label: m.app_icon_hazard_broken_surface_aria, hint: m.report_kind_broken_hint },
  { id: 'no_curb_ramp', icon: 'hazard-no-curb-ramp', label: m.app_icon_hazard_no_curb_ramp_aria, hint: m.report_kind_ramp_hint },
  { id: 'flooding', icon: 'hazard-flooding', label: m.app_icon_hazard_flooding_aria, hint: m.report_kind_flood_hint },
  { id: 'construction', icon: 'hazard-construction', label: m.app_icon_hazard_construction_aria, hint: m.report_kind_works_hint },
  { id: 'light_out', icon: 'hazard-light-out', label: m.app_icon_hazard_light_out_aria, hint: m.report_kind_light_hint },
];

export function hazardUi(id: string) {
  return HAZARD_UI.find((h) => h.id === id);
}

/** The post-trip question for each problem kind. */
export const ASK: Readonly<Record<Hazard, () => string>> = {
  blocked_sidewalk: m.report_ask_blocked,
  broken_surface: m.report_ask_broken,
  no_curb_ramp: m.report_ask_ramp,
  flooding: m.report_ask_flood,
  construction: m.report_ask_works,
  light_out: m.report_ask_light,
};
