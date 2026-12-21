import { expect, test } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

// Cotización: el seed E2E (server/src/db/seed-e2e.ts) fija el dólar oficial en 1500 ARS, así que
// todos los montos esperados salen de 1500 × (1 + IVA 21 % + IIBB 2 % [+ Ganancias 30 %]).

test('ingreso en ARS y gasto en USD con impuestos de tarjeta en pesos', async ({ page }) => {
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
  // Oficial sembrado: 1500. Default del perfil: resumen en pesos → IVA 21 % + IIBB 2 % + Ganancias 30 %.
  const breakdown = form.getByRole('table', { name: 'Desglose del precio en pesos' });
  await expect(breakdown.getByRole('row', { name: /^Sin impuestos/ })).toContainText(/30\.000,00/);
  await expect(breakdown.getByRole('row', { name: /^Ganancias/ })).toContainText(/9\.000,00/);
  await expect(breakdown.getByRole('row', { name: /^Total a pagar/ })).toContainText(/45\.900,00/);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();

  await expect(list.getByText(/−US\$\s?20,00/)).toBeVisible();
  await expect(list.getByText(/≈ \$\s?45\.900,00/)).toBeVisible();

  await page.reload();
  await expect(list.getByText('Spotify')).toBeVisible();
  await expect(list.getByText(/≈ \$\s?45\.900,00/)).toBeVisible();
});

test('pagando con dólares no suma Ganancias', async ({ page }) => {
  await registerViaUi(page, 'Hugo', uniqueEmail('fx-dollars'));
  await page.goto('/expenses');
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  const form = page.getByRole('form', { name: 'Nuevo movimiento' });
  await form.getByLabel('Moneda').selectOption('USD');
  await form.getByLabel('Monto').fill('10');
  await form.getByLabel('Categoría').selectOption({ label: 'Suscripciones' });
  await form.getByRole('radio', { name: 'Con dólares' }).click();
  const breakdown = form.getByRole('table', { name: 'Desglose del precio en pesos' });
  await expect(breakdown.getByRole('row', { name: /^Total a pagar/ })).toContainText(/18\.450,00/);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();
  await expect(
    page.getByRole('list', { name: 'Movimientos' }).getByText(/≈ \$\s?18\.450,00/),
  ).toBeVisible();
});

test('gasto en USD con cotización manual conserva la tasa guardada al editar el monto (TST-072)', async ({
  page,
}) => {
  await registerViaUi(page, 'Lola', uniqueEmail('fx-manual'));
  await page.goto('/expenses');
  const list = page.getByRole('list', { name: 'Movimientos' });

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  const form = page.getByRole('form', { name: 'Nuevo movimiento' });
  await form.getByLabel('Moneda').selectOption('USD');
  await form.getByLabel('Monto').fill('10');
  await form.getByLabel('Categoría').selectOption({ label: 'Suscripciones' });
  await form.getByLabel('Descripción (opcional)').fill('Dominio');
  await form.getByLabel(/Cotización manual/).fill('2000');
  await expect(form.getByText(/Total a pagar: \$\s?20\.000,00/)).toBeVisible();
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();
  await expect(list.getByText(/≈ \$\s?20\.000,00/)).toBeVisible();

  await page.getByRole('button', { name: 'Editar Dominio' }).click();
  const editForm = page.getByRole('form', { name: 'Editar movimiento' });
  await expect(editForm.getByText('Tasa guardada (manual)')).toBeVisible();
  await editForm.getByLabel('Monto').fill('15');
  await editForm.getByRole('button', { name: 'Guardar' }).click();
  await expect(editForm).toBeHidden();
  await expect(list.getByText(/≈ \$\s?30\.000,00/)).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Editar Dominio' }).click();
  const reopened = page.getByRole('form', { name: 'Editar movimiento' });
  await expect(reopened.getByText('Tasa guardada (manual)')).toBeVisible();
  await expect(reopened.getByText(/Total a pagar: \$\s?30\.000,00/)).toBeVisible();
});
