import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { shiftMonth, todayInTimeZone, type MonthlyReport } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { formatMoney } from '../../../core/utils/money';
import { authOk, internalError, meOk, mockApi } from '../../../test/api-mock';

const month = todayInTimeZone('America/Argentina/Buenos_Aires').slice(0, 7);
const ars = (v: string) => formatMoney(v, 'ARS').replace(/\s/g, ' ');

function report(partial: Partial<MonthlyReport> = {}): MonthlyReport {
  return {
    month,
    currency: 'ARS',
    income: '500000.00',
    expense: '13600.50',
    balance: '486399.50',
    excludedCount: 0,
    otherCurrencies: [],
    byCategory: [
      {
        categoryId: '00000000-0000-4000-8000-000000000001',
        name: 'Suscripciones',
        icon: 'headphones',
        color: '#a855f7',
        type: 'expense',
        archived: false,
        total: '12100.00',
        percentage: '89.0',
      },
      {
        categoryId: '00000000-0000-4000-8000-000000000002',
        name: 'Comida',
        icon: 'utensils',
        color: '#ef4444',
        type: 'expense',
        archived: false,
        total: '1500.50',
        percentage: '11.0',
      },
      {
        categoryId: '00000000-0000-4000-8000-000000000003',
        name: 'Sueldo',
        icon: 'briefcase',
        color: '#16a34a',
        type: 'income',
        archived: false,
        total: '500000.00',
        percentage: '100.0',
      },
    ],
    ...partial,
  };
}

function renderWith(data: MonthlyReport) {
  mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk()],
    '/expenses/categories': () => [200, { data: [] }],
    '/expenses/transactions': () => [200, { data: [], meta: { month } }],
    '/expenses/reports/monthly': () => [200, { data }],
  });
  window.history.pushState({}, '', '/expenses');
  render(<App />);
}

beforeEach(() => setAccessToken(null));

const serverError = internalError();

describe('resumen del mes', () => {
  it('muestra ingresos, gastos y balance', async () => {
    renderWith(report());
    const summary = await screen.findByRole('region', { name: 'Resumen del mes' });
    expect(await within(summary).findByText(ars('500000'))).toBeInTheDocument();
    expect(within(summary).getByText(ars('13600.50'))).toBeInTheDocument();
    expect(within(summary).getByText(ars('486399.50'))).toBeInTheDocument();
  });

  it('desglosa los gastos por categoría con su porcentaje', async () => {
    renderWith(report());
    const list = await screen.findByRole('list', { name: 'Gastos por categoría' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining('Suscripciones'),
      expect.stringContaining('Comida'),
    ]);
    expect(items[0]).toHaveTextContent('89 %');
    expect(items[0]).toHaveTextContent(ars('12100'));
    expect(within(items[0]!).getByRole('meter', { name: 'Suscripciones' })).toHaveAttribute(
      'aria-valuenow',
      '89',
    );
  });

  it('muestra el balance negativo con signo −', async () => {
    renderWith(report({ income: '0.00', expense: '100.00', balance: '-100.00', byCategory: [] }));
    const summary = await screen.findByRole('region', { name: 'Resumen del mes' });
    expect(await within(summary).findByText(`−${ars('100')}`)).toBeInTheDocument();
  });

  it('avisa si hay movimientos en otra moneda base fuera de los totales', async () => {
    renderWith(report({ excludedCount: 2 }));
    expect(
      await screen.findByText(
        '2 movimientos de este mes se cargaron con otra moneda base y no se suman acá.',
      ),
    ).toBeInTheDocument();
  });

  it('muestra los totales de cada otra moneda base, sin convertir', async () => {
    renderWith(
      report({
        excludedCount: 2,
        otherCurrencies: [
          { currency: 'USD', income: '200.00', expense: '50.00', balance: '150.00', count: 2 },
        ],
      }),
    );
    const list = await screen.findByRole('list', { name: 'Otras monedas base' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(1);
    const usd = (v: string) => formatMoney(v, 'USD').replace(/\s/g, ' ');
    expect(items[0]).toHaveTextContent('USD');
    expect(items[0]).toHaveTextContent(`Ingresos ${usd('200')}`);
    expect(items[0]).toHaveTextContent(`Gastos ${usd('50')}`);
    expect(items[0]).toHaveTextContent(`Balance ${usd('150')}`);
  });

  it('con varias otras monedas base muestra una fila por moneda, en el orden recibido', async () => {
    renderWith(
      report({
        excludedCount: 3,
        otherCurrencies: [
          { currency: 'ARS', income: '40.00', expense: '10.00', balance: '30.00', count: 2 },
          { currency: 'USD', income: '0.00', expense: '7.00', balance: '-7.00', count: 1 },
        ],
      }),
    );
    const list = await screen.findByRole('list', { name: 'Otras monedas base' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    const usd = (v: string) => formatMoney(v, 'USD').replace(/\s/g, ' ');
    expect(items[0]!.textContent!.startsWith('ARS')).toBe(true);
    expect(items[1]!.textContent!.startsWith('USD')).toBe(true);
    expect(items[0]).toHaveTextContent(`Balance ${ars('30')}`);
    expect(items[1]).toHaveTextContent(`Balance −${usd('7')}`);
  });

  it('sin otras monedas base no muestra ese bloque', async () => {
    renderWith(report());
    await screen.findByRole('region', { name: 'Resumen del mes' });
    expect(screen.queryByRole('list', { name: 'Otras monedas base' })).not.toBeInTheDocument();
  });

  it('sin gastos no muestra el desglose', async () => {
    renderWith(report({ expense: '0.00', byCategory: [] }));
    await screen.findByRole('region', { name: 'Resumen del mes' });
    expect(screen.queryByRole('list', { name: 'Gastos por categoría' })).not.toBeInTheDocument();
  });

  it('si el resumen falla muestra el error y no muestra totales', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk()],
      '/expenses/categories': () => [200, { data: [] }],
      '/expenses/transactions': () => [200, { data: [], meta: { month } }],
      '/expenses/reports/monthly': () => [500, serverError],
    });
    window.history.pushState({}, '', '/expenses');
    render(<App retry={false} />);
    const summary = await screen.findByRole('region', { name: 'Resumen del mes' });
    expect(await within(summary).findByText('No se pudo cargar el resumen.')).toBeInTheDocument();
    expect(within(summary).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(within(summary).queryByText('Balance')).not.toBeInTheDocument();
  });

  it('"Mes anterior" pide el resumen del mes anterior y lo muestra', async () => {
    const previous = shiftMonth(month, -1);
    const api = mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk()],
      '/expenses/categories': () => [200, { data: [] }],
      '/expenses/transactions': (_b, _m, url) => [
        200,
        { data: [], meta: { month: url.searchParams.get('month') ?? month } },
      ],
      '/expenses/reports/monthly': (_b, _m, url) =>
        url.searchParams.get('month') === previous
          ? [
              200,
              {
                data: report({
                  month: previous,
                  income: '0.00',
                  expense: '70.00',
                  balance: '-70.00',
                  byCategory: [],
                }),
              },
            ]
          : [200, { data: report() }],
    });
    window.history.pushState({}, '', '/expenses');
    render(<App />);
    const summary = await screen.findByRole('region', { name: 'Resumen del mes' });
    expect(await within(summary).findByText(ars('486399.50'))).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Mes anterior' }));
    expect(await within(summary).findByText(`−${ars('70')}`)).toBeInTheDocument();
    expect(
      api.mock.calls.some(([url]) => String(url).includes(`/reports/monthly?month=${previous}`)),
    ).toBe(true);
  });
});
