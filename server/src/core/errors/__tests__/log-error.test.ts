import { format } from 'node:util';
import { sql } from 'drizzle-orm';
import express from 'express';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, createDb, getDb } from '../../../config/db';
import { users } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { errorHandler } from '../../middleware/error-handler';

const EMAIL = 'privado@example.com';
const HASH = '$2b$12$hashsupersecretoquenodebeverse';
const PRIVATE = [EMAIL, HASH, 'Nombre Reservado', 'params:'];

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());
afterAll(closeDb);

const insert = () =>
  getDb().insert(users).values({ name: 'Nombre Reservado', email: EMAIL, passwordHash: HASH });

const failure = (run: PromiseLike<unknown>): Promise<unknown> =>
  Promise.resolve(run).then(
    () => Promise.reject(new Error('la consulta tenía que fallar')),
    (err: unknown) => err,
  );

interface Entry {
  name?: string;
  message?: string;
  code?: string;
  constraint?: string;
  table?: string;
  query?: string;
  stack?: string;
}

/** Pasa `err` por el manejador de errores: la respuesta y todo lo que se escribió en la consola. */
async function handle(err: unknown) {
  const lines: string[] = [];
  for (const method of ['error', 'warn', 'log', 'info'] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      lines.push(format(...args));
    });
  }
  const app = express();
  app.get('/x', (_req, _res, next) => next(err));
  app.use(errorHandler);
  const res = await request(app).get('/x');
  expect(res.status).toBe(500);
  expect(res.body).toEqual({
    error: { code: 'INTERNAL_ERROR', message: 'Error interno del servidor.', details: [] },
  });
  expect(lines).toHaveLength(1);
  const line = lines[0]!;
  const logged = JSON.parse(line) as { event: string; errors: Entry[] };
  expect(logged.event).toBe('http.unhandled_error');
  return { line, errors: logged.errors };
}

const expectNoPrivateValues = (line: string) => {
  for (const value of PRIVATE) expect(line).not.toContain(value);
};

describe('log de un error inesperado', () => {
  it('consulta fallida: SQLSTATE, restricción, tabla y SQL sin valores', async () => {
    await insert();
    const { line, errors } = await handle(await failure(insert()));

    expectNoPrivateValues(line);
    expect(errors).toHaveLength(2);
    expect(errors[0]!.query).toContain('insert into "users"');
    expect(errors[0]!.query).toContain('$1');
    expect(errors[0]!.stack).toMatch(/^\s+at /);
    expect(errors[0]).not.toHaveProperty('message');
    expect(errors[1]).toMatchObject({
      code: '23505',
      constraint: 'users_email_unique',
      table: 'users',
    });
    expect(errors[1]!.stack).toMatch(/^\s+at /);
    expect(errors[1]).not.toHaveProperty('message');
  });

  it('un mensaje de Postgres que cita el valor tampoco sale', async () => {
    const { line, errors } = await handle(
      await failure(getDb().execute(sql`select ${EMAIL}::int`)),
    );

    expectNoPrivateValues(line);
    expect(errors.at(-1)!.code).toBe('22P02');
  });

  it('a cualquier profundidad de `cause`, ni los envoltorios repiten los valores', async () => {
    await insert();
    const failed = (await failure(insert())) as Error;
    const wrapped = new Error(`no se pudo: ${failed.message}`, {
      cause: new Error(`intermedio: ${failed.message}`, { cause: failed }),
    });
    const { line, errors } = await handle(wrapped);

    expectNoPrivateValues(line);
    expect(errors).toHaveLength(4);
    expect(errors.at(-1)!.constraint).toBe('users_email_unique');
  });

  it('sin respuesta de Postgres conserva el motivo de la conexión, sin los parámetros', async () => {
    const unreachable = createDb('postgres://hub:hub@localhost:1/nope');
    try {
      const { line, errors } = await handle(
        await failure(unreachable.execute(sql`select ${EMAIL}`)),
      );

      expectNoPrivateValues(line);
      expect(errors[0]!.query).toBe('select $1');
      expect(errors[1]!.code).toBe('ECONNREFUSED');
    } finally {
      await unreachable.$client.end();
    }
  }, 20_000);

  it('un error que no es de la base conserva mensaje y stack, también los de su causa', async () => {
    const err = new TypeError('no se pudo armar el resumen', {
      cause: new RangeError('fecha fuera de rango'),
    });
    const { errors } = await handle(err);

    expect(errors.map(({ name, message }) => ({ name, message }))).toEqual([
      { name: 'TypeError', message: 'no se pudo armar el resumen' },
      { name: 'RangeError', message: 'fecha fuera de rango' },
    ]);
    expect(errors[0]!.stack).toContain('log-error.test.ts');
  });

  it('las credenciales salen de mensaje y stack; las propiedades extra no se registran', async () => {
    const { line, errors } = await handle(
      Object.assign(new Error('Unknown API key 123456789012345'), {
        request_options: { auth: 'api_k3y:s3cr3t' },
      }),
    );

    expect(errors[0]!.message).toBe('Unknown API key [oculto]');
    expect(errors[0]!.stack).toMatch(/^\s+at /);
    for (const value of ['123456789012345', 'api_k3y', 's3cr3t']) {
      expect(line).not.toContain(value);
    }
  });

  it('una cadena de causas circular se registra una sola vez', async () => {
    const err = new Error('vuelta');
    err.cause = err;
    const { errors } = await handle(err);

    expect(errors).toHaveLength(1);
  });
});

describe('log de un error del pool', () => {
  it('un cliente inactivo cortado por Postgres se registra con su SQLSTATE y sin valores', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    getDb().$client.emit(
      'error',
      Object.assign(new Error(`terminado: ${EMAIL}`), { severity: 'FATAL', code: '57P01' }),
    );

    expect(log).toHaveBeenCalledTimes(1);
    const line = format(...log.mock.calls[0]!);
    expectNoPrivateValues(line);
    expect(JSON.parse(line)).toMatchObject({
      event: 'db.pool_error',
      errors: [{ code: '57P01' }],
    });
  });
});
