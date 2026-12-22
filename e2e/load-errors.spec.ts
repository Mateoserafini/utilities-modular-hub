import { expect, test } from '@playwright/test';
import { apiFor, registerViaUi, uniqueEmail } from './helpers';

test('un error de carga muestra "Reintentar" y el botón lo recupera', async ({ page }) => {
  const email = uniqueEmail('retry');
  await registerViaUi(page, 'Rai', email);
  const api = await apiFor(page, email);
  await api('POST', '/habits', { name: 'Meditar' });
  await api('POST', '/reminders', { title: 'Regar' });

  let broken = true;
  await page.route(/\/api\/v1\/(expenses\/reports|habits|reminders)/, (route) =>
    broken
      ? route.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'Falló.' } } })
      : route.fallback(),
  );

  await page.goto('/');
  const expenses = page.getByRole('region', { name: 'Gastos del mes' });
  const habits = page.getByRole('region', { name: 'Hábitos de hoy' });
  const reminders = page.getByRole('region', { name: 'Recordatorios de hoy' });
  for (const region of [expenses, habits, reminders]) {
    await expect(region.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  }
  broken = false;
  for (const region of [expenses, habits, reminders]) {
    await region.getByRole('button', { name: 'Reintentar' }).click();
  }
  await expect(expenses.getByText('Balance')).toBeVisible();
  await expect(habits.getByText('Meditar')).toBeVisible();
  await expect(reminders.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);

  broken = true;
  await page.goto('/reminders');
  const retry = page.getByRole('button', { name: 'Reintentar' });
  await expect(page.getByText('No se pudieron cargar los recordatorios.')).toBeVisible();
  broken = false;
  await retry.click();
  await expect(page.getByText('Regar', { exact: true })).toBeVisible();
  await expect(retry).toHaveCount(0);
});
