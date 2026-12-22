import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  todayInTimeZone,
  type GroupDetail,
  type GroupEntry,
  type GroupExpenseEntry,
  type GroupMember,
  type GroupPaymentEntry,
  type GroupSummary,
} from '@hub/shared';
import { App } from '../../../app/App';
import { authOk, emptyReport, meOk, mockApi } from '../../../test/api-mock';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const G = uuid(100);
export const ANA = uuid(1);
export const BETO = uuid(2);
export const CARO = uuid(3);
export const DANI = uuid(4);
export const E1 = uuid(201);
export const E2 = uuid(202);
export const P1 = uuid(301);

export const TOKEN = 'tok_abc-123';
export const today = todayInTimeZone('America/Argentina/Buenos_Aires');
const month = today.slice(0, 7);

export type Route = (body: unknown, method: string, url: URL) => [number, unknown?];

export const apiError = (code: string, message: string) => ({
  error: { code, message, details: [] },
});

export const member = (
  id: string,
  name: string,
  extra: Partial<GroupMember> = {},
): GroupMember => ({ id, name, avatarUrl: null, role: 'member', active: true, ...extra });

const zero = (ids: string[]) => ids.map((memberId) => ({ memberId, net: '0.00' }));

/** Ana (admin, soy yo), Beto, Dani y Caro (salió). ARS: Beto y Dani le deben 500 a Ana. */
export function detail(extra: Partial<GroupDetail> = {}): GroupDetail {
  return {
    id: G,
    name: 'Viaje a la costa',
    isAdmin: true,
    myMemberId: ANA,
    inviteExpiresAt: null,
    members: [
      member(ANA, 'Ana', { role: 'admin' }),
      member(BETO, 'Beto'),
      member(DANI, 'Dani'),
      member(CARO, 'Caro', { active: false }),
    ],
    balances: {
      ARS: [
        { memberId: ANA, net: '1000.00' },
        { memberId: BETO, net: '-500.00' },
        { memberId: DANI, net: '-500.00' },
        { memberId: CARO, net: '0.00' },
      ],
      USD: zero([ANA, BETO, DANI, CARO]),
    },
    transfers: {
      ARS: [
        { fromMemberId: BETO, toMemberId: ANA, amount: '500.00' },
        { fromMemberId: DANI, toMemberId: ANA, amount: '500.00' },
      ],
      USD: [],
    },
    ...extra,
  };
}

export const expense = (extra: Partial<GroupExpenseEntry> = {}): GroupExpenseEntry => ({
  kind: 'expense',
  id: E1,
  description: 'Cena',
  amount: '1500.00',
  currency: 'ARS',
  date: '2026-03-07',
  paidByMemberId: ANA,
  createdByMemberId: ANA,
  canEdit: true,
  canDelete: true,
  shares: [
    { memberId: ANA, amount: '500.00' },
    { memberId: BETO, amount: '500.00' },
    { memberId: DANI, amount: '500.00' },
  ],
  ...extra,
});

export const payment = (extra: Partial<GroupPaymentEntry> = {}): GroupPaymentEntry => ({
  kind: 'payment',
  id: P1,
  amount: '200.00',
  currency: 'ARS',
  date: '2026-03-08',
  fromMemberId: BETO,
  toMemberId: ANA,
  createdByMemberId: BETO,
  canEdit: true,
  canDelete: true,
  ...extra,
});

export const summary = (extra: Partial<GroupSummary> = {}): GroupSummary => ({
  id: G,
  name: 'Viaje a la costa',
  isAdmin: true,
  memberCount: 3,
  net: { ARS: '1000.00', USD: '0.00' },
  ...extra,
});

export interface GroupStore {
  detail: GroupDetail;
  entries: GroupEntry[];
}

export const session: Record<string, Route> = {
  '/auth/refresh': () => [200, authOk],
  '/users/me': () => [200, meOk()],
};

export const hubData: Record<string, Route> = {
  '/expenses/reports/monthly': () => [200, emptyReport(month)],
  '/expenses/categories': () => [200, { data: [] }],
  '/expenses/transactions': () => [200, { data: [], meta: { month } }],
  '/habits': () => [200, { data: [], meta: { date: `${month}-01` } }],
  '/reminders': () => [200, { data: [], meta: { today: `${month}-01` } }],
};

/** API del detalle de un grupo: lee de `store` en cada pedido. */
export function groupApi(store: GroupStore, extra: Record<string, Route> = {}) {
  return mockApi({
    ...session,
    [`/groups/${G}`]: () => [200, { data: store.detail }],
    [`/groups/${G}/entries`]: () => [200, { data: store.entries, meta: { nextCursor: null } }],
    ...extra,
  });
}

export function renderAt(path: string) {
  window.history.pushState({}, '', path);
  const view = render(<App retry={false} />);
  return { ...view, u: userEvent.setup() };
}

export const region = (name: string) => screen.findByRole('region', { name });

export type Api = ReturnType<typeof mockApi>;

export const calls = (api: Api, method: string, path: string) =>
  api.mock.calls.filter(
    ([url, init]) =>
      (init?.method ?? 'GET') === method &&
      new URL(String(url), 'http://localhost').pathname.endsWith(path),
  );

export const bodyOf = (call: Api['mock']['calls'][number]) => JSON.parse(String(call[1]!.body));

export const groupCalls = (api: Api) =>
  api.mock.calls.filter(([url]) => String(url).includes('/api/v1/groups'));
