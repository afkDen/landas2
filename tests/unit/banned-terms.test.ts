import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

/**
 * Message-file lint for the banned terms and patterns (SPEC AC30, docs/VOICE.md §3 and §13.2).
 * Reads src/i18n/banned-terms.json as the single source of truth; scopes come from each key's name.
 */
type Term = { term: string; match: 'word' | 'phrase' | 'regex'; allowedIn: string[] };
type Pattern = { id: string; regex: string; flags: string; allowedIn: string[] };
const banned = JSON.parse(readFileSync('src/i18n/banned-terms.json', 'utf8')) as { terms: Term[]; patterns: Pattern[] };
const messages = JSON.parse(readFileSync('messages/en.json', 'utf8')) as Record<string, unknown>;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function compile(t: Term): RegExp {
  if (t.match === 'regex') return new RegExp(t.term, 'iu');
  if (t.match === 'phrase') return new RegExp(`\\b${t.term.split(/[\s-]+/).map(escape).join('[\\s-]+')}\\b`, 'iu');
  return new RegExp(`\\b${escape(t.term)}(?:s|es)?\\b`, 'iu');
}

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

/** Every string inside a message, including plural variants. Placeholders are filled with a neutral word. */
function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value.replace(/\{[A-Za-z_]\w*\}/g, 'Ana')];
  if (Array.isArray(value)) return value.flatMap(texts);
  if (value && typeof value === 'object') {
    const v = value as { match?: Record<string, unknown> };
    return v.match ? Object.values(v.match).flatMap(texts) : [];
  }
  return [];
}

const rules = [
  ...banned.terms.map((t) => ({ name: t.term, re: compile(t), allowedIn: t.allowedIn })),
  ...banned.patterns.map((p) => ({ name: p.id, re: new RegExp(p.regex, p.flags), allowedIn: p.allowedIn })),
];

test('no message uses a banned term outside the scopes that allow it', () => {
  const hits: string[] = [];
  for (const [key, value] of Object.entries(messages)) {
    if (key.startsWith('$')) continue;
    const scopes = scopesOf(key);
    for (const text of texts(value)) {
      for (const rule of rules) {
        if (rule.allowedIn.some((s) => scopes.includes(s))) continue;
        if (rule.re.test(text)) hits.push(`${key}: "${text}" uses ${rule.name}`);
      }
    }
  }
  expect(hits).toEqual([]);
});

test('sign-in and account screens never use the technical words for passkeys', () => {
  const technical = /\b(webauthn|fido2?|credentials?|authenticators?|assertion|attestation|token|cookie|session)\b/iu;
  const keys = Object.keys(messages).filter((k) => k.startsWith('settings_signin') || k.startsWith('settings_codes') || k.startsWith('settings_recovery') || k.startsWith('settings_account'));
  expect(keys.length).toBeGreaterThan(30);
  for (const key of keys) for (const text of texts(messages[key])) expect(text, key).not.toMatch(technical);
});

test('scopes are read from the key name', () => {
  expect(scopesOf('console_open_barriers_label')).toEqual(['console']);
  expect(scopesOf('route_card_why_tradeoff')).toEqual(['why']);
  expect(scopesOf('settings_signin_more_what_body')).toEqual(['moreInfo']);
  expect(scopesOf('settings_signin_title')).toEqual([]);
});
