import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { shiftMonth, todayInTimeZone, type Category, type Transaction } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { formatMoney } from '../../../core/utils/money';
import { authOk, emptyReport, internalError, meOk, mockApi } from '../../../test/api-mock';

const TZ = 'America/Argentina/Buenos_Aires';
// Testing Library normaliza los espacios del DOM (incluido el NBSP de Intl).
const money = (sign: string, amount: string) =>
  `${sign}${formatMoney(amount, 'ARS')}`.replace(/\s/g, ' ');
const today = todayInTimeZone(TZ);
const month = today.slice(0, 7);

const categories: Category[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Comida',
    description: null,
    type: 'expense',
    icon: 'utensils',
    color: '#ef4444',
    isDefaultSeed: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    name: 'Luz',
    description: null,
    type: 'expense',
    icon: 'zap',
    color: '#eab308',
    isDefaultSeed: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    name: 'Sueldo',
    description: null,
    type: 'income',
    icon: 'briefcase',
    color: '#16a34a',
    isDefaultSeed: true,
  },
];

let seq = 100;
function tx(
  partial: Partial<Transaction> & Pick<Transaction, 'type' | 'amount'>,
  cat = categories[0]!,
): Transaction {
  return {
    id: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
    category: { id: cat.id, name: cat.name, icon: cat.icon, color: cat.color, archived: false },
    description: null,
    currency: 'ARS',
    baseCurrency: 'ARS',
    exchangeRate: '1.0000',
    exchangeRateSource: 'same_currency',
    exchangeRateDetails: null,
    baseAmount: partial.amount,
    isRecurring: false,
    occurredAt: today,
    ...partial,
  };
}

let store: Transaction[];

function api(extra: Record<string, (b: unknown, m: string, u: URL) => [number, unknown?]> = {}) {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk()],
    '/expenses/categories': () => [200, { data: categories }],
    '/expenses/reports/monthly': () => [200, emptyReport(month)],
    '/expenses/transactions': (body, method, url) => {
      if (method === 'POST') {
        const input = body as {
          type: Transaction['type'];
          amount: string;
          categoryId: string;
          description: string | null;
        };
        const created = tx(
          { ...input, description: input.description },
          categories.find((c) => c.id === input.categoryId),
        );
        store.unshift(created);
        return [201, { data: created }];
      }
      const m = url.searchParams.get('month') ?? month;
      return [200, { data: store.filter((t) => t.occurredAt.startsWith(m)), meta: { month: m } }];
    },
    ...extra,
  });
}

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

beforeEach(() => {
  setAccessToken(null);
  store = [
    tx({ type: 'expense', amount: '1500.50', description: 'Verdulería' }),
    tx({ type: 'income', amount: '800000.00' }, categories[2]),
  ];
});

