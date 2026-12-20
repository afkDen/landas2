#!/usr/bin/env node
// The icon set is now built from the round 2 drawings. This file only forwards to that builder, so an old
// command can never overwrite the new sprite, glyphs, manifest or map sprite with the retired drawings.
//
//   node docs/design/round2/icons/build-icons.mjs
//
// The retired drawings (pipeline/brand/icons-def.mjs) are gone: the 2.5D masters (build-icon-masters.mjs) read the
// round 2 drawings too.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const r = spawnSync(process.execPath, ['docs/design/round2/icons/build-icons.mjs', ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' });
process.exit(r.status ?? 1);
