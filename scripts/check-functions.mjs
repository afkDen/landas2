#!/usr/bin/env node
/**
 * Fails when a Vercel Function cannot load under plain Node ESM.
 *
 * Vercel compiles each TypeScript file of a function on its own and keeps the import paths as written, then
 * runs the result as native ES modules ("type": "module"). Node ESM never guesses a file extension, so an
 * import like `../server/http/router` loads under tsx, Vite and Vitest but fails in production with
 * ERR_MODULE_NOT_FOUND. This check reproduces the production loader:
 *
 *   node scripts/check-functions.mjs
 *     Compiles every file each api/ entry reaches, file by file (TypeScript transpileModule, as Vercel does),
 *     into a temporary folder, then imports each entry with plain Node. Needs no network and no secrets. Used
 *     in CI before merge.
 *
 *   node scripts/check-functions.mjs --vercel-output [.vercel/output]
 *     Imports every Node function that `vercel build` produced, exactly as it will be deployed. Used by the
 *     Deploy workflow between build and deploy.
 *
 * Importing must not need the database or any secret: server modules read the environment at call time.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const failures = [];

/** Imports one built entry and checks that it exports a handler. */
async function load(label, file) {
  try {
    const mod = await import(pathToFileURL(file).href);
    const handlers = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'default'].filter((k) => k in mod);
    if (handlers.length === 0) throw new Error('exports no handler (GET, POST, … or default)');
    console.log(`ok   ${label} (${handlers.join(', ')})`);
  } catch (err) {
    failures.push(label);
    console.error(`FAIL ${label}\n     ${err?.code ? `${err.code}: ` : ''}${err?.message ?? err}`);
  }
}

/** Function entries Vercel creates from api/: every source file except _private ones. */
function apiEntries() {
  const files = readdirSync(join(root, 'api'), { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && /\.(ts|mts|js|mjs)$/.test(d.name) && !d.name.startsWith('_'))
    .map((d) => join(d.parentPath, d.name));
  // Vercel would deploy a test file here as a public function: keep tests in server/ instead.
  for (const f of files.filter((f) => /\.(test|spec)\./.test(f))) {
    failures.push(f);
    console.error(`FAIL ${relative(root, f)} is a test file inside api/, which Vercel deploys as a function`);
  }
  return files.filter((f) => !/\.(test|spec)\./.test(f));
}

/** Finds the source file a relative import points at, the way tsc and bundlers do (for tracing only). */
function sourceFor(fromFile, spec) {
  const base = resolve(dirname(fromFile), spec);
  const stem = base.replace(/\.(js|mjs|jsx)$/, '');
  const candidates = [base, `${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile());
}

/** Output path for a source file, as Vercel emits it: .ts/.tsx/.mts become .js/.js/.mjs, the rest is copied. */
function outPath(outDir, file) {
  const rel = relative(root, file).replace(/\.mts$/, '.mjs').replace(/\.tsx?$/, '.js');
  return join(outDir, rel);
}

async function checkSources() {
  // Loaded here so the --vercel-output mode runs with no dev dependencies installed.
  const { default: ts } = await import('typescript');
  const outDir = mkdtempSync(join(tmpdir(), 'landas-functions-'));
  try {
    // The package scope: "type": "module" and the dependencies, as in the deployed function.
    cpSync(join(root, 'package.json'), join(outDir, 'package.json'));
    symlinkSync(join(root, 'node_modules'), join(outDir, 'node_modules'), 'junction');

    const entries = apiEntries();
    const seen = new Set();
    const queue = [...entries];
    while (queue.length) {
      const file = queue.pop();
      if (seen.has(file)) continue;
      seen.add(file);
      const target = outPath(outDir, file);
      mkdirSync(dirname(target), { recursive: true });
      const text = readFileSync(file, 'utf8');
      if (/\.(m?ts|tsx)$/.test(file)) {
        const { outputText } = ts.transpileModule(text, {
          fileName: file,
          compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2023,
            jsx: ts.JsxEmit.ReactJSX,
            verbatimModuleSyntax: true,
          },
        });
        writeFileSync(target, outputText);
      } else {
        writeFileSync(target, text);
      }
      if (!/\.(m?[jt]sx?)$/.test(file)) continue;
      for (const { fileName: spec } of ts.preProcessFile(text, true, true).importedFiles) {
        if (!spec.startsWith('.')) continue;
        const src = sourceFor(file, spec);
        if (src) queue.push(src);
        // An import that resolves to nothing is left for the Node import below to report.
      }
    }
    console.log(`Compiled ${seen.size} files reached from ${entries.length} api/ entries.`);
    for (const entry of entries) await load(relative(root, entry).replaceAll('\\', '/'), outPath(outDir, entry));
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

async function checkVercelOutput(dir) {
  const functionsDir = join(dir, 'functions');
  if (!existsSync(functionsDir)) {
    console.error(`No ${functionsDir}. Run \`vercel build\` first.`);
    process.exit(1);
  }
  const configs = readdirSync(functionsDir, { recursive: true })
    .map(String)
    .filter((p) => p.replaceAll('\\', '/').endsWith('.func/.vc-config.json'));
  let count = 0;
  for (const rel of configs) {
    const funcDir = join(functionsDir, dirname(rel));
    const config = JSON.parse(readFileSync(join(functionsDir, rel), 'utf8'));
    if (!String(config.runtime ?? '').startsWith('nodejs')) continue;
    count++;
    await load(relative(functionsDir, funcDir).replaceAll('\\', '/'), join(funcDir, config.handler));
  }
  if (count === 0) {
    console.error('Found no Node.js functions in the build output.');
    process.exit(1);
  }
}

const flag = process.argv.indexOf('--vercel-output');
if (flag > -1) await checkVercelOutput(resolve(root, process.argv[flag + 1] ?? '.vercel/output'));
else await checkSources();

if (failures.length) {
  console.error(`\n${failures.length} function check(s) failed. Relative imports in api/, server/, db/ and`);
  console.error('the src/ modules they use need the .js extension (see docs/DECISIONS.md, 2026-12-16).');
  process.exit(1);
}
// Some modules keep handles open (database pools are lazy, but be safe): end explicitly.
process.exit(0);
