import type { CategoryIcon as CategoryIconKey, CategoryTotal, MonthlyReport } from '@hub/shared';
import { CategoryIcon } from '../../../shared/components/CategoryIcon';
import { formatMoney } from '../../../shared/utils/money';
import { useMonthlyReport } from './useMonthlyReport';

function signed(amount: string, currency: string): string {
  return amount.startsWith('-')
    ? `−${formatMoney(amount.slice(1), currency)}`
    : formatMoney(amount, currency);
}

function Stat({
  label,
  value,
  tone,
  className = '',
}: {
  label: string;
  value: string;
  className?: string;
  tone?: 'accent' | 'danger';
}) {
  const color = tone === 'accent' ? 'text-accent' : tone === 'danger' ? 'text-danger' : 'text-ink';
  return (
    <div
      className={`flex min-w-0 flex-col gap-1 rounded-xl border border-line bg-surface p-4 ${className}`}
    >
      <p className="text-sm text-ink-muted">{label}</p>
      <p className={`truncate text-lg sm:text-xl font-semibold tabular-nums ${color}`}>{value}</p>
    </div>
  );
}

function CategoryBars({ items, currency }: { items: CategoryTotal[]; currency: string }) {
  return (
    <ul aria-label="Gastos por categoría" className="flex flex-col gap-3">
      {items.map((c) => {
        const pct = Number(c.percentage);
        return (
          <li key={c.categoryId} className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-sm">
              <span style={{ color: c.color }} className="shrink-0">
                <CategoryIcon icon={c.icon as CategoryIconKey} size={16} />
              </span>
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              <span className="shrink-0 text-ink-muted tabular-nums">{`${pct.toLocaleString('es-AR')} %`}</span>
              <span className="w-28 shrink-0 text-right font-medium tabular-nums">
                {formatMoney(c.total, currency)}
              </span>
            </div>
            <div
              role="meter"
              aria-label={c.name}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="h-2 overflow-hidden rounded-full bg-sunken"
            >
              <div
                className="h-full rounded-full"
                style={{ width: `${pct}%`, backgroundColor: c.color }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Summary({ report }: { report: MonthlyReport }) {
  const expenses = report.byCategory.filter((c) => c.type === 'expense');
  const negative = report.balance.startsWith('-');
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Ingresos" value={formatMoney(report.income, report.currency)} tone="accent" />
        <Stat label="Gastos" value={formatMoney(report.expense, report.currency)} />
        <Stat
          className="order-first col-span-2 sm:order-none sm:col-span-1"
          label="Balance"
          value={signed(report.balance, report.currency)}
          tone={negative ? 'danger' : undefined}
        />
      </div>
      {expenses.length > 0 && (
        <div className="rounded-xl border border-line bg-surface p-4">
          <h2 className="mb-4 text-sm font-semibold">Gastos por categoría</h2>
          <CategoryBars items={expenses} currency={report.currency} />
        </div>
      )}
      {report.excludedCount > 0 && (
        <p className="text-sm text-ink-muted">
          {`${report.excludedCount} ${report.excludedCount === 1 ? 'movimiento de este mes se cargó' : 'movimientos de este mes se cargaron'} con otra moneda base y no se ${report.excludedCount === 1 ? 'suma' : 'suman'} acá.`}
        </p>
      )}
    </>
  );
}

export function MonthSummary({ month }: { month: string }) {
  const { data, isError } = useMonthlyReport(month);
  return (
    <section aria-label="Resumen del mes" className="flex flex-col gap-3">
      {data ? (
        <Summary report={data} />
      ) : (
        <p className="text-sm text-ink-muted">
          {isError ? 'No se pudo cargar el resumen.' : 'Cargando resumen…'}
        </p>
      )}
    </section>
  );
}
