import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Me, ModuleKey, UpdateMeInput } from '@hub/shared';
import { useAuth } from '../../app/auth/useAuth';
import * as api from './api';

export const ME_KEY = ['me'] as const;

export function useMe() {
  const { state } = useAuth();
  return useQuery({
    queryKey: ME_KEY,
    queryFn: api.fetchMe,
    enabled: state.status === 'authenticated',
  });
}

function useApplyMe() {
  const client = useQueryClient();
  const { updateUser } = useAuth();
  return (me: Me) => {
    client.setQueryData(ME_KEY, me);
    updateUser(me.user);
  };
}

export function useUpdateMe() {
  const apply = useApplyMe();
  return useMutation({
    mutationFn: (input: UpdateMeInput) => api.updateMe(input),
    onSuccess: apply,
  });
}

export function useToggleModule() {
  const apply = useApplyMe();
  return useMutation({
    mutationFn: ({ key, enabled }: { key: ModuleKey; enabled: boolean }) =>
      api.setModuleEnabled(key, enabled),
    onSuccess: apply,
  });
}

export function useUploadAvatar() {
  const apply = useApplyMe();
  return useMutation({ mutationFn: (file: File) => api.uploadAvatar(file), onSuccess: apply });
}

/** Mientras no se conocen los módulos, se asumen activos (default del registro). */
export function useModuleEnabled(key: ModuleKey): boolean {
  const { data } = useMe();
  return data?.modules.find((m) => m.key === key)?.enabled ?? true;
}
