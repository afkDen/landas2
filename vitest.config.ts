import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'server/**/*.test.ts', 'api/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    environment: 'node',
    passWithNoTests: false,
  },
});
