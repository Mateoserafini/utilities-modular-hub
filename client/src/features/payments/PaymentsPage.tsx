import { Plus, RotateCcw, X } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import {
  MAX_IMPLIED_RATE,
  PLAN_MODES,
  buildBreakEvenSentence,
  buildPaymentExplanation,
  comparePayments,
  formatPercent,
  paymentInputSchema,
  type ImpliedRate,
  type PaymentAnalysis,
  type PlanMode,
} from '@hub/shared';
import { Button } from '../../core/components/Button';
import { PageHeader } from '../../core/components/PageHeader';
import { TextField } from '../../core/components/TextField';
import { ValidationRegion } from '../../core/components/ValidationRegion';
import { formatMoney } from '../../core/utils/money';
import { StatusNotice } from '../../core/components/StatusNotice';

const RATE_LABEL = '¿Cuánto rinde tu plata o cuánta inflación esperás? (% anual)';

const MODE_LABELS: Record<PlanMode, string> = {
  total: 'Total',
  installment: 'Valor de cuota',
  surcharge: '% de recargo',
};
const MODE_PLACEHOLDERS: Record<PlanMode, string> = {
  total: 'Total a pagar',
  installment: 'Valor de cada cuota',
  surcharge: 'Recargo %',
};

interface PlanRow {
  id: number;
  installments: string;
  mode: PlanMode;
  value: string;
}

const emptyPlan = (id: number): PlanRow => ({ id, installments: '', mode: 'total', value: '' });

type Outcome =
  | { error: string; empty: boolean }
  | { analysis: PaymentAnalysis; explanation: string };

const ASSUMPTIONS = [
  'La primera cuota se paga un mes después de la compra.',
  'Efectivo, transferencia y débito se pagan hoy.',
  'No se consideran impuestos ni comisiones extra.',
];

const money = (amount: string) => formatMoney(amount, 'ARS');

function versusLabel(option: PaymentAnalysis['options'][number]): string {
  if (option.kind === 'cash') return 'pagar en efectivo';
  if (option.kind === 'transfer') return 'pagar por transferencia';
  if (option.kind === 'debit') return 'pagar con débito';
  return option.label;
}

function impliedText(rate: ImpliedRate): string {
  if (rate.kind === 'rate') return `Tasa anual implícita ${formatPercent(rate.percent)} %`;
  if (rate.kind === 'cheaper') return 'Sale más barato que el contado';
  return `Tasa anual implícita más de ${MAX_IMPLIED_RATE.toLocaleString('es-AR')} %`;
}

