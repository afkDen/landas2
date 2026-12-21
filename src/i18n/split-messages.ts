/**
 * Build step: a visit downloads the words of one language, and first only the words its first screen can show.
 *
 * Paraglide compiles one function per message and language, and a page that uses any of them brings them all: both
 * languages were 120 KB of the start download. In the client build this plugin answers every import of the compiled
 * `messages.js` with `messages.lazy.ts`, which looks messages up in tables, and cuts each language into two tables:
 * `first` (what the start code and the map home use, found by reading their imports) and `rest`. English `first` is
 * part of the start code; everything else is its own file, kept for offline use like the rest of the app.
 *
 * Dev, unit tests and the static privacy pages keep the plain Paraglide modules (`messages.full.ts` has the same
 * exports), so nothing about writing messages changes.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Plugin } from 'vite';

/** The screens that must be able to speak before the `rest` table has arrived. */
export const FIRST_SCREEN = ['src/app/main.tsx', 'src/map/HomePage.tsx', 'src/map/HomePanel.tsx', 'src/map/MapView.tsx'];

const COMPILED = 'src/i18n/paraglide/messages';
const VIRTUAL = 'virtual:landas-messages/';

function fileOf(from: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null;
  const base = resolve(dirname(from), spec);
  for (const f of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) if (existsSync(f) && statSync(f).isFile()) return f;
  return null;
}

/** The entry files and everything they import at start, as absolute paths. Lazy and type-only imports are not followed. */
export function importedAtStart(entries: string[]): Set<string> {
  const seen = new Set<string>();
  const queue = entries.map((e) => resolve(e));
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.tsx?$/.test(file)) continue;
    const code = readFileSync(file, 'utf8');
    for (const hit of code.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^'"]*?\bfrom\s+)?['"]([^'"]+)['"]/gm)) {
      const next = fileOf(file, hit[1]!);
      if (next) queue.push(next);
    }
  }
  return seen;
}

/** Message keys named in the first screens' code. */
export function firstKeys(entries: string[] = FIRST_SCREEN): Set<string> {
  const keys = new Set<string>();
  for (const file of importedAtStart(entries)) {
    if (/\.tsx?$/.test(file)) for (const hit of readFileSync(file, 'utf8').matchAll(/\bm\.([a-z]\w*)/g)) keys.add(hit[1]!);
  }
  return keys;
}

/** One compiled language module as `key: "words"` or `key: (i) => …` entries, for the wanted keys. */
export function messageTable(compiled: string, wanted: (key: string) => boolean): string {
  const [head = '', ...blocks] = compiled.replace(/\/\*\*[\s\S]*?\*\//g, '').split(/^export const /m);
  const entries: string[] = [];
  for (const block of blocks) {
    const at = block.indexOf(' =');
    const key = block.slice(0, at);
    if (!wanted(key)) continue;
    const fn = block.slice(at + 2).trim().replace(/;$/, '');
    const plain = /^\(\) => \{\s*return\s+\((`(?:[^`\\$]|\\.|\$(?!\{))*`)\)\s*\};?$/.exec(fn);
    // A message without parts is a plain string: smaller, and nothing for the phone to compile.
    entries.push(`${key}:${plain ? JSON.stringify(new Function(`return ${plain[1]}`)() as string) : `(${fn})`}`);
  }
  const imports = head.split('\n').filter((l) => l.startsWith('import ')).join('\n').replaceAll('"../', `"/${COMPILED.replace(/messages$/, '')}`);
  return `${imports}\nexport default {${entries.join(',\n')}};\n`;
}

export function splitMessages(): Plugin {
  let first: Set<string> | null = null;
  return {
    name: 'landas-split-messages',
    apply: 'build',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (source.startsWith(VIRTUAL)) return `\0${source}`;
      if (!importer || !/paraglide\/messages\.js$|\.\/messages\.full$/.test(source)) return null;
      // The compiled files may import each other; only the app's own imports are answered.
      if (importer.replaceAll('\\', '/').includes('/src/i18n/paraglide/')) return null;
      return resolve('src/i18n/messages.lazy.ts');
    },
    load(id) {
      if (!id.startsWith(`\0${VIRTUAL}`)) return null;
      const [locale, part] = id.slice(VIRTUAL.length + 1).split('/');
      const keys = (first ??= firstKeys());
      return { code: messageTable(readFileSync(`${COMPILED}/${locale}.js`, 'utf8'), (k) => keys.has(k) === (part === 'first')), moduleType: 'js' };
    },
  };
}
