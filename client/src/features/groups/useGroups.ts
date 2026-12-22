import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateGroupInput, GroupExpenseInput, GroupPaymentInput } from '@hub/shared';
import * as api from './api';

/** Lista, detalle y movimientos cuelgan de la misma clave: cualquier cambio los invalida juntos. */
export const GROUPS_KEY = ['groups'] as const;

export function useGroups() {
  return useQuery({ queryKey: [...GROUPS_KEY, 'list'], queryFn: api.fetchGroups });
}

export function useGroup(id: string) {
  return useQuery({ queryKey: [...GROUPS_KEY, id, 'detail'], queryFn: () => api.fetchGroup(id) });
}

export function useGroupEntries(id: string) {
  return useInfiniteQuery({
    queryKey: [...GROUPS_KEY, id, 'entries'],
    queryFn: ({ pageParam }) => api.fetchEntries(id, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.meta.nextCursor,
  });
}

/**
 * La invitación no se vuelve a pedir sola (el server limita los intentos) ni queda en caché.
 */
export function useInvitationPreview(token: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['group-invitation', token],
    queryFn: () => api.previewInvitation(token!),
    enabled: enabled && token !== null,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/**
 * También tras un error: un 403, 404 o 409 dice que lo que se ve quedó viejo. Con `leaves` (salir o
 * eliminar) no se vuelve a pedir en el acto el grupo que ya no existe para mí.
 */
function useGroupMutation<V, R>(mutationFn: (variables: V) => Promise<R>, leaves = false) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: (_data, error) =>
      client.invalidateQueries({
        queryKey: GROUPS_KEY,
        refetchType: leaves && !error ? 'none' : 'active',
      }),
  });
}

export const useCreateGroup = () =>
  useGroupMutation((input: CreateGroupInput) => api.createGroup(input));

export const useAcceptInvitation = () =>
  useGroupMutation((token: string) => api.acceptInvitation(token));

export const useRenameGroup = (id: string) =>
  useGroupMutation((name: string) => api.renameGroup(id, { name }));

export const useDeleteGroup = (id: string) => useGroupMutation(() => api.deleteGroup(id), true);

export const useLeaveGroup = (id: string) => useGroupMutation(() => api.leaveGroup(id), true);

export const useRemoveMember = (id: string) =>
  useGroupMutation((memberId: string) => api.removeMember(id, memberId));

export const useCreateInvitation = (id: string) =>
  useGroupMutation(() => api.createInvitation(id));

export const useCancelInvitation = (id: string) =>
  useGroupMutation(() => api.cancelInvitation(id));

export const useSaveExpense = (id: string) =>
  useGroupMutation(({ entryId, input }: { entryId: string | null; input: GroupExpenseInput }) =>
    api.saveExpense(id, entryId, input),
  );

export const useSavePayment = (id: string) =>
  useGroupMutation(({ entryId, input }: { entryId: string | null; input: GroupPaymentInput }) =>
    api.savePayment(id, entryId, input),
  );

export const useDeleteEntry = (id: string) =>
  useGroupMutation(({ kind, entryId }: { kind: 'expense' | 'payment'; entryId: string }) =>
    api.deleteEntry(id, kind, entryId),
  );
