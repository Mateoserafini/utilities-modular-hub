import { ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { GROUP_CURRENCIES, type GroupSummary } from '@hub/shared';
import { Button } from '../../core/components/Button';
import { PageHeader } from '../../core/components/PageHeader';
import { LoadingRegion, QueryError, Skeleton } from '../../core/components/Skeleton';
import { DemoGate } from './DemoGate';
import { GroupNameForm } from './GroupNameForm';
import { errorMessage, myNetText, peopleCount, signOf } from './labels';
import { useCreateGroup, useGroups } from './useGroups';

function GroupCard({ group }: { group: GroupSummary }) {
  const nets = GROUP_CURRENCIES.filter((c) => signOf(group.net[c]) !== 0);
  return (
    <li>
      <Link
        to={`/groups/${group.id}`}
        className="flex min-h-12 items-center gap-3 px-4 py-4 transition-colors hover:bg-sunken"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-lg leading-tight font-semibold break-words">{group.name}</span>
          <span className="text-sm text-ink-muted">
            {peopleCount(group.memberCount)}
            {group.isAdmin ? ' · Administrás' : ''}
          </span>
          <span className="flex flex-wrap gap-x-3 text-sm font-semibold tabular-nums">
            {nets.map((c) => (
              <span
                key={c}
                className={signOf(group.net[c]) > 0 ? 'text-positive' : 'text-danger'}
              >
                {myNetText(group.net[c], c)}
              </span>
            ))}
            {nets.length === 0 && <span className="text-ink-muted">Estás al día</span>}
          </span>
        </span>
        <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-muted" />
      </Link>
    </li>
  );
}

function MyGroups() {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const { data: groups, isPending, isError, refetch } = useGroups();
  const create = useCreateGroup();

  return (
    <>
      <PageHeader title="Grupos">
        Anotá quién pagó qué entre varios y mirá quién le debe a quién.
      </PageHeader>
      <div className="flex max-w-4xl flex-col gap-4">
        {creating ? (
          <GroupNameForm
            title="Nuevo grupo"
            submitLabel="Crear grupo"
            pending={create.isPending}
            error={errorMessage(create.error)}
            onCancel={() => {
              setCreating(false);
              create.reset();
            }}
            onSubmit={(name) =>
              create.mutate(
                { name },
                { onSuccess: (group) => navigate(`/groups/${group.id}`) },
              )
            }
          />
        ) : (
          <Button className="self-start" onClick={() => setCreating(true)}>
            <Plus aria-hidden size={18} />
            Nuevo grupo
          </Button>
        )}

        {isPending && (
          <LoadingRegion className="card flex flex-col gap-3 p-4">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </LoadingRegion>
        )}
        {isError && (
          <QueryError message="No se pudieron cargar tus grupos." onRetry={() => void refetch()} />
        )}
        {groups?.length === 0 && (
          <p className="text-base text-ink-muted">
            Todavía no tenés grupos. Creá uno para un viaje, la casa o de a dos, e invitá con un
            link.
          </p>
        )}
        {groups && groups.length > 0 && (
          <ul aria-label="Mis grupos" className="flex flex-col divide-y divide-line card">
            {groups.map((group) => (
              <GroupCard key={group.id} group={group} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

export function GroupsPage() {
  return (
    <DemoGate>
      <MyGroups />
    </DemoGate>
  );
}
