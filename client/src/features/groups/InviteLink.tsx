import { Copy, Link2, Share2 } from 'lucide-react';
import { useState } from 'react';
import { GROUP_INVITE_TTL_DAYS, todayInTimeZone, type GroupDetail } from '@hub/shared';
import { useAuth } from '../../app/auth/useAuth';
import { Button } from '../../core/components/Button';
import { StatusNotice } from '../../core/components/StatusNotice';
import { TextField } from '../../core/components/TextField';
import { formatDay } from '../../core/utils/money';
import { FormError } from '../auth/FormError';
import { useMe } from '../profile/useMe';
import { errorMessage } from './labels';
import { useCancelInvitation, useCreateInvitation } from './useGroups';

/** Link para sumar gente (solo admin). El link se ve una vez, al generarlo. */
export function InviteLink({ group }: { group: GroupDetail }) {
  const { state } = useAuth();
  const { data: me } = useMe();
  const timeZone = (me?.user ?? state.user!).timezone;
  const create = useCreateInvitation(group.id);
  const cancel = useCancelInvitation(group.id);
  const [copy, setCopy] = useState<'copied' | 'failed' | null>(null);
  const url = create.data ? `${window.location.origin}/groups/join#${create.data.token}` : null;
  const expiresAt = create.data?.expiresAt ?? group.inviteExpiresAt;
  const expiry = expiresAt ? formatDay(todayInTimeZone(timeZone, new Date(expiresAt))) : null;
  const canShare = typeof navigator.share === 'function';

  async function copyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  }

  return (
    <div className="flex flex-col gap-3 border-t border-dashed border-line pt-4">
      <h3 className="text-base">Invitar con un link</h3>
      {url ? (
        <>
          <TextField
            label="Link de invitación"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
          />
          <p className="text-sm text-ink-muted">{`Vence el ${expiry}.`}</p>
          <p className="text-sm text-ink-muted">
            Compartilo ahora: por seguridad no se vuelve a mostrar.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => void copyLink(url)}>
              <Copy aria-hidden size={18} />
              Copiar link
            </Button>
            {canShare && (
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  // Cerrar el menú de compartir rechaza la promesa: no es un error.
                  void navigator
                    .share({ title: 'Utilities Hub', text: `Sumate a "${group.name}"`, url })
                    .catch(() => {})
                }
              >
                <Share2 aria-hidden size={18} />
                Compartir
              </Button>
            )}
          </div>
          {copy === 'copied' && <StatusNotice variant="saved">Link copiado.</StatusNotice>}
          {copy === 'failed' && (
            <StatusNotice variant="hint">No se pudo copiar. Copialo a mano.</StatusNotice>
          )}
        </>
      ) : (
        <p className="text-sm text-ink-muted">
          {expiry
            ? `Hay un link vigente, vence el ${expiry}. Si generás otro, el anterior deja de funcionar.`
            : `Quien lo abra puede sumarse al grupo. Dura ${GROUP_INVITE_TTL_DAYS} días.`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={create.isPending}
          aria-busy={create.isPending}
          onClick={() => {
            setCopy(null);
            cancel.reset();
            create.mutate(undefined);
          }}
        >
          <Link2 aria-hidden size={18} />
          {expiresAt ? 'Generar un link nuevo' : 'Generar link'}
        </Button>
        {expiresAt && (
          <Button
            type="button"
            variant="ghost"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate(undefined, { onSuccess: () => create.reset() })}
          >
            Cancelar link
          </Button>
        )}
      </div>
      <FormError message={errorMessage(create.error ?? cancel.error)} />
    </div>
  );
}
