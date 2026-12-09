import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';

export interface AvatarUpload {
  userId: string;
  buffer: Buffer;
  mimeType: string;
}

/** Sube la imagen y devuelve la URL pública (https). */
export type AvatarUploader = (upload: AvatarUpload) => Promise<string>;

export function createCloudinaryUploader(cloudinaryUrl: string): AvatarUploader {
  const url = new URL(cloudinaryUrl);
  cloudinary.config({
    cloud_name: url.hostname,
    api_key: decodeURIComponent(url.username),
    api_secret: decodeURIComponent(url.password),
    secure: true,
  });

  return ({ userId, buffer }) =>
    new Promise<string>((resolve, reject) => {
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
}
