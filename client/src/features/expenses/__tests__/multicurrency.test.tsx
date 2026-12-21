import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { todayInTimeZone, type Category, type Transaction } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { formatMoney } from '../../../core/utils/money';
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
const text = (s: string) => s.replace(/\s/g, ' ');
const ars = (v: string) => text(formatMoney(v, 'ARS'));
const oficial = {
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

let store: Transaction[];

function api(
  options: {
    rate?: () => [number, unknown?];
    user?: object;
    categories?: Category[];
    extra?: Record<string, (b: unknown, m: string) => [number, unknown?]>;
  } = {},
) {
  const baseCurrency = (options.user as { baseCurrency?: string } | undefined)?.baseCurrency;
  return mockApi({
    ...options.extra,
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk({ user: options.user as never })],
    '/expenses/categories': () => [200, { data: options.categories ?? [subs] }],
    '/expenses/reports/monthly': () => [200, emptyReport(today.slice(0, 7), baseCurrency)],
    '/exchange-rates': options.rate ?? (() => [200, oficial]),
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
                id: subs.id,
                name: subs.name,
                icon: subs.icon,
                color: subs.color,
                archived: false,
              },
              description: null,
              amount: input.amount,
              currency: input.currency ?? 'ARS',
              baseCurrency: 'ARS',
              exchangeRate: '1.0000',
              exchangeRateSource: 'manual',
              exchangeRateDetails: null,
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

describe('compositor en USD (base ARS)', () => {
  it('pagando con dólares muestra el desglose de impuestito y el total en pesos', async () => {
    const fetchMock = api({ user: { cardPaymentMode: 'dollars' } });
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    await u.type(within(form).getByLabelText('Monto'), '10');
    const breakdown = await within(form).findByRole('table', {
      name: 'Desglose del precio en pesos',
    });
    const row = (label: string) =>
      within(breakdown).getByRole('row', { name: new RegExp(`^${label}`) });
    expect(row('Cotización oficial')).toHaveTextContent(ars('1656.70'));
    expect(row('Sin impuestos')).toHaveTextContent(ars('16567'));
    expect(row('IVA')).toHaveTextContent(ars('3479.07'));
    expect(row('IIBB')).toHaveTextContent(ars('331.34'));
    expect(row('Ganancias')).toHaveTextContent(ars('0'));
    expect(row('Total a pagar')).toHaveTextContent(ars('20377.41'));
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await screen.findByRole('button', { name: 'Nuevo movimiento' });
    expect(postBody(fetchMock)).toMatchObject({
      currency: 'USD',
      amount: '10.00',
      paymentMode: 'dollars',
    });
    expect(postBody(fetchMock)).not.toHaveProperty('exchangeRate');
  });

  it('cambiar a "En pesos" suma la percepción de Ganancias para ese movimiento', async () => {
    const fetchMock = api({ user: { cardPaymentMode: 'dollars' } });
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    await u.type(within(form).getByLabelText('Monto'), '10');
    await u.click(within(form).getByRole('radio', { name: 'En pesos' }));
    const breakdown = await within(form).findByRole('table', {
      name: 'Desglose del precio en pesos',
    });
    expect(within(breakdown).getByRole('row', { name: /^Ganancias/ })).toHaveTextContent(
      ars('4970.10'),
    );
    expect(within(breakdown).getByRole('row', { name: /^Total a pagar/ })).toHaveTextContent(
      ars('25347.51'),
    );
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await screen.findByRole('button', { name: 'Nuevo movimiento' });
    expect(postBody(fetchMock)).toMatchObject({ paymentMode: 'pesos' });
  });

  it('una cotización manual pisa el cálculo', async () => {
    const fetchMock = api();
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    await u.type(within(form).getByLabelText('Monto'), '10');
    await u.type(within(form).getByLabelText('Cotización manual (opcional)'), '2100');
    expect(
      await within(form).findByText(text(`Total a pagar: ${formatMoney('21000', 'ARS')}`)),
    ).toBeInTheDocument();
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await screen.findByRole('button', { name: 'Nuevo movimiento' });
    expect(postBody(fetchMock)).toMatchObject({ currency: 'USD', exchangeRate: '2100.0000' });
  });

  it('la vista previa con cotización manual redondea exacto (sin float)', async () => {
    api();
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    await u.type(within(form).getByLabelText('Monto'), '1');
    await u.type(within(form).getByLabelText('Cotización manual (opcional)'), '1.005');
    // 1 × 1,005 = 1,005 → 1,01 (con float daría 1,00).
    expect(
      await within(form).findByText(text(`Total a pagar: ${formatMoney('1.01', 'ARS')}`)),
    ).toBeInTheDocument();
  });

  it('si no hay cotización disponible pide cargarla a mano', async () => {
    const fetchMock = api({
      rate: () => [
        503,
        {
          error: {
            code: 'RATE_UNAVAILABLE',
            message: 'No pudimos obtener la cotización. Ingresala manualmente.',
            details: [],
          },
        },
      ],
    });
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    expect(
      await within(form).findByText('No pudimos obtener la cotización. Ingresala manualmente.'),
    ).toBeInTheDocument();
    await u.type(within(form).getByLabelText('Monto'), '10');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Ingresá la cotización manual.',
    );
    expect(postBody(fetchMock)).toBeUndefined();
  });

  it('solo ofrece ARS y USD', async () => {
    api();
    const { form } = await openComposer();
    const options = within(within(form).getByLabelText('Moneda'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual(['ARS', 'USD']);
  });
});

describe('editar un movimiento en USD', () => {
  const manualTx: Transaction = {
    id: '00000000-0000-4000-8000-000000000077',
    type: 'expense',
    category: { id: subs.id, name: subs.name, icon: subs.icon, color: subs.color, archived: false },
    description: 'Hosting',
    amount: '10.00',
    currency: 'USD',
    baseCurrency: 'ARS',
    exchangeRate: '2050.0000',
    exchangeRateSource: 'manual',
    exchangeRateDetails: null,
    baseAmount: '20500.00',
    isRecurring: false,
    occurredAt: today,
  };

  async function openEdit(tx: Transaction) {
    store = [tx];
    const fetchMock = api({
      extra: {
        [`/expenses/transactions/${tx.id}`]: (body) => [
          200,
          { data: { ...tx, ...(body as object) } },
        ],
      },
    });
    window.history.pushState({}, '', '/expenses');
    render(<App />);
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Editar Hosting' }));
    const form = screen.getByRole('form', { name: 'Editar movimiento' });
    return { fetchMock, u, form };
  }
  const patchBody = (fetchMock: ReturnType<typeof api>) => {
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    return JSON.parse(String(call[1]!.body)) as Record<string, unknown>;
  };

  it('muestra la tasa guardada y su fuente (manual) en vez del desglose de hoy', async () => {
    const { form } = await openEdit(manualTx);
    expect(within(form).getByText('Tasa guardada (manual)')).toBeInTheDocument();
    expect(within(form).getByText(ars('2050'))).toBeInTheDocument();
    expect(within(form).queryByRole('table', { name: 'Desglose del precio en pesos' })).toBeNull();
  });

  it('editar solo el monto no envía tasa ni modo de pago: la tasa manual se conserva', async () => {
    const { fetchMock, u, form } = await openEdit(manualTx);
    const amount = within(form).getByLabelText('Monto');
    await u.clear(amount);
    await u.type(amount, '20');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() => expect(patchBody(fetchMock)).toMatchObject({ amount: '20.00' }));
    const sent = patchBody(fetchMock);
    expect(sent).not.toHaveProperty('exchangeRate');
    expect(sent).not.toHaveProperty('paymentMode');
    expect(sent).not.toHaveProperty('currency');
  });

  it('indica la fuente oficial + impuestos y desactualizada', async () => {
    const official = {
      ...manualTx,
      exchangeRate: '2037.7410',
      exchangeRateSource: 'dolarapi:oficial',
      exchangeRateDetails: {
        officialRate: '1656.7000',
        ivaPct: '21.00',
        iibbPct: '2.00',
        gananciasPct: '0.00',
        paymentMode: 'dollars' as const,
      },
    };
    const { form } = await openEdit(official);
    expect(within(form).getByText('Tasa guardada (oficial + impuestos)')).toBeInTheDocument();
  });

  it('cambiar el modo de pago sí lo envía (reemplaza la tasa guardada)', async () => {
    const { fetchMock, u, form } = await openEdit(manualTx);
    await u.click(within(form).getByRole('radio', { name: 'Con dólares' }));
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() => expect(patchBody(fetchMock)).toMatchObject({ paymentMode: 'dollars' }));
  });

  it('permite pasar un movimiento USD manual a cotización automática conservando el modo default (MED-19)', async () => {
    const { fetchMock, u, form } = await openEdit(manualTx);
    await u.click(within(form).getByRole('button', { name: 'Usar cotización automática' }));
    await within(form).findByRole('table', { name: 'Desglose del precio en pesos' });
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() => expect(patchBody(fetchMock)).toMatchObject({ paymentMode: 'pesos' }));
    expect(patchBody(fetchMock)).not.toHaveProperty('exchangeRate');
  });

  it('editar USD cambiando a ARS envía currency ARS y oculta controles USD (TST-064)', async () => {
    const { fetchMock, u, form } = await openEdit(manualTx);
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'ARS');
    expect(within(form).queryByLabelText(/Cotización manual/)).not.toBeInTheDocument();
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() => expect(patchBody(fetchMock)).toMatchObject({ currency: 'ARS' }));
    expect(patchBody(fetchMock)).not.toHaveProperty('paymentMode');
    expect(patchBody(fetchMock)).not.toHaveProperty('exchangeRate');
  });

  it('editar USD con nueva tasa manual válida la envía normalizada, e inválida muestra error sin llamar a la API (TST-064)', async () => {
    const { fetchMock, u, form } = await openEdit(manualTx);
    const rateField = within(form).getByLabelText('Cotización manual (opcional)');
    for (const invalid of ['0', '-1', '1.12345']) {
      await u.clear(rateField);
      await u.type(rateField, invalid);
      await u.click(within(form).getByRole('button', { name: 'Guardar' }));
      expect(await within(form).findByRole('alert')).toHaveTextContent(
        'La cotización debe ser mayor a cero, con hasta 4 decimales.',
      );
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
    }
    await u.clear(rateField);
    await u.type(rateField, '2050,5');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() =>
      expect(patchBody(fetchMock)).toMatchObject({ exchangeRate: '2050.5000' }),
    );
  });
});

