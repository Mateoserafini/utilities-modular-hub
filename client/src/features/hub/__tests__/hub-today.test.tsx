import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupSummary, Habit, Reminder } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { formatMoney } from '../../../core/utils/money';
import { authOk, emptyReport, internalError, meOk, mockApi, user } from '../../../test/api-mock';

const TODAY = '2026-12-09';
const YESTERDAY = '2026-12-08';
const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const CLOSED_KEY = `hub:first-steps-closed:${user.id}`;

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

function habit(n: number, name: string, partial: Partial<Habit> = {}): Habit {
  return {
    id: id(n),
    name,
    groupName: null,
    icon: 'book-open',
    color: '#1d786e',
    frequencyType: 'daily',
    targetDays: null,
    doneToday: false,
    week: [{ date: TODAY, done: false, target: true }],
    currentStreak: 2,
    bestStreak: 5,
    ...partial,
  };
}

const group = (n: number, name: string, ars: string, usd = '0.00'): GroupSummary => ({
  id: id(n),
  name,
  isAdmin: false,
  memberCount: 2,
  net: { ARS: ars, USD: usd },
});

interface Options {
  modules?: Parameters<typeof meOk>[0];
  reminders?: Reminder[];
  habits?: Habit[];
  groups?: GroupSummary[];
  devices?: number;
  /** Meses (`YYYY-MM`) con un gasto; por defecto ninguno. */
  spent?: (month: string) => boolean;
  fail?: Partial<Record<'reminders' | 'habits' | 'groups' | 'devices' | 'report', boolean>>;
}

function api(options: Options = {}) {
  const reminders = options.reminders ?? [];
  const habits = options.habits ?? [];
  const fail = { ...options.fail };
  const completed: { id: string; method: string; body: unknown; date: string | null }[] = [];
  const toggleRoutes = Object.fromEntries(
    reminders.map((r) => [
      `/reminders/${r.id}/complete`,
      (body: unknown, method: string, url: URL): [number, unknown] => {
        const date = (body as { date?: string } | undefined)?.date ?? url.searchParams.get('date');
        completed.push({ id: r.id, method, body, date });
        const index = reminders.findIndex((x) => x.id === r.id);
        const current = reminders[index]!;
        const done = method === 'POST';
        reminders[index] = date
          ? {
              ...current,
              completions: done
                ? [...current.completions, date]
                : current.completions.filter((d) => d !== date),
            }
          : { ...current, doneAt: done ? `${TODAY}T12:00:00.000Z` : null };
        return [200, { data: reminders[index] }];
      },
    ]),
  );
  const spent = options.spent ?? (() => false);
  const fn = mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk(options.modules)],
    '/expenses/reports/monthly': (_body, _method, url) => {
      if (fail.report) return [500, internalError()];
      const month = url.searchParams.get('month')!;
      const report = emptyReport(month);
      return [
        200,
        spent(month)
          ? { data: { ...report.data, expense: '12500.00', balance: '-12500.00' } }
          : report,
      ];
    },
    '/habits': () =>
      fail.habits ? [500, internalError()] : [200, { data: habits, meta: { date: TODAY } }],
    '/reminders': () =>
      fail.reminders ? [500, internalError()] : [200, { data: reminders, meta: { today: TODAY } }],
    '/groups': () => (fail.groups ? [500, internalError()] : [200, { data: options.groups ?? [] }]),
    '/notifications/subscriptions': () =>
      fail.devices
        ? [500, internalError()]
        : [
            200,
            {
              data: Array.from({ length: options.devices ?? 0 }, (_, i) => ({
                id: id(80 + i),
                label: 'Chrome en Android',
                createdAt: `${TODAY}T10:00:00.000Z`,
                lastSuccessAt: null,
                endpointHash: 'a'.repeat(64),
              })),
            },
          ],
    ...toggleRoutes,
  });
  const requested = (path: string) => fn.mock.calls.filter(([u]) => String(u).includes(path));
  return { fn, fail, completed, requested };
}

function renderHub() {
  window.history.pushState({}, '', '/');
  const view = render(<App retry={false} />);
  return { ...view, u: userEvent.setup() };
}

const money = (amount: string, currency = 'ARS') =>
  formatMoney(amount, currency).replace(/\s/g, ' ');

const hoy = () => screen.findByRole('region', { name: 'Hoy' });

