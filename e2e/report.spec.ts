import { expect, test } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

test('ARS + USD: el balance y el reporte mensual se actualizan al guardar', async ({ page }) => {
  await registerViaUi(page, 'Inés', uniqueEmail('report'));
  await page.goto('/expenses');
  const summary = page.getByRole('region', { name: 'Resumen del mes' });
  await expect(summary.getByText(/Balance/)).toBeVisible();

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  let form = page.getByRole('form', { name: 'Nuevo movimiento' });
  await form.getByRole('radio', { name: 'Ingreso' }).click();
  await form.getByLabel('Monto').fill('100000');
  await form.getByLabel('Categoría').selectOption({ label: 'Sueldo' });
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();

  // USD 10 con oficial 1500 pagando con dólares: 1500 × 1.23 × 10 = 18.450,00
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  form = page.getByRole('form', { name: 'Nuevo movimiento' });
  await form.getByLabel('Moneda').selectOption('USD');
  await form.getByLabel('Monto').fill('10');
  await form.getByLabel('Categoría').selectOption({ label: 'Suscripciones' });
  await form.getByRole('radio', { name: 'Con dólares' }).click();
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();

  await expect(summary.getByText(/100\.000,00/)).toBeVisible();
  await expect(summary.getByText(/18\.450,00/).first()).toBeVisible();
  await expect(summary.getByText(/81\.550,00/)).toBeVisible();
  const bars = summary.getByRole('list', { name: 'Gastos por categoría' });
  await expect(bars.getByRole('listitem')).toHaveCount(1);
  await expect(bars.getByText('Suscripciones')).toBeVisible();
  await expect(bars.getByText('100 %')).toBeVisible();

  await page.reload();
  await expect(summary.getByText(/81\.550,00/)).toBeVisible();
});
