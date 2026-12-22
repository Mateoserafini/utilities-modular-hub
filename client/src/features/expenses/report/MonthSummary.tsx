import type {
  CategoryIcon as CategoryIconKey,
  CategoryTotal,
  MonthlyReport,
  OtherCurrencyTotal,
} from '@hub/shared';
import { CategoryBadge } from '../../../core/components/CategoryIcon';
import { LoadingRegion, QueryError, Skeleton } from '../../../core/components/Skeleton';
import { formatMoney } from '../../../core/utils/money';
import { useMonthlyReport } from './useMonthlyReport';

function signed(amount: string, currency: string): string {
  return amount.startsWith('-')
    ? `−${formatMoney(amount.slice(1), currency)}`
    : formatMoney(amount, currency);
}

function Figure({
  label,
  value,
  tone,
  size = 'md',
}: {
  label: string;
  value: string;
  tone?: 'accent' | 'danger';
  size?: 'md' | 'lg';
}) {
  const color =
    tone === 'accent' ? 'text-positive' : tone === 'danger' ? 'text-danger' : 'text-ink';
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd
        title={value}
        className={`wrap-anywhere font-semibold tracking-[-0.02em] tabular-nums ${color} ${
          size === 'lg' ? 'text-3xl sm:text-4xl' : 'text-lg sm:text-xl'
        }`}
      >
        {value}
      </dd>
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
            <div className="flex items-center gap-2 text-base">
              <CategoryBadge icon={c.icon as CategoryIconKey} color={c.color} size="sm" />
              <span className="min-w-0 flex-1 truncate">{c.name}</span>
              <span className="shrink-0 text-ink-muted tabular-nums">{`${pct.toLocaleString('es-AR')} %`}</span>
              <span
                title={formatMoney(c.total, currency)}
                className="max-w-[55%] min-w-24 sm:min-w-28 text-right font-semibold tabular-nums wrap-anywhere"
              >
                {formatMoney(c.total, currency)}
              </span>
            </div>
            <div
              role="meter"
              aria-label={c.name}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="h-2.5 overflow-hidden rounded-full bg-sunken"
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

function OtherCurrencies({ items }: { items: OtherCurrencyTotal[] }) {
  return (
    <ul aria-label="Otras monedas base" className="flex flex-col gap-2">
      {items.map((o) => (
        <li
          key={o.currency}
          className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm tabular-nums"
        >
          <span className="font-semibold">{o.currency}</span>
          <span className="text-positive">{`Ingresos ${formatMoney(o.income, o.currency)}`}</span>
          <span>{`Gastos ${formatMoney(o.expense, o.currency)}`}</span>
          <span className={o.balance.startsWith('-') ? 'text-danger' : undefined}>
            {`Balance ${signed(o.balance, o.currency)}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Summary({ report }: { report: MonthlyReport }) {
  const expenses = report.byCategory.filter((c) => c.type === 'expense');
  const negative = report.balance.startsWith('-');
  return (
    <div className="card flex flex-col gap-6 p-6 sm:p-7">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] sm:items-end">
        <div className="col-span-2 sm:col-span-1">
          <Figure
            label="Balance"
            size="lg"
            value={signed(report.balance, report.currency)}
            tone={negative ? 'danger' : undefined}
          />
        </div>
        <Figure
          label="Ingresos"
          value={formatMoney(report.income, report.currency)}
          tone="accent"
        />
        <Figure label="Gastos" value={formatMoney(report.expense, report.currency)} />
      </dl>
      {expenses.length > 0 && (
        <div className="flex flex-col gap-4 border-t border-dashed border-line pt-5">
          <h2 className="text-base">Gastos por categoría</h2>
          <CategoryBars items={expenses} currency={report.currency} />
        </div>
      )}
      {report.excludedCount > 0 && (
        <p className="text-sm text-ink-muted">
          {`${report.excludedCount} ${report.excludedCount === 1 ? 'movimiento de este mes se cargó' : 'movimientos de este mes se cargaron'} con otra moneda base y no se ${report.excludedCount === 1 ? 'suma' : 'suman'} acá.`}
        </p>
      )}
      {report.otherCurrencies.length > 0 && <OtherCurrencies items={report.otherCurrencies} />}
    </div>
  );
}

export function MonthSummary({ month }: { month: string }) {
  const { data, isError, refetch } = useMonthlyReport(month);
  return (
    <section aria-label="Resumen del mes" className="flex flex-col gap-3">
      {data ? (
        <Summary report={data} />
      ) : isError ? (
        <QueryError message="No se pudo cargar el resumen." onRetry={() => void refetch()} />
      ) : (
        <LoadingRegion label="Cargando resumen…" className="card flex flex-col gap-4 p-6 sm:p-7">
          <Skeleton className="h-10 w-1/2" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        </LoadingRegion>
      )}
    </section>
  );
}
