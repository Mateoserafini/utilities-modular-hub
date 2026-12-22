import request from 'supertest';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { authResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { users } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import * as repo from '../auth.repository';

const app = createApp({
  googleVerifier: async (idToken) => ({
    googleId: idToken,
    email: 'nuevo@example.com',
    name: 'Nuevo',
  }),
});
const google = (idToken: string) => request(app).post('/api/v1/auth/google').send({ idToken });

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());
afterAll(closeDb);

it('si otro pedido crea la cuenta entre la búsqueda por Google y la búsqueda por email, entra igual', async () => {
  const first = authResponseSchema.parse((await google('g-nuevo')).body).data.user;
  vi.spyOn(repo, 'findUserByGoogleId').mockResolvedValueOnce(undefined);
  const res = await google('g-nuevo');
  expect(res.status).toBe(200);
  expect(authResponseSchema.parse(res.body).data.user.id).toBe(first.id);
  expect(await getDb().select().from(users)).toHaveLength(1);
});
