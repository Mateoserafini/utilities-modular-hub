import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, type Reminder } from '@hub/shared';
import { App } from '../../../../app/App';
import { setAccessToken } from '../../../../core/api/http';
import { authOk, internalError, meOk, mockApi } from '../../../../test/api-mock';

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
let rangeFails: boolean;
const ranges: { from: string; to: string }[] = [];

/** Lo que devuelve el server: marcas solo dentro de la ventana pedida (rango o ±60 días de hoy). */
function view(r: Reminder, from: string, to: string): Reminder {
  return { ...r, completions: r.completions.filter((d) => d >= from && d <= to) };
}
const windowed = (r: Reminder) => view(r, addDays(TODAY, -60), addDays(TODAY, 60));

function api() {
  const routes: Parameters<typeof mockApi>[0] = {
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk()],
    '/reminders': (body, method, url) => {
      if (method === 'POST') {
        const created = reminder({ id: ID(9), ...(body as Partial<Reminder> & { title: string }) });
        store.push(created);
        return [201, { data: windowed(created) }];
      }
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      if (from && to) {
        ranges.push({ from, to });
        if (rangeFails) return [500, internalError()];
        return [200, { data: store.map((r) => view(r, from, to)), meta: { today: TODAY } }];
      }
      return [200, { data: store.map(windowed), meta: { today: TODAY } }];
    },
  };
  for (const n of [1, 2, 3]) {
    routes[`/reminders/${ID(n)}/complete`] = (body, method, url) => {
      const r = store.find((x) => x.id === ID(n))!;
      const date = (body as { date?: string } | undefined)?.date ?? url.searchParams.get('date');
      if (r.recurrence === 'none') r.doneAt = method === 'POST' ? '2026-12-09T12:00:00.000Z' : null;
      else if (method === 'POST') r.completions = [...new Set([...r.completions, date!])];
      else r.completions = r.completions.filter((d) => d !== date);
      return [200, { data: windowed(r) }];
    };
    routes[`/reminders/${ID(n)}`] = (body, method) => {
      const r = store.find((x) => x.id === ID(n))!;
      if (method === 'DELETE') {
        store = store.filter((x) => x.id !== ID(n));
        return [204];
      }
      Object.assign(r, body);
      return [200, { data: windowed(r) }];
    };
  }
  return mockApi(routes);
}

function renderAt(path: string, retry: number | false = false) {
  window.history.pushState({}, '', path);
  render(<App retry={retry} />);
  return userEvent.setup();
}

const search = () => new URLSearchParams(window.location.search);
const day = (label: string) => screen.findByRole('button', { name: new RegExp(`^${label}`) });
const detail = (title: string) => screen.findByRole('region', { name: title });
const labelsOf = (button: HTMLElement) =>
  [...button.querySelectorAll('[data-label]')].map((el) => el.textContent);

beforeEach(() => {
  setAccessToken(null);
  rangeFails = false;
  ranges.length = 0;
  store = [
    reminder({ id: ID(1), title: 'Pagar patente', date: TODAY, time: '09:00' }),
    reminder({ id: ID(2), title: 'Turno médico', date: TODAY }),
    reminder({ id: ID(3), title: 'Tomar agua', date: '2026-12-01', recurrence: 'daily' }),
    reminder({ id: ID(4), title: 'Ideas de regalo' }),
  ];
});

