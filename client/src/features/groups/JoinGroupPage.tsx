import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ApiRequestError } from '../../core/api/http';
import { Button } from '../../core/components/Button';
import { PageHeader } from '../../core/components/PageHeader';
import { LoadingRegion, Skeleton } from '../../core/components/Skeleton';
import { FormError } from '../auth/FormError';
import { useMe, useModuleEnabled } from '../profile/useMe';
import { DemoGate } from './DemoGate';
import { errorMessage, peopleCount } from './labels';
import { clearPendingInvite, markPendingInviteShown, readPendingInvite } from './pendingInvite';
import { useAcceptInvitation, useInvitationPreview } from './useGroups';

function Notice({ children }: { children: ReactNode }) {
  return <div className="card flex max-w-xl flex-col items-start gap-3 p-6">{children}</div>;
}

const linkClass =
  'inline-flex min-h-11 items-center text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';

function Loading() {
  return (
    <LoadingRegion className="card flex max-w-xl flex-col gap-3 p-6">
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
    </LoadingRegion>
  );
}

function Invitation({ hashToken }: { hashToken: string }) {
  const navigate = useNavigate();
  // Se lee una vez: borrar lo guardado al aceptar no cambia lo que se está viendo.
  const [token] = useState(() => hashToken || (readPendingInvite()?.token ?? null));
  const { isFetched } = useMe();
  const enabled = useModuleEnabled('groups');
  const preview = useInvitationPreview(token, isFetched && enabled);
  const accept = useAcceptInvitation();
  // 400: el token es inválido, venció o se canceló. No tiene arreglo.
  const invalid = [preview.error, accept.error].find(
    (error) => error instanceof ApiRequestError && error.status === 400,
  );
  const settled = Boolean(invalid) || preview.data?.alreadyMember === true;

  useEffect(() => {
    if (token) markPendingInviteShown(token);
  }, [token]);
  useEffect(() => {
    if (token && settled) clearPendingInvite(token);
  }, [token, settled]);

  function dismiss() {
    clearPendingInvite(token!);
    navigate('/groups', { replace: true });
  }

  function join() {
    accept.mutate(token!, {
      onSuccess: (groupId) => {
        clearPendingInvite(token!);
        navigate(`/groups/${groupId}`, { replace: true });
      },
    });
  }

  const myGroups = (
    <Link to="/groups" className={linkClass}>
      Ir a mis grupos
    </Link>
  );

  if (isFetched && !enabled) {
    return (
      <Notice>
        <p className="text-base">
          Activá Grupos en Módulos y después volvé a abrir el link de la invitación.
        </p>
        <Link to="/modules" className={linkClass}>
          Ir a Módulos
        </Link>
      </Notice>
    );
  }
  if (!token) {
    return (
      <Notice>
        <p className="text-base">
          No hay ninguna invitación pendiente. Abrí el link que te pasaron.
        </p>
        {myGroups}
      </Notice>
    );
  }
  if (invalid) {
    return (
      <Notice>
        <FormError message={invalid.message} />
        {myGroups}
      </Notice>
    );
  }
  const group = preview.data;
  if (group?.alreadyMember) return <Navigate to={`/groups/${group.groupId}`} replace />;
  if (preview.isError) {
    return (
      <Notice>
        <FormError message={errorMessage(preview.error)} />
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void preview.refetch()}>
            Reintentar
          </Button>
          <Button type="button" variant="ghost" onClick={dismiss}>
            Ahora no
          </Button>
        </div>
      </Notice>
    );
  }
  if (!group) return <Loading />;
  return (
    <Notice>
      <h2 className="text-2xl break-words">{group.name}</h2>
      <p className="text-base">{`Te invita ${group.adminName} · ${peopleCount(group.memberCount)}`}</p>
      <FormError message={errorMessage(accept.error)} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={accept.isPending} aria-busy={accept.isPending} onClick={join}>
          {accept.isPending ? 'Sumándote…' : 'Unirme'}
        </Button>
        <Button type="button" variant="ghost" onClick={dismiss}>
          Ahora no
        </Button>
      </div>
    </Notice>
  );
}

/** Destino de `/groups/join#<token>`, ya con la sesión iniciada y el email verificado. */
export function JoinGroupPage() {
  const { hash } = useLocation();
  return (
    <DemoGate>
      <PageHeader title="Invitación" />
      {/* Otro link en la misma pestaña arranca de cero. */}
      <Invitation key={hash} hashToken={hash.slice(1)} />
    </DemoGate>
  );
}