describe('compositor en USD: casos adicionales', () => {
  it('marca la cotización como desactualizada cuando el servidor la informa vieja', async () => {
    api({
      rate: () => [200, { data: { ...oficial.data, stale: true } }],
    });
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    await u.type(within(form).getByLabelText('Monto'), '10');
    const breakdown = await within(form).findByRole('table', {
      name: 'Desglose del precio en pesos',
    });
    expect(within(breakdown).getByRole('row', { name: /^Cotización oficial/ })).toHaveTextContent(
      text(`${ars('1656.70')} (desactualizada)`),
    );
  });

  it('la cotización vigente no se marca como desactualizada', async () => {
    api();
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    await u.type(within(form).getByLabelText('Monto'), '10');
    const breakdown = await within(form).findByRole('table', {
      name: 'Desglose del precio en pesos',
    });
    expect(breakdown).not.toHaveTextContent('desactualizada');
  });

  it('el IIBB del desglose usa la alícuota del perfil sobre el monto convertido sin impuestos', async () => {
    api({ user: { cardPaymentMode: 'dollars', iibbRate: '3.00' } });
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    await u.type(within(form).getByLabelText('Monto'), '10');
    const breakdown = await within(form).findByRole('table', {
      name: 'Desglose del precio en pesos',
    });
    // 10 USD × 1656,70 = 16.567,00 sin impuestos; 3 % = 497,01.
    expect(within(breakdown).getByRole('row', { name: /^Sin impuestos/ })).toHaveTextContent(
      ars('16567'),
    );
    const iibb = within(breakdown).getByRole('row', { name: /^IIBB/ });
    expect(iibb).toHaveTextContent('IIBB (3 %)');
    expect(iibb).toHaveTextContent(ars('497.01'));
  });

  it('un monto con 3 decimales muestra el error y no llama a la API', async () => {
    const fetchMock = api();
    const { u, form } = await openComposer();
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    await u.type(within(form).getByLabelText('Monto'), '10,555');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Ingresá un monto mayor a cero, con hasta 2 decimales.',
    );
    expect(postBody(fetchMock)).toBeUndefined();
  });

  it('sin categorías pide elegir una y no llama a la API', async () => {
    const fetchMock = api({ categories: [] });
    const { u, form } = await openComposer();
    await u.type(within(form).getByLabelText('Monto'), '10');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Elegí una categoría.');
    expect(postBody(fetchMock)).toBeUndefined();
  });
});

