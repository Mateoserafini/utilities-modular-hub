import request from 'supertest';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiErrorSchema, authResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { userModules, users } from '../../../db/schema';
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

it('si el alta choca por el googleId, entra a la cuenta que ya existe', async () => {
  const first = authResponseSchema.parse((await google('g-nuevo')).body).data.user;
  // Otro email: el alta solo puede chocar por `users_google_id_unique`.
  await getDb().update(users).set({ email: 'anterior@example.com' });
  vi.spyOn(repo, 'findUserByGoogleId').mockResolvedValueOnce(undefined);
  const res = await google('g-nuevo');
  expect(res.status).toBe(200);
  expect(authResponseSchema.parse(res.body).data.user.id).toBe(first.id);
  expect(await getDb().select().from(users)).toHaveLength(1);
});

it('si el alta choca por el email con otra cuenta de Google, responde 401', async () => {
  await google('g-nuevo');
  vi.spyOn(repo, 'findUserByEmail').mockResolvedValueOnce(undefined);
  const res = await google('g-otro');
  expect(res.status).toBe(401);
  expect(apiErrorSchema.parse(res.body).error.message).toBe(
    'No se pudo iniciar sesión con Google.',
  );
  expect(await getDb().select().from(users)).toHaveLength(1);
});

it('otra violación de unicidad no se responde como rechazo: es un 500 y no crea nada', async () => {
  const seed = repo.seedUserDefaults;
  // La segunda siembra choca de verdad con `user_modules_user_id_module_key_unique`.
  vi.spyOn(repo, 'seedUserDefaults').mockImplementation(async (...args) => {
    await seed(...args);
    await seed(...args);
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const res = await google('g-nuevo');
  expect(res.status).toBe(500);
  expect(apiErrorSchema.parse(res.body).error.message).not.toBe(
    'No se pudo iniciar sesión con Google.',
  );
  expect(await getDb().select().from(users)).toHaveLength(0);
  expect(await getDb().select().from(userModules)).toHaveLength(0);
});
