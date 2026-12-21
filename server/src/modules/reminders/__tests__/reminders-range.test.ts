import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { apiErrorSchema, authResponseSchema, reminderListResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { reminderCompletions } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { register } from '../../../test/auth-helpers';

// 22:30 del miércoles 9/12/2026 en Buenos Aires: "hoy" del usuario es 2026-12-09.
// Ventana de 60 días: 2026-10-10 … 2027-02-07.
const now = new Date('2026-12-10T01:30:00Z');
const app = createApp({ now: () => now });
const BASE = '/api/v1/reminders';
const RANGE_MESSAGE = 'Indicá un rango de fechas válido de hasta 62 días.';

beforeEach(resetDb);
afterAll(closeDb);

type Auth = Record<string, string>;

async function session(email = 'ana@example.com'): Promise<Auth> {
  const { data } = authResponseSchema.parse((await register(app, { email })).body);
  return { Authorization: `Bearer ${data.accessToken}` };
}

const create = async (auth: Auth, body: object): Promise<string> =>
  (await request(app).post(BASE).set(auth).send(body)).body.data.id;
const complete = (auth: Auth, id: string, date: string) =>
  request(app).post(`${BASE}/${id}/complete`).set(auth).send({ date });
const get = (auth: Auth, query = '') => request(app).get(`${BASE}${query}`).set(auth);
const parse = (res: request.Response) => {
  expect(res.status).toBe(200);
  return reminderListResponseSchema.parse(res.body);
};
const completionsOf = (res: request.Response, id: string) =>
  parse(res).data.find((r) => r.id === id)!.completions;

const daily = { title: 'Tomar agua', date: '2026-01-01', recurrence: 'daily' };

describe('GET /reminders sin from ni to', () => {
  it('completions cubre la ventana de ±60 días con bordes inclusivos', async () => {
    const auth = await session();
    const id = await create(auth, daily);
    for (const date of ['2026-10-09', '2026-10-10', '2026-12-09']) {
      expect((await complete(auth, id, date)).status).toBe(200);
    }
    // El alta no deja tachar el futuro: se insertan directo las marcas de adelante.
    await getDb()
      .insert(reminderCompletions)
      .values(
        ['2027-02-07', '2027-02-08'].map((occurrenceDate) => ({ reminderId: id, occurrenceDate })),
      );

    const res = await get(auth);
    expect(completionsOf(res, id)).toEqual(['2026-10-10', '2026-12-09', '2027-02-07']);
    expect(parse(res).meta.today).toBe('2026-12-09');
  });
});

describe('GET /reminders?from&to', () => {
  it('completions trae las marcas del rango, también las más viejas que la ventana de 60 días', async () => {
    const auth = await session();
    const id = await create(auth, daily);
    await complete(auth, id, '2026-08-15');
    await complete(auth, id, '2026-12-09');

    expect(completionsOf(await get(auth), id)).toEqual(['2026-12-09']);
    const ranged = await get(auth, '?from=2026-08-01&to=2026-08-31');
    // Reemplaza la ventana: la marca de hoy queda fuera del rango pedido.
    expect(completionsOf(ranged, id)).toEqual(['2026-08-15']);
    expect(parse(ranged).meta.today).toBe('2026-12-09');
  });

  it('los bordes from y to son inclusivos y lo de afuera no entra', async () => {
    const auth = await session();
    const id = await create(auth, daily);
    for (const date of ['2026-08-09', '2026-08-10', '2026-08-20', '2026-08-31', '2026-09-01']) {
      await complete(auth, id, date);
    }
    const res = await get(auth, '?from=2026-08-10&to=2026-08-31');
    expect(completionsOf(res, id)).toEqual(['2026-08-10', '2026-08-20', '2026-08-31']);
  });

  it('un rango de un solo día es válido', async () => {
    const auth = await session();
    const id = await create(auth, daily);
    await complete(auth, id, '2026-08-10');
    expect(completionsOf(await get(auth, '?from=2026-08-10&to=2026-08-10'), id)).toEqual([
      '2026-08-10',
    ]);
  });

  it('la lista de recordatorios es la misma y completions puede ir vacío', async () => {
    const auth = await session();
    const id = await create(auth, daily);
    await complete(auth, id, '2026-12-09');
    const plain = parse(await get(auth));
    const ranged = parse(await get(auth, '?from=2025-01-01&to=2025-01-31'));
    expect(ranged.data.map((r) => ({ ...r, completions: [] }))).toEqual(
      plain.data.map((r) => ({ ...r, completions: [] })),
    );
    expect(ranged.data[0]!.completions).toEqual([]);
  });

  it('acepta un rango de 62 días y rechaza uno de 63', async () => {
    const auth = await session();
    expect((await get(auth, '?from=2026-12-01&to=2027-01-31')).status).toBe(200);
    const res = await get(auth, '?from=2026-12-01&to=2027-02-01');
    expect(res.status).toBe(400);
    const { error } = apiErrorSchema.parse(res.body);
    expect(error).toMatchObject({ code: 'VALIDATION_ERROR', message: RANGE_MESSAGE });
  });

  it.each([
    ['solo from', '?from=2026-12-01'],
    ['solo to', '?to=2026-12-01'],
    ['fecha inexistente', '?from=2026-02-30&to=2026-03-02'],
    ['formato inválido', '?from=hoy&to=2026-12-01'],
    ['fuera de 1900-2100', '?from=2100-12-01&to=2101-01-02'],
    ['from posterior a to', '?from=2026-12-02&to=2026-12-01'],
    ['más de 62 días', '?from=2026-01-01&to=2026-12-31'],
    ['parámetro repetido', '?from=2026-12-01&from=2026-12-02&to=2026-12-03'],
    ['vacíos', '?from=&to='],
  ])('%s → 400 VALIDATION_ERROR con un único mensaje', async (_name, query) => {
    const auth = await session();
    const res = await get(auth, query);
    expect(res.status).toBe(400);
    const { error } = apiErrorSchema.parse(res.body);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe(RANGE_MESSAGE);
  });

  it('sin sesión → 401 aunque el rango sea inválido', async () => {
    const res = await request(app).get(`${BASE}?from=x`);
    expect(res.status).toBe(401);
  });

  it('nunca devuelve recordatorios ni marcas de otro usuario', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const anaId = await create(ana, daily);
    await complete(ana, anaId, '2026-08-15');
    const betoId = await create(beto, { ...daily, title: 'De Beto' });
    await complete(beto, betoId, '2026-08-16');

    const res = parse(await get(ana, '?from=2026-08-01&to=2026-08-31'));
    expect(res.data.map((r) => r.id)).toEqual([anaId]);
    expect(res.data[0]!.completions).toEqual(['2026-08-15']);
  });
});
