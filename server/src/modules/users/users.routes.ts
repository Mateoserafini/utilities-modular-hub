import { Router, type RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import { z } from 'zod';
import { moduleKeySchema, moduleToggleSchema, updateMeInputSchema } from '@hub/shared';
import { AppError, ServiceUnavailableError } from '../../core/errors/app-error';
import { requireAuth } from '../../core/middleware/auth-jwt';
import { userRateLimit } from '../../core/middleware/rate-limit';
import { rejectDemo } from '../../core/middleware/reject-demo';
import { requireVerified } from '../../core/middleware/require-verified';
import { validateBody, validateParams } from '../../core/middleware/validate';
import type { AvatarUploader } from './avatar-uploader';
import * as controller from './users.controller';

const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const AVATAR_RATE_WINDOW_MS = 60 * 60 * 1000;
const AVATAR_RATE_MAX = 10;

const avatarFile: RequestHandler = (req, res, next) => {
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: AVATAR_MAX_BYTES, files: 1, fields: 0, parts: 1, fieldSize: 0 },
  }).single('avatar')(req, res, (err: unknown) => {
    if (err instanceof MulterError && err.code === 'LIMIT_FILE_SIZE') {
      next(new AppError(413, 'PAYLOAD_TOO_LARGE', 'La foto no puede superar los 2 MB.'));
      return;
    }
    if (err instanceof MulterError) {
      next(new AppError(400, 'VALIDATION_ERROR', 'Archivo inválido.'));
      return;
    }
    next(err);
  });
};

export function createUsersRouter(options: { avatarUploader?: AvatarUploader } = {}): Router {
  const router = Router();
  router.use(requireAuth, requireVerified);
  router.get('/me', controller.getMe);
  router.patch('/me', validateBody(updateMeInputSchema), controller.updateMe);
  const requireUploader: RequestHandler = (_req, _res, next) => {
    if (!options.avatarUploader) {
      throw new ServiceUnavailableError('La subida de fotos no está configurada.');
    }
    next();
  };
  router.post(
    '/me/avatar',
    rejectDemo,
    requireUploader,
    userRateLimit({
      name: 'avatar-upload',
      windowMs: AVATAR_RATE_WINDOW_MS,
      max: AVATAR_RATE_MAX,
      message: 'Subiste demasiadas fotos seguidas. Probá de nuevo en un rato.',
    }),
    avatarFile,
    controller.uploadAvatar(options.avatarUploader),
  );
  router.patch(
    '/me/modules/:moduleKey',
    validateParams(z.object({ moduleKey: moduleKeySchema })),
    validateBody(moduleToggleSchema),
    controller.toggleModule,
  );
  return router;
}
