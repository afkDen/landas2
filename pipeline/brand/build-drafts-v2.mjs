// vector mascot: write the round 2 vector drafts (themable master + one baked file per theme) for the drafts page.
// Run from the app root: node pipeline/brand/build-drafts-v2.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { drawings, themed, small16 } from './pawikan-svg.mjs';

const dir = 'docs/brand/mascot/drafts-v2/vector';
mkdirSync(dir, { recursive: true });
const rows = [];
for (const [name, fn] of Object.entries(drawings)) {
  const master = fn();
  writeFileSync(`${dir}/v-${name}.svg`, master);
  for (const t of ['light', 'dark', 'lowglare']) writeFileSync(`${dir}/v-${name}-${t}.svg`, themed(master, t));
  rows.push([`v-${name}.svg`, Buffer.byteLength(master), gzipSync(master, { level: 9 }).length]);
}
const s16 = small16();
writeFileSync(`${dir}/v-small16.svg`, s16);
writeFileSync(`${dir}/v-small16-bare.svg`, small16({ plate: false }));
rows.push(['v-small16.svg', Buffer.byteLength(s16), gzipSync(s16, { level: 9 }).length]);
for (const [f, raw, gz] of rows) console.log(`${f.padEnd(20)} ${raw} raw / ${gz} gzip`);
