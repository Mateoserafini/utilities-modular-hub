import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { meOk } from '../../../test/api-mock';
import {
  CID,
  HEALTH_RGB,
  RID,
  TODAY,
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

const row = async (name: string) => (await screen.findByText(name)).closest('li')!;
const rangeRequests = () => world.calls.filter((c) => c.path.includes('from='));

beforeEach(() => {
  setAccessToken(null);
  world = createWorld();
  world.reminders = [
    reminder({ id: RID(1), title: 'Turno médico', date: TODAY, categoryId: CID(1) }),
  ];
});

describe('Pantalla de categorías de recordatorios (CU-21)', () => {
  it('Recordatorios enlaza a "Categorías" y la pantalla lista nombre y color, con vuelta a Recordatorios', async () => {
    mockWorld(world);
    const user = renderAt('/reminders');
    await user.click(await screen.findByRole('link', { name: 'Categorías' }));
    expect(
      await screen.findByRole('heading', { name: 'Categorías', level: 1 }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/reminders/categories');
    const list = await screen.findByRole('list', { name: 'Categorías de recordatorios' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['Salud', 'Trabajo']);
    expect(items[0]?.querySelector<HTMLElement>('[data-category-dot]')?.style.backgroundColor).toBe(
      HEALTH_RGB,
    );
    await user.click(screen.getByRole('link', { name: 'Volver a Recordatorios' }));
    expect(
      await screen.findByRole('heading', { name: 'Recordatorios', level: 1 }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/reminders');
  });

  it('crea una categoría con nombre y color de la paleta', async () => {
    mockWorld(world);
    const user = renderAt('/reminders/categories');
    await user.click(await screen.findByRole('button', { name: 'Nueva categoría' }));
    const form = await screen.findByRole('form', { name: 'Nueva categoría' });
    await user.type(within(form).getByLabelText('Nombre'), 'Estudio');
    await user.click(within(form).getByRole('radio', { name: 'Color Bosque' }));
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await row('Estudio')).toBeInTheDocument();
    const post = world.calls.find((c) => c.method === 'POST');
    expect(post?.body).toMatchObject({ name: 'Estudio' });
    expect((post?.body as { color: string }).color).toMatch(/^#[0-9a-f]{6}$/);
    expect(screen.queryByRole('form', { name: 'Nueva categoría' })).not.toBeInTheDocument();
  });

  it('un nombre vacío no se envía y un nombre repetido muestra el 409 del server', async () => {
    mockWorld(world);
    const user = renderAt('/reminders/categories');
    await user.click(await screen.findByRole('button', { name: 'Nueva categoría' }));
    const form = await screen.findByRole('form', { name: 'Nueva categoría' });
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByText('El nombre es obligatorio.')).toBeInTheDocument();
    expect(world.calls.some((c) => c.method === 'POST')).toBe(false);
    await user.type(within(form).getByLabelText('Nombre'), 'salud');
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(
      await within(form).findByText('Ya tenés una categoría con ese nombre.'),
    ).toBeInTheDocument();
    expect(world.categories).toHaveLength(2);
  });

  it('edita nombre y color, y se ve enseguida en la Lista de recordatorios', async () => {
    mockWorld(world);
    const user = renderAt('/reminders/categories');
    await user.click(await screen.findByRole('button', { name: 'Editar Salud' }));
    const form = await screen.findByRole('form', { name: 'Editar Salud' });
    const name = within(form).getByLabelText('Nombre');
    expect(name).toHaveValue('Salud');
    await user.clear(name);
    await user.type(name, 'Médico');
    await user.click(within(form).getByRole('radio', { name: 'Color Bosque' }));
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await row('Médico')).toBeInTheDocument();
    const patch = world.calls.find((c) => c.method === 'PATCH');
    expect(patch?.path).toMatch(new RegExp(`/reminders/categories/${CID(1)}$`));
    expect(patch?.body).toMatchObject({ name: 'Médico' });

    await user.click(screen.getByRole('link', { name: 'Volver a Recordatorios' }));
    const reminderRow = (await screen.findByText('Turno médico')).closest('li')!;
    await waitFor(() =>
      expect(reminderRow.querySelector('[data-category-tag]')).toHaveTextContent('Médico'),
    );
    expect(
      reminderRow.querySelector<HTMLElement>('[data-category-dot]')?.style.backgroundColor,
    ).not.toBe(HEALTH_RGB);
  });

  it('eliminar pide confirmación en la misma fila con el aviso; cancelar no borra', async () => {
    mockWorld(world);
    const user = renderAt('/reminders/categories');
    await user.click(await screen.findByRole('button', { name: 'Eliminar Salud' }));
    const salud = await row('Salud');
    expect(
      within(salud).getByText('Los recordatorios de esta categoría quedan sin categoría.'),
    ).toBeInTheDocument();
    await user.click(within(salud).getByRole('button', { name: 'Cancelar' }));
    expect(
      screen.queryByText('Los recordatorios de esta categoría quedan sin categoría.'),
    ).toBeNull();
    expect(world.calls.some((c) => c.method === 'DELETE')).toBe(false);
    expect(await row('Salud')).toBeInTheDocument();
  });

  it('eliminar quita la categoría y los recordatorios siguen, sin categoría, también en el calendario', async () => {
    mockWorld(world);
    const user = renderAt(`/reminders?vista=mes&fecha=${TODAY}`);
    const button = await screen.findByRole('button', {
      name: /^miércoles 9 de diciembre de 2026/,
    });
    await waitFor(() =>
      expect(button.querySelector<HTMLElement>('[data-dot]')?.style.backgroundColor).toBe(
        HEALTH_RGB,
      ),
    );
    const rangesBefore = rangeRequests().length;
    await user.click(screen.getByRole('link', { name: 'Categorías' }));
    await user.click(await screen.findByRole('button', { name: 'Eliminar Salud' }));
    await user.click(within(await row('Salud')).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.queryByText('Salud')).not.toBeInTheDocument());
    expect(world.reminders).toHaveLength(1);

    await user.click(screen.getByRole('link', { name: 'Volver a Recordatorios' }));
    await user.click(await screen.findByRole('radio', { name: 'Calendario' }));
    const again = await screen.findByRole('button', { name: /^miércoles 9 de diciembre de 2026/ });
    // Vuelve a pedir el rango del calendario (con staleTime de 30 s no lo haría sin invalidar).
    await waitFor(() => expect(rangeRequests().length).toBeGreaterThan(rangesBefore));
    await waitFor(() => expect(again.querySelector('[data-dot]')).toHaveClass('bg-ink-muted'));
    const detail = await screen.findByRole('region', { name: 'Miércoles 9 de diciembre de 2026' });
    expect(within(detail).getByText('Turno médico')).toBeInTheDocument();
    expect(within(detail).queryByText('Salud')).not.toBeInTheDocument();
  });

  it('falla la carga: mensaje con "Reintentar" que vuelve a pedir y muestra la lista', async () => {
    world.categoriesFail = true;
    mockWorld(world);
    const user = renderAt('/reminders/categories');
    expect(await screen.findByText('No se pudieron cargar las categorías.')).toBeInTheDocument();
    world.categoriesFail = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await row('Salud')).toBeInTheDocument();
    expect(screen.queryByText('No se pudieron cargar las categorías.')).not.toBeInTheDocument();
  });

  it('con el módulo Recordatorios desactivado no se entra a la pantalla', async () => {
    mockWorld(world, { '/users/me': () => [200, meOk({ reminders: false })] });
    renderAt('/reminders/categories');
    await waitFor(() => expect(window.location.pathname).toBe('/modules'));
    expect(screen.queryByRole('heading', { name: 'Categorías', level: 1 })).not.toBeInTheDocument();
  });
});
