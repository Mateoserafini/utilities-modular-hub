import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayInTimeZone, type Category } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../shared/api/http';
import { authOk, emptyReport, meOk, mockApi } from '../../../test/api-mock';

let seq = 0;
const cat = (
  name: string,
  type: Category['type'],
  icon: Category['icon'],
  color = '#ef4444',
): Category => ({
  id: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
  name,
  description: null,
  type,
  icon,
  color,
  isDefaultSeed: true,
});

let store: Category[];

function api(
  overrides: Record<string, (body: unknown, method: string) => [number, unknown?]> = {},
) {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk()],
    '/expenses/categories': (body, method) => {
      if (method === 'POST') {
        const created = { ...cat('', 'expense', 'tag'), ...(body as object), isDefaultSeed: false };
        store.push(created as Category);
        return [201, { data: created }];
      }
      return [200, { data: store }];
    },
    ...overrides,
  });
}

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

beforeEach(() => {
  setAccessToken(null);
  store = [
    cat('Comida', 'expense', 'utensils'),
    cat('Luz', 'expense', 'zap'),
    cat('Sueldo', 'income', 'briefcase', '#16a34a'),
  ];
});

describe('categorías', () => {
  it('muestra gastos por defecto y los ingresos en su pestaña', async () => {
    api();
    renderAt('/expenses/categories');
    const u = userEvent.setup();
    expect(await screen.findByText('Comida')).toBeInTheDocument();
    expect(screen.queryByText('Sueldo')).not.toBeInTheDocument();
    await u.click(screen.getByRole('tab', { name: 'Ingresos' }));
    expect(await screen.findByText('Sueldo')).toBeInTheDocument();
    expect(screen.queryByText('Comida')).not.toBeInTheDocument();
  });

  it('se llega desde la pantalla de Gastos', async () => {
    const month = todayInTimeZone('America/Argentina/Buenos_Aires').slice(0, 7);
    api({
      '/expenses/transactions': () => [200, { data: [], meta: { month } }],
      '/expenses/reports/monthly': () => [200, emptyReport(month)],
    });
    renderAt('/expenses');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('link', { name: 'Categorías' }));
    expect(await screen.findByRole('heading', { name: 'Categorías' })).toBeInTheDocument();
  });

  it('crea una categoría con ícono y color', async () => {
    const fetchMock = api();
    renderAt('/expenses/categories');
    const u = userEvent.setup();
    await screen.findByText('Comida');
    await u.click(screen.getByRole('button', { name: 'Nueva categoría' }));
    const form = screen.getByRole('form', { name: 'Nueva categoría' });
    await u.type(within(form).getByLabelText('Nombre'), 'Mascotas');
    await u.type(within(form).getByLabelText('Descripción (opcional)'), 'Veterinaria');
    await u.click(within(form).getByRole('radio', { name: 'Ícono paw-print' }));
    await u.click(within(form).getByRole('radio', { name: 'Color #a855f7' }));
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Mascotas')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'POST' && String(init.body).includes('Mascotas'),
    )!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({
      name: 'Mascotas',
      type: 'expense',
      icon: 'paw-print',
      color: '#a855f7',
      description: 'Veterinaria',
    });
  });

  it('edita una categoría prearmada (nombre, ícono y color)', async () => {
    const comida = store[0]!;
    const fetchMock = api({
      [`/expenses/categories/${comida.id}`]: (body) => {
        Object.assign(comida, body);
        return [200, { data: comida }];
      },
    });
    renderAt('/expenses/categories');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Editar Comida' }));
    const form = screen.getByRole('form', { name: 'Editar Comida' });
    const name = within(form).getByLabelText('Nombre');
    await u.clear(name);
    await u.type(name, 'Supermercado');
    await u.click(within(form).getByRole('radio', { name: 'Ícono shopping-cart' }));
    await u.click(within(form).getByRole('radio', { name: 'Color #16a34a' }));
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Supermercado')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({
      name: 'Supermercado',
      icon: 'shopping-cart',
      color: '#16a34a',
      description: null,
    });
  });

  it('eliminar pide confirmación y avisa si quedó archivada', async () => {
    const luz = store[1]!;
    const fetchMock = api({
      [`/expenses/categories/${luz.id}`]: () => {
        store = store.filter((c) => c.id !== luz.id);
        return [200, { data: { id: luz.id, result: 'archived' } }];
      },
    });
    renderAt('/expenses/categories');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Eliminar Luz' }));
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    const del = fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE');
    expect(del).toHaveLength(1);
    expect(String(del[0]![0])).toMatch(new RegExp(`/expenses/categories/${luz.id}$`));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Luz tiene movimientos: quedó archivada y se conserva en tus reportes.',
    );
    await waitFor(() => expect(screen.queryByText('Luz')).not.toBeInTheDocument());
  });

  it('eliminar una categoría sin movimientos avisa que se eliminó', async () => {
    const gas = cat('Gas', 'expense', 'flame');
    store.push(gas);
    api({
      [`/expenses/categories/${gas.id}`]: () => {
        store = store.filter((c) => c.id !== gas.id);
        return [200, { data: { id: gas.id, result: 'deleted' } }];
      },
    });
    renderAt('/expenses/categories');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Eliminar Gas' }));
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Gas se eliminó.');
    await waitFor(() => expect(screen.queryByText('Gas')).not.toBeInTheDocument());
  });

  it('cancelar la eliminación conserva la categoría y no llama a la API', async () => {
    const fetchMock = api();
    renderAt('/expenses/categories');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Eliminar Luz' }));
    await u.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByText('Luz')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Eliminar Luz' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });

  it('crear desde la pestaña Ingresos envía type income', async () => {
    const fetchMock = api();
    renderAt('/expenses/categories');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('tab', { name: 'Ingresos' }));
    await screen.findByText('Sueldo');
    await u.click(screen.getByRole('button', { name: 'Nueva categoría' }));
    const form = screen.getByRole('form', { name: 'Nueva categoría' });
    await u.type(within(form).getByLabelText('Nombre'), 'Freelance');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Freelance')).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(
      ([, init]) => init?.method === 'POST' && String(init.body).includes('Freelance'),
    )!;
    expect(JSON.parse(String(call[1]!.body))).toMatchObject({ name: 'Freelance', type: 'income' });
  });

  it('un nombre duplicado al editar muestra el error dentro del formulario de edición', async () => {
    const comida = store[0]!;
    api({
      [`/expenses/categories/${comida.id}`]: () => [
        409,
        {
          error: {
            code: 'CONFLICT',
            message: 'Ya tenés una categoría activa con ese nombre.',
            details: [],
          },
        },
      ],
    });
    renderAt('/expenses/categories');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Editar Comida' }));
    const form = screen.getByRole('form', { name: 'Editar Comida' });
    const name = within(form).getByLabelText('Nombre');
    await u.clear(name);
    await u.type(name, 'Luz');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Ya tenés una categoría activa con ese nombre.',
    );
  });

  it('si el servidor falla al crear muestra su mensaje y conserva el formulario', async () => {
    api({
      '/expenses/categories': (_b, method) =>
        method === 'POST'
          ? [500, { error: { code: 'INTERNAL', message: 'Error interno.', details: [] } }]
          : [200, { data: store }],
    });
    renderAt('/expenses/categories');
    const u = userEvent.setup();
    await screen.findByText('Comida');
    await u.click(screen.getByRole('button', { name: 'Nueva categoría' }));
    const form = screen.getByRole('form', { name: 'Nueva categoría' });
    await u.type(within(form).getByLabelText('Nombre'), 'Mascotas');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Error interno.');
    expect(within(form).getByLabelText('Nombre')).toHaveValue('Mascotas');
  });

  it('muestra el error de nombre duplicado', async () => {
    api({
      '/expenses/categories': (_b, method) =>
        method === 'POST'
          ? [
              409,
              {
                error: {
                  code: 'CONFLICT',
                  message: 'Ya tenés una categoría activa con ese nombre.',
                  details: [],
                },
              },
            ]
          : [200, { data: store }],
    });
    renderAt('/expenses/categories');
    const u = userEvent.setup();
    await screen.findByText('Comida');
    await u.click(screen.getByRole('button', { name: 'Nueva categoría' }));
    const form = screen.getByRole('form', { name: 'Nueva categoría' });
    await u.type(within(form).getByLabelText('Nombre'), 'comida');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Ya tenés una categoría activa con ese nombre.',
    );
  });
});