/** Los nombres de los checks de Hoy, en orden de lectura. */
const checks = (region: HTMLElement) =>
  within(region)
    .getAllByRole('button', { name: /^(Marcar|Desmarcar) / })
    .map((b) => b.getAttribute('aria-label'));

const day = () => [
  reminder({ id: id(1), title: 'Sin hora', date: TODAY }),
  reminder({ id: id(2), title: 'Tarde', date: TODAY, time: '15:30' }),
  reminder({ id: id(3), title: 'Temprano', date: TODAY, time: '10:00' }),
  reminder({ id: id(4), title: 'Pagar la luz', date: '2026-12-07' }),
];

beforeEach(() => {
  setAccessToken(null);
  localStorage.clear();
});

describe('Hoy: una sola lista', () => {
  it('pone los vencidos arriba, después por hora, sin hora y los hábitos que tocan hoy', async () => {
    api({
      reminders: day(),
      habits: [
        habit(11, 'Leer'),
        habit(12, 'Gym', { week: [{ date: TODAY, done: false, target: false }] }),
        habit(13, 'Agua', { doneToday: true }),
      ],
    });
    renderHub();
    const region = await hoy();
    await within(region).findByText('Leer');
    await within(region).findByText('Temprano');
    expect(checks(region)).toEqual([
      'Marcar Pagar la luz como hecho',
      'Marcar Temprano como hecho',
      'Marcar Tarde como hecho',
      'Marcar Sin hora como hecho',
      'Marcar Leer como hecho hoy',
      'Desmarcar Agua de hoy',
    ]);
    expect(within(region).getByText('1 de 6 hechos')).toBeInTheDocument();
    const late = within(region).getByRole('list', { name: /vencido/ });
    expect(within(late).getByText('Pagar la luz')).toBeInTheDocument();
    expect(within(late).getByText('Hace 2 días')).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: '1 vencido' })).toHaveAttribute(
      'href',
      '/reminders',
    );
  });

  it('tachar un vencido que se repite marca esa ocurrencia y no la de hoy; queda tachado y se puede destildar', async () => {
    const { completed } = api({
      reminders: [
        reminder({
          id: id(5),
          title: 'Regar',
          date: '2026-12-02',
          recurrence: 'daily',
          completions: [
            '2026-12-02',
            '2026-12-03',
            '2026-12-04',
            '2026-12-05',
            '2026-12-06',
            '2026-12-07',
          ],
        }),
      ],
    });
    const { u } = renderHub();
    const region = await hoy();
    const late = await within(region).findByRole('list', { name: /vencido/ });
    expect(within(late).getByText('Ayer · Todos los días')).toBeInTheDocument();
    await u.click(within(late).getByRole('button', { name: 'Marcar Regar como hecho' }));
    const undo = await within(late).findByRole('button', { name: 'Desmarcar Regar' });
    expect(completed).toEqual([
      expect.objectContaining({ method: 'POST', date: YESTERDAY, id: id(5) }),
    ]);
    // La de hoy sigue sin hacer, y el contador suma la que se tachó.
    expect(
      within(region).getByRole('button', { name: 'Marcar Regar como hecho' }),
    ).toBeInTheDocument();
    expect(within(region).getByText('1 de 2 hechos')).toBeInTheDocument();

    await waitFor(() => expect(undo).toBeEnabled());
    await u.click(undo);
    await within(late).findByRole('button', { name: 'Marcar Regar como hecho' });
    expect(completed[1]).toEqual(
      expect.objectContaining({ method: 'DELETE', date: YESTERDAY, id: id(5) }),
    );
    expect(within(region).getByText('0 de 2 hechos')).toBeInTheDocument();
  });

  it('un vencido único tachado queda en su lugar y cuenta como hecho', async () => {
    const { completed } = api({ reminders: day() });
    const { u } = renderHub();
    const region = await hoy();
    await u.click(
      await within(region).findByRole('button', { name: 'Marcar Pagar la luz como hecho' }),
    );
    await within(region).findByRole('button', { name: 'Desmarcar Pagar la luz' });
    expect(completed).toEqual([expect.objectContaining({ method: 'POST', date: null })]);
    expect(checks(region)[0]).toBe('Desmarcar Pagar la luz');
    expect(within(region).getByText('1 de 4 hechos')).toBeInTheDocument();
  });

  it('el error al tachar se muestra en esa fila', async () => {
    const { fn } = api({ reminders: day() });
    const { u } = renderHub();
    const region = await hoy();
    const check = await within(region).findByRole('button', {
      name: 'Marcar Temprano como hecho',
    });
    fn.mockImplementationOnce(
      async () =>
        new Response(JSON.stringify(internalError('No se pudo tachar.')), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    await u.click(check);
    expect(await within(check.closest('li')!).findByRole('alert')).toHaveTextContent(
      'No se pudo tachar.',
    );
  });

  it.each([
    ['habits', 'No se pudieron cargar los hábitos.', 'Temprano', 'Leer'],
    ['reminders', 'No se pudieron cargar los recordatorios.', 'Leer', 'Temprano'],
  ] as const)(
    'si fallan %s muestra lo demás, sin contador, y "Reintentar" lo recupera',
    async (source, message, loaded, recovered) => {
      const { fail } = api({
        reminders: day(),
        habits: [habit(11, 'Leer')],
        fail: { [source]: true },
      });
      const { u } = renderHub();
      const region = await hoy();
      expect(await within(region).findByRole('alert')).toHaveTextContent(message);
      expect(await within(region).findByText(loaded)).toBeInTheDocument();
      expect(within(region).queryByText(/hechos$/)).not.toBeInTheDocument();
      fail[source] = false;
      await u.click(within(region).getByRole('button', { name: 'Reintentar' }));
      expect(await within(region).findByText(recovered)).toBeInTheDocument();
      expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
      expect(within(region).getByText(/de 5 hechos$/)).toBeInTheDocument();
    },
  );

  it('mientras falta una fuente muestra la otra con un esqueleto, sin contador ni vacío', async () => {
    const { fn } = api({ reminders: day(), habits: [habit(11, 'Leer')] });
    const original = fn.getMockImplementation()!;
    fn.mockImplementation((input, init) =>
      String(input).endsWith('/habits') ? new Promise<Response>(() => {}) : original(input, init),
    );
    renderHub();
    const region = await hoy();
    await within(region).findByText('Temprano');
    expect(within(region).getByRole('status')).toHaveTextContent('Cargando…');
    expect(within(region).queryByText(/hechos$/)).not.toBeInTheDocument();
    expect(within(region).queryByText(/Hoy no tenés nada/)).not.toBeInTheDocument();
  });

  it('sin nada para hoy ofrece crear solo lo de los módulos activos', async () => {
    api({ modules: { reminders: false } });
    renderHub();
    const region = await hoy();
    expect(
      await within(region).findByText('Hoy no tenés nada anotado. Lo que sumes aparece acá.'),
    ).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: 'Crear un hábito' })).toHaveAttribute(
      'href',
      '/habits',
    );
    await waitFor(() =>
      expect(
        within(region).queryByRole('link', { name: 'Crear un recordatorio' }),
      ).not.toBeInTheDocument(),
    );
    expect(within(region).queryByText(/hechos$/)).not.toBeInTheDocument();
  });

  it('el encabezado saluda con la fecha de hoy', async () => {
    api();
    renderHub();
    const greeting = await screen.findByText('Hola, Ana');
    expect(greeting.textContent).toMatch(/^Hola, Ana · \p{L}+ \d{1,2} de \p{L}+$/u);
  });
});

