// Runs pytest for the data pipeline inside pipeline/.venv, creating it and installing requirements.txt when needed.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const pipeline = resolve('pipeline');
const venv = join(pipeline, '.venv');
const isWin = process.platform === 'win32';
const venvPython = isWin ? join(venv, 'Scripts', 'python.exe') : join(venv, 'bin', 'python');

function run(cmd, args) {
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.error) {
    console.error(`pipeline-test: could not run ${cmd}: ${r.error.message}`);
    process.exit(1);
  }
  if (r.status !== 0) process.exit(r.status ?? 1);
}

if (!existsSync(venvPython)) {
  // Python 3.12 is what CI uses; prefer it, then fall back to whatever is on PATH.
  const candidates = isWin ? [['py', ['-3.12']], ['python', []], ['py', ['-3']]] : [['python3.12', []], ['python3', []], ['python', []]];
  const found = candidates.find(([cmd, pre]) => spawnSync(cmd, [...pre, '--version'], { stdio: 'ignore' }).status === 0);
  if (!found) {
    console.error('pipeline-test: no Python 3 found on PATH.');
    process.exit(1);
  }
  console.log(`pipeline-test: creating ${venv}`);
  run(found[0], [...found[1], '-m', 'venv', venv]);
}

// A venv made earlier (for example by the spike scripts) may lack some requirements: install them when an import fails.
const ready = spawnSync(venvPython, ['-c', 'import osmium, shapely, pytest'], { stdio: 'ignore' }).status === 0;
if (!ready) {
  console.log('pipeline-test: installing pipeline/requirements.txt');
  run(venvPython, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', join(pipeline, 'requirements.txt')]);
}

run(venvPython, ['-m', 'pytest', join('pipeline', 'tests')]);
