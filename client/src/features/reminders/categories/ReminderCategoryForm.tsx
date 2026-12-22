import { useState, type FormEvent } from 'react';
import {
  CATEGORY_COLORS,
  createReminderCategoryInputSchema,
  type CreateReminderCategoryInput,
  type ReminderCategory,
} from '@hub/shared';
import { Button } from '../../../core/components/Button';
import { ColorPicker } from '../../../core/components/ColorPicker';
import { TextField } from '../../../core/components/TextField';
import { FormError } from '../../auth/FormError';

interface Props {
  title: string;
  initial?: ReminderCategory;
  pending: boolean;
  error: string | null;
  onSubmit: (values: { name: string; color: string }) => void;
  onCancel: () => void;
}

export function ReminderCategoryForm({
  title,
  initial,
  pending,
  error,
  onSubmit,
  onCancel,
}: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [color, setColor] = useState(initial?.color ?? CATEGORY_COLORS[0]);
  const [localError, setLocalError] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const parsed = createReminderCategoryInputSchema.safeParse({
      name,
      color,
    } satisfies CreateReminderCategoryInput);
    if (!parsed.success)
      return setLocalError(parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    setLocalError(null);
    onSubmit(parsed.data);
  }

  return (
    <form
      aria-label={title}
      data-hide-fab=""
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-5 card p-4"
    >
      <p className="text-base font-semibold">{title}</p>
      <TextField
        label="Nombre"
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
      />
      <ColorPicker value={color} onChange={setColor} />
      <FormError message={localError ?? error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? 'Guardando…' : 'Guardar'}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
