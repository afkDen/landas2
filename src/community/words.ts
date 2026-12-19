/** The words for each question and answer (messages/*.json, community_q_*), kept next to their ids. */
import { m } from '../i18n';
import type { Answer, QuestionId } from './questions';

type Text = () => string;
type Choice = { label: Text; hint: Text };

export const QUESTION_TEXT: Record<QuestionId, { ask: Text; label: Text; icon: string }> = {
  sidewalk: { ask: m.community_q_sidewalk, label: m.community_q_sidewalk_label, icon: 'layer-street-details' },
  surface: { ask: m.community_q_surface, label: m.community_q_surface_label, icon: 'hazard-broken-surface' },
  curbs: { ask: m.community_q_curbs, label: m.community_q_curbs_label, icon: 'curb-ramp' },
  ramps: { ask: m.community_q_ramps, label: m.community_q_ramps_label, icon: 'ramp' },
  crossings: { ask: m.community_q_crossings, label: m.community_q_crossings_label, icon: 'crossing' },
  lighting: { ask: m.community_q_lighting, label: m.community_q_lighting_label, icon: 'layer-lit-streets' },
  obstacles: { ask: m.community_q_obstacles, label: m.community_q_obstacles_label, icon: 'hazard-blocked-sidewalk' },
};

const unsure: Choice = { label: m.community_answer_unsure, hint: m.community_answer_unsure_hint };

export const ANSWER_TEXT: { [Q in QuestionId]: Record<Answer<Q>, Choice> } = {
  sidewalk: {
    both: { label: m.community_q_sidewalk_both, hint: m.community_q_sidewalk_both_hint },
    one_side: { label: m.community_q_sidewalk_one_side, hint: m.community_q_sidewalk_one_side_hint },
    none: { label: m.community_q_sidewalk_none, hint: m.community_q_sidewalk_none_hint },
    unsure,
  },
  surface: {
    smooth: { label: m.community_q_surface_smooth, hint: m.community_q_surface_smooth_hint },
    rough: { label: m.community_q_surface_rough, hint: m.community_q_surface_rough_hint },
    loose: { label: m.community_q_surface_loose, hint: m.community_q_surface_loose_hint },
    unsure,
  },
  curbs: {
    ramped: { label: m.community_q_curbs_ramped, hint: m.community_q_curbs_ramped_hint },
    high: { label: m.community_q_curbs_high, hint: m.community_q_curbs_high_hint },
    no_curbs: { label: m.community_q_curbs_no_curbs, hint: m.community_q_curbs_no_curbs_hint },
    unsure,
  },
  ramps: {
    no_steps: { label: m.community_q_ramps_no_steps, hint: m.community_q_ramps_no_steps_hint },
    ramp: { label: m.community_q_ramps_ramp, hint: m.community_q_ramps_ramp_hint },
    no_ramp: { label: m.community_q_ramps_no_ramp, hint: m.community_q_ramps_no_ramp_hint },
    unsure,
  },
  crossings: {
    signal: { label: m.community_q_crossings_signal, hint: m.community_q_crossings_signal_hint },
    marked: { label: m.community_q_crossings_marked, hint: m.community_q_crossings_marked_hint },
    none: { label: m.community_q_crossings_none, hint: m.community_q_crossings_none_hint },
    unsure,
  },
  lighting: {
    lit: { label: m.community_q_lighting_lit, hint: m.community_q_lighting_lit_hint },
    some: { label: m.community_q_lighting_some, hint: m.community_q_lighting_some_hint },
    dark: { label: m.community_q_lighting_dark, hint: m.community_q_lighting_dark_hint },
    unsure,
  },
  obstacles: {
    none: { label: m.community_q_obstacles_none, hint: m.community_q_obstacles_none_hint },
    fixed: { label: m.community_q_obstacles_fixed, hint: m.community_q_obstacles_fixed_hint },
    moving: { label: m.community_q_obstacles_moving, hint: m.community_q_obstacles_moving_hint },
    unsure,
  },
};

export function answerLabel(q: QuestionId, a: string | undefined): string {
  if (!a) return '';
  return (ANSWER_TEXT[q] as Record<string, Choice>)[a]?.label() ?? '';
}