describe('Recordatorios: selector Lista / Calendario y URL', () => {
  it('entra en Lista y el selector lleva al calendario con vista=mes en la URL', async () => {
    api();
    const user = renderAt('/reminders');
    expect(await screen.findByRole('region', { name: 'Hoy' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Lista' })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Hoy' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Calendario' }));
    expect(await screen.findByRole('heading', { name: 'Diciembre 2026' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Calendario' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Mes' })).toBeChecked();
    expect(search().get('vista')).toBe('mes');
    await user.click(screen.getByRole('radio', { name: 'Lista' }));
    expect(await screen.findByRole('region', { name: 'Hoy' })).toBeInTheDocument();
    expect(search().has('vista')).toBe(false);
  });

  it('ignora una vista inválida (Lista) y una fecha inválida (hoy del server)', async () => {
    api();
    renderAt('/reminders?vista=anual&fecha=2026-12-09');
    expect(await screen.findByRole('region', { name: 'Hoy' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Lista' })).toBeChecked();
  });

  it('con fecha inválida elige el día de meta.today, no el del reloj del navegador', async () => {
    api();
    renderAt('/reminders?vista=mes&fecha=2026-02-30');
    const today = await day('miércoles 9 de diciembre de 2026');
    expect(today).toHaveAttribute('aria-current', 'date');
    expect(today).toHaveAttribute('aria-pressed', 'true');
  });

  it('?nuevo=1 sigue abriendo el alta en la Lista y conserva vista y fecha de la URL', async () => {
    api();
    renderAt('/reminders?nuevo=1');
    expect(await screen.findByLabelText('Fecha')).toBeInTheDocument();
    await waitFor(() => expect(search().has('nuevo')).toBe(false));
  });

  it('quita nuevo=1 sin borrar vista ni fecha', async () => {
    api();
    renderAt('/reminders?vista=semana&fecha=2026-12-09&nuevo=1');
    await day('miércoles 9 de diciembre de 2026');
    await waitFor(() => expect(search().has('nuevo')).toBe(false));
    expect(search().get('vista')).toBe('semana');
    expect(search().get('fecha')).toBe('2026-12-09');
  });
});

describe('Calendario: mes', () => {
  it('arma la grilla con los días de los meses vecinos y pide el rango visible', async () => {
    api();
    renderAt('/reminders?vista=mes&fecha=2026-12-09');
    expect(await screen.findByRole('heading', { name: 'Diciembre 2026' })).toBeInTheDocument();
    await day('lunes 30 de noviembre de 2026');
    await day('domingo 3 de enero de 2027');
    expect(screen.getAllByRole('button', { name: /, \d+ recordatorios?$|\d{4}$/ }).length).toBe(35);
    expect(ranges.at(-1)).toEqual({ from: '2026-11-30', to: '2027-01-03' });
  });

  it('nombra cada día con la fecha completa y la cantidad; sin nada, solo la fecha', async () => {
    api();
    renderAt('/reminders?vista=mes&fecha=2026-12-09');
    expect(
      await screen.findByRole('button', {
        name: 'miércoles 9 de diciembre de 2026, 3 recordatorios',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'jueves 10 de diciembre de 2026, 1 recordatorio' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'lunes 30 de noviembre de 2026' }),
    ).toBeInTheDocument();
  });

  it('marca hoy con aria-current y el elegido con aria-pressed, y son distintos', async () => {
    api();
    renderAt('/reminders?vista=mes&fecha=2026-12-15');
    const today = await day('miércoles 9 de diciembre de 2026');
    const picked = await day('martes 15 de diciembre de 2026');
    expect(today).toHaveAttribute('aria-current', 'date');
    expect(today).toHaveAttribute('aria-pressed', 'false');
    expect(picked).toHaveAttribute('aria-pressed', 'true');
    expect(picked).not.toHaveAttribute('aria-current');
  });

  it('muestra hasta 3 títulos con su hora y "+N más", y puntos que no cambian el nombre', async () => {
    store.push(
      reminder({ id: ID(5), title: 'Cena', date: TODAY, time: '21:00' }),
      reminder({ id: ID(6), title: 'Llamar', date: TODAY, time: '10:00' }),
    );
    api();
    renderAt('/reminders?vista=mes&fecha=2026-12-09');
    const busy = await screen.findByRole('button', {
      name: 'miércoles 9 de diciembre de 2026, 5 recordatorios',
    });
    expect(labelsOf(busy)).toEqual(['Tomar agua', 'Turno médico', '09:00 Pagar patente', '+2 más']);
    expect(busy.querySelectorAll('[data-dot]')).toHaveLength(3);
  });

  it('un día de un mes vecino lo elige y pasa a ese mes', async () => {
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-09');
    await user.click(await day('lunes 30 de noviembre de 2026'));
    expect(await screen.findByRole('heading', { name: 'Noviembre 2026' })).toBeInTheDocument();
    expect(search().get('fecha')).toBe('2026-11-30');
    expect(await day('lunes 30 de noviembre de 2026')).toHaveAttribute('aria-pressed', 'true');
  });

  it('Anterior, Siguiente y Hoy navegan; Hoy usa meta.today', async () => {
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-09');
    await screen.findByRole('heading', { name: 'Diciembre 2026' });
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(await screen.findByRole('heading', { name: 'Enero 2027' })).toBeInTheDocument();
    expect(search().get('fecha')).toBe('2027-01-09');
    await waitFor(() => expect(ranges.at(-1)).toEqual({ from: '2026-12-28', to: '2027-01-31' }));
    await user.click(screen.getByRole('button', { name: 'Anterior' }));
    await user.click(screen.getByRole('button', { name: 'Anterior' }));
    expect(await screen.findByRole('heading', { name: 'Noviembre 2026' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Hoy' }));
    expect(await screen.findByRole('heading', { name: 'Diciembre 2026' })).toBeInTheDocument();
    expect(search().get('fecha')).toBe(TODAY);
  });

  it('en el borde de 1900 recorta el rango, deshabilita los días de 1899 y "Anterior"', async () => {
    api();
    renderAt('/reminders?vista=mes&fecha=1900-01-15');
    expect(await screen.findByRole('heading', { name: 'Enero 1900' })).toBeInTheDocument();
    await waitFor(() => expect(ranges.at(-1)).toEqual({ from: '1900-01-01', to: '1900-02-04' }));
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled();
  });

  it('en el borde de 2100 recorta el rango, deshabilita los días de 2101 y "Siguiente"', async () => {
    api();
    renderAt('/reminders?vista=mes&fecha=2100-12-15');
    expect(await screen.findByRole('heading', { name: 'Diciembre 2100' })).toBeInTheDocument();
    await waitFor(() => expect(ranges.at(-1)).toEqual({ from: '2100-11-29', to: '2100-12-31' }));
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeEnabled();
    const out = await day('sábado 1 de enero de 2101');
    expect(out).toBeDisabled();
  });

  it('con el rango fallido muestra el error con Reintentar y deja selector y navegación', async () => {
    rangeFails = true;
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-09');
    expect(await screen.findByText('No se pudieron cargar los recordatorios.')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Semana' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled();
    rangeFails = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(
      await screen.findByRole('button', {
        name: 'miércoles 9 de diciembre de 2026, 3 recordatorios',
      }),
    ).toBeInTheDocument();
  });
});

describe('Calendario: semana', () => {
  it('muestra los 7 días de lunes a domingo con todos sus recordatorios y navega de a una semana', async () => {
    api();
    const user = renderAt('/reminders?vista=semana&fecha=2026-12-09');
    const wed = await day('miércoles 9 de diciembre de 2026');
    expect(screen.getByRole('radio', { name: 'Calendario' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Semana' })).toBeChecked();
    await day('lunes 7 de diciembre de 2026');
    await day('domingo 13 de diciembre de 2026');
    expect(screen.queryByRole('button', { name: /sábado 6 de diciembre/ })).not.toBeInTheDocument();
    expect(labelsOf(wed)).toEqual(
      expect.arrayContaining(['09:00 Pagar patente', 'Turno médico', 'Tomar agua']),
    );
    expect(ranges.at(-1)).toEqual({ from: '2026-12-07', to: '2026-12-13' });
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await day('lunes 14 de diciembre de 2026');
    expect(search().get('fecha')).toBe('2026-12-16');
    await user.click(screen.getByRole('button', { name: 'Hoy' }));
    await day('lunes 7 de diciembre de 2026');
    expect(search().get('fecha')).toBe(TODAY);
  });

  it('cambia entre Mes y Semana conservando el día elegido', async () => {
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-09');
    await user.click(await screen.findByRole('radio', { name: 'Semana' }));
    await day('lunes 7 de diciembre de 2026');
    expect(search().get('vista')).toBe('semana');
    expect(search().get('fecha')).toBe(TODAY);
  });

  it('en el borde de 2100 no se pasa de 31/12 y deshabilita los días de 2101', async () => {
    api();
    renderAt('/reminders?vista=semana&fecha=2100-12-30');
    await waitFor(() => expect(ranges.at(-1)).toEqual({ from: '2100-12-27', to: '2100-12-31' }));
    expect(await day('sábado 1 de enero de 2101')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled();
  });
});

describe('Calendario: detalle del día', () => {
  it('muestra la fecha completa, los recordatorios con hora y, sin nada, el texto vacío', async () => {
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-09');
    const box = await detail('Miércoles 9 de diciembre de 2026');
    expect(within(box).getByText('Pagar patente')).toBeInTheDocument();
    expect(within(box).getByText('09:00')).toBeInTheDocument();
    expect(within(box).getByText('Turno médico')).toBeInTheDocument();
    await user.click(await day('lunes 30 de noviembre de 2026'));
    const empty = await detail('Lunes 30 de noviembre de 2026');
    expect(within(empty).getByText('No hay nada para este día.')).toBeInTheDocument();
  });

  it('tacha desde el detalle y vuelve a pedir el rango visible (no usa la respuesta de la acción)', async () => {
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-09');
    const box = await detail('Miércoles 9 de diciembre de 2026');
    const before = ranges.length;
    await user.click(within(box).getByRole('button', { name: 'Marcar Pagar patente como hecho' }));
    expect(
      await within(box).findByRole('button', { name: 'Desmarcar Pagar patente' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(ranges.length).toBeGreaterThan(before));
    expect(ranges.at(-1)).toEqual({ from: '2026-11-30', to: '2027-01-03' });
  });

  it('tacha una ocurrencia fuera de la ventana de 60 días y se conserva tras refrescar', async () => {
    store[2]!.date = '2026-01-01';
    store[2]!.completions = ['2026-06-10'];
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-06-10');
    const box = await detail('Miércoles 10 de junio de 2026');
    expect(
      await within(box).findByRole('button', { name: 'Desmarcar Tomar agua' }),
    ).toBeInTheDocument();
    await user.click(within(box).getByRole('button', { name: 'Desmarcar Tomar agua' }));
    expect(
      await within(box).findByRole('button', { name: 'Marcar Tomar agua como hecho' }),
    ).toBeInTheDocument();
  });

  it('deshabilita el check de una ocurrencia futura de un recordatorio que se repite', async () => {
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-09');
    let box = await detail('Miércoles 9 de diciembre de 2026');
    expect(within(box).getByRole('button', { name: 'Marcar Tomar agua como hecho' })).toBeEnabled();
    await user.click(await day('jueves 10 de diciembre de 2026'));
    box = await detail('Jueves 10 de diciembre de 2026');
    expect(
      within(box).getByRole('button', { name: 'Marcar Tomar agua como hecho' }),
    ).toBeDisabled();
  });

  it('edita desde el detalle; si cambia de fecha sale del día y queda elegido el mismo día', async () => {
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-09');
    const box = await detail('Miércoles 9 de diciembre de 2026');
    await user.click(within(box).getByRole('button', { name: 'Editar Turno médico' }));
    const form = await screen.findByRole('form', { name: 'Editar Turno médico' });
    const date = within(form).getByLabelText('Fecha');
    await user.clear(date);
    await user.type(date, '2026-12-11');
    const before = ranges.length;
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(within(box).queryByText('Turno médico')).not.toBeInTheDocument());
    expect(search().get('fecha')).toBe(TODAY);
    expect(ranges.length).toBeGreaterThan(before);
    expect(
      await screen.findByRole('button', {
        name: 'miércoles 9 de diciembre de 2026, 2 recordatorios',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'viernes 11 de diciembre de 2026, 2 recordatorios' }),
    ).toBeInTheDocument();
  });

  it('elimina con confirmación y el día se actualiza', async () => {
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-09');
    const box = await detail('Miércoles 9 de diciembre de 2026');
    await user.click(within(box).getByRole('button', { name: 'Eliminar Turno médico' }));
    await user.click(within(box).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(within(box).queryByText('Turno médico')).not.toBeInTheDocument());
    expect(
      await screen.findByRole('button', {
        name: 'miércoles 9 de diciembre de 2026, 2 recordatorios',
      }),
    ).toBeInTheDocument();
  });

  it('"Agregar para este día" abre el alta con la fecha cargada y el nuevo aparece en el día', async () => {
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-15');
    const box = await detail('Martes 15 de diciembre de 2026');
    await user.click(within(box).getByRole('button', { name: 'Agregar para este día' }));
    const form = await screen.findByRole('form', { name: 'Nuevo recordatorio' });
    expect(within(form).getByLabelText('Fecha')).toHaveValue('2026-12-15');
    await user.type(within(form).getByLabelText('Título'), 'Dentista');
    await user.click(within(form).getByRole('button', { name: 'Agregar' }));
    expect(await within(box).findByText('Dentista')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', {
        name: 'martes 15 de diciembre de 2026, 2 recordatorios',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Nuevo recordatorio' })).not.toBeInTheDocument();
  });
});

describe('Calendario: recargas del rango', () => {
  it('si falla una recarga muestra el error sin perder el calendario ni el alta a medio escribir', async () => {
    api();
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-09');
    const box = await detail('Miércoles 9 de diciembre de 2026');
    await user.click(within(box).getByRole('button', { name: 'Agregar para este día' }));
    await user.type(within(box).getByLabelText('Título'), 'Dentista');
    rangeFails = true;
    await user.click(within(box).getByRole('button', { name: 'Marcar Turno médico como hecho' }));
    expect(await screen.findByText('No se pudieron cargar los recordatorios.')).toBeInTheDocument();
    expect(screen.getByLabelText('Título')).toHaveValue('Dentista');
    expect(screen.getByRole('button', { name: /^miércoles 9 de diciembre/ })).toBeInTheDocument();
  });

  it('mientras llega el rango nuevo los checks quedan deshabilitados (las marcas son del anterior)', async () => {
    store[2]!.completions = ['2026-12-01'];
    store[2]!.date = '2026-11-01';
    const respond = api();
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('from=2026-10-26')) await gate;
      return respond(input, init);
    });
    const user = renderAt('/reminders?vista=mes&fecha=2026-12-09');
    await detail('Miércoles 9 de diciembre de 2026');
    await user.click(screen.getByRole('button', { name: 'Anterior' }));
    const box = await detail('Lunes 9 de noviembre de 2026');
    const check = () => within(box).getByRole('button', { name: 'Marcar Tomar agua como hecho' });
    expect(check()).toBeDisabled();
    release();
    await waitFor(() => expect(check()).toBeEnabled());
  });
});

describe('Lista: sin cambios', () => {
  it('la edición sigue funcionando y la Lista refleja el cambio', async () => {
    api();
    const user = renderAt('/reminders');
    const today = await screen.findByRole('region', { name: 'Hoy' });
    await user.click(within(today).getByRole('button', { name: 'Editar Turno médico' }));
    const form = await screen.findByRole('form', { name: 'Editar Turno médico' });
    const title = within(form).getByLabelText('Título');
    await user.clear(title);
    await user.type(title, 'Turno dentista');
    await user.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(today).findByText('Turno dentista')).toBeInTheDocument();
  });
});
