import type { Request, Response } from 'express';
import type { MeResponse, ModuleKey } from '@hub/shared';
import {
  AppError,
  ServiceUnavailableError,
  UpstreamError,
  ValidationError,
} from '../../core/errors/app-error';
import { logError } from '../../core/errors/log-error';
import { getUserId } from '../../core/middleware/auth-jwt';
import { sniffImage } from '../../core/utils/image-sniff';
import type { AvatarUploader } from './avatar-uploader';
import * as service from './users.service';

function send(res: Response, data: MeResponse['data']): void {
  const body: MeResponse = { data };
  res.json(body);
}

export async function getMe(req: Request, res: Response): Promise<void> {
  send(res, await service.getMe(getUserId(req)));
}

export async function updateMe(req: Request, res: Response): Promise<void> {
  send(res, await service.updateMe(getUserId(req), req.body));
}

export async function toggleModule(req: Request, res: Response): Promise<void> {
  const key = req.params.moduleKey as ModuleKey;
  send(res, await service.setModuleEnabled(getUserId(req), key, req.body.enabled));
}

export function uploadAvatar(uploader: AvatarUploader | undefined) {
  return async (req: Request, res: Response): Promise<void> => {
    if (!uploader) throw new ServiceUnavailableError('La subida de fotos no está configurada.');
    const userId = getUserId(req);
    const file = req.file;
    if (!file) throw new ValidationError([], 'Elegí una imagen.');
    const mimeType = sniffImage(file.buffer);
    if (!mimeType) throw new ValidationError([], 'La foto debe ser PNG, JPEG o WebP.');
    let avatarUrl: string;
    try {
      avatarUrl = await uploader({ userId, buffer: file.buffer, mimeType });
    } catch (err) {
      if (err instanceof AppError) throw err;
      logError('users.avatar_upload_failed', err);
      throw new UpstreamError('No se pudo subir la foto. Probá de nuevo.');
    }
    send(res, await service.setAvatar(userId, avatarUrl));
  };
}
