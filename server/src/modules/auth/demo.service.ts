import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { DEMO_DURATION_HOURS, type DemoInput } from '@hub/shared';
import { getDb } from '../../config/db';
import { ServiceUnavailableError } from '../../core/errors/app-error';
import { DEFAULT_CATEGORIES } from '../expenses/default-categories';
import * as repo from './auth.repository';
import { issueSession, type Session } from './auth.service';
import { seedDemoData } from './demo-seed';

export const DEMO_MAX_ACTIVE = 200;
export const DEMO_CAP_MESSAGE =
  'Hay muchas cuentas demo en uso ahora. Probá de nuevo en unas horas.';

export class DemoCapError extends ServiceUnavailableError {
  constructor() {
    super(DEMO_CAP_MESSAGE);
  }
}

/** Candado global del alta: serializa contar y crear para que pedidos simultáneos no pasen el tope. */
const DEMO_CREATE_LOCK = 1_911_000_019;

/**
 * Crea una cuenta demo nueva (CU-19) con datos de muestra y abre su sesión. El candado global cubre
 * solo contar e insertar el usuario; el seeding va después, en su propia transacción.
 */
export async function createDemoAccount(
  input: DemoInput,
  options: { now: Date; maxActive?: number },
): Promise<Session> {
  const { now } = options;
  const maxActive = options.maxActive ?? DEMO_MAX_ACTIVE;
  const db = getDb();
  const user = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${DEMO_CREATE_LOCK})`);
    if ((await repo.countActiveDemoUsers(tx, now)) >= maxActive) {
      throw new DemoCapError();
    }
    return repo.insertUser(tx, {
      name: 'Cuenta demo',
      email: `demo-${randomUUID()}@demo.invalid`,
      passwordHash: null,
      emailVerified: true,
      demoExpiresAt: new Date(now.getTime() + DEMO_DURATION_HOURS * 60 * 60 * 1000),
      ...(input.timezone ? { timezone: input.timezone } : {}),
    });
  });
  try {
    return await db.transaction(async (tx) => {
      await repo.seedUserDefaults(tx, user.id, DEFAULT_CATEGORIES);
      await seedDemoData(tx, user, now);
      return issueSession(tx, user);
    });
  } catch (err) {
    // Si el borrado también falla, la cuenta queda vacía y sin sesión hasta que vence y se purga.
    await db
      .transaction((tx) => repo.deleteDemoUsers(tx, [user.id]))
      .catch(() => console.warn(JSON.stringify({ event: 'auth.demo.cleanup_failed' })));
    throw err;
  }
}
