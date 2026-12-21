/**
 * The client build's messages (split-messages.ts): the same `m` as Paraglide's, read from tables that arrive when they
 * are needed. `m.key()` looks its words up when it is called, so a function kept from before the tables came, or from
 * before a change of language, still says the right thing. English stands in for a message that has not arrived.
 */
import english from 'virtual:landas-messages/en/first';
import type { AppLocale } from './locale';
import type { m as Compiled } from './paraglide/messages.js';

type Table = Record<string, string | ((inputs: object) => string)>;
type Part = 'first' | 'rest';

const tables: Record<AppLocale, Table> = { en: { ...english }, fil: {} };
const files: Record<AppLocale, Record<Part, () => Promise<{ default: Table }>>> = {
  en: { first: () => Promise.resolve({ default: english }), rest: () => import('virtual:landas-messages/en/rest') },
  fil: { first: () => import('virtual:landas-messages/fil/first'), rest: () => import('virtual:landas-messages/fil/rest') },
};
const have = new Set<string>(['en/first']);
const loads = new Map<string, Promise<void>>();
let shown: AppLocale = 'en';

function load(locale: AppLocale, part: Part): Promise<void> {
  const id = `${locale}/${part}`;
  let running = loads.get(id);
  if (!running) {
    running = files[locale][part]().then(
      (file) => {
        Object.assign(tables[locale], file.default);
        have.add(id);
      },
      (error: unknown) => {
        loads.delete(id); // no signal just now: the next screen asks again
        throw error;
      },
    );
    loads.set(id, running);
  }
  return running;
}

/** What a language still has to download before it can be shown, or null when it is all here. */
export function loadMessages(locale: AppLocale, part: 'first' | 'all' = 'all'): Promise<void> | null {
  const missing = (part === 'first' ? (['first'] as const) : (['first', 'rest'] as const)).filter((p) => !have.has(`${locale}/${p}`));
  return missing.length ? Promise.all(missing.map((p) => load(locale, p))).then(() => undefined) : null;
}

export function showMessages(locale: AppLocale): void {
  shown = locale;
}

const spoken = new Map<string, (inputs?: object, options?: { locale?: AppLocale }) => string>();

export const m = new Proxy({}, {
  get(_, key) {
    if (typeof key !== 'string') return undefined;
    let say = spoken.get(key);
    if (!say) {
      say = (inputs = {}, options) => {
        const words = tables[options?.locale ?? shown][key] ?? tables.en[key] ?? '';
        return typeof words === 'string' ? words : words(inputs);
      };
      spoken.set(key, say);
    }
    return say;
  },
}) as typeof Compiled;
