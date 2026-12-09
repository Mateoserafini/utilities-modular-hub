import { useId, useState, type FormEvent } from 'react';
import {
  SUPPORTED_CURRENCIES,
  autoRatePair,
  normalizeAmount,
  normalizeRate,
  type Category,
  type Currency,
  type Transaction,
  type TransactionType,
} from '@hub/shared';
import { ApiRequestError } from '../../../shared/api/http';
import { Button } from '../../../shared/components/Button';
import { TextField } from '../../../shared/components/TextField';
import { formatMoney, toInputAmount } from '../../../shared/utils/money';
import { FormError } from '../../auth/FormError';
import { useExchangeRate } from './useExchangeRate';

export interface TransactionFormValues {
  type: TransactionType;
  amount: string;
  categoryId: string;
  occurredAt: string;
  description: string | null;
  isRecurring: boolean;
  /** Solo se envía si difiere de la moneda base (alta) o cambió (edición). */
  currency?: Currency;
  /** Solo si el usuario cargó una cotización manual. */
  exchangeRate?: string;
}

interface Props {
  title: string;
  categories: Category[];
  today: string;
  /** Moneda base del usuario (alta) o la congelada en el movimiento (edición). */
  baseCurrency: string;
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

const selectClass =
  'h-11 rounded-lg border border-line bg-surface px-3 text-base text-ink focus-visible:border-accent';
const inputClass = `${selectClass} tabular-nums`;

export function TransactionForm(props: Props) {
  const { title, categories, today, baseCurrency, initial, pending, error, onSubmit, onCancel } =
    props;
  const categoryId = useId();
  const currencyId = useId();
  const rateId = useId();
  const [type, setType] = useState<TransactionType>(initial?.type ?? 'expense');
  const [amount, setAmount] = useState(initial ? toInputAmount(initial.amount) : '');
  const [category, setCategory] = useState(initial?.category.id ?? '');
  const [occurredAt, setOccurredAt] = useState(initial?.occurredAt ?? today);
  const [description, setDescription] = useState(initial?.description ?? '');
  const [isRecurring, setIsRecurring] = useState(initial?.isRecurring ?? false);
  const [currency, setCurrency] = useState<Currency>(
    (initial?.currency ?? baseCurrency) as Currency,
  );
  const [rateInput, setRateInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const options = categories.filter((c) => c.type === type);
  // Si la categoría elegida no es del tipo actual (o está archivada), se usa la primera disponible.
  const selected = options.some((c) => c.id === category) ? category : (options[0]?.id ?? '');

  const foreign = currency !== baseCurrency;
  const pair = foreign ? autoRatePair(currency, baseCurrency) : null;
  const auto = useExchangeRate(pair);
  const manualRate = rateInput.trim() ? normalizeRate(rateInput) : null;
  const autoRate = auto.data?.rate ?? null;
  const keptRate = initial && initial.currency === currency ? initial.exchangeRate : null;
  const rateRequired = foreign && (!pair || auto.isError);
  const effectiveRate = manualRate ?? autoRate ?? keptRate;
  const normalizedAmount = normalizeAmount(amount);
  // Solo para mostrar: el monto real lo calcula el server con NUMERIC exacto.
  const equivalent =
    foreign && normalizedAmount && effectiveRate
      ? formatMoney(
          String(Math.round(Number(normalizedAmount) * Number(effectiveRate) * 100) / 100),
          baseCurrency,
        )
      : null;
  const autoError =
    auto.error instanceof ApiRequestError
      ? auto.error.message
      : auto.error
        ? 'No pudimos obtener la cotización.'
        : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const normalized = normalizeAmount(amount);
    if (!normalized) return setLocalError('Ingresá un monto mayor a cero, con hasta 2 decimales.');
    if (!selected) return setLocalError('Elegí una categoría.');
    if (foreign && rateInput.trim() && !manualRate) {
      return setLocalError('La cotización debe ser mayor a cero, con hasta 4 decimales.');
    }
    const currencyChanged = initial ? currency !== initial.currency : foreign;
    if (rateRequired && !manualRate && currencyChanged) {
      return setLocalError(`Ingresá la cotización de ${currency} a ${baseCurrency}.`);
    }
    setLocalError(null);
    onSubmit({
      type,
      amount: normalized,
      categoryId: selected,
      occurredAt,
      description: description.trim() || null,
      isRecurring,
      ...(currencyChanged ? { currency } : {}),
      ...(foreign && manualRate ? { exchangeRate: manualRate } : {}),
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
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={currencyId} className="text-sm font-medium">
              Moneda
            </label>
            <select
              id={currencyId}
              value={currency}
              onChange={(e) => {
                setCurrency(e.target.value as Currency);
                setRateInput('');
              }}
              className={selectClass}
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <TextField
            label="Monto"
            hint={equivalent ? `≈ ${equivalent}` : undefined}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={inputClass}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={categoryId} className="text-sm font-medium">
            Categoría
          </label>
          <select
            id={categoryId}
            value={selected}
            onChange={(e) => setCategory(e.target.value)}
            className={selectClass}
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

      {foreign && (
        <div className="flex flex-col gap-1.5 rounded-lg bg-sunken p-3">
          <label htmlFor={rateId} className="text-sm font-medium">
            {rateRequired ? 'Cotización' : 'Cotización (opcional)'}
          </label>
          <input
            id={rateId}
            inputMode="decimal"
            autoComplete="off"
            value={rateInput}
            placeholder={autoRate ?? keptRate ?? `1 ${currency} en ${baseCurrency}`}
            onChange={(e) => setRateInput(e.target.value)}
            className={inputClass}
          />
          <p className="text-sm text-ink-muted">
            {pair && auto.isPending && 'Buscando cotización…'}
            {autoRate &&
              `Dólar tarjeta: ${formatMoney(autoRate, baseCurrency)}${auto.data?.stale ? ' (desactualizada)' : ''}`}
            {autoError}
            {!pair &&
              `Sin cotización automática para ${currency}: ingresá cuántos ${baseCurrency} vale 1 ${currency}.`}
          </p>
        </div>
      )}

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
