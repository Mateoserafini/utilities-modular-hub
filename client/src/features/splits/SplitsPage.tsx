import { Check, Copy, Plus, RotateCcw, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  SPLIT_SETTLED_MESSAGE,
  SUPPORTED_CURRENCIES,
  buildSplitMessage,
  splitExpenses,
  splitInputSchema,
  type Currency,
  type SplitResult,
} from '@hub/shared';
import { Button } from '../../core/components/Button';
import { PageHeader } from '../../core/components/PageHeader';
import { ValidationRegion } from '../../core/components/ValidationRegion';
import { formatMoney } from '../../core/utils/money';
import { StatusNotice } from '../../core/components/StatusNotice';

const MIN_ROWS = 2;
const COPIED_MS = 2500;

interface Row {
  id: number;
  name: string;
  amount: string;
}

const emptyRow = (id: number): Row => ({ id, name: '', amount: '' });

type Outcome =
  | { error: string; empty: boolean }
  | { result: SplitResult; format: (amount: string) => string; message: string };

/** Calculadora solo del client: nada se guarda ni se pide a la API (CU-14). */
export function SplitsPage() {
  const currencyId = useId();
  const nextId = useRef(4);
  const [rows, setRows] = useState<Row[]>([emptyRow(1), emptyRow(2), emptyRow(3)]);
  const [currency, setCurrency] = useState<Currency>('ARS');
  const [copiedMessage, setCopiedMessage] = useState<string | null>(null);
  const [failedMessage, setFailedMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const hasData = rows.some((r) => r.name.trim() !== '' || r.amount.trim() !== '');

  const outcome = useMemo((): Outcome => {
    // Una fila totalmente vacía se ignora; el resto se valida junto.
    const filled = rows.filter((r) => r.name.trim() !== '' || r.amount.trim() !== '');
    const parsed = splitInputSchema.safeParse({ currency, participants: filled });
    if (!parsed.success) {
      return { error: parsed.error.issues[0]!.message, empty: filled.length === 0 };
    }
    const result = splitExpenses(parsed.data);
    const format = (amount: string) => formatMoney(amount, currency);
    return { result, format, message: buildSplitMessage(result, format) };
  }, [rows, currency]);

  const update = (id: number, changes: Partial<Row>) =>
    setRows((current) => current.map((r) => (r.id === id ? { ...r, ...changes } : r)));

  function clearAll() {
    setRows([emptyRow(nextId.current++), emptyRow(nextId.current++), emptyRow(nextId.current++)]);
    setCopiedMessage(null);
    setFailedMessage(null);
  }

  async function copy(message: string) {
    try {
      await navigator.clipboard.writeText(message);
    } catch {
      setCopiedMessage(null);
      setFailedMessage(message);
      return;
    }
    setFailedMessage(null);
    setCopiedMessage(message);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopiedMessage(null), COPIED_MS);
  }

  return (
    <>
      <PageHeader title="Dividir gastos">
        Cargá quién gastó cuánto y mirá quién le paga a quién. No se guarda nada.
      </PageHeader>
      <div className="grid max-w-4xl grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,7fr)]">
        <section aria-label="Personas" className="card flex min-w-0 flex-col gap-5 p-5 sm:p-6">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={currencyId} className="text-sm font-medium">
              Moneda
            </label>
            <select
              id={currencyId}
              value={currency}
              onChange={(e) => setCurrency(e.target.value as Currency)}
              className="field"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <ul className="flex flex-col gap-3">
            {rows.map((row, i) => (
              <li
                key={row.id}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,6.75rem)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,8rem)_auto]"
              >
                <input
                  type="text"
                  aria-label={`Nombre de la persona ${i + 1}`}
                  placeholder="Nombre"
                  maxLength={60}
                  autoComplete="off"
                  value={row.name}
                  onChange={(e) => update(row.id, { name: e.target.value })}
                  className="field min-w-0 placeholder:text-ink-muted"
                />
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label={`Monto de la persona ${i + 1}`}
                  placeholder="Gastó"
                  autoComplete="off"
                  value={row.amount}
                  onChange={(e) => update(row.id, { amount: e.target.value })}
                  className="field min-w-0 text-right tabular-nums placeholder:text-ink-muted"
                />
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Quitar persona ${i + 1}`}
                  disabled={rows.length <= MIN_ROWS}
                  onClick={() => setRows((current) => current.filter((r) => r.id !== row.id))}
                  className="w-12 px-0"
                >
                  <X aria-hidden size={18} />
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRows((current) => [...current, emptyRow(nextId.current++)])}
            >
              <Plus aria-hidden size={18} strokeWidth={2.5} />
              Agregar persona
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
            <>
              <dl className="grid grid-cols-2 gap-4">
                <div className="min-w-0">
                  <dt className="text-sm text-ink-muted">Total</dt>
                  <dd className="text-xl font-semibold tabular-nums wrap-anywhere">
                    {outcome.format(outcome.result.total)}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-sm text-ink-muted">Cada uno</dt>
                  <dd className="text-xl font-semibold tabular-nums wrap-anywhere">
                    {`${outcome.result.exact ? '' : 'aprox. '}${outcome.format(outcome.result.each)}`}
                  </dd>
                </div>
              </dl>
              {outcome.result.transfers.length === 0 ? (
                <p className="text-base">{SPLIT_SETTLED_MESSAGE}</p>
              ) : (
                <ul className="flex flex-col divide-y divide-dashed divide-line">
                  {outcome.result.transfers.map((t, i) => (
                    <li key={i} className="py-3 text-base wrap-anywhere">
                      {`${t.from} le paga `}
                      <span className="rounded-input bg-sunken px-1.5 py-0.5 font-semibold tabular-nums">
                        {outcome.format(t.amount)}
                      </span>
                      {` a ${t.to}`}
                    </li>
                  ))}
                </ul>
              )}
              <div>
                <Button type="button" onClick={() => void copy(outcome.message)}>
                  {copiedMessage === outcome.message ? (
                    <>
                      <Check aria-hidden size={18} strokeWidth={2.5} />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy aria-hidden size={18} />
                      Copiar mensaje
                    </>
                  )}
                </Button>
              </div>
              {failedMessage === outcome.message && (
                <div className="flex flex-col gap-2">
                  <StatusNotice variant="hint">
                    No se pudo copiar. Copialo a mano.
                  </StatusNotice>
                  <textarea
                    readOnly
                    aria-label="Mensaje para copiar"
                    rows={outcome.result.transfers.length + 2}
                    value={outcome.message}
                    onFocus={(e) => e.currentTarget.select()}
                    className="field"
                  />
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
