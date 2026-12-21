import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Reminder } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { authOk, internalError, meOk, mockApi } from '../../../test/api-mock';

const TODAY = '2026-12-09'; // miércoles
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

function reminder(partial: Partial<Reminder> & Pick<Reminder, 'id' | 'title'>): Reminder {
  return {
    notes: null,
    date: null,
    time: null,
    recurrence: 'none',
    weekdays: null,
    notifyBeforeMinutes: 0,
    doneAt: null,
    completions: [],
    ...partial,
  };
}

let store: Reminder[];
let completeStatus: number;
const serverError = internalError();

function api(modules: { reminders?: boolean } = {}) {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk(modules)],
    '/reminders': (body, method) => {
      if (method === 'POST') {
        const created = reminder({ id: ID(9), ...(body as Partial<Reminder> & { title: string }) });
        store.push(created);
        return [201, { data: created }];
      }
      return [200, { data: store, meta: { today: TODAY } }];
    },
    [`/reminders/${ID(1)}/complete`]: (body, method, url) => {
      if (completeStatus !== 200) return [completeStatus, serverError];
      const r = store.find((x) => x.id === ID(1))!;
      const date = (body as { date?: string } | undefined)?.date ?? url.searchParams.get('date');
      if (method === 'POST') r.doneAt = '2026-12-09T12:00:00.000Z';
      else r.doneAt = null;
      void date;
      return [200, { data: r }];
    },
    [`/reminders/${ID(3)}/complete`]: (body, method, url) => {
      const r = store.find((x) => x.id === ID(3))!;
      if (method === 'POST') {
        const { date } = body as { date: string };
        r.completions = [...new Set([...r.completions, date])];
      } else {
        const date = url.searchParams.get('date');
        r.completions = r.completions.filter((d) => d !== date);
      }
      return [200, { data: r }];
    },
    [`/reminders/${ID(2)}`]: (body, method) => {
      const r = store.find((x) => x.id === ID(2))!;
      if (method === 'DELETE') {
        store = store.filter((x) => x.id !== ID(2));
        return [204];
      }
      Object.assign(r, body);
      return [200, { data: r }];
    },
  });
}

function renderAt(path = '/reminders', retry: number | false = 1) {
  window.history.pushState({}, '', path);
  render(<App retry={retry} />);
  return userEvent.setup();
}

const section = (name: string) => screen.findByRole('region', { name });
const rowOf = (container: HTMLElement, title: string) =>
  within(container).getByText(title).closest('li')!;

beforeEach(() => {
  setAccessToken(null);
  completeStatus = 200;
  store = [
    reminder({ id: ID(1), title: 'Pagar patente', date: '2026-12-05' }),
    reminder({
      id: ID(2),
      title: 'Turno médico',
      date: TODAY,
      time: '09:30',
      notes: 'Llevar estudios',
    }),
    reminder({
      id: ID(3),
      title: 'Tomar agua',
      date: '2026-12-01',
      recurrence: 'daily',
    }),
    reminder({ id: ID(4), title: 'Renovar registro', date: '2027-02-10' }),
    reminder({ id: ID(5), title: 'Ideas de regalo' }),
  ];
});

