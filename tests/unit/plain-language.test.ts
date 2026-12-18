import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
import { m, resetAppLocale, setAppLocale } from '../../src/i18n';
import {
  bannedHits, bannedRules, countWords, fleschKincaid, patternsOf, placeholdersOf, render, scopesOf, sentenceCount,
  syllables, words,
} from '../../src/i18n/plain-language';

/**
 * The plain-language bar for message files (docs/VOICE.md §3, SPEC AC24/AC30, Standing Rule 11):
 * - walker strings average Flesch–Kincaid grade 6.0 or lower, and any walker string of 8+ words scores grade 8 or lower;
 * - word limits: walker sentences 15 words, buttons and labels 4 (5 with a brand name), voice prompts 10;
 * - banned terms and patterns from src/i18n/banned-terms.json, outside the scopes that allow them;
 * - every message with a placeholder, every voice_/notif_ message and every brand-name message has a translator
 *   note in messages/notes.json, whose `sample` fills the placeholders before scoring (§13.7).
 */
type Note = { note: string; sample?: Record<string, string | number>; spoken?: boolean; maxWords?: number };
const messages = JSON.parse(readFileSync('messages/en.json', 'utf8')) as Record<string, unknown>;
const notes = JSON.parse(readFileSync('messages/notes.json', 'utf8')) as Record<string, Note | string>;
const banned = JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8'));
const rules = bannedRules(banned);

const keys = Object.keys(messages).filter((k) => !k.startsWith('$'));
const BRAND = /\b(?:Hatid|Ligtas|Tagapagmapa)\b/;
const noteOf = (key: string) => (typeof notes[key] === 'object' ? (notes[key] as Note) : undefined);
const rendered = (key: string) => patternsOf(messages[key]).map((p) => render(p, noteOf(key)?.sample ?? {}));
const walkerKeys = keys.filter((k) => scopesOf(k).length === 0);

describe('readability helpers', () => {
  test('syllables follow the usual English corrections', () => {
    expect(syllables('walk')).toBe(1);
    expect(syllables('street')).toBe(1);
    expect(syllables('crossing')).toBe(2);
    expect(syllables('table')).toBe(2);
    expect(syllables('checked')).toBe(1);
    expect(syllables('elevator')).toBe(4);
  });
  test('sentences and words are counted from punctuation', () => {
    expect(sentenceCount('Turn left. Then cross the street.')).toBe(2);
    expect(sentenceCount('Start walking')).toBe(1);
    expect(countWords("We don't know if this crossing has a traffic light.")).toBe(10);
  });
  test('placeholder words count as names, two syllables each', () => {
    const r = render('{placeName} is well checked.', { placeName: 'Parañaque City' });
    expect(r.text).toBe('Parañaque City is well checked.');
    expect([...r.named]).toEqual([0, 1]);
    // Without the name rule "Parañaque" (4 syllables) would raise the grade.
    expect(fleschKincaid(r)).toBeLessThan(fleschKincaid({ text: r.text, named: new Set() }));
  });
  test('a hard sentence scores higher than a plain one', () => {
    const plain = fleschKincaid({ text: 'This route avoids stairs.', named: new Set() });
    const hard = fleschKincaid({ text: 'Passability determination necessitates comprehensive infrastructural verification.', named: new Set() });
    expect(plain).toBeLessThan(6);
    expect(hard).toBeGreaterThan(12);
  });
});

describe('messages/en.json meets docs/VOICE.md §3', () => {
  test('every message with a placeholder, every voice_ and notif_ message and every brand name has a note', () => {
    const missing = keys.filter(
      (k) => (placeholdersOf(messages[k]).length > 0 || /^(voice|notif)_/.test(k) || patternsOf(messages[k]).some((p) => BRAND.test(p))) && !noteOf(k),
    );
    expect(missing).toEqual([]);
  });

  test('every note sample fills every placeholder of its message', () => {
    const gaps: string[] = [];
    for (const k of keys) {
      const sample = noteOf(k)?.sample ?? {};
      for (const name of placeholdersOf(messages[k])) if (!(name in sample)) gaps.push(`${k}.${name}`);
    }
    expect(gaps).toEqual([]);
  });

  test('notes only describe keys that exist', () => {
    const stale = Object.keys(notes).filter((k) => !k.startsWith('$') && !(k in messages));
    expect(stale).toEqual([]);
  });

  test('walker strings average grade 6.0 or lower', () => {
    const grades = walkerKeys.flatMap((k) => rendered(k).map((r) => fleschKincaid(r)));
    const average = grades.reduce((a, b) => a + b, 0) / grades.length;
    expect(grades.length).toBeGreaterThan(100);
    expect(average).toBeLessThanOrEqual(6);
  });

  test('every walker string of 8 words or more scores grade 8 or lower', () => {
    const hard: string[] = [];
    for (const k of walkerKeys) {
      for (const r of rendered(k)) {
        if (countWords(r.text) < 8) continue;
        const grade = fleschKincaid(r);
        if (grade > 8) hard.push(`${k} (grade ${grade.toFixed(1)}): "${r.text}"`);
      }
    }
    expect(hard).toEqual([]);
  });

  test('word limits: sentences 15, buttons and labels 4 (5 with a brand name), voice prompts 10', () => {
    const long: string[] = [];
    for (const k of walkerKeys) {
      for (const r of rendered(k)) {
        const n = countWords(r.text);
        const element = k.split('_').at(-1);
        if ((element === 'button' || element === 'label') && n > (BRAND.test(r.text) ? 5 : 4)) long.push(`${k}: ${n} words`);
        if (k.startsWith('voice_') && n > (noteOf(k)?.maxWords ?? 10)) long.push(`${k}: ${n} words`);
        for (const s of r.text.split(/(?<=[.?!])\s+/)) if (words(s).length > 15) long.push(`${k}: a sentence of ${words(s).length} words`);
      }
    }
    expect(long).toEqual([]);
  });

  test('no message uses a banned term outside the scopes that allow it', () => {
    const hits: string[] = [];
    for (const k of keys) {
      for (const r of rendered(k)) for (const name of bannedHits(r.text, scopesOf(k), rules)) hits.push(`${k}: "${r.text}" uses ${name}`);
    }
    expect(hits).toEqual([]);
  });
});

