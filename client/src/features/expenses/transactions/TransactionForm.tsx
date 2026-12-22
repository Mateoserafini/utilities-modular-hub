import { useId, useState, type FormEvent } from 'react';
import {
  autoRatePair,
  cardBreakdown,
  cardRate,
  convertAmount,
  normalizeAmount,
  normalizeRate,
  type CardPaymentMode,
  type Category,
  type Currency,
  type Transaction,
  type TransactionType,
} from '@hub/shared';
import { ApiRequestError } from '../../../core/api/http';
import { Button } from '../../../core/components/Button';
import { SegmentedControl } from '../../../core/components/SegmentedControl';
import { TextField } from '../../../core/components/TextField';
import { formatMoney, toInputAmount } from '../../../core/utils/money';
import { FormError } from '../../auth/FormError';
import { useExchangeRate } from './useExchangeRate';

export interface TransactionFormValues {
  /** Al editar, solo se envía si cambió el tipo (evita 404 con categorías archivadas). */
  type?: TransactionType;
  amount: string;
  /** Al editar, solo si el usuario cambió la categoría (o el tipo). */
  categoryId?: string;
  occurredAt: string;
  description: string | null;
  isRecurring: boolean;
  /** Solo si difiere de la moneda base (alta) o cambió (edición). */
  currency?: Currency;
  /** Solo si el usuario cargó una cotización manual. */
  exchangeRate?: string;
  /** Solo en USD sin tasa manual (alta) o si cambió (edición). */
  paymentMode?: CardPaymentMode;
}

interface BaseProps {
  title: string;
  categories: Category[];
  today: string;
  /** Moneda base del usuario (alta) o la congelada en el movimiento (edición). */
  baseCurrency: string;
  /** Preferencias de tarjeta del perfil. */
  cardPaymentMode: CardPaymentMode;
  iibbRate: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
}

type Props = BaseProps &
  (
    | {
        initial?: undefined;
        onSubmit: (
          values: TransactionFormValues & { type: TransactionType; categoryId: string },
        ) => void;
      }
    | { initial: Transaction; onSubmit: (values: TransactionFormValues) => void }
  );

const TYPES: { value: TransactionType; label: string }[] = [
  { value: 'expense', label: 'Gasto' },
  { value: 'income', label: 'Ingreso' },
];

const PAYMENT_MODES: { value: CardPaymentMode; label: string }[] = [
  { value: 'pesos', label: 'En pesos' },
  { value: 'dollars', label: 'Con dólares' },
];

const selectClass = 'field';
const inputClass = `${selectClass} tabular-nums`;

function rateSourceLabel(source: string | null): string {
  if (source === 'manual') return 'manual';
  if (source?.endsWith(':stale')) return 'oficial + impuestos, desactualizada';
  return 'oficial + impuestos';
}

