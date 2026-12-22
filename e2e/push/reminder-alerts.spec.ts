import { day, expect, test, type Device } from './device';

// Bloque B de Documents/pendientes.md: del tick a la notificación mostrada.

const alert = (body: string) => ({ title: 'Recordatorio', body, url: '/reminders' });

function addReminder(device: Device, title: string, extra: object = {}) {
  return device.api<{ id: string }>('POST', '/reminders', {
    title,
    date: day(),
    time: '10:00',
    ...extra,
  });
}

test('"A su hora": se crea en el formulario, avisa a esa hora, una sola vez, y abre Recordatorios', async ({
  device,
  page,
}) => {
  await page.goto('/reminders');
  const form = page.getByRole('form', { name: 'Nuevo recordatorio' });
  await form.getByRole('button', { name: 'Más opciones' }).click();
  await form.getByLabel('Título').fill('Regar');
  await form.getByLabel('Fecha').fill(day());
  await expect(form.getByLabel('Aviso')).toHaveCount(0);
  await form.getByLabel('Hora').fill('10:00');
  await expect(form.getByLabel('Aviso')).toHaveValue('0');
  await form.getByRole('button', { name: 'Agregar' }).click();
  await expect(form.getByLabel('Título')).toHaveValue('');

  expect(await device.tick(day(), '09:59')).toEqual([]);
  expect(await device.tick(day(), '10:00')).toEqual([alert('Regar · 10:00')]);
  expect(await device.tick(day(), '10:05')).toEqual([]);
  await device.expectShownAndOpens(alert('Regar · 10:00'));
});

test('"15 min antes": no avisa antes de ese instante y el cuerpo lleva la hora del recordatorio', async ({
  device,
}) => {
  await addReminder(device, 'Turno', { notifyBeforeMinutes: 15 });

  expect(await device.tick(day(), '09:44')).toEqual([]);
  expect(await device.tick(day(), '09:45')).toEqual([alert('Turno · 10:00')]);
  expect(await device.tick(day(), '10:00')).toEqual([]);
  await device.expectShownAndOpens(alert('Turno · 10:00'));
});

test('dos a la misma hora llegan en una sola notificación', async ({ device }) => {
  await addReminder(device, 'Regar');
  await addReminder(device, 'Farmacia');
  const grouped = { title: '2 recordatorios', body: 'Farmacia · Regar', url: '/reminders' };

  expect(await device.tick(day(), '10:00')).toEqual([grouped]);
  await device.expectShownAndOpens(grouped);
});

test('no avisan el tachado, el "Sin aviso" ni el que no tiene hora', async ({ device }) => {
  const done = await addReminder(device, 'Tachado');
  await device.api('POST', `/reminders/${done.id}/complete`, {});
  await addReminder(device, 'Sin aviso', { notifyBeforeMinutes: null });
  await addReminder(device, 'Sin hora', { time: null });
  // Testigo: prueba que ese tick sí mandaba avisos.
  await addReminder(device, 'Testigo');

  expect(await device.tick(day(), '10:00')).toEqual([alert('Testigo · 10:00')]);
});

test('si se le cambia la hora después de avisar, vuelve a avisar en la nueva', async ({
  device,
}) => {
  const reminder = await addReminder(device, 'Llamar');
  expect(await device.tick(day(), '10:00')).toEqual([alert('Llamar · 10:00')]);

  await device.api('PATCH', `/reminders/${reminder.id}`, { time: '10:30' });
  expect(await device.tick(day(), '10:29')).toEqual([]);
  expect(await device.tick(day(), '10:30')).toEqual([alert('Llamar · 10:30')]);
});