describe('messages/fil.json parity and voice rules', () => {
  const filMessages = JSON.parse(readFileSync('messages/fil.json', 'utf8')) as Record<string, unknown>;
  const filKeys = Object.keys(filMessages).filter((k) => !k.startsWith('$'));
  const filWalkerKeys = filKeys.filter((k) => scopesOf(k).length === 0);
  const filRendered = (key: string) => patternsOf(filMessages[key]).map((p) => render(p, noteOf(key)?.sample ?? {}));
  const SPOKEN_GUIDE_KEYS = new Set([
    'guide_marked',
    'guide_unmarked',
    'guide_unknown',
    'guide_traffic',
    'guide_pedestrian',
    'guide_audible',
    'guide_none',
    'guide_signal_unknown',
    'guide_prepare_left',
    'guide_prepare_right',
    'guide_prepare_turn',
    'guide_left',
    'guide_right',
    'guide_turn',
    'guide_steps',
    'guide_elevator',
    'guide_kerb',
    'guide_ramp',
    'guide_barrier',
    'guide_hazard',
    'guide_arrived',
    'guide_off',
    'guide_reassurance',
    'guide_fil_no_voice',
    'settings_sample',
  ]);

  test('has 100% key parity with messages/en.json and no empty or TBD translations', () => {
    expect(filKeys.toSorted()).toEqual(keys.toSorted());

    const emptyOrTbd: string[] = [];
    for (const k of filKeys) {
      const patterns = patternsOf(filMessages[k]);
      if (patterns.length === 0) emptyOrTbd.push(k);
      for (const p of patterns) {
        if (!p.trim() || /\bTBD\b/i.test(p)) emptyOrTbd.push(k);
      }
    }
    expect(emptyOrTbd).toEqual([]);
  });

  test('preserves every {placeholder} token from messages/en.json', () => {
    const mismatches: string[] = [];
    for (const k of keys) {
      const expected = placeholdersOf(messages[k]).toSorted();
      const actual = placeholdersOf(filMessages[k]).toSorted();
      if (JSON.stringify(expected) !== JSON.stringify(actual)) {
        mismatches.push(`${k}: expected [${expected.join(', ')}], got [${actual.join(', ')}]`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  test('walker strings contain no exclamation marks or leaked English tech/banned patterns', () => {
    const bangs: string[] = [];
    for (const k of filWalkerKeys) {
      for (const r of filRendered(k)) {
        if (r.text.includes('!')) bangs.push(`${k}: "${r.text}"`);
      }
    }
    expect(bangs).toEqual([]);

    const patternHits: string[] = [];
    for (const k of filKeys) {
      for (const r of filRendered(k)) {
        for (const name of bannedHits(r.text, scopesOf(k), rules)) {
          patternHits.push(`${k}: "${r.text}" uses ${name}`);
        }
      }
    }
    expect(patternHits).toEqual([]);
  });

  test('Filipino voice cues (<= 12 words) and walker buttons (<= 5 words) stay concise', () => {
    const tooLong: string[] = [];
    for (const k of filKeys) {
      const isSpoken = SPOKEN_GUIDE_KEYS.has(k) || k.startsWith('voice_') || Boolean(noteOf(k)?.spoken);
      const isWalkerButton = scopesOf(k).length === 0 && k.split('_').at(-1) === 'button';
      for (const r of filRendered(k)) {
        const count = countWords(r.text);
        if (isSpoken && count > 12) tooLong.push(`spoken ${k}: ${count} words ("${r.text}")`);
        if (isWalkerButton && count > 5) tooLong.push(`button ${k}: ${count} words ("${r.text}")`);
      }
    }
    expect(tooLong).toEqual([]);
  });

  describe('Filipino exact count selection', () => {
    afterEach(() => {
      resetAppLocale();
    });

    test('settings_clear_unsent uses singular for 1 and plural for 2, 3, 4, 5, 7, 8, 10', () => {
      setAppLocale('fil');
      const one = m.settings_clear_unsent({ count: 1 });
      expect(one).toContain('mawawala ito.');
      expect(one).not.toContain('mawawala ang mga ito');
      for (const count of [2, 3, 4, 5, 7, 8, 10]) {
        const msg = m.settings_clear_unsent({ count });
        expect(msg, `count=${count}`).toContain('mawawala ang mga ito.');
        expect(msg, `count=${count}`).toContain(`May ${count} `);
      }
    });
  });
});