describe('Grupos en el Resumen', () => {
  it('suma lo que me deben y lo que debo por moneda, sin float, y lista los grupos', async () => {
    api({
      groups: [
        group(21, 'Viaje', '0.10', '-45.00'),
        group(22, 'Casa', '0.20'),
        group(23, 'Asado', '-1000.05'),
      ],
    });
    renderHub();
    const region = await screen.findByRole('region', { name: 'Grupos' });
    expect(await within(region).findByText(`Te deben ${money('0.30')}`)).toBeInTheDocument();
    expect(within(region).getByText(`Debés ${money('1000.05')}`)).toBeInTheDocument();
    expect(within(region).getByText(`Debés ${money('45.00', 'USD')}`)).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: /^Viaje/ })).toHaveAttribute(
      'href',
      `/groups/${id(21)}`,
    );
    expect(within(region).getByRole('link', { name: 'Grupos' })).toHaveAttribute('href', '/groups');
    expect(within(region).getByRole('link', { name: /^Asado/ })).toBeInTheDocument();
  });

  it('con todo en cero dice que está al día', async () => {
    api({ groups: [group(21, 'Viaje', '0.00')] });
    renderHub();
    const region = await screen.findByRole('region', { name: 'Grupos' });
    expect(await within(region).findByText('Estás al día')).toBeInTheDocument();
  });

  it('sin grupos invita a crear uno', async () => {
    api();
    renderHub();
    const region = await screen.findByRole('region', { name: 'Grupos' });
    expect(await within(region).findByRole('link', { name: 'Crear un grupo' })).toHaveAttribute(
      'href',
      '/groups',
    );
  });

  it('si fallan, avisa y "Reintentar" los recupera', async () => {
    const { fail } = api({ groups: [group(21, 'Viaje', '5.00')], fail: { groups: true } });
    const { u } = renderHub();
    const region = await screen.findByRole('region', { name: 'Grupos' });
    expect(await within(region).findByRole('alert')).toHaveTextContent(
      'No se pudieron cargar tus grupos.',
    );
    fail.groups = false;
    await u.click(within(region).getByRole('button', { name: 'Reintentar' }));
    expect(await within(region).findByText(`Te deben ${money('5.00')}`)).toBeInTheDocument();
  });

  it('con el módulo apagado no hay sección', async () => {
    api({ modules: { groups: false } });
    renderHub();
    await screen.findByRole('region', { name: 'Gastos del mes' });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Grupos' })).not.toBeInTheDocument(),
    );
  });

  it('en la demo explica que no está y no pide grupos', async () => {
    const demo = { demoExpiresAt: new Date(Date.now() + 3_600_000).toISOString() };
    const { fn, requested } = api({ modules: { user: demo } });
    const original = fn.getMockImplementation()!;
    fn.mockImplementation((input, init) =>
      String(input).endsWith('/auth/refresh')
        ? Promise.resolve(
            new Response(
              JSON.stringify({ data: { user: { ...user, ...demo }, accessToken: 't' } }),
              {
                headers: { 'Content-Type': 'application/json' },
              },
            ),
          )
        : original(input, init),
    );
    renderHub();
    const region = await screen.findByRole('region', { name: 'Grupos' });
    expect(region).toHaveTextContent(
      'Grupos no está en la demo: se comparte con otras personas y necesita tu propia cuenta.',
    );
    expect(within(region).getByRole('button', { name: 'Crear cuenta' })).toBeInTheDocument();

    const tips = await screen.findByRole('region', { name: 'Probá la demo' });
    expect(within(tips).getAllByRole('link')).toHaveLength(3);
    expect(screen.queryByRole('region', { name: 'Primeros pasos' })).not.toBeInTheDocument();
    expect(requested('/groups')).toHaveLength(0);
    expect(requested('/notifications/')).toHaveLength(0);
  });
});

