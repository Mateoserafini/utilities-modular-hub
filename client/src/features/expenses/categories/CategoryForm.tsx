import { useState, type FormEvent } from 'react';
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  type Category,
  type CategoryIcon as IconKey,
} from '@hub/shared';
import { Button } from '../../../shared/components/Button';
import { CategoryIcon } from '../../../shared/components/CategoryIcon';
import { TextField } from '../../../shared/components/TextField';
import { FormError } from '../../auth/FormError';

export interface CategoryFormValues {
  name: string;
  description: string | null;
  icon: IconKey;
  color: string;
}

interface Props {
  title: string;
  initial?: Category;
  pending: boolean;
  error: string | null;
  onSubmit: (values: CategoryFormValues) => void;
  onCancel: () => void;
}

export function CategoryForm({ title, initial, pending, error, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [icon, setIcon] = useState<IconKey>(initial?.icon ?? 'tag');
  const [color, setColor] = useState(initial?.color ?? CATEGORY_COLORS[0]);
  const palette = CATEGORY_COLORS.includes(color as (typeof CATEGORY_COLORS)[number])
    ? CATEGORY_COLORS
    : [color, ...CATEGORY_COLORS];

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ name: name.trim(), description: description.trim() || null, icon, color });
  }

  return (
    <form
      aria-label={title}
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-4"
    >
      <p className="text-base font-semibold">{title}</p>
      <TextField
        label="Nombre"
        value={name}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
      />
      <TextField
        label="Descripción (opcional)"
        value={description}
        maxLength={160}
        onChange={(e) => setDescription(e.target.value)}
      />

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Ícono</legend>
        <div
          role="radiogroup"
          className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5"
        >
          {CATEGORY_ICONS.map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={icon === key}
              aria-label={`Ícono ${key}`}
              title={key}
              onClick={() => setIcon(key)}
              className={`grid size-11 place-items-center rounded-lg border transition-colors ${
                icon === key
                  ? 'border-accent bg-sunken text-accent'
                  : 'border-transparent text-ink-muted hover:bg-sunken'
              }`}
            >
              <CategoryIcon icon={key} />
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Color</legend>
        <div role="radiogroup" className="flex flex-wrap items-center gap-2">
          {palette.map((hex) => (
            <button
              key={hex}
              type="button"
              role="radio"
              aria-checked={color === hex}
              aria-label={`Color ${hex}`}
              onClick={() => setColor(hex)}
              className={`size-9 rounded-full ring-offset-2 ring-offset-surface ${color === hex ? 'ring-2 ring-ink' : ''}`}
              style={{ backgroundColor: hex }}
            />
          ))}
          <label className="flex items-center gap-2 text-sm text-ink-muted">
            Otro
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value.toLowerCase())}
              className="h-9 w-12 cursor-pointer rounded border border-line bg-surface"
            />
          </label>
        </div>
      </fieldset>

      <FormError message={error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          Guardar
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
