import { useState, type FormEvent } from 'react';
import {
  CATEGORY_COLORS,
  HABIT_ICONS,
  type FrequencyType,
  type Habit,
  type HabitIcon as HabitIconKey,
} from '@hub/shared';
import { Button } from '../../shared/components/Button';
import { HabitIcon } from '../../shared/components/HabitIcon';
import { TextField } from '../../shared/components/TextField';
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
  { value: 1, short: 'L', label: 'Lunes' },
  { value: 2, short: 'M', label: 'Martes' },
  { value: 3, short: 'M', label: 'Miércoles' },
  { value: 4, short: 'J', label: 'Jueves' },
  { value: 5, short: 'V', label: 'Viernes' },
  { value: 6, short: 'S', label: 'Sábado' },
  { value: 7, short: 'D', label: 'Domingo' },
];

const DEFAULT_COLOR = '#0f766e';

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
  const [color, setColor] = useState(initial?.color ?? DEFAULT_COLOR);
  const [frequencyType, setFrequencyType] = useState<FrequencyType>(
    initial?.frequencyType ?? 'daily',
  );
  const [targetDays, setTargetDays] = useState<number[]>(initial?.targetDays ?? []);
  const [localError, setLocalError] = useState<string | null>(null);
  const palette = [DEFAULT_COLOR, ...CATEGORY_COLORS].includes(color as never)
    ? [DEFAULT_COLOR, ...CATEGORY_COLORS]
    : [color, DEFAULT_COLOR, ...CATEGORY_COLORS];

  function toggleDay(day: number) {
    setTargetDays((days) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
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
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-4"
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
        <div
          role="radiogroup"
          aria-label="Frecuencia"
          className="inline-flex self-start rounded-lg bg-sunken p-1"
        >
          {(
            [
              ['daily', 'Todos los días'],
              ['weekdays', 'Días específicos'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={frequencyType === value}
              onClick={() => setFrequencyType(value)}
              className={`h-9 rounded-md px-4 text-sm font-medium transition-colors ${
                frequencyType === value
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {frequencyType === 'weekdays' && (
          <div className="flex gap-1.5">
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
                  className={`grid size-10 place-items-center rounded-full text-sm font-medium transition-colors ${
                    on ? 'bg-accent text-on-accent' : 'bg-sunken text-ink-muted hover:text-ink'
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
          className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5"
        >
          {HABIT_ICONS.map((key) => (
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
              <HabitIcon icon={key} />
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Color</legend>
        <div role="radiogroup" className="flex flex-wrap gap-2">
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
        </div>
      </fieldset>

      <FormError message={localError ?? error} />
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
