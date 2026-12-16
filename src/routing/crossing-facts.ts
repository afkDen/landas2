import { Crossing, Tri, provenanceOf, type AttrRecord } from './graph-format';

/** Mapped equipment only. A signal's current state is never known from a map. */
export interface CrossingFacts {
  markings?: 'marked' | 'unmarked';
  signal?: 'traffic' | 'audible' | 'pedestrian' | 'none';
}

export function crossingFacts(
  record: Pick<AttrRecord, 'crossing' | 'audibleSignal' | 'provenance'>,
): CrossingFacts | undefined {
  if (provenanceOf(record.provenance, 'crossing') !== 0) return;
  const facts: CrossingFacts = {};
  if (record.crossing === Crossing.marked) facts.markings = 'marked';
  if (record.crossing === Crossing.unmarked) facts.markings = 'unmarked';
  if (record.audibleSignal === Tri.yes) facts.signal = 'audible';
  else if (record.crossing === Crossing.traffic_signals) facts.signal = 'traffic';
  return facts.markings || facts.signal ? facts : undefined;
}