describe('Recordatorios: listado', () => {
  it('arma las secciones Vencidos / Hoy / Próximos / Sin fecha con "hoy" del server', async () => {
    api();
    renderAt();
    const overdue = await section('Vencidos');
    expect(within(overdue).getByText('Pagar patente')).toBeInTheDocument();
    expect(within(overdue).getByText('Tomar agua')).toBeInTheDocument(); // ayer sin tachar
    const today = await section('Hoy');
    expect(within(today).getByText('Turno médico')).toBeInTheDocument();
    expect(within(today).getByText('Tomar agua')).toBeInTheDocument();
    const upcoming = await section('Próximos');
    expect(within(upcoming).getByText('Tomar agua')).toBeInTheDocument(); // mañana
    expect(within(upcoming).getByText('Renovar registro')).toBeInTheDocument();
    const undated = await section('Sin fecha');
    expect(within(undated).getByText('Ideas de regalo')).toBeInTheDocument();
  });

  it('muestra fecha relativa, hora, recurrencia y notas', async () => {
    api();
    renderAt();
    const today = await section('Hoy');
    const row = rowOf(today, 'Turno médico');
    expect(within(row).getByText('hoy · 09:30')).toBeInTheDocument();
    expect(within(row).getByText('Llevar estudios')).toBeInTheDocument();
    const upcoming = await section('Próximos');
    const water = rowOf(upcoming, 'Tomar agua');
    expect(within(water).getByText('mañana · Todos los días')).toBeInTheDocument();
    const far = rowOf(upcoming, 'Renovar registro');
    expect(within(far).getByText('en 2 meses')).toBeInTheDocument();
    const overdue = await section('Vencidos');
    const old = rowOf(overdue, 'Pagar patente');
    expect(within(old).getByText('hace 4 días')).toBeInTheDocument();
  });

  it('sin recordatorios muestra el estado vacío', async () => {
    store = [];
    api();
    renderAt();
    expect(
      await screen.findByText('Todavía no anotaste nada. Agregá tu primer recordatorio arriba.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Hoy' })).not.toBeInTheDocument();
  });

  it('con recordatorios pero nada para hoy lo dice en Hoy', async () => {
    store = [reminder({ id: ID(5), title: 'Ideas de regalo' })];
    api();
    renderAt();
    const today = await section('Hoy');
    expect(within(today).getByText('No tenés nada para hoy.')).toBeInTheDocument();
  });

  it('si todo está hecho avisa que no hay pendientes', async () => {
    store = [reminder({ id: ID(5), title: 'Hecho', doneAt: '2026-12-01T10:00:00.000Z' })];
    api();
    renderAt();
    expect(await screen.findByText('No tenés nada pendiente.')).toBeInTheDocument();
  });

  it('si falla la carga muestra el error', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk()],
      '/reminders': () => [500, serverError],
    });
    renderAt('/reminders', false);
    expect(
      await screen.findByText('No se pudieron cargar los recordatorios.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});

describe('Recordatorios: check', () => {
  it('un recordatorio único se marca hecho en un toque (sin fecha en el pedido)', async () => {
    const fetchMock = api();
    const u = renderAt();
    const overdue = await section('Vencidos');
    await u.click(within(overdue).getByRole('button', { name: 'Marcar Pagar patente como hecho' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Marcar Pagar patente como hecho' })).toBeNull(),
    );
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith(`/${ID(1)}/complete`))!;
    expect(call[1]!.method).toBe('POST');
    expect(JSON.parse(String(call[1]!.body))).toEqual({});
  });

  it('una ocurrencia recurrente se tacha con su fecha y se destilda con otro toque', async () => {
    const fetchMock = api();
    const u = renderAt();
    const today = await section('Hoy');
    const check = within(today).getByRole('button', { name: 'Marcar Tomar agua como hecho' });
    expect(check).toHaveAttribute('aria-pressed', 'false');
    await u.click(check);
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'Hoy' })).getByRole('button', {
          name: 'Desmarcar Tomar agua',
        }),
      ).toHaveAttribute('aria-pressed', 'true'),
    );
    const post = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith(`/${ID(3)}/complete`) && init?.method === 'POST',
    )!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({ date: TODAY });

    await u.click(
      within(screen.getByRole('region', { name: 'Hoy' })).getByRole('button', {
        name: 'Desmarcar Tomar agua',
      }),
    );
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'Hoy' })).getByRole('button', {
          name: 'Marcar Tomar agua como hecho',
        }),
      ).toHaveAttribute('aria-pressed', 'false'),
    );
    const del = fetchMock.mock.calls.find(
      ([url, init]) =>
        String(url).includes(`/${ID(3)}/complete?date=${TODAY}`) && init?.method === 'DELETE',
    );
    expect(del).toBeDefined();
  });

  it('si el server falla, el check no cambia y muestra el error', async () => {
    completeStatus = 500;
    api();
    const u = renderAt();
    const overdue = await section('Vencidos');
    await u.click(within(overdue).getByRole('button', { name: 'Marcar Pagar patente como hecho' }));
    expect(await screen.findByText('Error interno.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Marcar Pagar patente como hecho' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
});

describe('Recordatorios: alta', () => {
  it('crea una nota con fecha, hora y repetición semanal con días elegidos', async () => {
    const fetchMock = api();
    const u = renderAt();
    await section('Hoy');
    await u.type(screen.getByLabelText('Título'), '  Gimnasio ');
    await u.click(screen.getByRole('button', { name: 'Más opciones' }));
    await u.type(screen.getByLabelText('Fecha'), '2026-12-14');
    await u.type(screen.getByLabelText('Hora'), '18:30');
    await u.selectOptions(screen.getByLabelText('Se repite'), 'weekly');
    await u.click(screen.getByRole('checkbox', { name: 'Lunes' }));
    await u.click(screen.getByRole('checkbox', { name: 'Miércoles' }));
    await u.type(screen.getByLabelText('Notas (opcional)'), 'Rutina A');
    await u.click(screen.getByRole('button', { name: 'Agregar' }));

    await waitFor(() => expect(screen.getByLabelText('Título')).toHaveValue(''));
    const post = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith('/reminders') && init?.method === 'POST',
    )!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({
      title: 'Gimnasio',
      notes: 'Rutina A',
      date: '2026-12-14',
      time: '18:30',
      recurrence: 'weekly',
      weekdays: [1, 3],
    });
  });

  it('con solo el título crea una nota suelta', async () => {
    const fetchMock = api();
    const u = renderAt();
    await section('Hoy');
    await u.type(screen.getByLabelText('Título'), 'Comprar pan');
    await u.click(screen.getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(screen.getByLabelText('Título')).toHaveValue(''));
    const post = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith('/reminders') && init?.method === 'POST',
    )!;
    expect(JSON.parse(String(post[1]!.body))).toEqual({
      title: 'Comprar pan',
      notes: null,
      date: null,
      time: null,
      recurrence: 'none',
      weekdays: null,
    });
  });

  it('muestra los días de la semana solo si se repite cada semana', async () => {
    api();
    const u = renderAt();
    await section('Hoy');
    await u.click(screen.getByRole('button', { name: 'Más opciones' }));
    expect(screen.queryByRole('checkbox', { name: 'Lunes' })).not.toBeInTheDocument();
    await u.selectOptions(screen.getByLabelText('Se repite'), 'weekly');
    expect(screen.getByRole('checkbox', { name: 'Lunes' })).toBeInTheDocument();
    await u.selectOptions(screen.getByLabelText('Se repite'), 'daily');
    expect(screen.queryByRole('checkbox', { name: 'Lunes' })).not.toBeInTheDocument();
  });

  it.each([
    ['sin título', async () => {}, 'El título es obligatorio.'],
    [
      'que se repite sin fecha',
      async (u: ReturnType<typeof userEvent.setup>) => {
        await u.type(screen.getByLabelText('Título'), 'Algo');
        await u.click(screen.getByRole('button', { name: 'Más opciones' }));
        await u.selectOptions(screen.getByLabelText('Se repite'), 'daily');
      },
      'Un recordatorio que se repite necesita fecha de inicio.',
    ],
    [
      'semanal sin días',
      async (u: ReturnType<typeof userEvent.setup>) => {
        await u.type(screen.getByLabelText('Título'), 'Algo');
        await u.click(screen.getByRole('button', { name: 'Más opciones' }));
        await u.type(screen.getByLabelText('Fecha'), '2026-12-14');
        await u.selectOptions(screen.getByLabelText('Se repite'), 'weekly');
      },
      'Elegí al menos un día.',
    ],
    [
      'con hora sin fecha',
      async (u: ReturnType<typeof userEvent.setup>) => {
        await u.type(screen.getByLabelText('Título'), 'Algo');
        await u.click(screen.getByRole('button', { name: 'Más opciones' }));
        await u.type(screen.getByLabelText('Hora'), '10:00');
      },
      'Para elegir una hora, elegí también la fecha.',
    ],
  ])('rechaza %s sin pedir nada al server', async (_name, fill, message) => {
    const fetchMock = api();
    const u = renderAt();
    await section('Hoy');
    await fill(u);
    await u.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => String(url).endsWith('/reminders') && init?.method === 'POST',
      ),
    ).toBe(false);
  });
});

