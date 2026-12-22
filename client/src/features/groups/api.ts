import {
  groupDetailResponseSchema,
  groupEntriesResponseSchema,
  groupExpenseResponseSchema,
  groupInvitationAcceptResponseSchema,
  groupInvitationPreviewResponseSchema,
  groupInvitationResponseSchema,
  groupListResponseSchema,
  groupPaymentResponseSchema,
  type CreateGroupInput,
  type GroupDetail,
  type GroupEntriesResponse,
  type GroupExpenseInput,
  type GroupInvitation,
  type GroupInvitationPreview,
  type GroupPaymentInput,
  type GroupSummary,
  type UpdateGroupInput,
} from '@hub/shared';
import { apiRequest } from '../../core/api/http';

const BASE = '/api/v1/groups';

export async function fetchGroups(): Promise<GroupSummary[]> {
  return (await apiRequest(BASE, { schema: groupListResponseSchema })).data;
}

export async function fetchGroup(id: string): Promise<GroupDetail> {
  return (await apiRequest(`${BASE}/${id}`, { schema: groupDetailResponseSchema })).data;
}

export function fetchEntries(id: string, cursor: string | null): Promise<GroupEntriesResponse> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  return apiRequest(`${BASE}/${id}/entries${query}`, { schema: groupEntriesResponseSchema });
}

export async function createGroup(input: CreateGroupInput): Promise<GroupDetail> {
  return (
    await apiRequest(BASE, { method: 'POST', body: input, schema: groupDetailResponseSchema })
  ).data;
}

export async function renameGroup(id: string, input: UpdateGroupInput): Promise<void> {
  await apiRequest(`${BASE}/${id}`, {
    method: 'PATCH',
    body: input,
    schema: groupDetailResponseSchema,
  });
}

export async function deleteGroup(id: string): Promise<void> {
  await apiRequest(`${BASE}/${id}`, { method: 'DELETE' });
}

export async function leaveGroup(id: string): Promise<void> {
  await apiRequest(`${BASE}/${id}/leave`, { method: 'POST' });
}

export async function removeMember(id: string, memberId: string): Promise<void> {
  await apiRequest(`${BASE}/${id}/members/${memberId}`, { method: 'DELETE' });
}

export async function createInvitation(id: string): Promise<GroupInvitation> {
  return (
    await apiRequest(`${BASE}/${id}/invitation`, {
      method: 'POST',
      schema: groupInvitationResponseSchema,
    })
  ).data;
}

export async function cancelInvitation(id: string): Promise<void> {
  await apiRequest(`${BASE}/${id}/invitation`, { method: 'DELETE' });
}

/** El token viaja en el body, nunca en la URL. */
export async function previewInvitation(token: string): Promise<GroupInvitationPreview> {
  return (
    await apiRequest(`${BASE}/invitations/preview`, {
      method: 'POST',
      body: { token },
      schema: groupInvitationPreviewResponseSchema,
    })
  ).data;
}

export async function acceptInvitation(token: string): Promise<string> {
  return (
    await apiRequest(`${BASE}/invitations/accept`, {
      method: 'POST',
      body: { token },
      schema: groupInvitationAcceptResponseSchema,
    })
  ).data.groupId;
}

export async function saveExpense(
  id: string,
  expenseId: string | null,
  input: GroupExpenseInput,
): Promise<void> {
  await apiRequest(`${BASE}/${id}/expenses${expenseId ? `/${expenseId}` : ''}`, {
    method: expenseId ? 'PATCH' : 'POST',
    body: input,
    schema: groupExpenseResponseSchema,
  });
}

export async function savePayment(
  id: string,
  paymentId: string | null,
  input: GroupPaymentInput,
): Promise<void> {
  await apiRequest(`${BASE}/${id}/payments${paymentId ? `/${paymentId}` : ''}`, {
    method: paymentId ? 'PATCH' : 'POST',
    body: input,
    schema: groupPaymentResponseSchema,
  });
}

export async function deleteEntry(
  id: string,
  kind: 'expense' | 'payment',
  entryId: string,
): Promise<void> {
  await apiRequest(`${BASE}/${id}/${kind}s/${entryId}`, { method: 'DELETE' });
}
