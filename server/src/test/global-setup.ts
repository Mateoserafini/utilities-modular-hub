import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { runMigrations } from '../db/migrate';

export default async function setup(): Promise<void> {
  config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });
  await runMigrations(
    process.env.TEST_DATABASE_URL ?? 'postgres://hub:hub@localhost:5433/hub_test',
  );
}