describe('Gastos del mes', () => {
  it('sin movimientos lo dice debajo del balance', async () => {
    api();
    renderHub();
    const region = await screen.findByRole('region', { name: 'Gastos del mes' });
    expect(
      await within(region).findByText('Todavía no anotaste movimientos este mes.'),
    ).toBeInTheDocument();
  });
});

/** Las secciones del Resumen, en orden de lectura. */
const sections = () =>
  within(screen.getByRole('main', { hidden: true }))
    .getAllByRole('region')
    .map((region) => region.getAttribute('aria-label'));

describe('orden del Resumen', () => {
  it('primero la plata, después Hoy, Primeros pasos, Grupos y las calculadoras', async () => {
    api();
    renderHub();
    await screen.findByRole('region', { name: 'Primeros pasos' });
    expect(sections()).toEqual([
      'Gastos del mes',
      'Hoy',
      'Primeros pasos',
      'Grupos',
      'Calculadoras',
    ]);
  });

  it('con Gastos apagado, Hoy va primero', async () => {
    api({ modules: { expenses: false } });
    renderHub();
    await screen.findByRole('region', { name: 'Primeros pasos' });
    expect(sections()).toEqual(['Hoy', 'Primeros pasos', 'Grupos', 'Calculadoras']);
  });
});

const steps = () => screen.findByRole('region', { name: 'Primeros pasos' });
const noSteps = () =>
  expect(screen.queryByRole('region', { name: 'Primeros pasos' })).not.toBeInTheDocument();

