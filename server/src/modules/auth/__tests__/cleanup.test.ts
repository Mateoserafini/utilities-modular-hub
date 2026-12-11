import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { setRateLimitPurgeEvery } from '../../../core/middleware/rate-limit';
import { resetDb } from '../../../test/db';
import {
  cookieValue,
  refreshCookieFrom,
  register,
  validRegistration,
} from '../../../test/auth-helpers';
import { hashToken } from '../tokens';

const app = createApp();

beforeEach(resetDb);
afterEach(() => {
  setRateLimitPurgeEvery(50);
  vi.restoreAllMocks();
});
afterAll(closeDb);

/**
 * No hay interfaz pública que liste los refresh tokens ni las filas del limitador: la limpieza
 * se comprueba contando filas, y los casos viejos se arman con SQL (el reloj de la base no se
 * puede adelantar desde un test).
 */
async function tokenCount(userId: string): Promise<number> {
  const res = await getDb().execute(sql`select 1 from refresh_tokens where user_id = ${userId}`);
  return res.rowCount ?? 0;
}

async function insertToken(
  userId: string,
  name: string,
  { expiresIn, revokedAgo }: { expiresIn: string; revokedAgo?: string },
): Promise<void> {
  await getDb().execute(sql`
    insert into refresh_tokens (user_id, token_hash, expires_at, revoked_at)
    values (${userId}, ${name}, now() + ${expiresIn}::interval,
      ${revokedAgo ? sql`now() - ${revokedAgo}::interval` : sql`null`})
  `);
}

async function hashesOf(userId: string): Promise<string[]> {
  const res = await getDb().execute<{ token_hash: string }>(
    sql`select token_hash from refresh_tokens where user_id = ${userId} order by token_hash`,
  );
  return res.rows.map((row) => row.token_hash).filter((hash) => hash.startsWith('seed-'));
}

describe('limpieza de refresh tokens al emitir una sesión', () => {
  async function seeded() {
    const reg = await register(app);
    const userId = authResponseSchema.parse(reg.body).data.user.id;
    const other = await register(app, { email: 'bea@example.com' });
    const otherId = authResponseSchema.parse(other.body).data.user.id;
    await insertToken(userId, 'seed-vencido', { expiresIn: '-1 minute' });
    await insertToken(userId, 'seed-rotado-viejo', {
      expiresIn: '1 day',
      revokedAgo: '31 seconds',
    });
    await insertToken(userId, 'seed-rotado-reciente', {
      expiresIn: '1 day',
      revokedAgo: '10 seconds',
    });
    await insertToken(userId, 'seed-activo', { expiresIn: '1 day' });
    await insertToken(otherId, 'seed-ajeno-vencido', { expiresIn: '-1 minute' });
    return { userId, otherId };
  }

  // Solo se borran los vencidos: los rotados quedan para detectar el reuso (robo).
  const expected = ['seed-activo', 'seed-rotado-reciente', 'seed-rotado-viejo'];

  it('login borra solo los vencidos y deja los rotados y los activos', async () => {
    const { userId, otherId } = await seeded();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: validRegistration.email, password: validRegistration.password });
    expect(res.status).toBe(200);
    expect(await hashesOf(userId)).toEqual(expected);
    // La sesión nueva y la del registro siguen; los tokens de otro usuario no se tocan.
    expect(await tokenCount(userId)).toBe(5);
    expect(await hashesOf(otherId)).toEqual(['seed-ajeno-vencido']);
  });

  it('refresh hace la misma limpieza y la sesión rotada sigue funcionando', async () => {
    const reg = await register(app);
    const userId = authResponseSchema.parse(reg.body).data.user.id;
    const cookie = cookieValue(refreshCookieFrom(reg)!);
    await insertToken(userId, 'seed-vencido', { expiresIn: '-1 minute' });
    await insertToken(userId, 'seed-rotado-viejo', {
      expiresIn: '1 day',
      revokedAgo: '31 seconds',
    });
    await insertToken(userId, 'seed-rotado-reciente', {
      expiresIn: '1 day',
      revokedAgo: '10 seconds',
    });
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${cookie}`);
    expect(res.status).toBe(200);
    expect(await hashesOf(userId)).toEqual(['seed-rotado-reciente', 'seed-rotado-viejo']);
    // El token rotado recién (dentro de la gracia) todavía se acepta.
    const again = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${cookie}`);
    expect(again.status).toBe(200);
  });

  it('un token rotado hace más de 30 s, presentado después de otra sesión del usuario, sigue detectándose como reuso', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const reg = await register(app);
    const userId = authResponseSchema.parse(reg.body).data.user.id;
    const stolen = cookieValue(refreshCookieFrom(reg)!);
    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${stolen}`);
    expect(rotated.status).toBe(200);
    await getDb().execute(
      sql`update refresh_tokens set revoked_at = now() - interval '31 seconds' where token_hash = ${hashToken(stolen)}`,
    );
    // Otra emisión de sesión del mismo usuario (la limpieza oportunista corre acá).
    const again = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: validRegistration.email, password: validRegistration.password });
    expect(again.status).toBe(200);
    expect(await tokenCount(userId)).toBeGreaterThan(1);

    const reuse = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${stolen}`);
    expect(reuse.status).toBe(401);
    expect(await tokenCount(userId)).toBe(0);
  });

  it('el registro no borra nada ajeno: un usuario nuevo no afecta a otros', async () => {
    const { otherId } = await seeded();
    await register(app, { email: 'cris@example.com' });
    expect(await hashesOf(otherId)).toEqual(['seed-ajeno-vencido']);
  });
});

describe('limpieza ocasional de rate_limits', () => {
  const expiredKeys = async () => {
    const res = await getDb().execute(sql`select key from rate_limits where key like 'viejo:%'`);
    return res.rowCount ?? 0;
  };

  async function seedRows() {
    await getDb().execute(sql`
      insert into rate_limits (key, hits, reset_at) values
        ('viejo:1', 3, now() - interval '1 minute'),
        ('viejo:2', 1, now() - interval '1 hour'),
        ('vigente:1', 1, now() + interval '10 minutes')
    `);
  }

  it('cada N incrementos borra las filas vencidas y conserva las vigentes', async () => {
    setRateLimitPurgeEvery(3);
    await seedRows();
    const login = () =>
      request(app).post('/api/v1/auth/login').send({ email: 'x@example.com', password: 'nope' });
    await login();
    await login();
    expect(await expiredKeys()).toBe(2);
    expect((await login()).status).toBe(401);
    expect(await expiredKeys()).toBe(0);
    const left = await getDb().execute(sql`select key from rate_limits where key = 'vigente:1'`);
    expect(left.rowCount).toBe(1);
  });

  it('con el valor por defecto no limpia en cada pedido', async () => {
    await seedRows();
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'x@example.com', password: 'nope' });
    expect(await expiredKeys()).toBe(2);
  });

  it('si la limpieza falla, el pedido responde igual', async () => {
    setRateLimitPurgeEvery(1);
    const real = getDb().execute.bind(getDb());
    vi.spyOn(getDb(), 'execute').mockImplementation(((query: Parameters<typeof real>[0]) =>
      JSON.stringify(query).includes('delete from rate_limits')
        ? Promise.reject(new Error('falla'))
        : real(query)) as never);
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'x@example.com', password: 'nope' });
    expect(res.status).toBe(401);
  });
});
