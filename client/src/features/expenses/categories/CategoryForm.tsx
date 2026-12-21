import { Check } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  CATEGORY_COLOR_LABELS,
  CATEGORY_COLORS,
  CATEGORY_ICONS,
  type Category,
  type CategoryColor,
  type CategoryIcon as IconKey,
} from '@hub/shared';
import { Button } from '../../../core/components/Button';
import { CATEGORY_ICON_LABELS, CategoryIcon } from '../../../core/components/CategoryIcon';
import { TextField } from '../../../core/components/TextField';
import { inkClass } from '../../../core/utils/color';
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

function colorLabel(hex: string): string {
  const name = CATEGORY_COLOR_LABELS[hex as CategoryColor];
  return name ? `Color ${name}` : `Color ${hex}`;
}

export function CategoryForm({ title, initial, pending, error, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [icon, setIcon] = useState<IconKey>(initial?.icon ?? 'tag');
  const [color, setColor] = useState(initial?.color ?? CATEGORY_COLORS[0]);
  const palette = CATEGORY_COLORS.includes(color as CategoryColor)
    ? CATEGORY_COLORS
    : [color, ...CATEGORY_COLORS];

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

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Color</legend>
        <div role="radiogroup" aria-label="Color" className="flex flex-wrap items-center gap-2">
          {palette.map((hex) => {
            const selected = color === hex;
            return (
              <button
                key={hex}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={colorLabel(hex)}
                title={colorLabel(hex)}
                onClick={() => setColor(hex)}
                className={`grid size-11 cursor-pointer place-items-center rounded-full ring-offset-2 ring-offset-surface ${
                  selected ? 'ring-2 ring-ink' : ''
                }`}
                style={{ backgroundColor: hex }}
              >
                {selected && <Check aria-hidden size={18} strokeWidth={3} className={inkClass(hex)} />}
              </button>
            );
          })}
          <label className="flex min-h-11 items-center gap-2 text-sm text-ink-muted">
            Otro
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value.toLowerCase())}
              className="h-11 w-12 cursor-pointer rounded border border-line bg-surface"
            />
          </label>
        </div>
      </fieldset>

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
