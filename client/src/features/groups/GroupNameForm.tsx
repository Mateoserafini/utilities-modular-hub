import { useState, type FormEvent } from 'react';
import { GROUP_NAME_MAX, createGroupInputSchema } from '@hub/shared';
import { Button } from '../../core/components/Button';
import { TextField } from '../../core/components/TextField';
import { FormError } from '../auth/FormError';

/** Alta de un grupo y cambio de nombre: el mismo campo y la misma validación. */
export function GroupNameForm({
  title,
  initial = '',
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial?: string;
  submitLabel: string;
  pending: boolean;
  error: string | null;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial);
  const [localError, setLocalError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const parsed = createGroupInputSchema.safeParse({ name });
    if (!parsed.success) return setLocalError(parsed.error.issues[0]!.message);
    setLocalError(null);
    onSubmit(parsed.data.name);
  }

  return (
    <form
      aria-label={title}
      data-hide-fab=""
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-4 card p-4"
    >
      <TextField
        label="Nombre del grupo"
        maxLength={GROUP_NAME_MAX}
        autoComplete="off"
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <FormError message={localError ?? error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? 'Guardando…' : submitLabel}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
