import { useState, type FormEvent } from 'react';
import {
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  type Category,
  type CategoryIcon as IconKey,
} from '@hub/shared';
import { Button } from '../../../core/components/Button';
import { ColorPicker } from '../../../core/components/ColorPicker';
import { CATEGORY_ICON_LABELS, CategoryIcon } from '../../../core/components/CategoryIcon';
import { TextField } from '../../../core/components/TextField';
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

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    onSubmit({ name: name.trim(), description: description.trim() || null, icon, color });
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
          aria-label="Ícono"
          className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5"
        >
          {CATEGORY_ICONS.map((key) => {
            const label = CATEGORY_ICON_LABELS[key];
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={icon === key}
                aria-label={`Ícono ${label}`}
                title={label}
                onClick={() => setIcon(key)}
                className={`grid size-11 cursor-pointer place-items-center rounded-stock border transition-colors ${
                  icon === key
                    ? 'border-ink bg-ink text-canvas'
                    : 'border-transparent text-ink-muted hover:bg-sunken'
                }`}
              >
                <CategoryIcon icon={key} />
              </button>
            );
          })}
        </div>
      </fieldset>

      <ColorPicker value={color} onChange={setColor} />

      <FormError message={error} />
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
