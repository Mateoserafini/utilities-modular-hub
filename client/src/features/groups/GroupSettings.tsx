import { LogOut, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { GROUP_CURRENCIES, type GroupDetail } from '@hub/shared';
import { Button } from '../../core/components/Button';
import { FormError } from '../auth/FormError';
import { GroupNameForm } from './GroupNameForm';
import { errorMessage, signOf } from './labels';
import { useDeleteGroup, useLeaveGroup, useRenameGroup } from './useGroups';

/** El admin renombra o elimina el grupo; los demás pueden salir. */
export function GroupSettings({ group }: { group: GroupDetail }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'idle' | 'rename' | 'confirm'>('idle');
  const rename = useRenameGroup(group.id);
  const remove = useDeleteGroup(group.id);
  const leave = useLeaveGroup(group.id);
  const exit = group.isAdmin ? remove : leave;
  const unsettled = GROUP_CURRENCIES.some((c) =>
    group.balances[c].some((b) => signOf(b.net) !== 0),
  );

  const open = (next: typeof mode) => {
    rename.reset();
    remove.reset();
    leave.reset();
    setMode(next);
  };

  if (mode === 'rename') {
    return (
      <GroupNameForm
        title="Cambiar nombre"
        initial={group.name}
        submitLabel="Guardar"
        pending={rename.isPending}
        error={errorMessage(rename.error)}
        onCancel={() => open('idle')}
        onSubmit={(name) => rename.mutate(name, { onSuccess: () => open('idle') })}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {mode === 'confirm' ? (
        <div className="flex flex-col gap-3 card p-4">
          <p className="text-base font-semibold">
            {group.isAdmin ? `¿Eliminar ${group.name}?` : `¿Salir de ${group.name}?`}
          </p>
          {group.isAdmin && unsettled && (
            <p className="rounded-stock bg-danger-soft px-3 py-2 text-sm text-danger">
              Atención: todavía hay saldos sin saldar.
            </p>
          )}
          <p className="text-sm text-ink-muted">
            {group.isAdmin
              ? 'Se borra para todos, con sus gastos y pagos. No se puede deshacer.'
              : 'Solo se puede salir con tu saldo en cero.'}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={() => open('idle')}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={exit.isPending}
              onClick={() =>
                exit.mutate(undefined, {
                  onSuccess: () => navigate('/groups', { replace: true }),
                })
              }
            >
              Confirmar
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {group.isAdmin ? (
            <>
              <Button variant="secondary" onClick={() => open('rename')}>
                <Pencil aria-hidden size={18} />
                Cambiar nombre
              </Button>
              <Button variant="ghost" onClick={() => open('confirm')}>
                <Trash2 aria-hidden size={18} />
                Eliminar grupo
              </Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => open('confirm')}>
              <LogOut aria-hidden size={18} />
              Salir del grupo
            </Button>
          )}
        </div>
      )}
      <FormError message={errorMessage(exit.error)} />
    </div>
  );
}
