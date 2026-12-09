import type { ErrorRequestHandler, Response } from 'express';
import { ZodError } from 'zod';
import type { ApiError } from '@hub/shared';
import { AppError } from '../errors/app-error';

function send(res: Response, status: number, body: ApiError['error']): void {
  res.status(status).json({ error: body });
}

function bodyParserType(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'type' in err) {
    const { type } = err as { type: unknown };
    return typeof type === 'string' ? type : undefined;
  }
  return undefined;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    send(res, err.status, { code: err.code, message: err.message, details: err.details });
    return;
  }
  if (err instanceof ZodError) {
    send(res, 400, {
      code: 'VALIDATION_ERROR',
      message: err.issues[0]?.message ?? 'Datos inválidos.',
      details: err.issues,
    });
    return;
  }
  const type = bodyParserType(err);
  if (type === 'entity.parse.failed') {
    send(res, 400, { code: 'INVALID_JSON', message: 'El cuerpo no es JSON válido.', details: [] });
    return;
  }
  if (type === 'entity.too.large') {
    send(res, 413, {
      code: 'PAYLOAD_TOO_LARGE',
      message: 'El cuerpo supera el tamaño permitido.',
      details: [],
    });
    return;
  }
  console.error(err);
  send(res, 500, { code: 'INTERNAL_ERROR', message: 'Error interno del servidor.', details: [] });
};
