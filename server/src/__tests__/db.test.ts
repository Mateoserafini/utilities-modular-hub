import { createServer, type AddressInfo, type Socket } from 'node:net';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { closeDb, createDb, getDb, pingDb } from '../config/db';

afterAll(closeDb);

describe('pingDb', () => {
  it('devuelve false si Postgres no es alcanzable', async () => {
    const unreachable = createDb('postgres://hub:hub@localhost:1/nope');
    try {
      await expect(pingDb(unreachable)).resolves.toBe(false);
    } finally {
      await unreachable.$client.end();
    }
  }, 20_000);

  it('no queda colgado: corta a los 3 s de conexión, antes del timeout de query', async () => {
    // Acepta la conexión TCP y nunca contesta. El reloj es falso: no depende de la carga.
    const sockets: Socket[] = [];
    let accepted!: () => void;
    const connected = new Promise<void>((resolve) => (accepted = resolve));
    const silent = createServer((socket) => {
      sockets.push(socket);
      socket.on('error', () => {});
      accepted();
    });
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const { port } = silent.address() as AddressInfo;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const stuck = createDb(`postgres://hub:hub@127.0.0.1:${port}/nope`);
    try {
      let result: boolean | undefined;
      const ping = pingDb(stuck).then((ok) => (result = ok));
      await connected;
      await vi.advanceTimersByTimeAsync(2999);
      expect(result).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      await ping;
      expect(result).toBe(false);
    } finally {
      vi.useRealTimers();
      sockets.forEach((socket) => socket.destroy());
      silent.close();
      await stuck.$client.end();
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
