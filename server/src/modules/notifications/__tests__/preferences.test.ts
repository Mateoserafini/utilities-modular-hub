import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { apiErrorSchema, authResponseSchema, notificationPreferencesSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { notificationPreferences } from '../../../db/schema';
import { register } from '../../../test/auth-helpers';
import { resetDb } from '../../../test/db';
import type { PushSender } from '../push-sender';

const sender: PushSender = { publicKey: 'BKey', send: async () => {} };
const app = createApp({ pushSender: sender });
const noPush = createApp();

const PATH = '/api/v1/notifications/preferences';
const DEFAULTS = {
  enabled: true,
  remindersEnabled: true,
  expensesNudgeEnabled: false,
  expensesNudgeTime: '21:00',
  habitsNudgeEnabled: false,
  habitsNudgeTime: '20:00',
  quietStart: null,
  quietEnd: null,
};

beforeEach(resetDb);
afterAll(closeDb);

async function login(email = 'ana@example.com', target = app) {
  const res = await register(target, { email });
  return authResponseSchema.parse(res.body).data.accessToken;
}
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const get = (t: string, target = app) => request(target).get(PATH).set(auth(t));
const patch = (t: string, body: object, target = app) =>
  request(target).patch(PATH).set(auth(t)).send(body);
const rows = () => getDb().select().from(notificationPreferences);

describe('GET /api/v1/notifications/preferences', () => {
  it('401 sin token', async () => {
    expect((await request(app).get(PATH)).status).toBe(401);
    expect((await request(app).patch(PATH).send({ enabled: false })).status).toBe(401);
  });

  it('sin fila devuelve los valores por defecto y no crea la fila', async () => {
    const token = await login();
    const res = await get(token);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: DEFAULTS });
    expect(await rows()).toHaveLength(0);
  });

  it('funciona en una app sin servicio push', async () => {
    const token = await login('sin@example.com', noPush);
    const res = await patch(token, { expensesNudgeEnabled: true }, noPush);
    expect(res.status).toBe(200);
    const got = await get(token, noPush);
    expect(got.status).toBe(200);
    expect(notificationPreferencesSchema.parse(got.body.data).expensesNudgeEnabled).toBe(true);
  });
});

describe('PATCH /api/v1/notifications/preferences', () => {
  it('crea la fila con los cambios y devuelve todo, con horas HH:MM', async () => {
    const token = await login();
    const res = await patch(token, {
      expensesNudgeEnabled: true,
      expensesNudgeTime: '22:30',
      quietStart: '23:00',
      quietEnd: '08:00',
    });
    expect(res.status).toBe(200);
    const expected = {
      ...DEFAULTS,
      expensesNudgeEnabled: true,
      expensesNudgeTime: '22:30',
      quietStart: '23:00',
      quietEnd: '08:00',
    };
    expect(res.body).toEqual({ data: expected });
    expect((await get(token)).body).toEqual({ data: expected });
    expect(await rows()).toHaveLength(1);
  });

  it('un PATCH parcial conserva los demás valores y puede quitar el horario silencioso', async () => {
    const token = await login();
    await patch(token, { habitsNudgeEnabled: true, quietStart: '23:00', quietEnd: '08:00' });
    const second = await patch(token, { enabled: false });
    expect(second.body.data).toEqual({
      ...DEFAULTS,
      enabled: false,
      habitsNudgeEnabled: true,
      quietStart: '23:00',
      quietEnd: '08:00',
    });
    const cleared = await patch(token, { quietStart: null, quietEnd: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.quietStart).toBeNull();
    expect(cleared.body.data.quietEnd).toBeNull();
    expect(cleared.body.data.enabled).toBe(false);
  });

  it('descarta campos desconocidos', async () => {
    const token = await login();
    const res = await patch(token, { enabled: false, userId: 'x', foo: 1 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { ...DEFAULTS, enabled: false } });
  });

  it.each([
    [{}, 'Enviá al menos un campo para actualizar.'],
    [{ foo: 1 }, 'Enviá al menos un campo para actualizar.'],
    [{ expensesNudgeTime: '25:00' }, 'La hora debe tener el formato HH:MM.'],
    [{ habitsNudgeTime: '9:00' }, 'La hora debe tener el formato HH:MM.'],
    [{ quietStart: '21:00:00', quietEnd: '08:00' }, 'La hora debe tener el formato HH:MM.'],
    [{ quietStart: '23:00' }, 'Completá el inicio y el fin del horario silencioso.'],
    [{ quietEnd: '08:00' }, 'Completá el inicio y el fin del horario silencioso.'],
    [
      { quietStart: '22:00', quietEnd: '22:00' },
      'El horario silencioso no puede empezar y terminar a la misma hora.',
    ],
  ])('400 con %j y no guarda nada', async (body, message) => {
    const token = await login();
    const res = await patch(token, body);
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toBe(message);
    expect(await rows()).toHaveLength(0);
    expect((await get(token)).body).toEqual({ data: DEFAULTS });
  });

  it('valida sobre el resultado: un solo extremo con el otro ya guardado es válido, pero igualarlos no', async () => {
    const token = await login();
    await patch(token, { quietStart: '23:00', quietEnd: '08:00' });
    expect((await patch(token, { quietEnd: '09:00' })).body.data.quietEnd).toBe('09:00');
    const bad = await patch(token, { quietEnd: '23:00' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toBe(
      'El horario silencioso no puede empezar y terminar a la misma hora.',
    );
    const partialClear = await patch(token, { quietStart: null });
    expect(partialClear.status).toBe(400);
    expect(partialClear.body.error.message).toBe(
      'Completá el inicio y el fin del horario silencioso.',
    );
    expect((await get(token)).body.data).toMatchObject({ quietStart: '23:00', quietEnd: '09:00' });
  });

  it('aísla a los usuarios', async () => {
    const ana = await login('ana@example.com');
    const beto = await login('beto@example.com');
    await patch(ana, { enabled: false, habitsNudgeTime: '07:15' });
    expect((await get(beto)).body).toEqual({ data: DEFAULTS });
    await patch(beto, { remindersEnabled: false });
    expect((await get(ana)).body.data).toMatchObject({
      enabled: false,
      remindersEnabled: true,
      habitsNudgeTime: '07:15',
    });
  });
});
