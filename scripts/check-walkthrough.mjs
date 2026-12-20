// Usage: node scripts/check-walkthrough.mjs <dir>
// Passes only when <dir>/README.md names all six personas, <dir> holds at least one screenshot per persona,
// and every row of the findings table has a status of "fixed" or "planned" (tracked in the local task list; task numbers
// stay out of committed files). A legacy task-id status is still accepted.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const PERSONAS = [
  { id: 'wheelchair', label: 'wheelchair user' },
  { id: 'blind', label: 'blind walker' },
  { id: 'senior', label: 'senior' },
  { id: 'night-shift', label: 'night-shift worker' },
  { id: 'caregiver', label: 'caregiver' },
  { id: 'lgu', label: 'LGU officer' },
];
const IMAGE = /\.(png|jpe?g|webp)$/i;

const dirArg = process.argv[2];
if (!dirArg) {
  console.error('usage: node scripts/check-walkthrough.mjs <dir>');
  process.exit(2);
}
const dir = resolve(dirArg);
const errors = [];

function files(root) {
  return readdirSync(root).flatMap((name) => {
    const p = join(root, name);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}
const normalise = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-');

const readme = join(dir, 'README.md');
if (!existsSync(readme)) {
  console.error(`FAIL: ${readme} does not exist`);
  process.exit(1);
}
const text = readFileSync(readme, 'utf8');
const flat = normalise(text);

const images = files(dir).filter((f) => IMAGE.test(f));
for (const persona of PERSONAS) {
  if (!flat.includes(normalise(persona.label)) && !flat.includes(persona.id)) errors.push(`README.md does not list the persona "${persona.label}"`);
  const shots = images.filter((f) => normalise(f.slice(dir.length)).includes(persona.id) || normalise(f.slice(dir.length)).includes(normalise(persona.label)));
  if (shots.length === 0) errors.push(`no screenshot for "${persona.label}" (name a file or folder with "${persona.id}")`);
}

// Findings table: the table whose header row contains "status".
const lines = text.split(/\r?\n/);
const headerIdx = lines.findIndex((l) => l.trim().startsWith('|') && /status/i.test(l));
if (headerIdx === -1) {
  errors.push('README.md has no findings table with a "Status" column');
} else {
  const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
  const statusCol = cells(lines[headerIdx]).findIndex((c) => /status/i.test(c));
  const rows = [];
  for (let i = headerIdx + 2; i < lines.length && lines[i].trim().startsWith('|'); i++) rows.push(lines[i]);
  if (rows.length === 0) errors.push('the findings table has no rows');
  rows.forEach((row, i) => {
    const status = (cells(row)[statusCol] ?? '').toLowerCase().replace(/[*_`]/g, '').trim();
    if (!/^(fixed|planned|t\d{3})$/.test(status)) errors.push(`findings row ${i + 1} has status "${status}" (must be "fixed" or "planned")`);
  });
}

if (errors.length) {
  console.error(`FAIL ${dirArg}`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`OK ${dirArg}: 6 personas, ${images.length} screenshots, findings table complete`);
