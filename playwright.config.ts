import { defineConfig, devices } from '@playwright/test';

// Tests run against the built app (run `npm run build` first) served by server/dev/serve.ts, which stands in for
// Vercel: static files with the vercel.json headers plus the /api functions (Neon dev branch from .env.local).
// 4173 keeps it apart from the dev server on 3100. E2E_PORT and E2E_DIST let a second run in the same checkout use
// its own port and build folder (build it with `npx vite build --outDir <E2E_DIST>`).
const port = Number(process.env.E2E_PORT ?? 4173);

export default defineConfig({
  testDir: './tests/e2e',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [
    {
      name: 'phone',
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: `npm run serve:local -- --port ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