describe('movimientos', () => {
  it('lista los movimientos del mes con descripción o nombre de categoría', async () => {
    api();
    renderAt('/expenses');
    const list = await screen.findByRole('list', { name: 'Movimientos' });
    expect(await within(list).findByText('Verdulería')).toBeInTheDocument();
    const [gasto, ingreso] = within(list).getAllByRole('listitem');
    // Con descripción: título = descripción y debajo la categoría.
    expect(gasto).toHaveTextContent('Verdulería');
    expect(gasto).toHaveTextContent('Comida,');
    expect(within(gasto!).getByText(money('−', '1500.50'))).toBeInTheDocument();
    // Sin descripción: título = nombre de la categoría.
    expect(within(ingreso!).getByRole('button', { name: 'Editar Sueldo' })).toBeInTheDocument();
    expect(within(ingreso!).getByText(money('+', '800000.00'))).toBeInTheDocument();
  });

  it('carga un gasto con fecha de hoy, monto con coma y sin descripción', async () => {
    const fetchMock = api();
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Nuevo movimiento' }));
    const form = screen.getByRole('form', { name: 'Nuevo movimiento' });
    expect(within(form).getByLabelText('Fecha')).toHaveValue(today);
    await u.type(within(form).getByLabelText('Monto'), '2500,5');
    await u.selectOptions(within(form).getByLabelText('Categoría'), 'Luz');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));

    const list = await screen.findByRole('list', { name: 'Movimientos' });
    expect(await within(list).findByText(money('−', '2500.50'))).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(
      ([url, init]) => init?.method === 'POST' && String(url).endsWith('/expenses/transactions'),
    )!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({
      type: 'expense',
      amount: '2500.50',
      categoryId: categories[1]!.id,
      occurredAt: today,
      description: null,
      isRecurring: false,
    });
  });

  it('al pasar a Ingreso solo ofrece categorías de ingreso', async () => {
    api();
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Nuevo movimiento' }));
    const form = screen.getByRole('form', { name: 'Nuevo movimiento' });
    await u.click(within(form).getByRole('radio', { name: 'Ingreso' }));
    const options = within(within(form).getByLabelText('Categoría'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toEqual(['Sueldo']);
  });

  it('un monto inválido muestra error sin llamar a la API', async () => {
    const fetchMock = api();
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Nuevo movimiento' }));
    const form = screen.getByRole('form', { name: 'Nuevo movimiento' });
    await u.type(within(form).getByLabelText('Monto'), '0');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Ingresá un monto mayor a cero',
    );
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => init?.method === 'POST' && String(url).includes('/transactions'),
      ),
    ).toBe(false);
  });

  it('edita un movimiento existente', async () => {
    const target = store[0]!;
    const fetchMock = api({
      [`/expenses/transactions/${target.id}`]: (body) => {
        Object.assign(target, body);
        return [200, { data: target }];
      },
    });
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Editar Verdulería' }));
    const form = screen.getByRole('form', { name: 'Editar movimiento' });
    const amount = within(form).getByLabelText('Monto');
    expect(amount).toHaveValue('1500,50');
    await u.clear(amount);
    await u.type(amount, '1600');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    const list = screen.getByRole('list', { name: 'Movimientos' });
    expect(await within(list).findByText(money('−', '1600.00'))).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Editar movimiento' })).not.toBeInTheDocument();
    expect(within(list).queryByText(money('−', '1500.50'))).not.toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(JSON.parse(String(call[1]!.body))).toMatchObject({ amount: '1600.00' });
  });

  it('editar solo el monto de un movimiento con categoría archivada no reasigna la categoría', async () => {
    const archived: Category = {
      id: '00000000-0000-4000-8000-000000000009',
      name: 'Vieja',
      description: null,
      type: 'expense',
      icon: 'utensils',
      color: '#ef4444',
      isDefaultSeed: false,
    };
    const target = tx({ type: 'expense', amount: '100.00', description: 'Antiguo' }, archived);
    target.category.archived = true;
    store = [target];
    const fetchMock = api({
      [`/expenses/transactions/${target.id}`]: (body) => {
        Object.assign(target, body);
        return [200, { data: target }];
      },
    });
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Editar Antiguo' }));
    const form = screen.getByRole('form', { name: 'Editar movimiento' });
    expect(within(form).getByLabelText('Categoría')).toHaveDisplayValue('Vieja (archivada)');
    const amount = within(form).getByLabelText('Monto');
    await u.clear(amount);
    await u.type(amount, '250');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true),
    );
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    const sent = JSON.parse(String(call[1]!.body)) as Record<string, unknown>;
    expect(sent).toMatchObject({ amount: '250.00' });
    expect(sent).not.toHaveProperty('categoryId');
    expect(sent).not.toHaveProperty('type');
    expect(target.category.id).toBe(archived.id);
  });

  it('al editar se puede cambiar a una categoría activa y entonces sí se envía', async () => {
    const target = store[0]!;
    const fetchMock = api({
      [`/expenses/transactions/${target.id}`]: (body) => [
        200,
        { data: { ...target, ...(body as object) } },
      ],
    });
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Editar Verdulería' }));
    const form = screen.getByRole('form', { name: 'Editar movimiento' });
    await u.selectOptions(within(form).getByLabelText('Categoría'), 'Luz');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true),
    );
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(JSON.parse(String(call[1]!.body))).toMatchObject({ categoryId: categories[1]!.id });
  });

  it('elimina con confirmación', async () => {
    const target = store[0]!;
    const fetchMock = api({
      [`/expenses/transactions/${target.id}`]: () => {
        store = store.filter((t) => t.id !== target.id);
        return [204];
      },
    });
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Eliminar Verdulería' }));
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.queryByText('Verdulería')).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true);
  });

  it('cancelar la eliminación conserva el movimiento y no llama a la API', async () => {
    const fetchMock = api();
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Eliminar Verdulería' }));
    await u.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByText('Verdulería')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eliminar Verdulería' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });

  it('un monto con 3 decimales muestra el error y no llama a la API', async () => {
    const fetchMock = api();
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Nuevo movimiento' }));
    const form = screen.getByRole('form', { name: 'Nuevo movimiento' });
    await u.type(within(form).getByLabelText('Monto'), '10,555');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Ingresá un monto mayor a cero, con hasta 2 decimales.',
    );
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => init?.method === 'POST' && String(url).includes('/transactions'),
      ),
    ).toBe(false);
  });

  it('si el servidor falla al guardar muestra su mensaje y el formulario sigue abierto', async () => {
    api({
      '/expenses/transactions': (_b, method, url) =>
        method === 'POST'
          ? [500, internalError()]
          : [200, { data: store, meta: { month: url.searchParams.get('month') ?? month } }],
    });
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Nuevo movimiento' }));
    const form = screen.getByRole('form', { name: 'Nuevo movimiento' });
    await u.type(within(form).getByLabelText('Monto'), '2500');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Error interno.');
    expect(within(form).getByLabelText('Monto')).toHaveValue('2500');
    const list = screen.getByRole('list', { name: 'Movimientos' });
    expect(within(list).queryByText(money('−', '2500.00'))).not.toBeInTheDocument();
  });

  it('navega al mes anterior', async () => {
    const fetchMock = api();
    renderAt('/expenses');
    const u = userEvent.setup();
    await screen.findByText('Verdulería');
    await u.click(screen.getByRole('button', { name: 'Mes anterior' }));
    expect(await screen.findByText('No hay movimientos en este mes.')).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes(`month=${shiftMonth(month, -1)}`)),
    ).toBe(true);
  });

  it('se recupera tras un corte de red al guardar y reintentar (TST-063)', async () => {
    let fail = true;
    api({
      '/expenses/transactions': (body, method, url) => {
        if (method === 'POST') {
          if (fail) throw new TypeError('Failed to fetch');
          const input = body as {
            type: Transaction['type'];
            amount: string;
            categoryId: string;
            description: string | null;
          };
          const created = tx(input, categories[0]);
          store.unshift(created);
          return [201, { data: created }];
        }
        return [200, { data: store, meta: { month: url.searchParams.get('month') ?? month } }];
      },
    });
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Nuevo movimiento' }));
    const form = screen.getByRole('form', { name: 'Nuevo movimiento' });
    await u.type(within(form).getByLabelText('Monto'), '900');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'No se pudo conectar con el servidor.',
    );
    expect(within(form).getByLabelText('Monto')).toHaveValue('900');

    fail = false;
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    const list = await screen.findByRole('list', { name: 'Movimientos' });
    expect(await within(list).findByText(money('−', '900.00'))).toBeInTheDocument();
  });
});
