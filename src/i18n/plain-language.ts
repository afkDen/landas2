/**
 * Plain-language checks for message files (docs/VOICE.md §3 and §13): rendering messages with sample placeholder
 * values, the Flesch–Kincaid grade, word counts and the banned-terms rules of src/i18n/banned-terms.json.
 * Dependency-free so the unit tests (and later the rendered-screen AC30 test) can share it.
 */

export type MessageValue = string | MessageVariant[] | Record<string, unknown>;
interface MessageVariant {
  declarations?: string[];
  selectors?: string[];
  match?: Record<string, string>;
}

/** One rendered string; `named` marks words that came from a placeholder (place, street and brand names). */
export interface RenderedText {
  text: string;
  named: Set<number>;
}

export const BRAND_NAMES = ['LANDAS', 'Hatid', 'Ligtas', 'Tagapagmapa'];

/** Every pattern of a message (plain string or each variant of a variant message). */
export function patternsOf(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(patternsOf);
  if (value && typeof value === 'object') {
    const v = value as MessageVariant;
    return v.match ? Object.values(v.match).flatMap(patternsOf) : [];
  }
  return [];
}

export function placeholdersOf(value: unknown): string[] {
  const names = new Set<string>();
  for (const p of patternsOf(value)) for (const m of p.matchAll(/\{([A-Za-z_]\w*)\}/g)) names.add(m[1] as string);
  return [...names];
}

const WORD = /[\p{L}\p{N}][\p{L}\p{N}'’.\u2011-]*/gu;

/** Fills placeholders with sample values and records which words came from a placeholder. */
export function render(pattern: string, sample: Record<string, string | number>): RenderedText {
  // Strip markup placeholders ({#b} … {/b}) first: they carry no words.
  const clean = pattern.replace(/\{[#/][A-Za-z_]\w*\}/g, '');
  let text = '';
  const named = new Set<number>();
  let last = 0;
  for (const m of clean.matchAll(/\{([A-Za-z_]\w*)\}/g)) {
    text += clean.slice(last, m.index);
    const before = countWords(text);
    const value = String(sample[m[1] as string] ?? 'Ana');
    text += value;
    const after = countWords(text);
    for (let i = before; i < after; i++) named.add(i);
    last = (m.index ?? 0) + m[0].length;
  }
  text += clean.slice(last);
  return { text, named };
}

export function words(text: string): string[] {
  return text.match(WORD) ?? [];
}

export function countWords(text: string): number {
  return words(text).length;
}

/** English syllables by vowel groups with the usual corrections (silent final e, -le, -ed). Numbers count as 1. */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 1;
  if (w.length <= 3) return 1;
  // Silent endings: "-es", "-ed" and a final "e" after a consonant ("-le" keeps its syllable: "table").
  const s = w.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = s.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function sentenceCount(text: string): number {
  const parts = text.split(/[.?!]+(?:\s+|$)/).filter((p) => countWords(p) > 0);
  return Math.max(1, parts.length);
}

/**
 * Flesch–Kincaid grade: 0.39 × words/sentences + 11.8 × syllables/words − 15.59. Brand names and words from
 * placeholders (place and street names) count as 2 syllables each (VOICE §3).
 */
export function fleschKincaid(r: RenderedText): number {
  const list = words(r.text);
  if (!list.length) return 0;
  let syl = 0;
  list.forEach((w, i) => {
    syl += r.named.has(i) || BRAND_NAMES.includes(w) ? 2 : syllables(w);
  });
  return 0.39 * (list.length / sentenceCount(r.text)) + 11.8 * (syl / list.length) - 15.59;
}

/** The scopes a message key belongs to (docs/VOICE.md §13.2); empty means the walker scope. */
export function scopesOf(key: string): string[] {
  const parts = key.split('_');
  const scopes: string[] = [];
  if (key.startsWith('console_')) scopes.push('console');
  if (key.startsWith('trust_data_') || key.startsWith('app_credit_')) scopes.push('credits');
  if (key.startsWith('trust_coverage_')) scopes.push('coverage');
  if (key.startsWith('safety_')) scopes.push('safety');
  if (parts.slice(1).includes('why')) scopes.push('why');
  if (parts.slice(1).includes('more')) scopes.push('moreInfo');
  return scopes;
}

interface Term {
  term: string;
  match: 'word' | 'phrase' | 'regex';
  allowedIn: string[];
}
interface Pattern {
  id: string;
  regex: string;
  flags: string;
  allowedIn: string[];
}
export interface BannedRule {
  name: string;
  re: RegExp;
  allowedIn: string[];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function bannedRules(banned: { terms: Term[]; patterns: Pattern[] }): BannedRule[] {
  const compile = (t: Term): RegExp => {
    if (t.match === 'regex') return new RegExp(t.term, 'iu');
    if (t.match === 'phrase') return new RegExp(`\\b${t.term.split(/[\s-]+/).map(escape).join('[\\s-]+')}\\b`, 'iu');
    return new RegExp(`\\b${escape(t.term)}(?:s|es)?\\b`, 'iu');
  };
  return [
    ...banned.terms.map((t) => ({ name: t.term, re: compile(t), allowedIn: t.allowedIn })),
    ...banned.patterns.map((p) => ({ name: p.id, re: new RegExp(p.regex, p.flags), allowedIn: p.allowedIn })),
  ];
}

/** Banned rules a text breaks in the given scopes. */
export function bannedHits(text: string, scopes: string[], rules: BannedRule[]): string[] {
  return rules.filter((r) => !r.allowedIn.some((s) => scopes.includes(s)) && r.re.test(text)).map((r) => r.name);
}
