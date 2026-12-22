import request from 'supertest';
import { expect } from 'vitest';
import {
  apiErrorSchema,
  authResponseSchema,
  groupDetailResponseSchema,
  groupEntriesResponseSchema,
  groupInvitationResponseSchema,
  type GroupCurrency,
  type GroupDetail,
  type GroupEntry,
} from '@hub/shared';
import { createApp } from '../../../app';
import { register } from '../../../test/auth-helpers';

export const BASE = '/api/v1/groups';
export const MISSING = '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f';

/** Reloj del módulo: `null` = hora real. El JWT y el rate limit siempre usan la hora real. */
export const clock: { now: Date | null } = { now: null };
export const app = createApp({ now: () => clock.now ?? new Date() });

export interface TestUser {
  userId: string;
  name: string;
  auth: { Authorization: string };
}

let sequence = 0;

export async function signUp(name: string): Promise<TestUser> {
  sequence += 1;
  const res = await register(app, { name, email: `persona${sequence}@example.com` });
  const { data } = authResponseSchema.parse(res.body);
  return { userId: data.user.id, name, auth: { Authorization: `Bearer ${data.accessToken}` } };
}

export const as = (user: TestUser) => ({
  get: (path = '') => request(app).get(`${BASE}${path}`).set(user.auth),
  post: (path = '', body?: object) => request(app).post(`${BASE}${path}`).set(user.auth).send(body),
  patch: (path: string, body?: object) =>
    request(app).patch(`${BASE}${path}`).set(user.auth).send(body),
  delete: (path: string) => request(app).delete(`${BASE}${path}`).set(user.auth),
});

export function expectError(res: request.Response, status: number, code: string) {
  expect({ status: res.status, body: res.body }).toMatchObject({
    status,
    body: { error: { code } },
  });
  return apiErrorSchema.parse(res.body).error;
}

export async function detail(user: TestUser, groupId: string): Promise<GroupDetail> {
  const res = await as(user).get(`/${groupId}`);
  expect(res.status).toBe(200);
  return groupDetailResponseSchema.parse(res.body).data;
}

export async function entries(user: TestUser, groupId: string): Promise<GroupEntry[]> {
  const res = await as(user).get(`/${groupId}/entries?limit=100`);
  expect(res.status).toBe(200);
  return groupEntriesResponseSchema.parse(res.body).data;
}

/** Todo lo observable de un grupo: sirve para comprobar que un rechazo no cambia nada. */
export const stateOf = async (user: TestUser, groupId: string) => ({
  detail: await detail(user, groupId),
  entries: await entries(user, groupId),
});

export async function invite(admin: TestUser, groupId: string): Promise<string> {
  const res = await as(admin).post(`/${groupId}/invitation`);
  expect(res.status).toBe(201);
  return groupInvitationResponseSchema.parse(res.body).data.token;
}

export async function join(user: TestUser, token: string): Promise<void> {
  const res = await as(user).post('/invitations/accept', { token });
  expect(res.status).toBe(200);
}

export interface TestGroup<T extends string> {
  id: string;
  users: Record<T, TestUser>;
  /** memberId de cada uno. */
  ids: Record<T, string>;
}

/** Grupo con el primer nombre como administrador y el resto unidos por el link. */
export async function newGroup<T extends string>(...names: T[]): Promise<TestGroup<T>> {
  const users = {} as Record<T, TestUser>;
  for (const name of names) users[name] = await signUp(name);
  const admin = users[names[0]!];
  const created = await as(admin).post('', { name: 'Viaje' });
  expect(created.status).toBe(201);
  const id = groupDetailResponseSchema.parse(created.body).data.id;
  const token = await invite(admin, id);
  for (const name of names.slice(1)) await join(users[name], token);
  const ids = {} as Record<T, string>;
  for (const name of names) ids[name] = (await detail(users[name], id)).myMemberId;
  return { id, users, ids };
}

export const expense = (
  paidByMemberId: string,
  participantIds: string[],
  extra: { amount?: string; currency?: GroupCurrency; date?: string; description?: string } = {},
) => ({
  description: 'Cena',
  amount: '100.00',
  currency: 'ARS' as GroupCurrency,
  date: '2026-03-10',
  ...extra,
  paidByMemberId,
  participantIds,
});

export const payment = (
  fromMemberId: string,
  toMemberId: string,
  extra: { amount?: string; currency?: GroupCurrency; date?: string } = {},
) => ({
  amount: '10.00',
  currency: 'ARS' as GroupCurrency,
  date: '2026-03-10',
  ...extra,
  fromMemberId,
  toMemberId,
});

/** Saldos de una moneda como `{ memberId: net }`. */
export const nets = (data: GroupDetail, currency: GroupCurrency = 'ARS') =>
  Object.fromEntries(data.balances[currency].map((b) => [b.memberId, b.net]));
