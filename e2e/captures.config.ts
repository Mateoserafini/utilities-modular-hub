import { defineConfig } from '@playwright/test';
import visual from './visual.config';

/**
 * Regenera las capturas de la landing (`pnpm landing:captures`). Aparte de `pnpm e2e:visual`
 * porque escribe archivos versionados: client/public/landing/ y features/landing/captures.ts.
 */
export default defineConfig({
  ...visual,
  testMatch: '**/*.capture.ts',
  projects: [{ name: 'landing' }],
});
