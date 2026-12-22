import { Check } from 'lucide-react';
import { CATEGORY_COLOR_LABELS, CATEGORY_COLORS, type CategoryColor } from '@hub/shared';
import { inkClass } from '../utils/color';

function colorLabel(hex: string): string {
  const name = CATEGORY_COLOR_LABELS[hex as CategoryColor];
  return name ? `Color ${name}` : `Color ${hex}`;
}

/** Paleta de colores de categoría más un selector libre ("Otro"); un color propio previo se agrega a la paleta. */
export function ColorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (hex: string) => void;
}) {
  const palette = CATEGORY_COLORS.includes(value as CategoryColor)
    ? CATEGORY_COLORS
    : [value, ...CATEGORY_COLORS];
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Color</legend>
      <div role="radiogroup" aria-label="Color" className="flex flex-wrap items-center gap-2">
        {palette.map((hex) => {
          const selected = value === hex;
          return (
            <button
              key={hex}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={colorLabel(hex)}
              title={colorLabel(hex)}
              onClick={() => onChange(hex)}
              className={`grid size-11 cursor-pointer place-items-center rounded-full ring-offset-2 ring-offset-surface ${
                selected ? 'ring-2 ring-ink' : ''
              }`}
              style={{ backgroundColor: hex }}
            >
              {selected && (
                <Check aria-hidden size={18} strokeWidth={3} className={inkClass(hex)} />
              )}
            </button>
          );
        })}
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink-muted">
          Otro
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value.toLowerCase())}
            className="h-11 w-12 cursor-pointer rounded border border-line bg-surface"
          />
        </label>
      </div>
    </fieldset>
  );
}
