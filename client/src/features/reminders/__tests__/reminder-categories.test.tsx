import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { emptyReport, mockApi, unmatchedRequests } from '../../../test/api-mock';
import {
  CID,
  HEALTH,
  HEALTH_RGB,
  RID,
  TODAY,
  WORK,
  createWorld,
  mockWorld,
  reminder,
  type World,
} from './category-fixtures';

let world: World;

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  render(<App retry={false} />);
  return userEvent.setup();
}

const bodiesOf = (method: string) =>
  world.calls
    .filter((c) => c.method === method && !c.path.includes('categories'))
    .map((c) => c.body);

beforeEach(() => {
  setAccessToken(null);
  world = createWorld();
  world.reminders = [
    reminder({ id: RID(1), title: 'Turno médico', date: TODAY, categoryId: CID(1) }),
    reminder({ id: RID(2), title: 'Comprar pan', date: TODAY }),
  ];
});

describe('Categoría en el alta de un recordatorio (CU-21)', () => {
  it('arranca en "Sin categoría" dentro de "Más opciones" y no envía categoryId si no se elige', async () => {
    mockWorld(world);
    const user = renderAt('/reminders');
    const form = await screen.findByRole('form', { name: 'Nuevo recordatorio' });
    expect(within(form).queryByLabelText('Categoría')).not.toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Más opciones' }));
    const select = await within(form).findByLabelText('Categoría');
    await waitFor(() => expect(select).toBeEnabled());
    expect(select).toHaveDisplayValue('Sin categoría');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Sin categoría', 'Salud', 'Trabajo']);
    await user.type(within(form).getByLabelText('Título'), 'Llamar');
    await user.click(within(form).getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(bodiesOf('POST')).toHaveLength(1));
    expect(bodiesOf('POST')[0]).not.toHaveProperty('categoryId');
  });

  it('envía el categoryId de la categoría elegida', async () => {
    mockWorld(world);
    const user = renderAt('/reminders');
    const form = await screen.findByRole('form', { name: 'Nuevo recordatorio' });
    await user.click(within(form).getByRole('button', { name: 'Más opciones' }));
    const select = await within(form).findByLabelText('Categoría');
    await waitFor(() => expect(select).toBeEnabled());
    await user.type(within(form).getByLabelText('Título'), 'Llamar');
    await user.selectOptions(select, 'Trabajo');
    await user.click(within(form).getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(bodiesOf('POST')).toHaveLength(1));
    expect(bodiesOf('POST')[0]).toMatchObject({ title: 'Llamar', categoryId: WORK.id });
  });
});

describe('Categoría al editar un recordatorio (CU-21)', () => {
  async function openEdit(user: ReturnType<typeof userEvent.setup>, title: string) {
    await user.click(await screen.findByRole('button', { name: `Editar ${title}` }));
    return screen.findByRole('form', { name: `Editar ${title}` });
  }

  it('muestra la categoría actual y envía el cambio', async () => {
    mockWorld(world);
    const user = renderAt('/reminders');
    const form = await openEdit(user, 'Turno médico');
    const select = within(form).getByLabelText('Categoría');
    await waitFor(() => expect(select).toBeEnabled());
    expect(select).toHaveDisplayValue('Salud');
    await user.selectOptions(select, 'Trabajo');
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(bodiesOf('PATCH')).toHaveLength(1));
    expect(bodiesOf('PATCH')[0]).toMatchObject({ categoryId: WORK.id });
  });

  it('"Sin categoría" la quita con categoryId null', async () => {
    mockWorld(world);
    const user = renderAt('/reminders');
    const form = await openEdit(user, 'Turno médico');
    const select = within(form).getByLabelText('Categoría');
    await waitFor(() => expect(select).toBeEnabled());
    await user.selectOptions(select, 'Sin categoría');
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(bodiesOf('PATCH')).toHaveLength(1));
    expect(bodiesOf('PATCH')[0]).toMatchObject({ categoryId: null });
  });

  it('sin tocar la categoría no envía categoryId y se conserva', async () => {
    mockWorld(world);
    const user = renderAt('/reminders');
    const form = await openEdit(user, 'Turno médico');
    await waitFor(() => expect(within(form).getByLabelText('Categoría')).toBeEnabled());
    await user.type(within(form).getByLabelText('Título'), ' 2');
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(bodiesOf('PATCH')).toHaveLength(1));
    expect(bodiesOf('PATCH')[0]).not.toHaveProperty('categoryId');
    expect(world.reminders[0]?.categoryId).toBe(CID(1));
  });
});

