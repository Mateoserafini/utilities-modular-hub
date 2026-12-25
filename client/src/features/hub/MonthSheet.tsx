import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { LoadingRegion } from '../../core/components/Skeleton';
import { formatMoney, formatMonth } from '../../core/utils/money';
import { useMonthlyReport } from '../expenses/report/useMonthlyReport';
import { hasMovement } from './hasMovement';
import { quietLink } from './quietLink';
import { RetryAlert } from './RetryAlert';

/** La firma del Hub: el mes en una hoja pera rasgada, con el balance a tamaño display. */
export function MonthSheet({ month }: { month: string }) {
  const { data, isError, refetch } = useMonthlyReport(month);
  const negative = data?.balance.startsWith('-');
  const balanceText = data
    ? negative
      ? `−${formatMoney(data.balance.slice(1), data.currency)}`
      : formatMoney(data.balance, data.currency)
    : '';
  return (
    <section aria-label="Gastos del mes" className="flex min-w-0 flex-col gap-5">
      <div className="@container pear-sheet px-6 pt-6 sm:px-8 sm:pt-7">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg">Gastos</h2>
          <p className="text-sm">{formatMonth(month)}</p>
        </div>
        {data ? (
          <>
            <p className="mt-5 text-sm">Balance</p>
            <p
              title={balanceText}
              className="text-[clamp(1.75rem,7vw,3.6rem)] leading-none font-semibold tracking-[-0.035em] tabular-nums wrap-anywhere lg:text-[clamp(1.75rem,13cqi,3.6rem)]"
            >
              {balanceText}
            </p>
            {!hasMovement(data) && (
              <p className="mt-2 text-sm">Todavía no anotaste movimientos este mes.</p>
            )}
            <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-dashed border-[color:var(--color-accent-strong)] pt-3">
              <div className="min-w-0">
                <dt className="text-sm">Ingresos</dt>
                <dd
                  title={formatMoney(data.income, data.currency)}
                  className="text-base font-semibold tabular-nums wrap-anywhere @min-[18rem]:text-lg"
                >
                  {formatMoney(data.income, data.currency)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-sm">Gastos</dt>
                <dd
                  title={formatMoney(data.expense, data.currency)}
                  className="text-base font-semibold tabular-nums wrap-anywhere @min-[18rem]:text-lg"
                >
                  {formatMoney(data.expense, data.currency)}
                </dd>
              </div>
            </dl>
          </>
        ) : isError ? (
          <RetryAlert
            className="mt-5 mb-1"
            message="No se pudo cargar el resumen."
            onRetry={() => void refetch()}
          />
        ) : (
          <LoadingRegion className="mt-5 flex flex-col gap-4">
            <div aria-hidden className="h-13 w-3/4 animate-pulse rounded-stock bg-on-accent/15" />
            <div aria-hidden className="h-10 animate-pulse rounded-stock bg-on-accent/15" />
          </LoadingRegion>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to="/expenses?nuevo=1"
          className="stock-primary inline-flex min-h-12 items-center gap-2 px-5 text-sm font-semibold"
        >
          <Plus aria-hidden size={18} strokeWidth={2.5} />
          Nuevo movimiento
        </Link>
        <Link to="/expenses" className={quietLink}>
          Ver gastos
        </Link>
      </div>
    </section>
  );
}
