import { UserMinus } from 'lucide-react';
import { useId, useState } from 'react';
import type { GroupDetail } from '@hub/shared';
import { Avatar } from '../../core/components/Avatar';
import { Button } from '../../core/components/Button';
import { FormError } from '../auth/FormError';
import { InviteLink } from './InviteLink';
import { errorMessage } from './labels';
import { useRemoveMember } from './useGroups';

export function Members({ group }: { group: GroupDetail }) {
  const headingId = useId();
  const [confirming, setConfirming] = useState<string | null>(null);
  const remove = useRemoveMember(group.id);

  const open = (memberId: string | null) => {
    remove.reset();
    setConfirming(memberId);
  };

  return (
    <section aria-labelledby={headingId} className="card flex flex-col gap-3 p-5">
      <h2 id={headingId} className="text-lg">
        Miembros
      </h2>
      <ul className="flex flex-col divide-y divide-dashed divide-line">
        {group.members
          .filter((m) => m.active)
          .map((m) => (
            <li key={m.id} className="flex min-h-12 flex-wrap items-center gap-3 py-2">
              <Avatar name={m.name} url={m.avatarUrl} alt="" />
              <p className="min-w-0 flex-1 text-base wrap-anywhere">
                {m.name}
                {m.id === group.myMemberId ? ' (vos)' : ''}
                {m.role === 'admin' && (
                  <span className="ml-2 text-sm text-ink-muted">Administra</span>
                )}
              </p>
              {confirming === m.id ? (
                <div className="flex basis-full flex-wrap items-center justify-end gap-2">
                  <p className="mr-auto text-sm text-ink-muted">{`¿Sacar a ${m.name} del grupo?`}</p>
                  <Button variant="ghost" onClick={() => open(null)}>
                    Cancelar
                  </Button>
                  <Button
                    variant="danger"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(m.id, { onSuccess: () => open(null) })}
                  >
                    Confirmar
                  </Button>
                </div>
              ) : (
                group.isAdmin &&
                m.id !== group.myMemberId && (
                  <button
                    type="button"
                    aria-label={`Sacar a ${m.name}`}
                    onClick={() => open(m.id)}
                    className="-mr-2 grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-danger active:bg-paper-3"
                  >
                    <UserMinus aria-hidden size={18} />
                  </button>
                )
              )}
            </li>
          ))}
      </ul>
      <FormError message={errorMessage(remove.error)} />
      {group.isAdmin && <InviteLink group={group} />}
    </section>
  );
}
