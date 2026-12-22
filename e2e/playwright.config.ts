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
      testIgnore: '**/push/**',
      grepInvert: /@mobile/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      testIgnore: '**/push/**',
      grepInvert: /@desktop/,
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
    {
      // Motor de Safari (WebKit) con perfil de iPhone de 390 px. No emula la PWA instalada ni push.
      name: 'iphone',
      testIgnore: '**/push/**',
      grepInvert: /@desktop/,
      // WebKit en Windows tarda cerca del doble: el recorrido de Grupos no entra en 90 s.
      timeout: 60_000,
      use: { ...devices['iPhone 17e'] },
    },
    {
      // Web Push de punta a punta contra el build de producción, el único con service worker.
      name: 'push',
      testDir: './push',
      // En serie: un tick recorre a todos los usuarios y se llevaría el aviso de otro test.
      workers: 1,
      use: {
        ...devices['Desktop Chrome'],
        // El headless completo: el recortado no muestra notificaciones.
        channel: 'chromium',
        baseURL: 'http://localhost:4173',
        timezoneId: 'America/Argentina/Buenos_Aires',
      },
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
        // 4173 es el build que usa el proyecto push; su proxy reenvía el Origin del navegador.
        CORS_ALLOWED_ORIGINS: 'http://localhost:5173,http://localhost:4173',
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
    {
      // El preview hereda el proxy /api del server de desarrollo.
      command:
        'pnpm --filter client exec vite build && pnpm --filter client exec vite preview --port 4173',
      // Explícito: un NODE_ENV de desarrollo del entorno local dejaría el build sin service worker.
      env: { NODE_ENV: 'production' },
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      cwd: '..',
    },
  ],
});
