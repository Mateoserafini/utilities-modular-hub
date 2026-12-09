import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayInTimeZone, type Category, type Transaction } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../shared/api/http';
import { formatMoney } from '../../../shared/utils/money';
import { authOk, meOk, mockApi } from '../../../test/api-mock';

const today = todayInTimeZone('America/Argentina/Buenos_Aires');
const comida: Category = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Comida',
  description: null,
  type: 'expense',
  icon: 'utensils',
  color: '#ef4444',
  isDefaultSeed: true,
};
const text = (s: string) => s.replace(/\s/g, ' ');
const rateOk = {
  data: {
    from: 'USD',
    to: 'ARS',
    type: 'tarjeta',
    rate: '1500.5000',
    source: 'dolarapi',
    fetchedAt: '2026-12-09T14:00:00.000Z',
    stale: false,
  },
};

let store: Transaction[];

function api(rate: () => [number, unknown?] = () => [200, rateOk]) {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk()],
    '/expenses/categories': () => [200, { data: [comida] }],
    '/exchange-rates': rate,
    '/expenses/transactions': (body, method) => {
      if (method === 'POST') {
        const input = body as { amount: string; currency?: string };
        return [
          201,
          {
            data: {
              id: '00000000-0000-4000-8000-000000000050',
              type: 'expense',
              category: {
                id: comida.id,
                name: 'Comida',
                icon: 'utensils',
                color: '#ef4444',
                archived: false,
              },
              description: null,
              amount: input.amount,
              currency: input.currency ?? 'ARS',
              baseCurrency: 'ARS',
              exchangeRate: '1.0000',
              exchangeRateSource: 'manual',
              baseAmount: input.amount,
              isRecurring: false,
              occurredAt: today,
            },
          },
        ];
      }
      return [200, { data: store, meta: { month: today.slice(0, 7) } }];
    },
  });
}

async function openComposer() {
  window.history.pushState({}, '', '/expenses');
  render(<App />);
  const u = userEvent.setup();
  await u.click(await screen.findByRole('button', { name: 'Nuevo movimiento' }));
  return { u, form: screen.getByRole('form', { name: 'Nuevo movimiento' }) };
}

const postBody = (fetchMock: ReturnType<typeof api>) => {
  const call = fetchMock.mock.calls.find(
    ([url, init]) => init?.method === 'POST' && String(url).endsWith('/expenses/transactions'),
  );
  return call ? JSON.parse(String(call[1]!.body)) : undefined;
};

beforeEach(() => {
  setAccessToken(null);
  store = [];
});

describe('compositor multimoneda', () => {
  it('en USD muestra el dólar tarjeta y el equivalente aproximado en ARS', async () => {
    const fetchMock = api();
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    await u.type(within(form).getByLabelText('Monto'), '20');
    expect(
      await within(form).findByText(text(`≈ ${formatMoney('30010', 'ARS')}`)),
    ).toBeInTheDocument();
    expect(
      within(form).getByText(text(`Dólar tarjeta: ${formatMoney('1500.5', 'ARS')}`)),
    ).toBeInTheDocument();
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await screen.findByRole('button', { name: 'Nuevo movimiento' });
    expect(postBody(fetchMock)).toMatchObject({ currency: 'USD', amount: '20.00' });
    expect(postBody(fetchMock)).not.toHaveProperty('exchangeRate');
  });

  it('una cotización manual pisa la automática', async () => {
    const fetchMock = api();
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    await u.type(within(form).getByLabelText('Monto'), '20');
    await u.type(within(form).getByLabelText('Cotización (opcional)'), '1450');
    expect(
      await within(form).findByText(text(`≈ ${formatMoney('29000', 'ARS')}`)),
    ).toBeInTheDocument();
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await screen.findByRole('button', { name: 'Nuevo movimiento' });
    expect(postBody(fetchMock)).toMatchObject({ currency: 'USD', exchangeRate: '1450.0000' });
  });

  it('EUR no tiene cotización automática: la exige antes de guardar', async () => {
    const fetchMock = api();
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'EUR');
    await u.type(within(form).getByLabelText('Monto'), '10');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Ingresá la cotización de EUR a ARS.',
    );
    expect(postBody(fetchMock)).toBeUndefined();
    await u.type(within(form).getByLabelText('Cotización'), '1600');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await screen.findByRole('button', { name: 'Nuevo movimiento' });
    expect(postBody(fetchMock)).toMatchObject({ currency: 'EUR', exchangeRate: '1600.0000' });
  });

  it('si no hay cotización disponible pide cargarla a mano', async () => {
    api(() => [
      503,
      {
        error: {
          code: 'RATE_UNAVAILABLE',
          message: 'No pudimos obtener la cotización. Ingresala manualmente.',
          details: [],
        },
      },
    ]);
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    expect(
      await within(form).findByText('No pudimos obtener la cotización. Ingresala manualmente.'),
    ).toBeInTheDocument();
    expect(within(form).getByLabelText('Cotización')).toBeInTheDocument();
  });
});

describe('listado multimoneda', () => {
  it('muestra el monto original y su equivalente en moneda base', async () => {
    store = [
      {
        id: '00000000-0000-4000-8000-000000000099',
        type: 'expense',
        category: {
          id: comida.id,
          name: 'Comida',
          icon: 'utensils',
          color: '#ef4444',
          archived: false,
        },
        description: 'Spotify',
        amount: '20.00',
        currency: 'USD',
        baseCurrency: 'ARS',
        exchangeRate: '1500.5000',
        exchangeRateSource: 'dolarapi:tarjeta',
        baseAmount: '30010.00',
        isRecurring: true,
        occurredAt: today,
      },
    ];
    api();
    window.history.pushState({}, '', '/expenses');
    render(<App />);
    const list = await screen.findByRole('list', { name: 'Movimientos' });
    expect(await within(list).findByText(text(`−${formatMoney('20', 'USD')}`))).toBeInTheDocument();
    expect(within(list).getByText(text(`≈ ${formatMoney('30010', 'ARS')}`))).toBeInTheDocument();
  });
});
