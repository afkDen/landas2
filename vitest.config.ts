import { defineConfig } from 'vitest/config';

// Database tests share one dev branch (rate-limit counters, the Hatid sweep, retention), so their files run one at
// a time; everything else runs in parallel.
const all = ['src/**/*.test.ts', 'src/**/*.test.tsx', 'server/**/*.test.ts', 'api/**/*.test.ts', 'tests/unit/**/*.test.ts'];
const database = ['server/**/*.db.test.ts'];

export default defineConfig({
  test: {
    environment: 'node',
    passWithNoTests: false,
    projects: [
      { extends: true, test: { name: 'unit', include: all, exclude: database } },
      { extends: true, test: { name: 'database', include: database, fileParallelism: false } },
    ],
  },
});
