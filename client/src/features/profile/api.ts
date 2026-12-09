import { meResponseSchema, type Me, type ModuleKey, type UpdateMeInput } from '@hub/shared';
import { apiRequest } from '../../shared/api/http';

export async function fetchMe(): Promise<Me> {
  return (await apiRequest('/api/v1/users/me', { schema: meResponseSchema })).data;
}

export async function updateMe(input: UpdateMeInput): Promise<Me> {
  return (
    await apiRequest('/api/v1/users/me', { method: 'PATCH', body: input, schema: meResponseSchema })
  ).data;
}

export async function setModuleEnabled(key: ModuleKey, enabled: boolean): Promise<Me> {
  return (
    await apiRequest(`/api/v1/users/me/modules/${key}`, {
      method: 'PATCH',
      body: { enabled },
      schema: meResponseSchema,
    })
  ).data;
}

export async function uploadAvatar(file: File): Promise<Me> {
  const form = new FormData();
  form.append('avatar', file);
  return (
    await apiRequest('/api/v1/users/me/avatar', {
      method: 'POST',
      body: form,
      schema: meResponseSchema,
    })
  ).data;
}
