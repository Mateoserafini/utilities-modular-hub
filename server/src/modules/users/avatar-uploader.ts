import type { UploadApiResponse } from 'cloudinary';

export interface AvatarUpload {
  userId: string;
  buffer: Buffer;
  mimeType: string;
}

/** Sube la imagen y devuelve la URL pública (https). */
export type AvatarUploader = (upload: AvatarUpload) => Promise<string>;

const UPLOAD_TIMEOUT_MS = 15_000;

/**
 * El SDK se importa recién en la primera subida: al importarse lee `process.env.CLOUDINARY_URL`
 * y, si es inválida, lanza. Así una variable mal cargada solo afecta a la subida de fotos.
 */
export function createCloudinaryUploader(
  cloudinaryUrl: string,
  options: { timeoutMs?: number } = {},
): AvatarUploader {
  const url = new URL(cloudinaryUrl);
  const timeoutMs = options.timeoutMs ?? UPLOAD_TIMEOUT_MS;
  let sdk: Promise<typeof import('cloudinary').v2> | undefined;
  const loadSdk = () => {
    sdk ??= import('cloudinary').then(({ v2: cloudinary }) => {
      cloudinary.config({
        cloud_name: url.hostname,
        api_key: decodeURIComponent(url.username),
        api_secret: decodeURIComponent(url.password),
        secure: true,
      });
      return cloudinary;
    });
    sdk.catch(() => {
      sdk = undefined;
    });
    return sdk;
  };

  return async ({ userId, buffer }) => {
    const cloudinary = await loadSdk();
    return new Promise<string>((resolve, reject) => {
      let settled = false;
      const state: { timer?: ReturnType<typeof setTimeout> } = {};
      const finish = (error: unknown, result?: UploadApiResponse) => {
        if (settled) return;
        settled = true;
        if (state.timer) clearTimeout(state.timer);
        if (error || !result) reject(error ?? new Error('Cloudinary no devolvió resultado'));
        else resolve(result.secure_url);
      };
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: 'utilities-hub/avatars',
          public_id: userId,
          overwrite: true,
          invalidate: true,
          resource_type: 'image',
          transformation: [{ width: 256, height: 256, crop: 'fill', gravity: 'face' }],
          format: 'webp',
          timeout: timeoutMs,
        },
        (error, result?: UploadApiResponse) => {
          finish(error, result);
        },
      );
      if (!settled) {
        state.timer = setTimeout(() => {
          stream.destroy();
          finish(new Error('Cloudinary timeout'));
        }, timeoutMs);
      }
      stream.end(buffer);
    });
  };
}
