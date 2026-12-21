/**
 * The English name of a place that the map lists under a Filipino one ("Parkeng Rizal" is also "Rizal Park"). The search
 * data keeps every other name of a place in one list without saying which language it is, so the words decide.
 */
import { tokenize } from './normalize';

const FILIPINO = new Set(['ng', 'nang', 'mga', 'sa', 'ni', 'parke', 'parkeng', 'liwasan', 'liwasang', 'simbahan', 'simbahang', 'palengke', 'pamilihang', 'ospital', 'pagamutang', 'paaralan', 'paaralang', 'pamantasan', 'unibersidad', 'pambansang', 'museo', 'dambana', 'tulay', 'gusali']);
const ENGLISH = new Set(['park', 'square', 'church', 'chapel', 'cathedral', 'parish', 'shrine', 'market', 'hall', 'hospital', 'school', 'college', 'university', 'library', 'museum', 'theater', 'theatre', 'monument', 'memorial', 'bridge', 'embassy', 'office', 'center', 'centre', 'commission', 'court', 'cemetery', 'station', 'terminal', 'national']);

/** `others`: the place's other names, as the data lists them. */
export function englishName(name: string, others: readonly string[]): string {
  const words = tokenize(name);
  if (!words.some((w) => FILIPINO.has(w)) || words.some((w) => ENGLISH.has(w))) return name;
  let best = name;
  let bestShared = -1;
  for (const other of others) {
    const own = tokenize(other);
    if (!own.some((w) => ENGLISH.has(w)) || own.some((w) => FILIPINO.has(w))) continue;
    // "Rizal Park" before "Luneta Park": it keeps the word both names share.
    const shared = own.filter((w) => words.includes(w)).length;
    if (shared > bestShared) [best, bestShared] = [other, shared];
  }
  return best;
}
