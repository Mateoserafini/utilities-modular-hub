import { afterAll, describe, expect, it } from 'vitest';
import { closeDb, createDb, getDb, pingDb } from '../config/db';

afterAll(closeDb);

describe('pingDb', () => {
  it('devuelve false rápido si Postgres no es alcanzable', async () => {
    const unreachable = createDb('postgres://hub:hub@localhost:1/nope');
    try {
      const started = Date.now();
      await expect(pingDb(unreachable)).resolves.toBe(false);
      // Cota holgada: solo detecta que no queda colgado esperando al timeout de query.
      expect(Date.now() - started).toBeLessThan(4000);
    } finally {
      await unreachable.$client.end();
    }
  });

  it('devuelve true con la base de tests', async () => {
    await expect(pingDb()).resolves.toBe(true);
  });
});

describe('pool', () => {
  it('un error de un cliente inactivo no tira el proceso', () => {
    const pool = getDb().$client;
    expect(() => pool.emit('error', new Error('idle client dropped'))).not.toThrow();
  });

  it('configura timeout de query', () => {
    expect(getDb().$client.options.query_timeout).toBe(5000);
  });
});
