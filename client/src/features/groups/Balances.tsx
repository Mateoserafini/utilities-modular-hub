import { useId } from 'react';
import {
  GROUP_CURRENCIES,
  type GroupCurrency,
  type GroupDetail,
  type GroupEntry,
  type GroupTransfer,
} from '@hub/shared';
import { Button } from '../../core/components/Button';
import { formatMoney } from '../../core/utils/money';
import { CURRENCY_NAMES, absoluteAmount, memberNames, signOf } from './labels';

interface Props {
  group: GroupDetail;
  /** Movimientos ya cargados; `undefined` mientras no llegan. */
  entries: GroupEntry[] | undefined;
  onSettle: (transfer: GroupTransfer, currency: GroupCurrency) => void;
}

/** Saldos por moneda: quién le paga a quién y el neto de cada uno. */
export function Balances({ group, entries, onSettle }: Props) {
  const headingId = useId();
  const names = memberNames(group);
  // Una moneda sin movimientos no se muestra; una saldada, sí. Sin `currenciesWithEntries` (server
  // anterior) quedan los saldos y los movimientos a la vista.
  const currencies = GROUP_CURRENCIES.filter(
    (c) =>
      group.currenciesWithEntries?.includes(c) ||
      group.balances[c].some((b) => signOf(b.net) !== 0) ||
      entries?.some((e) => e.currency === c),
  );
  const canSettle = (t: GroupTransfer) =>
    group.isAdmin || names.isMe(t.fromMemberId) || names.isMe(t.toMemberId);

  function transferText(t: GroupTransfer, amount: string): string {
    if (names.isMe(t.fromMemberId)) return `Le pagás ${amount} a ${names.name(t.toMemberId)}`;
    if (names.isMe(t.toMemberId)) return `${names.name(t.fromMemberId)} te paga ${amount}`;
    return `${names.name(t.fromMemberId)} le paga ${amount} a ${names.name(t.toMemberId)}`;
  }

  function netText(memberId: string, net: string, currency: GroupCurrency): string {
    const sign = signOf(net);
    if (sign === 0) return 'Al día';
    const me = names.isMe(memberId);
    const verb = sign > 0 ? (me ? 'Te deben' : 'Le deben') : me ? 'Debés' : 'Debe';
    return `${verb} ${formatMoney(absoluteAmount(net), currency)}`;
  }

  return (
    <section aria-labelledby={headingId} className="card flex flex-col gap-5 p-5">
      <h2 id={headingId} className="text-lg">
        Saldos
      </h2>
      {currencies.length === 0 && entries?.length === 0 && (
        <p className="text-base text-ink-muted">
          Todavía no hay movimientos. Anotá el primer gasto y acá vas a ver quién le debe a quién.
        </p>
      )}
      {currencies.map((currency) => {
        const transfers = group.transfers[currency];
        const nets = new Map(group.balances[currency].map((b) => [b.memberId, b.net]));
        const members = group.members.filter(
          (m) => m.active || signOf(nets.get(m.id) ?? '0') !== 0,
        );
        const name = CURRENCY_NAMES[currency];
        return (
          <div
            key={currency}
            role="group"
            aria-label={name}
            className="flex flex-col gap-2 border-t border-dashed border-line pt-4 first-of-type:border-t-0 first-of-type:pt-0"
          >
            <h3 className="text-sm text-ink-muted">{name}</h3>
            {transfers.length === 0 ? (
              <p className="text-base">Están al día.</p>
            ) : (
              <ul aria-label={`Quién le paga a quién en ${name.toLowerCase()}`}>
                {transfers.map((t) => {
                  const amount = formatMoney(t.amount, currency);
                  return (
                    <li
                      key={`${t.fromMemberId}-${t.toMemberId}`}
                      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2"
                    >
                      <p className="min-w-0 text-base font-semibold tabular-nums wrap-anywhere">
                        {transferText(t, amount)}
                      </p>
                      {canSettle(t) && (
                        <Button
                          type="button"
                          variant="secondary"
                          className="px-3"
                          aria-label={`Registrar pago: ${names.full(t.fromMemberId)} a ${names.full(t.toMemberId)}, ${amount}`}
                          onClick={() => onSettle(t, currency)}
                        >
                          Registrar pago
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <ul
              aria-label={`Saldo de cada uno en ${name.toLowerCase()}`}
              className="flex flex-col gap-1 rounded-stock bg-sunken px-3 py-2"
            >
              {members.map((m) => {
                const net = nets.get(m.id) ?? '0';
                const sign = signOf(net);
                return (
                  <li key={m.id} className="flex flex-wrap justify-between gap-x-3 text-sm">
                    <span className="min-w-0 wrap-anywhere">{names.title(m.id)}</span>
                    <span
                      className={`ml-auto font-semibold tabular-nums ${
                        sign > 0 ? 'text-positive' : sign < 0 ? 'text-danger' : 'text-ink-muted'
                      }`}
                    >
                      {netText(m.id, net, currency)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
