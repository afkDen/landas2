import type { Display } from '../app/theme';
import type { Profile } from '../routing/types';

/**
 * Whether directions are spoken and buzzed. The person's own choice always wins. Until they make one, needs for blind
 * and low vision turn both on, as their card promises, and everyone else starts quiet.
 */
export function spokenFor(display: Pick<Display, 'voice' | 'haptics'>, base: Profile['base']): { voice: boolean; haptics: boolean } {
  const promised = base === 'blind_low_vision';
  return { voice: display.voice ?? promised, haptics: display.haptics ?? promised };
}
