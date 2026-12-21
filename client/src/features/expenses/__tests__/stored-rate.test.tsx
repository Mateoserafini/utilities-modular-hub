import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { todayInTimeZone, type Category, type Transaction } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { authOk, emptyReport, meOk, mockApi } from '../../../test/api-mock';

const today = todayInTimeZone('America/Argentina/Buenos_Aires');
const subs: Category = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Suscripciones',
  description: null,
  type: 'expense',
  icon: 'headphones',
  color: '#a855f7',
  isDefaultSeed: true,
};
const rate = {
  data: {
    from: 'USD',
    to: 'ARS',
    type: 'oficial',
    rate: '1656.7000',
    source: 'dolarapi',
    fetchedAt: '2026-12-09T14:00:00.000Z',
    stale: false,
  },
};
const officialTx: Transaction = {
  id: '00000000-0000-4000-8000-000000000077',
  type: 'expense',
  category: { id: subs.id, name: subs.name, icon: subs.icon, color: subs.color, archived: false },
  description: 'Hosting',
  amount: '10.00',
  currency: 'USD',
  baseCurrency: 'ARS',
  exchangeRate: '2037.7410',
  exchangeRateSource: 'dolarapi:oficial',
  exchangeRateDetails: {
    officialRate: '1656.7000',
    ivaPct: '21.00',
    iibbPct: '2.00',
    gananciasPct: '0.00',
    paymentMode: 'dollars',
  },
  baseAmount: '20377.41',
  isRecurring: false,
  occurredAt: today,
};

async function openEdit(tx: Transaction, user: object) {
  const fetchMock = mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk({ user: user as never })],
    '/expenses/categories': () => [200, { data: [subs] }],
    '/expenses/reports/monthly': () => [200, emptyReport(today.slice(0, 7))],
    '/exchange-rates': () => [200, rate],
    '/expenses/transactions': () => [200, { data: [tx], meta: { month: today.slice(0, 7) } }],
    [`/expenses/transactions/${tx.id}`]: (body) => [200, { data: { ...tx, ...(body as object) } }],
  });
  window.history.pushState({}, '', '/expenses');
  render(<App />);
  const u = userEvent.setup();
  await u.click(await screen.findByRole('button', { name: 'Editar Hosting' }));
  return { fetchMock, u, form: screen.getByRole('form', { name: 'Editar movimiento' }) };
}

beforeEach(() => setAccessToken(null));

describe('editar un USD con modo de pago guardado distinto del perfil', () => {
  it('guardar sin tocar el modo no envía paymentMode ni tasa', async () => {
    const { fetchMock, u, form } = await openEdit(officialTx, { cardPaymentMode: 'pesos' });
    expect(within(form).getByRole('radio', { name: 'Con dólares' })).toBeChecked();
    const amount = within(form).getByLabelText('Monto');
    await u.clear(amount);
    await u.type(amount, '20');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true),
    );
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    const sent = JSON.parse(String(call[1]!.body)) as Record<string, unknown>;
    expect(sent).toMatchObject({ amount: '20.00' });
    expect(sent).not.toHaveProperty('paymentMode');
    expect(sent).not.toHaveProperty('exchangeRate');
    expect(sent).not.toHaveProperty('currency');
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes('/exchange-rates')),
    ).toBe(false);
  });
});

describe('etiqueta de la tasa guardada', () => {
  it('con fuente dolarapi:oficial:stale muestra "oficial + impuestos, desactualizada"', async () => {
    const { form } = await openEdit(
      { ...officialTx, exchangeRateSource: 'dolarapi:oficial:stale' },
      { cardPaymentMode: 'dollars' },
    );
    expect(
      within(form).getByText('Tasa guardada (oficial + impuestos, desactualizada)'),
    ).toBeInTheDocument();
  });
});
