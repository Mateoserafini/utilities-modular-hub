import { expect, test } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

test.beforeEach(async ({ page }) => {
  await registerViaUi(page, 'Nati', uniqueEmail('avisos'));
});

test('avisos: prender "¿Gastaste algo hoy?" y guardar persiste tras recargar (CU-18)', async ({
  page,
}) => {
  await page.goto('/profile');
  const form = page.getByRole('form', { name: 'Qué avisos recibir' });
  const nudge = form.getByRole('switch', { name: '¿Gastaste algo hoy?', exact: true });
  await expect(form.getByRole('switch', { name: 'Recibir avisos', exact: true })).toBeChecked();
  await expect(form.getByRole('switch', { name: 'Recordatorios', exact: true })).toBeChecked();
  await expect(nudge).not.toBeChecked();
  await expect(form.getByLabel('Hora de ¿Gastaste algo hoy?')).toHaveValue('21:00');

  await nudge.click();
  await form.getByLabel('Hora de ¿Gastaste algo hoy?').fill('22:15');
  await form.getByRole('button', { name: 'Guardar avisos' }).click();
  await expect(form.getByRole('status')).toHaveText('Avisos guardados.');

  await page.reload();
  const reloaded = page.getByRole('form', { name: 'Qué avisos recibir' });
  await expect(
    reloaded.getByRole('switch', { name: '¿Gastaste algo hoy?', exact: true }),
  ).toBeChecked();
  await expect(reloaded.getByLabel('Hora de ¿Gastaste algo hoy?')).toHaveValue('22:15');
  await expect(
    reloaded.getByRole('switch', { name: 'Hábitos pendientes', exact: true }),
  ).not.toBeChecked();
});

test('avisos: validar horario silencioso, activar hábitos pendientes y guardar persiste (TST-072)', async ({
  page,
}) => {
  await page.goto('/profile');
  const form = page.getByRole('form', { name: 'Qué avisos recibir' });

  await form.getByRole('switch', { name: 'Hábitos pendientes', exact: true }).click();
  await form.getByLabel('Hora de Hábitos pendientes').fill('20:30');

  await form.getByRole('switch', { name: 'Horario silencioso', exact: true }).click();
  // Horario silencioso con inicio igual a fin → error de validación sin perder los valores.
  await form.getByLabel('Desde').fill('22:00');
  await form.getByLabel('Hasta').fill('22:00');
  await form.getByRole('button', { name: 'Guardar avisos' }).click();
  await expect(form.getByRole('alert')).toHaveText(
    'El inicio y el fin del horario silencioso tienen que ser distintos.',
  );

  await form.getByLabel('Desde').fill('23:00');
  await form.getByLabel('Hasta').fill('07:00');
  await form.getByRole('button', { name: 'Guardar avisos' }).click();
  await expect(form.getByRole('status')).toHaveText('Avisos guardados.');

  await page.reload();
  const reloaded = page.getByRole('form', { name: 'Qué avisos recibir' });
  await expect(
    reloaded.getByRole('switch', { name: 'Hábitos pendientes', exact: true }),
  ).toBeChecked();
  await expect(reloaded.getByLabel('Hora de Hábitos pendientes')).toHaveValue('20:30');
  await expect(
    reloaded.getByRole('switch', { name: 'Horario silencioso', exact: true }),
  ).toBeChecked();
  await expect(reloaded.getByLabel('Desde')).toHaveValue('23:00');
  await expect(reloaded.getByLabel('Hasta')).toHaveValue('07:00');
});
