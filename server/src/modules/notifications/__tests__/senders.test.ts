import { createHash } from 'node:crypto';
import https from 'node:https';
import { createServer, type AddressInfo } from 'node:net';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app';
import { createWebPushSender } from '../push-sender';
import { createQstashVerifier } from '../qstash-verifier';

const CURRENT = 'current-signing-secret-for-tests';
const NEXT = 'next-signing-secret-for-tests';
const URL_OF_TICK = 'https://modular-hub.matuserafini.com/api/v1/internal/notifications/tick';

async function sign(
  body: string,
  opts: { secret?: string; url?: string; ttl?: number; nbfOffset?: number } = {},
) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ body: createHash('sha256').update(body).digest('base64url') })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('Upstash')
    .setSubject(opts.url ?? URL_OF_TICK)
    .setIssuedAt(now)
    .setNotBefore(now + (opts.nbfOffset ?? 0))
    .setExpirationTime(now + (opts.ttl ?? 300))
    .sign(new TextEncoder().encode(opts.secret ?? CURRENT));
}

const verifier = createQstashVerifier({
  currentSigningKey: CURRENT,
  nextSigningKey: NEXT,
  url: URL_OF_TICK,
});

describe('createQstashVerifier (Receiver real de @upstash/qstash)', () => {
  it('acepta una firma de la clave actual o de la siguiente sobre el mismo cuerpo', async () => {
    const body = '{"a": 1}';
    expect(await verifier({ signature: await sign(body), body })).toBe(true);
    expect(await verifier({ signature: await sign(body, { secret: NEXT }), body })).toBe(true);
  });

  it('rechaza un cuerpo distinto, otra clave, otra URL, una firma vencida y basura', async () => {
    const body = '{"a": 1}';
    const signature = await sign(body);
    expect(await verifier({ signature, body: '{"a": 2}' })).toBe(false);
    expect(await verifier({ signature: await sign(body, { secret: 'otra-clave' }), body })).toBe(
      false,
    );
    expect(
      await verifier({
        signature: await sign(body, { url: 'https://modular-hub.matuserafini.com/otro' }),
        body,
      }),
    ).toBe(false);
    expect(await verifier({ signature: await sign(body, { ttl: -600 }), body })).toBe(false);
    expect(await verifier({ signature: 'no-es-un-jwt', body })).toBe(false);
  });

  it('de punta a punta por HTTP: cuerpo crudo con espacios y firma real', async () => {
    const app = createApp({ qstashVerifier: verifier });
    const body = '{ "x":   [1, 2] }\n';
    const ok = await request(app)
      .post('/api/v1/internal/notifications/tick')
      .set('Content-Type', 'application/json')
      .set('Upstash-Signature', await sign(body))
      .send(body);
    expect(ok.status).toBe(200);
    const tampered = await request(app)
      .post('/api/v1/internal/notifications/tick')
      .set('Content-Type', 'application/json')
      .set('Upstash-Signature', await sign(body))
      .send('{"x":[1,2]}');
    expect(tampered.status).toBe(401);
  });

  it('rechaza firma con nbf futuro y firma de cuerpo vacío presentada con cuerpo no vacío', async () => {
    expect(await verifier({ signature: await sign('', { nbfOffset: 600 }), body: '' })).toBe(false);
    const emptySig = await sign('');
    expect(await verifier({ signature: emptySig, body: '{}' })).toBe(false);
    expect(await verifier({ signature: emptySig, body: '' })).toBe(true);
  });
});