describe('Color y nombre de la categoría (CU-21)', () => {
  it('la Lista muestra color y nombre; sin categoría no muestra nada', async () => {
    mockWorld(world);
    renderAt('/reminders');
    const region = await screen.findByRole('region', { name: 'Hoy' });
    const withCat = (await within(region).findByText('Turno médico')).closest('li')!;
    const tag = await waitFor(() => {
      const el = withCat.querySelector('[data-category-tag]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(tag).toHaveTextContent('Salud');
    expect(tag.querySelector<HTMLElement>('[data-category-dot]')?.style.backgroundColor).toBe(
      HEALTH_RGB,
    );
    const without = within(region).getByText('Comprar pan').closest('li')!;
    expect(without.querySelector('[data-category-tag]')).toBeNull();
  });

  it('el Resumen muestra color y nombre en "Recordatorios de hoy"', async () => {
    mockWorld(world, {
      '/habits': () => [200, { data: [], meta: { date: TODAY } }],
      '/expenses/reports/monthly': () => [200, emptyReport(TODAY.slice(0, 7))],
    });
    renderAt('/');
    const region = await screen.findByRole('region', { name: 'Recordatorios de hoy' });
    const item = (await within(region).findByText('Turno médico')).closest('li')!;
    await waitFor(() => expect(item.querySelector('[data-category-tag]')).not.toBeNull());
    expect(item.querySelector('[data-category-tag]')).toHaveTextContent('Salud');
    expect(item.querySelector<HTMLElement>('[data-category-dot]')?.style.backgroundColor).toBe(
      HEALTH_RGB,
    );
    expect(
      within(region).getByText('Comprar pan').closest('li')!.querySelector('[data-category-tag]'),
    ).toBeNull();
  });

  it('el detalle del día muestra color y nombre', async () => {
    mockWorld(world);
    renderAt(`/reminders?vista=mes&fecha=${TODAY}`);
    const detail = await screen.findByRole('region', { name: 'Miércoles 9 de diciembre de 2026' });
    const item = within(detail).getByText('Turno médico').closest('li')!;
    await waitFor(() => expect(item.querySelector('[data-category-tag]')).not.toBeNull());
    expect(item.querySelector('[data-category-tag]')).toHaveTextContent('Salud');
    expect(item.querySelector<HTMLElement>('[data-category-dot]')?.style.backgroundColor).toBe(
      HEALTH_RGB,
    );
  });
});

describe('Falla la carga de categorías (CU-21)', () => {
  beforeEach(() => {
    world.categoriesFail = true;
  });

  it('los recordatorios se ven igual, sin nombre de categoría', async () => {
    mockWorld(world);
    renderAt('/reminders');
    const region = await screen.findByRole('region', { name: 'Hoy' });
    expect(await within(region).findByText('Turno médico')).toBeInTheDocument();
    await waitFor(() =>
      expect(world.calls.some((c) => c.path.endsWith('/reminders/categories'))).toBe(true),
    );
    expect(region.querySelector('[data-category-tag]')).toBeNull();
    expect(within(region).queryByText('Salud')).not.toBeInTheDocument();
  });

  it('editar uno no cambia su categoría ni afirma "Sin categoría"', async () => {
    mockWorld(world);
    const user = renderAt('/reminders');
    await user.click(await screen.findByRole('button', { name: 'Editar Turno médico' }));
    const form = await screen.findByRole('form', { name: 'Editar Turno médico' });
    const select = within(form).getByLabelText('Categoría');
    await waitFor(() =>
      expect(world.calls.some((c) => c.path.endsWith('/reminders/categories'))).toBe(true),
    );
    expect(select).toBeDisabled();
    expect(within(select).queryByRole('option', { name: 'Sin categoría' })).not.toBeInTheDocument();
    await user.type(within(form).getByLabelText('Título'), ' 2');
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(bodiesOf('PATCH')).toHaveLength(1));
    expect(bodiesOf('PATCH')[0]).not.toHaveProperty('categoryId');
    expect(world.reminders[0]?.categoryId).toBe(CID(1));
  });
});

describe('mockApi: categorías de recordatorios sin mock propio', () => {
  it('responde { data: [] } a GET /reminders/categories y sigue fallando en lo demás', async () => {
    mockApi({});
    const res = await fetch('/api/v1/reminders/categories');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [] });
    await expect(fetch('/api/v1/reminders/otra-cosa')).rejects.toThrow(
      'Unmocked: GET /api/v1/reminders/otra-cosa',
    );
    await expect(fetch('/api/v1/reminders/categories', { method: 'POST' })).rejects.toThrow(
      'Unmocked: POST /api/v1/reminders/categories',
    );
    unmatchedRequests.splice(0); // lo pedimos a propósito
  });

  it('una ruta propia del test tiene prioridad', async () => {
    mockApi({ '/reminders/categories': () => [200, { data: [HEALTH] }] });
    const res = await fetch('/api/v1/reminders/categories');
    expect(await res.json()).toEqual({ data: [HEALTH] });
  });
});
