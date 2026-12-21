import { defineConfig, devices } from '@playwright/test';

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://hub:hub@localhost:5433/hub_test';

export default defineConfig({
  testDir: '.',
  globalSetup: './global-setup.ts',
  outputDir: '../test-results',
  reporter: [['list'], ['html', { outputFolder: '../playwright-report', open: 'never' }]],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      grepInvert: /@mobile/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      grepInvert: /@desktop/,
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: [
    {
      command:
        'pnpm --filter server db:migrate:test && pnpm --filter server db:seed:e2e && pnpm --filter server exec tsx src/main.ts',
      url: 'http://localhost:3000/api/v1/health',
      env: {
        NODE_ENV: 'development',
        DATABASE_URL: TEST_DATABASE_URL,
        PORT: '3000',
        AUTH_RATE_LIMIT_MAX: '10000',
        E2E_HOOKS: '1',
        // Sin API key nunca se manda un mail real; en desarrollo el link va a la consola.
        RESEND_API_KEY: '',
      },
      reuseExistingServer: !process.env.CI,
      cwd: '..',
    },
    {
      command: 'pnpm --filter client dev',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      cwd: '..',
    },
  ],
});
