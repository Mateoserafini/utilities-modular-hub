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
  // Hoy junta hábitos y recordatorios: cada uno avisa y se recupera por su lado.
  const today = page.getByRole('region', { name: 'Hoy' });
  const retries = today.getByRole('button', { name: 'Reintentar' });
  await expect(expenses.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  await expect(retries).toHaveCount(2);
  broken = false;
  await expenses.getByRole('button', { name: 'Reintentar' }).click();
  await retries.first().click();
  await expect(retries).toHaveCount(1);
  await retries.click();
  await expect(expenses.getByText('Balance')).toBeVisible();
  await expect(today.getByText('Meditar')).toBeVisible();
  await expect(retries).toHaveCount(0);

  broken = true;
  await page.goto('/reminders');
  const retry = page.getByRole('button', { name: 'Reintentar' });
  await expect(page.getByText('No se pudieron cargar los recordatorios.')).toBeVisible();
  broken = false;
  await retry.click();
  await expect(page.getByText('Regar', { exact: true })).toBeVisible();
  await expect(retry).toHaveCount(0);
});
