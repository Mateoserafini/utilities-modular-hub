import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayInTimeZone, type MonthlyReport } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../shared/api/http';
import { formatMoney } from '../../../shared/utils/money';
import { authOk, meOk, mockApi } from '../../../test/api-mock';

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

  it('marca el balance negativo', async () => {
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

  it('sin gastos no muestra el desglose', async () => {
    renderWith(report({ expense: '0.00', byCategory: [] }));
    await screen.findByRole('region', { name: 'Resumen del mes' });
    expect(screen.queryByRole('list', { name: 'Gastos por categoría' })).not.toBeInTheDocument();
  });
});
