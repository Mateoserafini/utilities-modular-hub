import { useState, type FormEvent } from 'react';
import { normalizePercent, type CardPaymentMode, type Me } from '@hub/shared';
import { ApiRequestError } from '../../shared/api/http';
import { Button } from '../../shared/components/Button';
import { TextField } from '../../shared/components/TextField';
import { FormError } from '../auth/FormError';
import { useUpdateMe } from './useMe';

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
      className="mt-10 flex max-w-xl flex-col gap-5 border-t border-line pt-8"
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
            className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-surface p-3 has-[:checked]:border-accent"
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
              className="mt-0.5 accent-accent"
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
        <p role="status" className="text-sm text-accent">
          Preferencias guardadas.
        </p>
      )}
      <Button type="submit" disabled={update.isPending} className="self-start">
        Guardar preferencias
      </Button>
    </form>
  );
}
