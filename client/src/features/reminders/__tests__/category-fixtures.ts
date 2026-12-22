import { addDays, type Reminder, type ReminderCategory } from '@hub/shared';
import { authOk, internalError, meOk, mockApi } from '../../../test/api-mock';

export const TODAY = '2026-12-09'; // miércoles
export const RID = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
export const CID = (n: number) => `00000000-0000-4000-9000-0000000000${String(n).padStart(2, '0')}`;

export const HEALTH: ReminderCategory = { id: CID(1), name: 'Salud', color: '#c24136' };
export const WORK: ReminderCategory = { id: CID(2), name: 'Trabajo', color: '#2576a6' };
/** `#c24136` y `#2576a6` como los normaliza jsdom en `style`. */
export const HEALTH_RGB = 'rgb(194, 65, 54)';
export const WORK_RGB = 'rgb(37, 118, 166)';

export function reminder(partial: Partial<Reminder> & Pick<Reminder, 'id' | 'title'>): Reminder {
  return {
    notes: null,
    date: null,
    time: null,
    recurrence: 'none',
    weekdays: null,
    notifyBeforeMinutes: 0,
    categoryId: null,
    doneAt: null,
    completions: [],
    ...partial,
  };
}

export interface Call {
  method: string;
  path: string;
  body: unknown;
}

export interface World {
  reminders: Reminder[];
  categories: ReminderCategory[];
  categoriesFail: boolean;
  calls: Call[];
}

export function createWorld(): World {
  return {
    reminders: [],
    categories: [{ ...HEALTH }, { ...WORK }],
    categoriesFail: false,
    calls: [],
  };
}

const windowed = (r: Reminder, from = addDays(TODAY, -60), to = addDays(TODAY, 60)): Reminder => ({
  ...r,
  completions: r.completions.filter((d) => d >= from && d <= to),
});

/** Server de mentira de Recordatorios con categorías (CU-21), con rutas para hasta 9 de cada uno. */
export function mockWorld(world: World, extra: Parameters<typeof mockApi>[0] = {}) {
  const log = (method: string, url: URL, body: unknown) =>
    world.calls.push({ method, path: `${url.pathname}${url.search}`, body });
  const routes: Parameters<typeof mockApi>[0] = {
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [
      200,
      meOk({ expenses: false, habits: false, splits: false, payments: false }),
    ],
    '/reminders': (body, method, url) => {
      log(method, url, body);
      if (method === 'POST') {
        const created = reminder({
          id: RID(90),
          ...(body as Partial<Reminder> & { title: string }),
        });
        world.reminders.push(created);
        return [201, { data: windowed(created) }];
      }
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');
      const list = from && to ? world.reminders.map((r) => windowed(r, from, to)) : world.reminders;
      return [200, { data: list.map((r) => windowed(r)), meta: { today: TODAY } }];
    },
    '/reminders/categories': (body, method, url) => {
      log(method, url, body);
      if (world.categoriesFail) return [500, internalError()];
      if (method === 'POST') {
        const input = body as { name: string; color: string };
        if (world.categories.some((c) => c.name.toLowerCase() === input.name.toLowerCase())) {
          return [
            409,
            {
              error: {
                code: 'CONFLICT',
                message: 'Ya tenés una categoría con ese nombre.',
                details: [],
              },
            },
          ];
        }
        const created = { id: CID(50 + world.categories.length), ...input };
        world.categories.push(created);
        return [201, { data: created }];
      }
      return [200, { data: world.categories }];
    },
  };
  for (let n = 1; n <= 9; n++) {
    routes[`/reminders/${RID(n)}`] = (body, method, url) => {
      log(method, url, body);
      const r = world.reminders.find((x) => x.id === RID(n))!;
      if (method === 'DELETE') {
        world.reminders = world.reminders.filter((x) => x.id !== RID(n));
        return [204];
      }
      Object.assign(r, body);
      return [200, { data: windowed(r) }];
    };
    routes[`/reminders/categories/${CID(n)}`] = (body, method, url) => {
      log(method, url, body);
      const c = world.categories.find((x) => x.id === CID(n))!;
      if (method === 'DELETE') {
        world.categories = world.categories.filter((x) => x.id !== CID(n));
        world.reminders = world.reminders.map((r) =>
          r.categoryId === CID(n) ? { ...r, categoryId: null } : r,
        );
        return [204];
      }
      Object.assign(c, body);
      return [200, { data: c }];
    };
  }
  return mockApi({ ...routes, ...extra });
}
