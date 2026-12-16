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
