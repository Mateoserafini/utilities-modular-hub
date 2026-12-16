import { getDb } from '../../config/db';
import * as repo from './auth.repository';

/** Borra las cuentas demo vencidas con todos sus datos (CU-19). No necesita envío push. */
export async function purgeDemoAccountsJob(ctx: { now: Date }): Promise<void> {
  await repo.deleteExpiredDemoUsers(getDb(), ctx.now);
}
