import { m } from '../i18n';
import { speakDistance } from '../i18n/format';
import { isHazard } from '../reports/rules';
import { aheadSentence } from '../routing/report-words';
import type { Closure, Cue } from './engine';

/** What a closure ahead is, in one spoken sentence: a reported flood, or the kind of problem people reported. */
export function closureText(c: Closure): string {
  return c.cause === 'report' && isHazard(c.hazard) ? aheadSentence(c.hazard) : m.guide_hazard();
}

export type Sound = Cue['kind'] | 'path-ends' | 'test' | 'prepare-left' | 'prepare-right' | 'prepare-u-turn';
export interface Prompt {
  id: Sound;
  text: string;
}

export function prompt(cue: Cue): Prompt {
  const id = cue.kind;
  if (cue.kind === 'crossing') {
    const markings = { marked: m.guide_marked, unmarked: m.guide_unmarked, unknown: m.guide_unknown };
    const signal = {
      traffic: m.guide_traffic,
      pedestrian: m.guide_pedestrian,
      audible: m.guide_audible,
      none: m.guide_none,
      unknown: m.guide_signal_unknown,
    };
    return { id, text: markings[cue.markings]() + ' ' + signal[cue.signal]() };
  }
  if (cue.kind === 'hazard') return { id, text: closureText(cue.closure) };
  if ('phase' in cue && cue.phase === 'prepare') {
    if (id === 'left') return { id: 'prepare-left', text: m.guide_prepare_left() };
    if (id === 'right') return { id: 'prepare-right', text: m.guide_prepare_right() };
    if (id === 'u-turn') return { id: 'prepare-u-turn', text: m.guide_prepare_turn() };
  }
  const words = {
    left: m.guide_left,
    right: m.guide_right,
    'u-turn': m.guide_turn,
    steps: m.guide_steps,
    elevator: m.guide_elevator,
    kerb: m.guide_kerb,
    ramp: m.guide_ramp,
    barrier: m.guide_barrier,
    hazard: m.guide_hazard,
    arrived: m.guide_arrived,
    'off-route': m.guide_off,
    reassurance: m.guide_reassurance,
  };
  return { id, text: words[cue.kind]() };
}

/** The end of a way that stops short of the place. It has no recording: "You've arrived" would not be true. */
export function pathEnds(leftM: number): Prompt {
  return { id: 'path-ends', text: m.guide_path_ends() + ' ' + m.guide_path_ends_spoken({ distance: speakDistance(leftM) }) };
}

type Pattern = [number[], number, number[]];
const patterns: Partial<Record<Sound, Pattern>> = {
  left: [[660, 440], 120, [400, 120, 100]],
  right: [[440, 660], 120, [100, 120, 400]],
  crossing: [[550, 550, 550], 100, [120, 100, 120, 100, 120]],
  hazard: [[330, 330], 200, [60, 60, 60, 60, 60, 60, 400]],
  'off-route': [[660, 550, 440], 120, [600]],
  arrived: [[440, 554, 659], 120, [100, 80, 100, 80, 500]],
};
export function pattern(id: Sound): Pattern {
  if (id === 'path-ends') return patterns.arrived!;
  if (id === 'barrier' || id === 'steps') return patterns.hazard!;
  return patterns[id] ?? [[660], 60, [60]];
}