export function TransactionForm(props: Props) {
  const { title, categories, today, baseCurrency, initial, pending, error, onCancel } = props;
  const categoryId = useId();
  const currencyId = useId();
  const rateId = useId();
  const [type, setType] = useState<TransactionType>(initial?.type ?? 'expense');
  const [amount, setAmount] = useState(initial ? toInputAmount(initial.amount) : '');
  const [category, setCategory] = useState(initial?.category.id ?? '');
  // Sin elegir fecha, el alta sigue a "hoy" aunque cambie el día.
  const [pickedDate, setPickedDate] = useState(initial?.occurredAt ?? null);
  const occurredAt = pickedDate ?? today;
  const [description, setDescription] = useState(initial?.description ?? '');
  const [isRecurring, setIsRecurring] = useState(initial?.isRecurring ?? false);
  const [currency, setCurrency] = useState<Currency>(
    (initial?.currency ?? baseCurrency) as Currency,
  );
  const initialMode = initial?.exchangeRateDetails?.paymentMode ?? props.cardPaymentMode;
  const [paymentMode, setPaymentMode] = useState<CardPaymentMode>(initialMode);
  const [useAutoRate, setUseAutoRate] = useState(false);
  const [rateInput, setRateInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  // Al editar, la categoría actual se ofrece aunque esté archivada (si el tipo no cambió).
  const current = initial?.category;
  const options: { id: string; name: string }[] = categories.filter((c) => c.type === type);
  if (current && initial.type === type && !options.some((c) => c.id === current.id)) {
    options.unshift({
      id: current.id,
      name: current.archived ? `${current.name} (archivada)` : current.name,
    });
  }
  // Si la categoría elegida no es del tipo actual, se usa la primera disponible.
  const selected = options.some((c) => c.id === category) ? category : (options[0]?.id ?? '');

  // v1: la multimoneda existe solo con base ARS, y la única moneda extra es USD.
  const canUseUsd = baseCurrency === 'ARS';
  const foreign = currency !== baseCurrency;
  const manualRate = rateInput.trim() ? normalizeRate(rateInput) : null;
  const normalizedAmount = normalizeAmount(amount);
  const paymentModeEdited = initial ? paymentMode !== initialMode || useAutoRate : true;
  const currencyEdited = initial ? currency !== initial.currency : foreign;
  // Al editar sin tocar moneda, modo ni tasa, se muestra el snapshot guardado sin pedir cotización de hoy.
  const showStored = !!initial && foreign && !currencyEdited && !paymentModeEdited && !manualRate;
  const pair = foreign && !showStored ? autoRatePair(currency, baseCurrency) : null;
  const auto = useExchangeRate(pair);
  // Al recalcular con cotización automática, el servidor aplica siempre el IIBB actual del perfil.
  const calc = auto.data
    ? cardRate(auto.data.rate, {
        iibbPct: props.iibbRate,
        paymentMode,
      })
    : null;
  const breakdown = calc && normalizedAmount ? cardBreakdown(normalizedAmount, calc.details) : null;
  const manualTotal =
    manualRate && normalizedAmount
      ? formatMoney(convertAmount(normalizedAmount, manualRate), baseCurrency)
      : null;
  const autoError =
    auto.error instanceof ApiRequestError
      ? auto.error.message
      : auto.error
        ? 'No pudimos obtener la cotización.'
        : null;
  const money = (value: string) => formatMoney(value, baseCurrency);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const normalized = normalizeAmount(amount);
    if (!normalized) return setLocalError('Ingresá un monto mayor a cero, con hasta 2 decimales.');
    if (!selected) return setLocalError('Elegí una categoría.');
    if (foreign && rateInput.trim() && !manualRate) {
      return setLocalError('La cotización debe ser mayor a cero, con hasta 4 decimales.');
    }
    if (foreign && !showStored && auto.isError && !manualRate && (currencyEdited || paymentModeEdited)) {
      return setLocalError('Ingresá la cotización manual.');
    }
    setLocalError(null);
    const baseValues: TransactionFormValues = {
      amount: normalized,
      occurredAt,
      description: description.trim() || null,
      isRecurring,
      ...(currencyEdited ? { currency } : {}),
      ...(foreign && manualRate ? { exchangeRate: manualRate } : {}),
      ...(foreign && !manualRate && (currencyEdited || paymentModeEdited) ? { paymentMode } : {}),
    };
    // Al editar, tipo y categoría solo se envían si cambiaron (una categoría archivada no puede revalidarse).
    if (props.initial) {
      props.onSubmit({
        ...baseValues,
        ...(type !== props.initial.type ? { type } : {}),
        ...(selected !== props.initial.category.id ? { categoryId: selected } : {}),
      });
    } else {
      props.onSubmit({ ...baseValues, type, categoryId: selected });
    }
  }

  return (
    <form
      aria-label={title}
      data-hide-fab=""
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-4 card p-4"
    >
      <p className="text-base font-semibold">{title}</p>
      <SegmentedControl
        label="Tipo"
        value={type}
        options={TYPES}
        onChange={setType}
        className="self-start"
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
          {canUseUsd ? (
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
                  setUseAutoRate(false);
                }}
                className={selectClass}
              >
                <option value="ARS">ARS</option>
                <option value="USD">USD</option>
              </select>
            </div>
          ) : (
            <div className="flex flex-col justify-end pb-3 text-sm font-medium text-ink-muted">
              {baseCurrency}
            </div>
          )}
          <TextField
            label="Monto"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="tabular-nums"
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
          onChange={(e) => setPickedDate(e.target.value)}
        />
        <TextField
          label="Descripción (opcional)"
          maxLength={160}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      {foreign && (
        <div className="flex flex-col gap-3 rounded-stock bg-sunken p-3">
          <div className="flex flex-col gap-1.5">
            <p className="text-sm font-medium">Pago del resumen de la tarjeta</p>
            <SegmentedControl
              label="Pago del resumen"
              value={paymentMode}
              options={PAYMENT_MODES}
              onChange={(mode) => {
                setPaymentMode(mode);
                if (initial?.exchangeRateSource === 'manual') setUseAutoRate(true);
              }}
              className="self-start"
            />
          </div>

          {pair && auto.isPending && <p className="text-sm text-ink-muted">Buscando cotización…</p>}
          {pair && autoError && <p className="text-sm text-ink-muted">{autoError}</p>}

          {showStored && initial && (
            <div className="flex flex-col gap-1 text-sm tabular-nums">
              <p className="font-medium">{`Tasa guardada (${rateSourceLabel(initial.exchangeRateSource)})`}</p>
              <p>{money(initial.exchangeRate)}</p>
              {normalizedAmount && (
                <p className="font-semibold">{`Total a pagar: ${money(convertAmount(normalizedAmount, initial.exchangeRate))}`}</p>
              )}
              {initial.exchangeRateSource === 'manual' && (
                <button
                  type="button"
                  onClick={() => setUseAutoRate(true)}
                  className="mt-1 inline-flex min-h-11 cursor-pointer items-center self-start text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
                >
                  Usar cotización automática
                </button>
              )}
            </div>
          )}

          {calc && !manualRate && !showStored && (
            <table
              aria-label="Desglose del precio en pesos"
              className="w-full text-sm tabular-nums"
            >
              <tbody className="[&_td]:py-1 [&_td:last-child]:text-right">
                <tr>
                  <td>Cotización oficial</td>
                  <td>
                    {money(calc.details.officialRate)}
                    {auto.data?.stale ? ' (desactualizada)' : ''}
                  </td>
                </tr>
                {breakdown && (
                  <>
                    <tr className="border-t border-line">
                      <td>Sin impuestos</td>
                      <td>{money(breakdown.withoutTaxes)}</td>
                    </tr>
                    <tr>
                      <td>IVA ({Number(calc.details.ivaPct)} %)</td>
                      <td>{money(breakdown.iva)}</td>
                    </tr>
                    <tr>
                      <td>IIBB ({Number(calc.details.iibbPct)} %)</td>
                      <td>{money(breakdown.iibb)}</td>
                    </tr>
                    <tr>
                      <td>Ganancias ({Number(calc.details.gananciasPct)} %)</td>
                      <td>{money(breakdown.ganancias)}</td>
                    </tr>
                    <tr className="border-t border-line font-semibold">
                      <td>Total a pagar</td>
                      <td>{money(breakdown.total)}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor={rateId} className="text-sm font-medium">
              {pair && auto.isError ? 'Cotización manual' : 'Cotización manual (opcional)'}
            </label>
            <input
              id={rateId}
              inputMode="decimal"
              autoComplete="off"
              value={rateInput}
              placeholder={`${baseCurrency} por 1 ${currency}, con impuestos`}
              onChange={(e) => {
                setRateInput(e.target.value);
                if (e.target.value.trim()) setUseAutoRate(false);
              }}
              className={inputClass}
            />
            {manualTotal && (
              <p className="text-sm font-semibold tabular-nums">{`Total a pagar: ${manualTotal}`}</p>
            )}
          </div>
        </div>
      )}

      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isRecurring}
          onChange={(e) => setIsRecurring(e.target.checked)}
          className="size-5 rounded accent-[var(--color-ink)]"
        />
        Se repite todos los meses
      </label>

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
