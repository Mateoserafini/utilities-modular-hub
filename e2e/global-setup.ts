import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * Re-siembra la cotización fija y limpia demos + rate_limits antes de cada corrida de Playwright,
 * incluso cuando reuseExistingServer reutiliza un servidor ya levantado (TST-A6).
 */
export default function globalSetup(): void {
  const repoRoot = fileURLToPath(new URL('..', import.meta.url));
  execSync('pnpm --filter server db:seed:e2e', {
    cwd: repoRoot,
    stdio: 'inherit',
  });
}
