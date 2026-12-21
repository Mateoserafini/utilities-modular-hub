import { useState, type ChangeEvent } from 'react';
import type { PublicUser } from '@hub/shared';
import { ApiRequestError } from '../../core/api/http';
import { Avatar } from '../../core/components/Avatar';
import { FormError } from '../auth/FormError';
import { useUploadAvatar } from './useMe';

const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPTED = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];

export function AvatarField({ user }: { user: PublicUser }) {
  const upload = useUploadAvatar();
  const [localError, setLocalError] = useState<string | null>(null);

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    upload.reset();
    if (file.size === 0) return setLocalError('El archivo está vacío.');
    if (file.type && !ACCEPTED.includes(file.type)) {
      return setLocalError('La foto debe ser PNG, JPEG o WebP.');
    }
    if (file.size > MAX_BYTES) return setLocalError('La foto no puede superar los 2 MB.');
    setLocalError(null);
    upload.mutate(file);
  }

  const error =
    localError ??
    (upload.error instanceof ApiRequestError && upload.error.code !== 'INVALID_RESPONSE'
      ? upload.error.message
      : upload.error
        ? 'No se pudo subir la foto.'
        : null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <Avatar name={user.name} url={user.avatarUrl} size="lg" />
        {user.demoExpiresAt ? (
          <p className="text-sm text-ink-muted">
            No disponible en la cuenta demo. Creá una cuenta para usarla.
          </p>
        ) : (
          <label className="inline-flex h-11 cursor-pointer items-center stock px-4 text-sm font-medium hover:bg-sunken has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus">
            {upload.isPending ? 'Subiendo…' : 'Cambiar foto'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={onChange}
              disabled={upload.isPending}
              aria-label="Cambiar foto"
            />
          </label>
        )}
      </div>
      <FormError message={error} />
    </div>
  );
}
