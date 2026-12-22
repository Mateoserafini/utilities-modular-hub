import express, { type ErrorRequestHandler } from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { apiErrorSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { errorHandler } from '../error-handler';

const app = createApp();
const echo = () => request(app).post('/api/v1/__echo').set('Content-Type', 'application/json');
const BAD_BODY = 'No se pudo leer el cuerpo del pedido.';

describe('errores del parser del cuerpo', () => {
  it.each([
    [
      'charset no soportado',
      415,
      () => echo().set('Content-Type', 'application/json; charset=latin1').send('{}'),
    ],
    ['codificación no soportada', 415, () => echo().set('Content-Encoding', 'compress').send('{}')],
    ['gzip corrupto', 400, () => echo().set('Content-Encoding', 'gzip').send('no es gzip')],
  ])('%s → %i con el formato estándar', async (_name, status, send) => {
    const res = await send();
    expect(res.status).toBe(status);
    expect(apiErrorSchema.parse(res.body).error).toEqual({
      code: 'VALIDATION_ERROR',
      message: BAD_BODY,
      details: [],
    });
  });

  it('request abortada (error del parser con status 400) → 400', async () => {
    const small = express();
    small.get('/x', (_req, _res, next) => {
      next(
        Object.assign(new Error('request aborted'), {
          status: 400,
          expose: true,
          type: 'request.aborted',
        }),
      );
    });
    small.use(errorHandler);
    const res = await request(small).get('/x');
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.message).toBe(BAD_BODY);
  });

  it('un error cualquiera sigue respondiendo 500 INTERNAL_ERROR', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const small = express();
    small.get('/x', () => {
      throw Object.assign(new Error('secreto'), { status: 400 });
    });
    small.use(errorHandler);
    const res = await request(small).get('/x');
    expect(res.status).toBe(500);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('INTERNAL_ERROR');
    expect(res.text).not.toContain('secreto');
    log.mockRestore();
  });
});

describe('con la respuesta ya empezada', () => {
  it('delega el error original al manejador de Express', async () => {
    const original = new Error('falló a mitad de la respuesta');
    const delegated = vi.fn();
    const small = express();
    small.get('/x', (_req, res, next) => {
      res.write('parcial');
      next(original);
    });
    small.use(errorHandler);
    const last: ErrorRequestHandler = (err, _req, res, _next) => {
      delegated(err);
      res.end();
    };
    small.use(last);
    const res = await request(small).get('/x');
    expect(res.status).toBe(200);
    expect(res.text).toBe('parcial');
    expect(delegated).toHaveBeenCalledWith(original);
  });
});
