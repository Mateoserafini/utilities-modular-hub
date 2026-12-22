import { useState, type FormEvent } from 'react';
import { normalizePercent, type CardPaymentMode, type Me } from '@hub/shared';
import { ApiRequestError } from '../../core/api/http';
import { Button } from '../../core/components/Button';
import { TextField } from '../../core/components/TextField';
import { FormError } from '../auth/FormError';
import { useUpdateMe } from './useMe';
import { StatusNotice } from '../../core/components/StatusNotice';

const MODES: { value: CardPaymentMode; label: string; hint: string }[] = [
  { value: 'pesos', label: 'En pesos', hint: 'Suma la percepción de Ganancias (30 %).' },
  { value: 'dollars', label: 'Con dólares', hint: 'Pagás el resumen con dólares que ya tenés.' },
];

/** Preferencias para calcular cuánto cuesta en pesos un gasto en USD con tarjeta. */
export function CardPreferences({ me }: { me: Me }) {
  const [mode, setMode] = useState<CardPaymentMode>(me.user.cardPaymentMode);
  const [iibb, setIibb] = useState(me.user.iibbRate.replace('.', ','));
  const [localError, setLocalError] = useState<string | null>(null);
  const update = useUpdateMe();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (update.isPending) return;
    const iibbRate = normalizePercent(iibb);
    if (!iibbRate) return setLocalError('IIBB debe estar entre 0 y 10 %.');
    setLocalError(null);
    update.mutate({ cardPaymentMode: mode, iibbRate });
  }

  const error =
    localError ??
    (update.error instanceof ApiRequestError
      ? update.error.message
      : update.error
        ? 'No se pudo guardar.'
        : null);

  return (
    <form
      aria-label="Compras en dólares"
      onSubmit={onSubmit}
      noValidate
      className="card flex flex-col gap-5 p-6"
    >
      <div>
        <h2 className="text-lg font-semibold tracking-tight">Compras en dólares</h2>
        <p className="text-sm text-ink-muted">
          Se usan para calcular el precio en pesos con IVA, IIBB y Ganancias. Podés cambiar el modo
          en cada movimiento.
        </p>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Pago del resumen de la tarjeta</legend>
        {MODES.map((m) => (
          <label
            key={m.value}
            className="flex cursor-pointer items-start gap-3 stock p-3 has-[:checked]:bg-sunken has-[:checked]:ring-2 has-[:checked]:ring-ink"
          >
            <input
              type="radio"
              name="cardPaymentMode"
              value={m.value}
              checked={mode === m.value}
              onChange={() => {
                update.reset();
                setMode(m.value);
              }}
              className="mt-0.5 accent-ink"
            />
            <span>
              <span className="block text-sm font-medium">{m.label}</span>
              <span className="block text-sm text-ink-muted">{m.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <TextField
        label="IIBB de tu provincia (%)"
        hint="En CABA es 2 %. Usá 0 si no te lo cobran."
        inputMode="decimal"
        value={iibb}
        onChange={(e) => {
          update.reset();
          setIibb(e.target.value);
        }}
      />
      <FormError message={error} />
      {update.isSuccess && (
        <StatusNotice variant="saved">
          Preferencias guardadas.
        </StatusNotice>
      )}
      <Button type="submit" disabled={update.isPending} aria-busy={update.isPending} className="self-start">
        {update.isPending ? 'Guardando…' : 'Guardar preferencias'}
      </Button>
    </form>
  );
}
