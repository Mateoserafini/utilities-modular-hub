import { useState } from 'react';
import {
  GROUP_DESCRIPTION_MAX,
  groupExpenseInputSchema,
  normalizeAmount,
  splitGroupExpense,
  type GroupCurrency,
  type GroupDetail,
  type GroupExpenseEntry,
  type GroupExpenseInput,
} from '@hub/shared';
import { useToday } from '../../app/useToday';
import { TextField } from '../../core/components/TextField';
import { formatMoney, toInputAmount } from '../../core/utils/money';
import { EntryFormShell, MemberSelect, MoneyFields } from './EntryFormShell';
import { memberNames, selectableIds } from './labels';

export function ExpenseForm({
  title,
  group,
  initial,
  pending,
  error,
  onSubmit,
  onCancel,
}: {
  title: string;
  group: GroupDetail;
  initial?: GroupExpenseEntry;
  pending: boolean;
  error: string | null;
  onSubmit: (input: GroupExpenseInput) => void;
  onCancel: () => void;
}) {
  const today = useToday();
  const names = memberNames(group);
  const initialShares = initial?.shares.map((s) => s.memberId);
  const ids = selectableIds(
    group,
    initial ? [initial.paidByMemberId, ...(initialShares ?? [])] : [],
  );
  const [description, setDescription] = useState(initial?.description ?? '');
  const [currency, setCurrency] = useState<GroupCurrency>(initial?.currency ?? 'ARS');
  const [amount, setAmount] = useState(initial ? toInputAmount(initial.amount) : '');
  // Sin elegir fecha, el alta sigue a "hoy" aunque cambie el día.
  const [pickedDate, setPickedDate] = useState(initial?.date ?? null);
  const date = pickedDate ?? today;
  const [pickedPayer, setPaidBy] = useState(initial?.paidByMemberId ?? group.myMemberId);
  // Si la persona elegida sale con el formulario abierto, el campo y lo enviado vuelven a mí.
  const paidBy = ids.includes(pickedPayer) ? pickedPayer : group.myMemberId;
  // null: nadie tocó la lista, se divide entre todos los activos.
  const [picked, setPicked] = useState<string[] | null>(initialShares ?? null);
  const participants = ids.filter((id) => picked?.includes(id) ?? true);
  const [localError, setLocalError] = useState<string | null>(null);

  const total = normalizeAmount(amount);
  const shares = new Map(
    total && participants.length > 0
      ? splitGroupExpense(total, participants).map((s) => [s.memberId, s.amount])
      : [],
  );

  const toggle = (id: string) =>
    setPicked(
      participants.includes(id) ? participants.filter((p) => p !== id) : [...participants, id],
    );

  function submit() {
    const input = {
      description,
      amount,
      currency,
      date,
      paidByMemberId: paidBy,
      participantIds: participants,
    };
    const parsed = groupExpenseInputSchema.safeParse(input);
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
      <TextField
        label="Descripción"
        placeholder="¿En qué se gastó?"
        maxLength={GROUP_DESCRIPTION_MAX}
        autoComplete="off"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <MoneyFields
        currency={currency}
        amount={amount}
        date={date}
        onCurrency={setCurrency}
        onAmount={setAmount}
        onDate={setPickedDate}
      />
      <MemberSelect
        label="Pagó"
        value={paidBy}
        ids={ids}
        optionLabel={names.option}
        onChange={setPaidBy}
      />
      <fieldset className="flex flex-col">
        <legend className="mb-1 text-sm font-medium">Se divide entre</legend>
        {ids.map((id) => {
          const share = shares.get(id);
          return (
            <label key={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
              <input
                type="checkbox"
                checked={participants.includes(id)}
                onChange={() => toggle(id)}
                className="size-5 shrink-0 accent-[var(--color-ink)]"
              />
              <span className="min-w-0 flex-1 wrap-anywhere">{names.option(id)}</span>
              {share && (
                <>
                  {' '}
                  <span className="text-sm font-semibold tabular-nums">
                    {formatMoney(share, currency)}
                  </span>
                </>
              )}
            </label>
          );
        })}
      </fieldset>
    </EntryFormShell>
  );
}
