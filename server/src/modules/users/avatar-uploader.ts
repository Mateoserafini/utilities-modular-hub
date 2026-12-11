import type { UploadApiResponse } from 'cloudinary';

export interface AvatarUpload {
  userId: string;
  buffer: Buffer;
  mimeType: string;
}

/** Sube la imagen y devuelve la URL pública (https). */
export type AvatarUploader = (upload: AvatarUpload) => Promise<string>;

/**
 * El SDK se importa recién en la primera subida: al importarse lee `process.env.CLOUDINARY_URL`
 * y, si es inválida, lanza. Así una variable mal cargada solo afecta a la subida de fotos.
 */
export function createCloudinaryUploader(cloudinaryUrl: string): AvatarUploader {
  const url = new URL(cloudinaryUrl);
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
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: 'utilities-hub/avatars',
          public_id: userId,
          overwrite: true,
          invalidate: true,
          resource_type: 'image',
          transformation: [{ width: 256, height: 256, crop: 'fill', gravity: 'face' }],
          format: 'webp',
        },
        (error, result?: UploadApiResponse) => {
          if (error || !result) reject(error ?? new Error('Cloudinary no devolvió resultado'));
          else resolve(result.secure_url);
        },
      );
      stream.end(buffer);
    });
  };
}