describe('usuarios con otra moneda base', () => {
  it('no ofrecen otra moneda: todo se carga en su moneda base', async () => {
    const fetchMock = api({ user: { baseCurrency: 'USD' } });
    const { u, form } = await openComposer();
    expect(within(form).queryByLabelText('Moneda')).not.toBeInTheDocument();
    expect(within(form).getByText('USD', { exact: true })).toBeInTheDocument();
    await u.type(within(form).getByLabelText('Monto'), '10');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await screen.findByRole('button', { name: 'Nuevo movimiento' });
    // Sin moneda distinta de la base, el alta no envía currency ni cotización.
    expect(postBody(fetchMock)).toEqual({
      type: 'expense',
      amount: '10.00',
      categoryId: subs.id,
      occurredAt: today,
      description: null,
      isRecurring: false,
    });
  });
});

describe('listado multimoneda', () => {
  it('muestra el monto original y su equivalente en moneda base', async () => {
    store = [
      {
        id: '00000000-0000-4000-8000-000000000099',
        type: 'expense',
        category: {
          id: subs.id,
          name: subs.name,
          icon: subs.icon,
          color: subs.color,
          archived: false,
        },
        description: 'Spotify',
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
        isRecurring: true,
        occurredAt: today,
      },
    ];
    api();
    window.history.pushState({}, '', '/expenses');
    render(<App />);
    const list = await screen.findByRole('list', { name: 'Movimientos' });
    expect(await within(list).findByText(text(`−${formatMoney('10', 'USD')}`))).toBeInTheDocument();
    expect(within(list).getByText(`≈ ${ars('20377.41')}`)).toBeInTheDocument();
  });
});
