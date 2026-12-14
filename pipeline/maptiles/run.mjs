// npm run pipeline:tiles -> python -m maptiles build (inside pipeline/.venv, created like pipeline-test.mjs does).
// Extra arguments pass through: npm run pipeline:tiles -- --steps pedestrian,packs
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const pipeline = resolve('pipeline');
const isWin = process.platform === 'win32';
const venvPython = join(pipeline, '.venv', isWin ? 'Scripts' : 'bin', isWin ? 'python.exe' : 'python');

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (r.error) {
    console.error(`pipeline:tiles: could not run ${cmd}: ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) process.exit(r.status ?? 1);
}

if (!existsSync(venvPython)) {
  const candidates = isWin ? [['py', ['-3.12']], ['python', []], ['py', ['-3']]] : [['python3.12', []], ['python3', []], ['python', []]];
  const found = candidates.find(([cmd, pre]) => spawnSync(cmd, [...pre, '--version'], { stdio: 'ignore' }).status === 0);
  if (!found) {
    console.error('pipeline:tiles: no Python 3 found on PATH.');
    process.exit(1);
  }
  run(found[0], [...found[1], '-m', 'venv', join(pipeline, '.venv')]);
}
const ready = spawnSync(venvPython, ['-c', 'import osmium, pmtiles, yaml'], { stdio: 'ignore' }).status === 0;
if (!ready) run(venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', join(pipeline, 'requirements.txt')]);

run(venvPython, ['-m', 'maptiles', 'build', ...process.argv.slice(2)], { cwd: pipeline });