/** La pantalla terminó de pedir todo lo que decide la tarjeta. */
async function settled() {
  await screen.findByText(/Hoy no tenés nada|hechos$/);
  await new Promise((resolve) => setTimeout(resolve, 50));
}

describe('Primeros pasos', () => {
  it('va debajo de Hoy y tilda lo que ya está según los datos', async () => {
    api({ spent: () => true });
    renderHub();
    const card = await steps();
    expect(within(card).getByText('1 de 3 · se tildan solos')).toBeInTheDocument();
    const items = within(card).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining('Anotá un gasto (hecho)'),
      expect.stringContaining('Creá un hábito o un recordatorio (pendiente)'),
      expect.stringContaining('Activá los avisos (pendiente)'),
    ]);
    expect(within(card).getByRole('link', { name: 'Ir a Perfil' })).toHaveAttribute(
      'href',
      '/profile',
    );
    const region = await hoy();
    expect(region.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const month = screen.getByRole('region', { name: 'Gastos del mes' });
    expect(month.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('un movimiento del mes anterior también cuenta', async () => {
    api({ spent: (month) => month !== new Date().toISOString().slice(0, 7) });
    renderHub();
    const card = await steps();
    expect(within(card).getByText('Anotá un gasto').closest('li')).toHaveTextContent('(hecho)');
  });

  it('solo pide los pasos de los módulos activos', async () => {
    const { requested } = api({ modules: { expenses: false, habits: false } });
    renderHub();
    const card = await steps();
    expect(within(card).getByText('0 de 2 · se tildan solos')).toBeInTheDocument();
    expect(within(card).queryByText('Anotá un gasto')).not.toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Crear recordatorio' })).toBeInTheDocument();
    expect(within(card).queryByRole('link', { name: 'Crear hábito' })).not.toBeInTheDocument();
    expect(requested('/groups').length).toBeGreaterThan(0);
  });

  it('sin módulos con pasos no aparece', async () => {
    api({ modules: { expenses: false, habits: false, reminders: false } });
    renderHub();
    await screen.findByRole('region', { name: 'Calculadoras' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    noSteps();
  });

  it('completa no aparece, ni siquiera mientras carga, y no se vuelve a preguntar', async () => {
    const { fn, requested } = api({ spent: () => true, habits: [habit(11, 'Leer')], devices: 1 });
    const original = fn.getMockImplementation()!;
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    fn.mockImplementation(async (input, init) => {
      if (String(input).endsWith('/notifications/subscriptions')) await gate;
      return original(input, init);
    });
    const { unmount } = renderHub();
    await screen.findByText('Leer');
    await new Promise((resolve) => setTimeout(resolve, 50));
    noSteps();
    release();
    await waitFor(() => expect(localStorage.getItem(CLOSED_KEY)).not.toBeNull());
    noSteps();
    unmount();

    const before = requested('/notifications/').length;
    renderHub();
    await screen.findByText('Leer');
    noSteps();
    expect(requested('/notifications/')).toHaveLength(before);
  });

  it('si no se puede saber un paso, no aparece', async () => {
    api({ fail: { devices: true } });
    renderHub();
    await settled();
    noSteps();
  });

  it('cerrarla se recuerda para esa cuenta en ese dispositivo', async () => {
    api();
    const first = renderHub();
    const card = await steps();
    await first.u.click(within(card).getByRole('button', { name: 'Cerrar Primeros pasos' }));
    noSteps();
    expect(document.getElementById('main-content')).toHaveFocus();
    expect(localStorage.getItem(CLOSED_KEY)).not.toBeNull();
    first.unmount();
    renderHub();
    await settled();
    noSteps();
  });

  it('el cierre de otra cuenta no la esconde', async () => {
    localStorage.setItem('hub:first-steps-closed:otra-cuenta', '1');
    api();
    renderHub();
    expect(await steps()).toBeInTheDocument();
  });

  it('con el almacenamiento bloqueado se ve y se puede cerrar', async () => {
    const blocked = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    try {
      api();
      const { u } = renderHub();
      const card = await steps();
      await u.click(within(card).getByRole('button', { name: 'Cerrar Primeros pasos' }));
      noSteps();
    } finally {
      get.mockRestore();
      set.mockRestore();
    }
  });
});
