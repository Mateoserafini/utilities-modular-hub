import { Check } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  CATEGORY_COLOR_LABELS,
  CATEGORY_COLORS,
  DEFAULT_HABIT_COLOR,
  HABIT_ICONS,
  type CategoryColor,
  type FrequencyType,
  type Habit,
  type HabitIcon as HabitIconKey,
} from '@hub/shared';
import { Button } from '../../core/components/Button';
import { HABIT_ICON_LABELS, HabitIcon } from '../../core/components/HabitIcon';
import { SegmentedControl } from '../../core/components/SegmentedControl';
import { TextField } from '../../core/components/TextField';
import { inkClass } from '../../core/utils/color';
import { FormError } from '../auth/FormError';

export interface HabitFormValues {
  name: string;
  groupName: string | null;
  icon: HabitIconKey;
  color: string;
  frequencyType: FrequencyType;
  targetDays: number[] | null;
}

const WEEKDAYS = [
  { value: 1, short: 'Lu', label: 'Lunes' },
  { value: 2, short: 'Ma', label: 'Martes' },
  { value: 3, short: 'Mi', label: 'Miércoles' },
  { value: 4, short: 'Ju', label: 'Jueves' },
  { value: 5, short: 'Vi', label: 'Viernes' },
  { value: 6, short: 'Sá', label: 'Sábado' },
  { value: 7, short: 'Do', label: 'Domingo' },
] as const;

const FREQUENCIES: { value: FrequencyType; label: string }[] = [
  { value: 'daily', label: 'Todos los días' },
  { value: 'weekdays', label: 'Días específicos' },
];

function colorLabel(hex: string): string {
  const name = CATEGORY_COLOR_LABELS[hex as CategoryColor];
  return name ? `Color ${name}` : `Color ${hex}`;
}

interface Props {
  title: string;
  initial?: Habit;
  pending: boolean;
  error: string | null;
  onSubmit: (values: HabitFormValues) => void;
  onCancel: () => void;
}

export function HabitForm({ title, initial, pending, error, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [groupName, setGroupName] = useState(initial?.groupName ?? '');
  const [icon, setIcon] = useState<HabitIconKey>(initial?.icon ?? 'check-circle');
  const [color, setColor] = useState(initial?.color ?? DEFAULT_HABIT_COLOR);
  const [frequencyType, setFrequencyType] = useState<FrequencyType>(
    initial?.frequencyType ?? 'daily',
  );
  const [targetDays, setTargetDays] = useState<number[]>(initial?.targetDays ?? []);
  const [localError, setLocalError] = useState<string | null>(null);
  const palette = CATEGORY_COLORS.includes(color as CategoryColor)
    ? CATEGORY_COLORS
    : [color, ...CATEGORY_COLORS];

  function toggleDay(day: number) {
    setTargetDays((days) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!name.trim()) return setLocalError('El nombre es obligatorio.');
    if (frequencyType === 'weekdays' && targetDays.length === 0) {
      return setLocalError('Elegí al menos un día.');
    }
    setLocalError(null);
    onSubmit({
      name: name.trim(),
      groupName: groupName.trim() || null,
      icon,
      color,
      frequencyType,
      targetDays: frequencyType === 'weekdays' ? [...targetDays].sort((a, b) => a - b) : null,
    });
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
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Nombre"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
        />
        <TextField
          label="Grupo (opcional)"
          placeholder="Salud, Estudio…"
          value={groupName}
          maxLength={40}
          onChange={(e) => setGroupName(e.target.value)}
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Frecuencia</legend>
        <SegmentedControl
          label="Frecuencia"
          value={frequencyType}
          options={FREQUENCIES}
          onChange={setFrequencyType}
          className="self-start"
        />
        {frequencyType === 'weekdays' && (
          <div role="group" aria-label="Días de la semana" className="flex flex-wrap gap-0.5 pt-1 sm:gap-1.5">
            {WEEKDAYS.map((d) => {
              const on = targetDays.includes(d.value);
              return (
                <button
                  key={d.value}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  aria-label={d.label}
                  onClick={() => toggleDay(d.value)}
                  className={`grid size-11 cursor-pointer place-items-center rounded-full text-sm font-medium transition-colors ${
                    on ? 'bg-ink text-canvas' : 'bg-sunken text-ink-muted hover:text-ink'
                  }`}
                >
                  {d.short}
                </button>
              );
            })}
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Ícono</legend>
        <div
          role="radiogroup"
          aria-label="Ícono"
          className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5"
        >
          {HABIT_ICONS.map((key) => {
            const label = HABIT_ICON_LABELS[key];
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
                <HabitIcon icon={key} />
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Color</legend>
        <div role="radiogroup" aria-label="Color" className="flex flex-wrap gap-2">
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
        </div>
      </fieldset>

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
