import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayInTimeZone, type MonthlyReport } from '@hub/shared';
import { setAccessToken } from '../../../../core/api/http';
import { formatMoney } from '../../../../core/utils/money';
import { App } from '../../../../app/App';
import { authOk, meOk, mockApi } from '../../../../test/api-mock';

const month = todayInTimeZone('America/Argentina/Buenos_Aires').slice(0, 7);
const ars = (v: string) => formatMoney(v, 'ARS').replace(/\s/g, ' ');

const report: MonthlyReport = {
  month,
  currency: 'ARS',
  income: '987654321.00',
  expense: '123456789.00',
  balance: '864197532.00',
  excludedCount: 0,
  otherCurrencies: [],
  byCategory: [
    {
      categoryId: '00000000-0000-4000-8000-000000000001',
      name: 'Comida',
      icon: 'utensils',
      color: '#ef4444',
      type: 'expense',
      archived: false,
      total: '123456789.00',
      percentage: '100.0',
    },
  ],
};

beforeEach(() => setAccessToken(null));

describe('Resumen del mes: montos completos en pantallas angostas', () => {
  it('no trunca los montos, los deja envolver y publica el valor completo en el title', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk()],
      '/expenses/categories': () => [200, { data: [] }],
      '/expenses/transactions': () => [200, { data: [], meta: { month } }],
      '/expenses/reports/monthly': () => [200, { data: report }],
    });
    window.history.pushState({}, '', '/expenses');
    render(<App />);
    const summary = await screen.findByRole('region', { name: 'Resumen del mes' });
    const figures = await within(summary).findAllByRole('definition');
    expect(figures.map((f) => f.textContent?.replace(/\s/g, ' '))).toEqual([
      ars('864197532'),
      ars('987654321'),
      ars('123456789'),
    ]);
    for (const f of figures) {
      expect(f).toHaveAttribute('title', f.textContent ?? '');
      expect(f.className).not.toMatch(/truncate/);
      expect(f.className).toMatch(/break-words|wrap-anywhere/);
    }

    const row = within(
      within(summary).getByRole('list', { name: 'Gastos por categoría' }),
    ).getByText(ars('123456789'));
    expect(row).toHaveAttribute('title', formatMoney('123456789', 'ARS'));
    expect(row.className).not.toMatch(/(?<!min-)w-28|shrink-0|truncate/);
  });
});
