import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const source = readFileSync(new URL('./routes.tsx', import.meta.url), 'utf8');
const messages = JSON.parse(readFileSync(new URL('../../messages/en.json', import.meta.url), 'utf8')) as Record<string, string>;

const expected = [
  'saved', 'help', 'you', 'search', 'plan', 'go', 'report/new', 'report/:id', 'me/reports', 'place/:id', 'station/:id',
  'hatid/new', 'h/:id', 'offline', 'profiles', 'settings', 'community', 'mapathon/:id', 'audit/:taskId',
  'console/*', 'about/coverage', 'about/data', 'privacy', 'safety', 'signin', 'signin/recovery', 'account',
];

test('every route in ARCHITECTURE.md section 3 is registered as a lazy route', () => {
  expect(source).toContain('index: true');
  for (const path of expected) expect(source).toContain(`path: '${path}', lazy:`);
});

function* tsxFiles(dir: URL): Generator<URL> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const child = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
    if (entry.isDirectory() && entry.name !== 'paraglide') yield* tsxFiles(child);
    else if (entry.name.endsWith('.tsx')) yield child;
  }
}

test('every message called as m.key() exists in en.json', () => {
  const used = new Set<string>();
  for (const file of tsxFiles(new URL('../', import.meta.url)))
    for (const match of readFileSync(file, 'utf8').matchAll(/\bm\.([a-z0-9_]+)\(/g)) used.add(match[1] as string);
  expect(used.size).toBeGreaterThan(20);
  for (const key of used) expect(messages).toHaveProperty(key);
});
