import { useState } from 'react';
import {
  groupPaymentInputSchema,
  type GroupCurrency,
  type GroupDetail,
  type GroupPaymentInput,
  type GroupPaymentEntry,
} from '@hub/shared';
import { useToday } from '../../app/useToday';
import { toInputAmount } from '../../core/utils/money';
import { EntryFormShell, MemberSelect, MoneyFields } from './EntryFormShell';
import { memberNames, selectableIds } from './labels';

export type PaymentPrefill = Pick<
  GroupPaymentEntry,
  'fromMemberId' | 'toMemberId' | 'amount' | 'currency'
>;

export function PaymentForm({
  title,
  group,
  initial,
  prefill,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  title: string;
  group: GroupDetail;
  initial?: GroupPaymentEntry;
  prefill?: PaymentPrefill;
  pending: boolean;
  error: string | null;
  onSubmit: (input: GroupPaymentInput) => void;
  onCancel: () => void;
}) {
  const today = useToday();
  const names = memberNames(group);
  const me = group.myMemberId;
  const start = initial ?? prefill;
  const ids = selectableIds(group, initial ? [initial.fromMemberId, initial.toMemberId] : []);
  const [currency, setCurrency] = useState<GroupCurrency>(start?.currency ?? 'ARS');
  const [amount, setAmount] = useState(start ? toInputAmount(start.amount) : '');
  const [pickedDate, setPickedDate] = useState(initial?.date ?? null);
  const date = pickedDate ?? today;
  const [pickedFrom, setFrom] = useState(start?.fromMemberId ?? me);
  const from = ids.includes(pickedFrom) ? pickedFrom : me;
  const [to, setTo] = useState(start?.toMemberId ?? '');
  const [localError, setLocalError] = useState<string | null>(null);

  // Quien no administra solo anota pagos en los que participa (o deja el par que ya tenía).
  const mustBeMine = !group.isAdmin && from !== me;
  const toIds = ids.filter(
    (id) =>
      id !== from &&
      (!mustBeMine || id === me || (from === initial?.fromMemberId && id === initial.toMemberId)),
  );
  const toValue = toIds.includes(to) ? to : (toIds[0] ?? '');

  function submit() {
    const parsed = groupPaymentInputSchema.safeParse({
      amount,
      currency,
      date,
      fromMemberId: from,
      toMemberId: toValue,
    });
    if (!parsed.success) return setLocalError(parsed.error.issues[0]!.message);
    setLocalError(null);
    onSubmit(parsed.data);
  }

  return (
    <EntryFormShell
      title={title}
      pending={pending}
      error={localError ?? error}
      onSubmit={submit}
      onCancel={onCancel}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <MemberSelect
          label="Quién pagó"
          value={from}
          ids={ids}
          optionLabel={names.option}
          onChange={setFrom}
        />
        <MemberSelect
          label="Quién recibió"
          value={toValue}
          ids={toIds}
          optionLabel={names.option}
          onChange={setTo}
        />
      </div>
      <MoneyFields
        currency={currency}
        amount={amount}
        date={date}
        onCurrency={setCurrency}
        onAmount={setAmount}
        onDate={setPickedDate}
      />
    </EntryFormShell>
  );
}
