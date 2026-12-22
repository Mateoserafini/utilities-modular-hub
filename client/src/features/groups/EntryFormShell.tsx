import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import { GROUP_CURRENCIES, type GroupCurrency } from '@hub/shared';
import { Button } from '../../core/components/Button';
import { TextField } from '../../core/components/TextField';
import { FormError } from '../auth/FormError';

/** Marco común del alta y la edición de gastos y pagos. Al abrirse toma el foco (y se ve). */
export function EntryFormShell({
  title,
  pending,
  error,
  onSubmit,
  onCancel,
  children,
}: {
  title: string;
  pending: boolean;
  error: string | null;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => form.current?.focus(), []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!pending) onSubmit();
  }

  return (
    <form
      ref={form}
      tabIndex={-1}
      aria-label={title}
      data-hide-fab=""
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-4 card p-4"
    >
      <p className="text-base font-semibold">{title}</p>
      {children}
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

/** Moneda, monto y fecha. */
export function MoneyFields({
  currency,
  amount,
  date,
  onCurrency,
  onAmount,
  onDate,
}: {
  currency: GroupCurrency;
  amount: string;
  date: string;
  onCurrency: (value: GroupCurrency) => void;
  onAmount: (value: string) => void;
  onDate: (value: string) => void;
}) {
  const currencyId = useId();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={currencyId} className="text-sm font-medium">
            Moneda
          </label>
          <select
            id={currencyId}
            value={currency}
            onChange={(e) => onCurrency(e.target.value as GroupCurrency)}
            className="field"
          >
            {GROUP_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <TextField
          label="Monto"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={amount}
          onChange={(e) => onAmount(e.target.value)}
          className="min-w-0 tabular-nums"
        />
      </div>
      <TextField label="Fecha" type="date" value={date} onChange={(e) => onDate(e.target.value)} />
    </div>
  );
}

export function MemberSelect({
  label,
  value,
  ids,
  optionLabel,
  onChange,
}: {
  label: string;
  value: string;
  ids: readonly string[];
  optionLabel: (id: string) => string;
  onChange: (id: string) => void;
}) {
  const selectId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={selectId} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={selectId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="field w-full"
      >
        {ids.map((id) => (
          <option key={id} value={id}>
            {optionLabel(id)}
          </option>
        ))}
      </select>
    </div>
  );
}
