import { useId, useState, type FormEvent } from 'react';
import {
  normalizeAmount,
  type Category,
  type Transaction,
  type TransactionType,
} from '@hub/shared';
import { Button } from '../../../shared/components/Button';
import { TextField } from '../../../shared/components/TextField';
import { toInputAmount } from '../../../shared/utils/money';
import { FormError } from '../../auth/FormError';

export interface TransactionFormValues {
  type: TransactionType;
  amount: string;
  categoryId: string;
  occurredAt: string;
  description: string | null;
  isRecurring: boolean;
}

interface Props {
  title: string;
  categories: Category[];
  today: string;
  currency: string;
  initial?: Transaction;
  pending: boolean;
  error: string | null;
  onSubmit: (values: TransactionFormValues) => void;
  onCancel: () => void;
}

const TYPES: { value: TransactionType; label: string }[] = [
  { value: 'expense', label: 'Gasto' },
  { value: 'income', label: 'Ingreso' },
];

export function TransactionForm(props: Props) {
  const { title, categories, today, currency, initial, pending, error, onSubmit, onCancel } = props;
  const categoryId = useId();
  const [type, setType] = useState<TransactionType>(initial?.type ?? 'expense');
  const [amount, setAmount] = useState(initial ? toInputAmount(initial.amount) : '');
  const [category, setCategory] = useState(initial?.category.id ?? '');
  const [occurredAt, setOccurredAt] = useState(initial?.occurredAt ?? today);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [isRecurring, setIsRecurring] = useState(initial?.isRecurring ?? false);
  const [localError, setLocalError] = useState<string | null>(null);

  const options = categories.filter((c) => c.type === type);
  // Si la categoría elegida no es del tipo actual (o está archivada), se usa la primera disponible.
  const selected = options.some((c) => c.id === category) ? category : (options[0]?.id ?? '');

  function submit(event: FormEvent) {
    event.preventDefault();
    const normalized = normalizeAmount(amount);
    if (!normalized) return setLocalError('Ingresá un monto mayor a cero, con hasta 2 decimales.');
    if (!selected) return setLocalError('Elegí una categoría.');
    setLocalError(null);
    onSubmit({
      type,
      amount: normalized,
      categoryId: selected,
      occurredAt,
      description: description.trim() || null,
      isRecurring,
    });
  }

  return (
    <form
      aria-label={title}
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4"
    >
      <div
        role="radiogroup"
        aria-label="Tipo"
        className="inline-flex self-start rounded-lg bg-sunken p-1"
      >
        {TYPES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={type === value}
            onClick={() => setType(value)}
            className={`h-9 rounded-md px-4 text-sm font-medium transition-colors ${
              type === value ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Monto"
          hint={currency}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="h-11 rounded-lg border border-line bg-surface px-3 text-base tabular-nums text-ink focus-visible:border-accent"
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={categoryId} className="text-sm font-medium">
            Categoría
          </label>
          <select
            id={categoryId}
            value={selected}
            onChange={(e) => setCategory(e.target.value)}
            className="h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink focus-visible:border-accent"
          >
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <TextField
          label="Fecha"
          type="date"
          value={occurredAt}
          onChange={(e) => setOccurredAt(e.target.value)}
        />
        <TextField
          label="Descripción (opcional)"
          maxLength={160}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isRecurring}
          onChange={(e) => setIsRecurring(e.target.checked)}
          className="size-4 accent-accent"
        />
        Se repite todos los meses
      </label>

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
