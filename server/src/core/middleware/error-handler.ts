import type { ErrorRequestHandler, Response } from 'express';
import { ZodError } from 'zod';
import type { ApiError } from '@hub/shared';
import { AppError } from '../errors/app-error';
import { logError } from '../errors/log-error';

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

/** Status 4xx de un error del parser del cuerpo (`http-errors` marca `expose` en los 4xx). */
function bodyParserStatus(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const { status, expose } = err as { status?: unknown; expose?: unknown };
  return expose === true && typeof status === 'number' && status >= 400 && status < 500
    ? status
    : undefined;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  // Con la respuesta ya empezada no se puede escribir otra: Express corta la conexión.
  if (res.headersSent) {
    next(err);
    return;
  }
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
  const status = bodyParserStatus(err);
  if (status !== undefined) {
    send(res, status, {
      code: 'VALIDATION_ERROR',
      message: 'No se pudo leer el cuerpo del pedido.',
      details: [],
    });
    return;
  }
  logError('http.unhandled_error', err);
  send(res, 500, { code: 'INTERNAL_ERROR', message: 'Error interno del servidor.', details: [] });
};
