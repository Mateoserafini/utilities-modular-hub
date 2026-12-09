import { expect, test } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

test('ingreso en ARS y gasto en USD con equivalente aproximado en ARS', async ({ page }) => {
  await registerViaUi(page, 'Gabi', uniqueEmail('fx'));
  await page.goto('/expenses');
  const list = page.getByRole('list', { name: 'Movimientos' });

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  let form = page.getByRole('form', { name: 'Nuevo movimiento' });
  await form.getByRole('radio', { name: 'Ingreso' }).click();
  await form.getByLabel('Monto').fill('500000');
  await form.getByLabel('Categoría').selectOption({ label: 'Sueldo' });
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  form = page.getByRole('form', { name: 'Nuevo movimiento' });
  await form.getByLabel('Moneda').selectOption('USD');
  await form.getByLabel('Monto').fill('20');
  await form.getByLabel('Categoría').selectOption({ label: 'Suscripciones' });
  await form.getByLabel('Descripción (opcional)').fill('Spotify');
  await expect(form.getByText(/Dólar tarjeta: \$\s?1\.500,00/)).toBeVisible();
  await expect(form.getByText(/≈ \$\s?30\.000,00/)).toBeVisible();
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();

  await expect(list.getByText(/−US\$\s?20,00/)).toBeVisible();
  await expect(list.getByText(/≈ \$\s?30\.000,00/)).toBeVisible();

  await page.reload();
  await expect(list.getByText('Spotify')).toBeVisible();
  await expect(list.getByText(/≈ \$\s?30\.000,00/)).toBeVisible();
});
