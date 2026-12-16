import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { test } from 'vitest';

// Optional local-only PostgreSQL check. Keep WASM outside Vitest's module loader.
// See README.md for exact package versions and setup. Opting in without the
// packages installed deliberately fails rather than silently losing coverage.
test.skipIf(process.env.REPORTS_LOCAL_DB !== '1')('report SQL on disposable PostGIS', async () => {
  await promisify(execFile)(process.execPath, ['--import', 'tsx', 'server/reports/postgis.mjs'], {
    timeout: 60_000,
    env: { ...process.env, NODE_OPTIONS: '' },
  });
}, 65_000);
