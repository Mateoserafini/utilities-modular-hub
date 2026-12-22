import { getDb } from '../../config/db';
import * as repo from './auth.repository';

/** Borra cuentas demo vencidas con todos sus datos (CU-19), un lote por tick. No necesita envío push. */
export async function purgeDemoAccountsJob(ctx: { now: Date }): Promise<void> {
  await getDb().transaction((tx) => repo.deleteExpiredDemoUsers(tx, ctx.now));
}
