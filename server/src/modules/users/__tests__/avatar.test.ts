import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema, authResponseSchema, meResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb } from '../../../config/db';
import { resetDb } from '../../../test/db';
import { register } from '../../../test/auth-helpers';
import type { AvatarUploader } from '../avatar-uploader';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64),
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);

const uploader = vi.fn<AvatarUploader>(
  async ({ userId }) => `https://res.cloudinary.com/demo/image/upload/avatars/${userId}.jpg`,
);
const app = createApp({ avatarUploader: uploader });

beforeEach(async () => {
  await resetDb();
  uploader.mockClear();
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

  it('acepta JPEG', async () => {
    expect((await upload(await token(), JPEG, 'yo.jpg', 'image/jpeg')).status).toBe(200);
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

  it('sin Cloudinary configurado → 503', async () => {
    const plain = createApp();
    const res = await upload(await token(plain), PNG, 'yo.png', 'image/png', plain);
    expect(res.status).toBe(503);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('SERVICE_UNAVAILABLE');
  });
});