describe('Recordatorios: edición y borrado', () => {
  it('edita un recordatorio con el mismo formulario y manda todos los campos', async () => {
    const fetchMock = api();
    const u = renderAt();
    const today = await section('Hoy');
    await u.click(within(today).getByRole('button', { name: 'Editar Turno médico' }));
    const form = screen.getByRole('form', { name: 'Editar Turno médico' });
    const title = within(form).getByLabelText('Título');
    expect(title).toHaveValue('Turno médico');
    expect(within(form).getByLabelText('Hora')).toHaveValue('09:30');
    await u.clear(title);
    await u.type(title, 'Turno dentista');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.queryByRole('form', { name: /Editar/ })).toBeNull());
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(String(patch[0])).toContain(`/reminders/${ID(2)}`);
    expect(JSON.parse(String(patch[1]!.body))).toEqual({
      title: 'Turno dentista',
      notes: 'Llevar estudios',
      date: TODAY,
      time: '09:30',
      recurrence: 'none',
      weekdays: null,
    });
    expect(await screen.findByText('Turno dentista')).toBeInTheDocument();
  });

  it('Cancelar la edición no manda nada', async () => {
    const fetchMock = api();
    const u = renderAt();
    const today = await section('Hoy');
    await u.click(within(today).getByRole('button', { name: 'Editar Turno médico' }));
    await u.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('form', { name: /Editar/ })).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });

  it('eliminar pide confirmación: Cancelar no borra y Confirmar sí', async () => {
    const fetchMock = api();
    const u = renderAt();
    const today = await section('Hoy');
    await u.click(within(today).getByRole('button', { name: 'Eliminar Turno médico' }));
    await u.click(within(today).getByRole('button', { name: 'Cancelar' }));
    expect(within(today).getByText('Turno médico')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);

    await u.click(within(today).getByRole('button', { name: 'Eliminar Turno médico' }));
    await u.click(within(today).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.queryByText('Turno médico')).not.toBeInTheDocument());
    const del = fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE')!;
    expect(String(del[0])).toContain(`/reminders/${ID(2)}`);
  });

  it('editar un recordatorio recurrente abre un solo formulario en la sección elegida (MED-18)', async () => {
    api();
    const u = renderAt();
    const today = await section('Hoy');
    await u.click(within(today).getByRole('button', { name: 'Editar Tomar agua' }));
    expect(screen.getAllByRole('form', { name: 'Editar Tomar agua' })).toHaveLength(1);
    const upcoming = await section('Próximos');
    expect(within(upcoming).queryByRole('form', { name: 'Editar Tomar agua' })).toBeNull();
  });

  it('se recupera tras un corte de red al tildar un recordatorio (TST-063)', async () => {
    let fail = true;
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk()],
      '/reminders': () => [200, { data: store, meta: { today: TODAY } }],
      [`/reminders/${ID(1)}/complete`]: () => {
        if (fail) throw new TypeError('Failed to fetch');
        const r = store.find((x) => x.id === ID(1))!;
        r.doneAt = '2026-12-09T12:00:00.000Z';
        return [200, { data: r }];
      },
    });
    const u = renderAt();
    const overdue = await section('Vencidos');
    await u.click(within(overdue).getByRole('button', { name: 'Marcar Pagar patente como hecho' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo conectar con el servidor.',
    );

    fail = false;
    await u.click(within(overdue).getByRole('button', { name: 'Marcar Pagar patente como hecho' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Marcar Pagar patente como hecho' })).toBeNull(),
    );
  });
});

describe('Recordatorios: módulo', () => {
  it('aparece en el sidebar y en Módulos', async () => {
    api();
    renderAt('/modules');
    expect(await screen.findByRole('switch', { name: 'Recordatorios' })).toBeChecked();
    const nav = screen.getAllByRole('navigation')[0]!;
    expect(within(nav).getByRole('link', { name: 'Recordatorios' })).toHaveAttribute(
      'href',
      '/reminders',
    );
  });

  it('desactivado: no está en el sidebar y la ruta redirige a Módulos', async () => {
    api({ reminders: false });
    renderAt('/reminders');
    await waitFor(() => expect(window.location.pathname).toBe('/modules'));
    expect(screen.queryByRole('link', { name: 'Recordatorios' })).not.toBeInTheDocument();
  });
});
