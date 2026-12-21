/** How an instruction looks: its icon, and the short "Then …" line for the one after it. The spoken words are prompts.ts. */
import { m } from '../i18n';
import type { Crossing, Landmark } from './engine/path';

const hasLights = (signal?: Crossing['signal']) => signal === 'traffic' || signal === 'pedestrian' || signal === 'audible';

const ICONS: Partial<Record<Landmark['kind'], string>> = {
  left: 'turn-left', right: 'turn-right', 'u-turn': 'u-turn', steps: 'steps', elevator: 'elevator', ramp: 'ramp', kerb: 'curb-high',
  barrier: 'hazard-construction',
};

export function cueIcon(cue: { kind: string; signal?: Crossing['signal']; markings?: Crossing['markings'] }): string {
  if (cue.kind === 'crossing') return hasLights(cue.signal) ? 'crossing-signal' : cue.markings === 'unmarked' ? 'crossing-unmarked' : 'crossing';
  return ICONS[cue.kind as Landmark['kind']] ?? 'straight';
}

/** Only what comes soon after the next instruction helps; farther off it is one more thing to remember. */
const SOON_M = 120;

const THEN: Partial<Record<Landmark['kind'], () => string>> = {
  left: m.walk_then_left, right: m.walk_then_right, 'u-turn': m.walk_then_back, steps: m.walk_then_steps, elevator: m.walk_then_elevator,
  barrier: m.walk_then_barrier,
};

export function thenLine(landmarks: readonly Landmark[], next: { atM: number }): { icon: string; text: string } | null {
  // Curbs and ramps come with almost every corner; saying them ahead of time would bury the turns.
  const after = landmarks.find((l) => l.atM > next.atM + 1 && l.kind !== 'kerb' && l.kind !== 'ramp');
  if (!after || after.atM - next.atM > SOON_M) return null;
  const text = after.kind === 'crossing' ? (hasLights(after.signal) ? m.walk_then_lights() : m.walk_then_crossing()) : THEN[after.kind]?.();
  return text ? { icon: cueIcon(after), text } : null;
}
