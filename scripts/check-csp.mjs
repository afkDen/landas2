#!/usr/bin/env node
/**
 * The production Content-Security-Policy (vercel.json) allows styles and scripts only from our own origin. The built
 * index.html carries one inline <style> (the launch splash) and one inline <script> (its light and first map picture,
 * src/app/opening.ts), which have to be there before anything else arrives, so the policy lists their SHA-256 hashes.
 * This check hashes every inline <style> and <script> in dist/index.html and fails when the policy is missing one;
 * `--fix` writes the current hashes into vercel.json (and drops stale ones).
 *
 *   npm run build && node scripts/check-csp.mjs [--fix]
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const fix = process.argv.includes('--fix');
const html = readFileSync('dist/index.html', 'utf8');
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));

const hashesOf = (tag) =>
  [...html.matchAll(new RegExp(`<${tag}(?![^>]*\\bsrc=)[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))]
    .map((m) => m[1])
    .filter((body) => body.trim())
    .map((body) => `'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`);

const need = { 'style-src': hashesOf('style'), 'script-src': hashesOf('script') };

const cspHeader = vercel.headers
  .flatMap((h) => h.headers.map((x) => ({ rule: h, header: x })))
  .find(({ rule, header }) => rule.source === '/(.*)' && header.key === 'Content-Security-Policy')?.header;
if (!cspHeader) {
  console.error('check-csp: no Content-Security-Policy header for /(.*) in vercel.json');
  process.exit(1);
}

const directives = cspHeader.value.split(';').map((d) => d.trim()).filter(Boolean);
const missing = [];
const out = directives.map((d) => {
  const [name, ...values] = d.split(/\s+/);
  if (!(name in need)) return d;
  const kept = values.filter((v) => !v.startsWith("'sha256-") || need[name].includes(v));
  for (const h of need[name]) if (!values.includes(h)) missing.push(`${name} ${h}`);
  return [name, ...kept, ...need[name].filter((h) => !kept.includes(h))].join(' ');
});

if (!missing.length && out.join('; ') === directives.join('; ')) {
  console.log(`check-csp: ok (${need['style-src'].length} inline style, ${need['script-src'].length} inline script allowed by hash)`);
  process.exit(0);
}
if (!fix) {
  console.error(`check-csp: vercel.json does not match the built index.html:\n  ${missing.join('\n  ') || 'stale hashes present'}\nRun: node scripts/check-csp.mjs --fix`);
  process.exit(1);
}
cspHeader.value = out.join('; ');
writeFileSync('vercel.json', `${JSON.stringify(vercel, null, 2)}\n`);
console.log(`check-csp: vercel.json updated (${missing.length} hash(es) added)`);