describe('createWebPushSender', () => {
  afterEach(() => {
    vi.doUnmock('web-push');
    vi.resetModules();
  });

  it('manda el payload JSON con los detalles VAPID y propaga el error del servicio push', async () => {
    const sendNotification = vi.fn(async (..._args: unknown[]) => ({}));
    vi.resetModules();
    vi.doMock('web-push', () => ({ sendNotification }));
    const { createWebPushSender: create } = await import('../push-sender');
    const sender = create({ publicKey: 'pub', privateKey: 'priv', subject: 'mailto:a@b.co' });
    expect(sender.publicKey).toBe('pub');
    const payload = { title: 'T', body: 'B', url: '/profile' };
    const target = { endpoint: 'https://fcm.googleapis.com/x', p256dh: 'k', auth: 'a' };
    await sender.send(target, payload);
    expect(sendNotification).toHaveBeenCalledWith(
      { endpoint: target.endpoint, keys: { p256dh: 'k', auth: 'a' } },
      JSON.stringify(payload),
      expect.objectContaining({
        vapidDetails: { subject: 'mailto:a@b.co', publicKey: 'pub', privateKey: 'priv' },
      }),
    );
    sendNotification.mockRejectedValueOnce(Object.assign(new Error('gone'), { statusCode: 410 }));
    await expect(sender.send(target, payload)).rejects.toMatchObject({ statusCode: 410 });
  });

  it('se crea sin cargar la librería', () => {
    const sender = createWebPushSender({
      publicKey: 'p',
      privateKey: 'q',
      subject: 'mailto:a@b.co',
    });
    expect(sender.publicKey).toBe('p');
  });
});

describe('createWebPushSender con la librería real', () => {
  it('carga web-push y cifra el envío contra un puerto local efímero: falla por la red, no por la librería', async () => {
    const { createECDH, randomBytes } = await import('node:crypto');
    const webpush = await import('web-push');
    const vapid = webpush.generateVAPIDKeys();
    const device = createECDH('prime256v1');
    device.generateKeys();
    // Servidor efímero en puerto 0 que cierra de inmediato: sin depender del puerto 9 del SO.
    const server = createServer((socket) => socket.destroy());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const sender = createWebPushSender({
        publicKey: vapid.publicKey,
        privateKey: vapid.privateKey,
        subject: 'mailto:no-reply@matuserafini.com',
      });
      const error = await sender
        .send(
          {
            endpoint: `https://127.0.0.1:${port}/push`,
            p256dh: device.getPublicKey().toString('base64url'),
            auth: randomBytes(16).toString('base64url'),
          },
          { title: 't', body: 'b', url: '/' },
        )
        .then(
          () => undefined,
          (e: unknown) => e,
        );
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(TypeError);
      expect((error as NodeJS.ErrnoException).code).toMatch(
        /ECONNREFUSED|ECONNRESET|EACCES|ERR_SSL|EPROTO/,
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe('createWebPushSender: cabeceras que emite la librería real', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    [{ ttl: 21_600, urgency: 'high' as const }, 21_600],
    [undefined, 60],
  ])('TTL y Urgency del pedido (%o)', async (delivery, ttl) => {
    const { createECDH, randomBytes } = await import('node:crypto');
    const webpush = await import('web-push');
    const vapid = webpush.generateVAPIDKeys();
    const device = createECDH('prime256v1');
    device.generateKeys();
    const server = createServer((socket) => socket.destroy());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    // Sin reemplazarla: se observa el pedido real que arma web-push.
    const outgoing = vi.spyOn(https, 'request');
    try {
      const sender = createWebPushSender({
        publicKey: vapid.publicKey,
        privateKey: vapid.privateKey,
        subject: 'mailto:no-reply@matuserafini.com',
      });
      const target = {
        endpoint: `https://127.0.0.1:${port}/push`,
        p256dh: device.getPublicKey().toString('base64url'),
        auth: randomBytes(16).toString('base64url'),
      };
      await sender.send(target, { title: 't', body: 'b', url: '/' }, delivery).catch(() => {});
      expect(outgoing).toHaveBeenCalledTimes(1);
      const [options] = outgoing.mock.calls[0]! as unknown as [{ headers: object }];
      expect(options.headers).toMatchObject({ TTL: ttl, Urgency: 'high' });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
