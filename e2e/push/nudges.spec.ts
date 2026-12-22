import { day, expect, test, type Device } from './device';

// Bloque C de Documents/pendientes.md: empujoncitos y preferencias, del tick a la notificación.

const EXPENSES = {
  title: 'Gastos',
  body: '¿Gastaste algo hoy? Anotalo en un toque.',
  url: '/expenses',
};
const habitsAlert = (body: string) => ({ title: 'Hábitos', body, url: '/habits' });
const ONE_HABIT = habitsAlert('Te falta 1 hábito de hoy.');
const REMINDER = { title: 'Recordatorio', body: 'Pastilla · 21:00', url: '/reminders' };

const preferences = (device: Device, changes: object) =>
  device.api('PATCH', '/notifications/preferences', changes);
const bothNudgesAt21 = (device: Device, changes: object = {}) =>
  preferences(device, {
    expensesNudgeEnabled: true,
    expensesNudgeTime: '21:00',
    habitsNudgeEnabled: true,
    habitsNudgeTime: '21:00',
    ...changes,
  });
const addHabit = (device: Device, name: string) =>
  device.api<{ id: string }>('POST', '/habits', { name });
const addReminderAt21 = (device: Device) =>
  device.api('POST', '/reminders', { title: 'Pastilla', date: day(), time: '21:00' });

async function addMovement(device: Device, type: 'expense' | 'income', occurredAt: string) {
  const categories = await device.api<{ id: string; type: string }[]>(
    'GET',
    '/expenses/categories',
  );
  await device.api('POST', '/expenses/transactions', {
    type,
    amount: '100',
    categoryId: categories.find((c) => c.type === type)!.id,
    occurredAt,
  });
}

test('gastos: avisa sin gasto del día (un ingreso no cuenta), una vez por día, y abre Gastos', async ({
  device,
  page,
}) => {
  await page.goto('/profile');
  const form = page.getByRole('form', { name: 'Qué avisos recibir' });
  await form.getByRole('switch', { name: '¿Gastaste algo hoy?', exact: true }).click();
  await form.getByRole('button', { name: 'Guardar avisos' }).click();
  await expect(form.getByRole('status')).toHaveText('Avisos guardados.');

  await addMovement(device, 'income', day(0));
  expect(await device.tick(day(0), '20:59')).toEqual([]);
  expect(await device.tick(day(0), '21:00')).toEqual([EXPENSES]);
  expect(await device.tick(day(0), '21:05')).toEqual([]);
  await device.expectShownAndOpens(EXPENSES);

  await addMovement(device, 'expense', day(1));
  expect(await device.tick(day(1), '21:00')).toEqual([]);

  expect(await device.tick(day(2), '21:00')).toEqual([EXPENSES]);
});

test('hábitos: plural, singular y ninguno pendiente; abre Hábitos', async ({ device }) => {
  await preferences(device, { habitsNudgeEnabled: true, habitsNudgeTime: '20:00' });
  const water = await addHabit(device, 'Agua');
  const read = await addHabit(device, 'Leer');
  const check = (id: string, date: string) => device.api('POST', `/habits/${id}/toggle`, { date });

  const plural = habitsAlert('Te faltan 2 hábitos de hoy.');
  expect(await device.tick(day(0), '20:00')).toEqual([plural]);
  expect(await device.tick(day(0), '20:05')).toEqual([]);
  await device.expectShownAndOpens(plural);

  await check(water.id, day(1));
  expect(await device.tick(day(1), '20:00')).toEqual([ONE_HABIT]);

  await check(water.id, day(2));
  await check(read.id, day(2));
  expect(await device.tick(day(2), '20:00')).toEqual([]);
});

test('el horario silencioso frena los empujoncitos pero no el recordatorio', async ({ device }) => {
  await bothNudgesAt21(device, { quietStart: '20:00', quietEnd: '07:00' });
  await addHabit(device, 'Agua');
  await addReminderAt21(device);

  expect(await device.tick(day(), '21:00')).toEqual([REMINDER]);
  // Sin el horario silencioso, en esa misma ventana los empujoncitos sí estaban pendientes.
  await preferences(device, { quietStart: null, quietEnd: null });
  expect(await device.tick(day(), '21:05')).toEqual([EXPENSES, ONE_HABIT]);
});

test('con "Recibir avisos" apagado no llega nada, salvo la prueba', async ({ device, page }) => {
  await bothNudgesAt21(device, { enabled: false });
  await addHabit(device, 'Agua');
  await addReminderAt21(device);

  expect(await device.tick(day(), '21:00')).toEqual([]);

  await page.goto('/profile');
  const sent = page.waitForResponse((res) => res.url().endsWith('/api/v1/notifications/test'));
  await page.getByRole('button', { name: 'Probar notificación' }).click();
  expect(await (await sent).json()).toEqual({ data: { sent: 1, failed: 0 } });

  await preferences(device, { enabled: true });
  expect(await device.tick(day(), '21:05')).toEqual([REMINDER, EXPENSES, ONE_HABIT]);
});

test('un módulo desactivado no manda su aviso', async ({ device }) => {
  await bothNudgesAt21(device);
  await addHabit(device, 'Agua');
  await addReminderAt21(device);
  const toggle = (module: string, enabled: boolean) =>
    device.api('PATCH', `/users/me/modules/${module}`, { enabled });

  await toggle('expenses', false);
  await toggle('reminders', false);
  expect(await device.tick(day(0), '21:00')).toEqual([ONE_HABIT]);

  await toggle('expenses', true);
  await toggle('habits', false);
  expect(await device.tick(day(1), '21:00')).toEqual([EXPENSES]);
});