/** Calculadora solo del client: nada se guarda ni se pide a la API (CU-15). */
export function PaymentsPage() {
  const nextId = useRef(2);
  const [listPrice, setListPrice] = useState('');
  const [cash, setCash] = useState('');
  const [transfer, setTransfer] = useState('');
  const [debit, setDebit] = useState('');
  const [annualRate, setAnnualRate] = useState('');
  const [plans, setPlans] = useState<PlanRow[]>([emptyPlan(1)]);

  const hasData =
    [listPrice, cash, transfer, debit, annualRate].some((v) => v.trim() !== '') ||
    plans.some((p) => p.installments.trim() !== '' || p.value.trim() !== '');

  const outcome = useMemo((): Outcome => {
    // Un plan totalmente vacío se ignora; el resto se valida junto.
    const filled = plans.filter((p) => p.installments.trim() !== '' || p.value.trim() !== '');
    const parsed = paymentInputSchema.safeParse({
      listPrice,
      cash,
      transfer,
      debit,
      annualRate,
      plans: filled,
    });
    if (!parsed.success) {
      const empty = [listPrice, cash, transfer, debit, annualRate].every((v) => v.trim() === '');
      return { error: parsed.error.issues[0]!.message, empty: empty && filled.length === 0 };
    }
    const analysis = comparePayments(parsed.data);
    return { analysis, explanation: buildPaymentExplanation(analysis, money) };
  }, [listPrice, cash, transfer, debit, annualRate, plans]);

  const update = (id: number, changes: Partial<PlanRow>) =>
    setPlans((current) => current.map((p) => (p.id === id ? { ...p, ...changes } : p)));

  function clearAll() {
    setListPrice('');
    setCash('');
    setTransfer('');
    setDebit('');
    setAnnualRate('');
    setPlans([emptyPlan(nextId.current++)]);
  }

  const amountProps = {
    type: 'text',
    inputMode: 'decimal',
    autoComplete: 'off',
    className: 'tabular-nums',
  } as const;

  return (
    <>
      <PageHeader title="Cómo pagar">
        Compará contado y cuotas según lo que rinde tu plata. No se guarda nada.
      </PageHeader>
      <div className="grid max-w-4xl grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,7fr)]">
        <section
          aria-label="Precios y planes"
          className="card flex min-w-0 flex-col gap-5 p-5 sm:p-6"
        >
          <TextField
            label="Precio de lista"
            hint="Opcional: sirve de referencia para calcular el recargo de un plan."
            placeholder="Precio del producto"
            {...amountProps}
            value={listPrice}
            onChange={(e) => setListPrice(e.target.value)}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <TextField
              label="Efectivo"
              placeholder="Precio"
              {...amountProps}
              value={cash}
              onChange={(e) => setCash(e.target.value)}
            />
            <TextField
              label="Transferencia"
              placeholder="Precio"
              {...amountProps}
              value={transfer}
              onChange={(e) => setTransfer(e.target.value)}
            />
            <TextField
              label="Débito"
              placeholder="Precio"
              {...amountProps}
              value={debit}
              onChange={(e) => setDebit(e.target.value)}
            />
          </div>
          <TextField
            label={RATE_LABEL}
            placeholder="Ej.: 50"
            {...amountProps}
            value={annualRate}
            onChange={(e) => setAnnualRate(e.target.value)}
          />
          <ul className="flex flex-col gap-4">
            {plans.map((plan, i) => (
              <PlanFields
                key={plan.id}
                plan={plan}
                index={i}
                canRemove={plans.length > 1}
                onChange={(changes) => update(plan.id, changes)}
                onRemove={() => setPlans((current) => current.filter((p) => p.id !== plan.id))}
              />
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPlans((current) => [...current, emptyPlan(nextId.current++)])}
            >
              <Plus aria-hidden size={18} strokeWidth={2.5} />
              Agregar plan
            </Button>
            {hasData && (
              <Button type="button" variant="ghost" onClick={clearAll}>
                <RotateCcw aria-hidden size={16} />
                Limpiar
              </Button>
            )}
          </div>
        </section>

        <section aria-label="Resultado" className="card flex min-w-0 flex-col gap-5 p-5 sm:p-6">
          <ValidationRegion error={'error' in outcome && !outcome.empty ? outcome.error : null} />
          {'error' in outcome ? (
            outcome.empty && <p className="text-base text-ink-muted">{outcome.error}</p>
          ) : (
            <Result analysis={outcome.analysis} explanation={outcome.explanation} />
          )}
        </section>
      </div>
    </>
  );
}

function PlanFields({
  plan,
  index,
  canRemove,
  onChange,
  onRemove,
}: {
  plan: PlanRow;
  index: number;
  canRemove: boolean;
  onChange: (changes: Partial<PlanRow>) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  const titleId = useId();
  return (
    <li
      aria-labelledby={titleId}
      className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 border-t border-dashed border-line pt-4 first:border-t-0 first:pt-0"
    >
      <p id={titleId} className="col-span-3 text-sm font-medium">
        {`Plan ${n}`}
      </p>
      <input
        type="text"
        inputMode="numeric"
        aria-label={`Cuotas del plan ${n}`}
        placeholder="Cuotas"
        autoComplete="off"
        value={plan.installments}
        onChange={(e) => onChange({ installments: e.target.value })}
        className="field min-w-0 tabular-nums placeholder:text-ink-muted"
      />
      <select
        aria-label={`Cómo cargás el plan ${n}`}
        value={plan.mode}
        onChange={(e) => onChange({ mode: e.target.value as PlanMode })}
        className="field min-w-0"
      >
        {PLAN_MODES.map((mode) => (
          <option key={mode} value={mode}>
            {MODE_LABELS[mode]}
          </option>
        ))}
      </select>
      <Button
        type="button"
        variant="ghost"
        aria-label={`Quitar plan ${n}`}
        disabled={!canRemove}
        onClick={onRemove}
        className="w-12 px-0"
      >
        <X aria-hidden size={18} />
      </Button>
      <input
        type="text"
        inputMode="decimal"
        aria-label={`Valor del plan ${n}`}
        placeholder={MODE_PLACEHOLDERS[plan.mode]}
        autoComplete="off"
        value={plan.value}
        onChange={(e) => onChange({ value: e.target.value })}
        className="field col-span-3 min-w-0 tabular-nums placeholder:text-ink-muted"
      />
    </li>
  );
}

function Result({ analysis, explanation }: { analysis: PaymentAnalysis; explanation: string }) {
  const breakEven = buildBreakEvenSentence(analysis);
  const next = analysis.options[1];
  return (
    <>
      <p className="text-base font-medium">{explanation}</p>
      {analysis.rateAssumed && (
        <StatusNotice variant="hint">
          No cargaste la tasa: se asume 0 % anual.
        </StatusNotice>
      )}
      <ol aria-label="Opciones ordenadas" className="flex flex-col gap-3">
        {analysis.options.map((option, i) => (
          <li
            key={`${option.kind}-${option.planIndex ?? ''}`}
            className={`flex min-w-0 flex-col gap-2 rounded-stock p-4 ${
              i === 0 ? 'border-2 border-ink bg-sunken/70' : 'border border-line'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-lg font-semibold">{option.label}</span>
              {i === 0 && (
                <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-on-accent">
                  Recomendada
                </span>
              )}
            </div>
            <p className="tabular-nums wrap-anywhere">
              Vale hoy <strong>{money(option.presentValue)}</strong>
            </p>
            {i === 0 && next && (
              <p className="text-sm wrap-anywhere">
                {analysis.saving === '0.00'
                  ? `Empata con ${versusLabel(next)}`
                  : `Ahorrás ${money(analysis.saving!)} frente a ${versusLabel(next)}`}
              </p>
            )}
            {option.kind === 'plan' && (
              <div className="flex flex-col gap-0.5 text-sm text-ink-muted tabular-nums wrap-anywhere">
                <p>Total {money(option.total)}</p>
                <p>Cuota {money(option.installment!)}</p>
                {option.surchargePercent !== null && analysis.reference && (
                  <p>
                    {`Recargo ${formatPercent(option.surchargePercent)} % sobre ${
                      analysis.reference.source === 'list'
                        ? 'el precio de lista'
                        : 'el precio de efectivo'
                    }`}
                  </p>
                )}
                {option.impliedRate && <p>{impliedText(option.impliedRate)}</p>}
              </div>
            )}
          </li>
        ))}
      </ol>
      {breakEven && <p className="text-base">{breakEven}</p>}
      <div className="text-sm text-ink-muted">
        <p className="font-medium">Supuestos</p>
        <ul className="list-disc pl-5">
          {ASSUMPTIONS.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </div>
    </>
  );
}
