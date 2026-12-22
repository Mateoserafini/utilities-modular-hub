import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/** Pasada visual (`pnpm e2e:visual`): capturas para mirar a mano, fuera de `pnpm e2e`. */
export default defineConfig({
  ...base,
  testDir: './visual',
  testMatch: '**/*.visual.ts',
  reporter: 'list',
  timeout: 300_000,
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 17e'] } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  // El build de producción del puerto 4173 no hace falta.
  webServer: [base.webServer!].flat().slice(0, 2),
});
