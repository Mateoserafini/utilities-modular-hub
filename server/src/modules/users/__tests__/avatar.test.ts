import https from 'node:https';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { format } from 'node:util';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema, authResponseSchema, meResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb } from '../../../config/db';
import { resetDb } from '../../../test/db';
import { register } from '../../../test/auth-helpers';
import { createCloudinaryUploader, type AvatarUploader } from '../avatar-uploader';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64),
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.alloc(64),
]);
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(64)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

const uploader = vi.fn<AvatarUploader>(
  async ({ userId }) => `https://res.cloudinary.com/demo/image/upload/avatars/${userId}.jpg`,
);
const app = createApp({ avatarUploader: uploader });

beforeEach(async () => {
  await resetDb();
  uploader.mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(closeDb);

async function token(target = app) {
  return authResponseSchema.parse((await register(target)).body).data.accessToken;
}

const upload = (t: string, file: Buffer, filename: string, contentType: string, target = app) =>
  request(target)
    .post('/api/v1/users/me/avatar')
    .set('Authorization', `Bearer ${t}`)
    .attach('avatar', file, { filename, contentType });

describe('POST /api/v1/users/me/avatar', () => {
  it('sube la imagen y guarda avatarUrl', async () => {
    const t = await token();
    const res = await upload(t, PNG, 'yo.png', 'image/png');
    expect(res.status).toBe(200);
    const { user } = meResponseSchema.parse(res.body).data;
    expect(user.avatarUrl).toBe(
      `https://res.cloudinary.com/demo/image/upload/avatars/${user.id}.jpg`,
    );
    expect(uploader).toHaveBeenCalledTimes(1);
    const sent = uploader.mock.calls[0]![0];
    expect(sent.userId).toBe(user.id);
    expect(sent.buffer.equals(PNG)).toBe(true);
    const me = await request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${t}`);
    expect(meResponseSchema.parse(me.body).data.user.avatarUrl).toBe(user.avatarUrl);
  });

  it('acepta JPEG y WebP', async () => {
    const t = await token();
    expect((await upload(t, JPEG, 'yo.jpg', 'image/jpeg')).status).toBe(200);
    expect((await upload(t, WEBP, 'yo.webp', 'image/webp')).status).toBe(200);
  });

  it('borde exacto de 2 MB pasa (200) y 2 MB + 1 byte falla (413)', async () => {
    const t = await token();
    const exact = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024 - PNG.length)]);
    expect(exact.length).toBe(2 * 1024 * 1024);
    expect((await upload(t, exact, 'exact.png', 'image/png')).status).toBe(200);

    const over = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024 - PNG.length + 1)]);
    expect(over.length).toBe(2 * 1024 * 1024 + 1);
    const res = await upload(t, over, 'over.png', 'image/png');
    expect(res.status).toBe(413);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('SVG o GIF disfrazados de image/jpeg → 400 sin llegar al uploader', async () => {
    const t = await token();
    for (const [buf, name] of [
      [SVG, 'xss.jpg'],
      [GIF, 'anim.jpg'],
    ] as const) {
      const res = await upload(t, buf, name, 'image/jpeg');
      expect(res.status, name).toBe(400);
      expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    }
    expect(uploader).not.toHaveBeenCalled();
  });

  it('rechaza campos extra en el multipart (fields: 0) → 400', async () => {
    const t = await token();
    const res = await request(app)
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${t}`)
      .field('extra', 'valor')
      .attach('avatar', PNG, { filename: 'yo.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect(uploader).not.toHaveBeenCalled();
  });

  it('rate limit por usuario (10/h): el 11.º intento → 429 RATE_LIMITED (MED-11)', async () => {
    const t = await token();
    for (let i = 0; i < 10; i++) {
      expect((await upload(t, PNG, 'yo.png', 'image/png')).status).toBe(200);
    }
    const limited = await upload(t, PNG, 'yo.png', 'image/png');
    expect(limited.status).toBe(429);
    expect(apiErrorSchema.parse(limited.body).error.code).toBe('RATE_LIMITED');
  });

  it('sin archivo → 400', async () => {
    const res = await request(app)
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${await token()}`);
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('un archivo que no es imagen → 400 aunque diga image/png', async () => {
    const res = await upload(
      await token(),
      Buffer.from('hola, no soy una imagen'),
      'x.png',
      'image/png',
    );
    expect(res.status).toBe(400);
    expect(uploader).not.toHaveBeenCalled();
  });

  it('archivo de más de 2 MB → 413', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);
    const t = await token();
    const res = await upload(t, big, 'big.png', 'image/png');
    expect(res.status).toBe(413);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(uploader).not.toHaveBeenCalled();
    const me = await request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${t}`);
    expect(meResponseSchema.parse(me.body).data.user.avatarUrl).toBeNull();
  });

  it('un archivo en un campo que no se llama "avatar" → 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${await token()}`)
      .attach('foto', PNG, { filename: 'yo.png', contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect(uploader).not.toHaveBeenCalled();
  });

  it('sin sesión → 401', async () => {
    const res = await request(app)
      .post('/api/v1/users/me/avatar')
      .attach('avatar', PNG, { filename: 'yo.png', contentType: 'image/png' });
    expect(res.status).toBe(401);
  });

  it('si Cloudinary falla → 502 y no cambia el avatar', async () => {
    const t = await token();
    uploader.mockRejectedValueOnce(new Error('cloudinary down'));
    const res = await upload(t, PNG, 'yo.png', 'image/png');
    expect(res.status).toBe(502);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UPSTREAM_ERROR');
    const me = await request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${t}`);
    expect(meResponseSchema.parse(me.body).data.user.avatarUrl).toBeNull();
  });

  it('sin Cloudinary configurado → 503 antes de Multer (rechaza con 503 incluso un multipart inválido)', async () => {
    const plain = createApp();
    const t = await token(plain);
    const withPng = await upload(t, PNG, 'yo.png', 'image/png', plain);
    expect(withPng.status).toBe(503);
    expect(apiErrorSchema.parse(withPng.body).error.code).toBe('SERVICE_UNAVAILABLE');
    // Un campo extra habría dado 400 en Multer; al validarse antes del upload responde 503.
    const withExtraField = await request(plain)
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${t}`)
      .field('extra', '1');
    expect(withExtraField.status).toBe(503);
    expect(apiErrorSchema.parse(withExtraField.body).error.code).toBe('SERVICE_UNAVAILABLE');
  });
});

describe('createCloudinaryUploader (SDK real de cloudinary, TST-A1)', () => {
  it('configura el SDK real, envía folder, public_id, format webp y crop 256x256 por HTTPS y resetea caché si falla la carga', async () => {
    let capturedOptions: https.RequestOptions | undefined;
    let capturedBody = Buffer.alloc(0);
    let capturedTimeout: number | undefined;

    vi.spyOn(https, 'request').mockImplementation(((
      options: https.RequestOptions,
      cb?: (res: EventEmitter & { statusCode?: number; headers?: Record<string, string> }) => void,
    ) => {
      capturedOptions = options;
      const chunks: Buffer[] = [];
      const reqStream = new PassThrough() as PassThrough & {
        setTimeout: (ms: number, handler?: () => void) => unknown;
      };
      reqStream.setTimeout = (ms: number) => {
        capturedTimeout = ms;
        return reqStream;
      };
      reqStream.on('data', (chunk: Buffer) => chunks.push(chunk));
      reqStream.on('finish', () => {
        capturedBody = Buffer.concat(chunks);
        const res = new EventEmitter() as EventEmitter & {
          statusCode?: number;
          headers?: Record<string, string>;
        };
        res.statusCode = 200;
        res.headers = { 'content-type': 'application/json' };
        cb?.(res);
        res.emit(
          'data',
          Buffer.from(
            JSON.stringify({
              secure_url:
                'https://res.cloudinary.com/mi-nube/image/upload/v1/utilities-hub/avatars/user-42.webp',
            }),
          ),
        );
        res.emit('end');
      });
      return reqStream as unknown as ReturnType<typeof https.request>;
    }) as typeof https.request);

    const realUploader = createCloudinaryUploader('cloudinary://api_k3y:s3cr3t@mi-nube');
    const url = await realUploader({ userId: 'user-42', buffer: PNG, mimeType: 'image/png' });

    expect(url).toBe(
      'https://res.cloudinary.com/mi-nube/image/upload/v1/utilities-hub/avatars/user-42.webp',
    );
    expect(capturedOptions?.hostname).toBe('api.cloudinary.com');
    expect(capturedOptions?.path).toBe('/v1_1/mi-nube/image/upload');
    expect(capturedTimeout).toBe(15_000);
    const bodyText = capturedBody.toString('utf8');
    expect(bodyText).toContain('name="folder"\r\n\r\nutilities-hub/avatars');
    expect(bodyText).toContain('name="public_id"\r\n\r\nuser-42');
    expect(bodyText).toContain('name="format"\r\n\r\nwebp');
    expect(bodyText).toContain('c_fill,g_face,h_256,w_256');
    expect(bodyText).toContain('name="api_key"\r\n\r\napi_k3y');
  });

  it('un rechazo de Cloudinary se registra con su estado, sin credenciales, firma ni archivo', async () => {
    let body = '';
    let signature = '';
    vi.spyOn(https, 'request').mockImplementation(((
      _options: https.RequestOptions,
      cb: (res: EventEmitter & { statusCode: number; headers: object }) => void,
    ) => {
      const reqStream = new PassThrough() as PassThrough & { setTimeout: () => unknown };
      reqStream.setTimeout = () => reqStream;
      reqStream.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      reqStream.on('finish', () => {
        signature = /name="signature"\r\n\r\n([0-9a-f]+)/.exec(body)![1]!;
        const res = Object.assign(new EventEmitter(), { statusCode: 401, headers: {} });
        cb(res);
        // Así responde Cloudinary: el mensaje repite la firma y los parámetros firmados.
        const message = `Invalid Signature ${signature}. String to sign - 'public_id=u&timestamp=1'.`;
        res.emit('data', Buffer.from(JSON.stringify({ error: { message } })));
        res.emit('end');
      });
      return reqStream as unknown as ReturnType<typeof https.request>;
    }) as typeof https.request);
    const real = createApp({
      avatarUploader: createCloudinaryUploader('cloudinary://api_k3y:s3cr3t@mi-nube'),
    });
    const t = await token(real);
    const lines: string[] = [];
    for (const method of ['error', 'warn', 'log', 'info'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        lines.push(format(...args));
      });
    }

    const res = await upload(t, PNG, 'foto-privada.png', 'image/png', real);

    expect(res.status).toBe(502);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UPSTREAM_ERROR');
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toEqual({
      event: 'users.avatar_upload_failed',
      errors: [{ name: 'Error', message: 'Invalid Signature [oculto]', status: 401 }],
    });
    for (const value of [signature, 'api_k3y', 's3cr3t', 'timestamp', 'PNG', 'foto-privada']) {
      expect(lines[0]).not.toContain(value);
    }
  });

  it('si la inicialización de cloudinary falla una vez, resetea la promesa cacheada y permite reintentar', async () => {
    vi.resetModules();
    let fail = true;
    vi.doMock('cloudinary', () => ({
      v2: {
        config: vi.fn(() => {
          if (fail) throw new Error('config failed');
        }),
        uploader: {
          upload_stream: vi.fn((_opts, cb) => {
            const stream = new PassThrough();
            stream.on('finish', () => cb(null, { secure_url: 'https://res.cloudinary.com/ok.webp' }));
            return stream;
          }),
        },
      },
    }));
    try {
      const { createCloudinaryUploader: fresh } = await import('../avatar-uploader');
      const uploadFn = fresh('cloudinary://k:s@demo');
      await expect(
        uploadFn({ userId: 'u1', buffer: PNG, mimeType: 'image/png' }),
      ).rejects.toThrow('config failed');
      fail = false;
      await expect(
        uploadFn({ userId: 'u1', buffer: PNG, mimeType: 'image/png' }),
      ).resolves.toBe('https://res.cloudinary.com/ok.webp');
    } finally {
      vi.doUnmock('cloudinary');
      vi.resetModules();
    }
  });
});
