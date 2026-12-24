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

  // Los tres totales, en orden: Balance, Ingresos, Gastos.
  const figures = summary.getByRole('definition');
  await expect(figures).toHaveText(['$ 81.550,00', '$ 100.000,00', '$ 18.450,00']);
  const bars = summary.getByRole('list', { name: 'Gastos por categoría' });
  await expect(bars.getByRole('listitem')).toHaveCount(1);
  await expect(bars.getByRole('listitem')).toContainText('Suscripciones');
  await expect(bars.getByRole('listitem')).toContainText('100 %');
  await expect(bars.getByRole('listitem')).toContainText('$ 18.450,00');

  await page.reload();
  await expect(figures).toHaveText(['$ 81.550,00', '$ 100.000,00', '$ 18.450,00']);

  // El mes anterior está vacío; al volver al actual reaparecen los totales.
  await page.getByRole('button', { name: 'Mes anterior' }).click();
  await expect(figures).toHaveText(['$ 0,00', '$ 0,00', '$ 0,00']);
  await expect(page.getByRole('list', { name: 'Movimientos' })).toContainText(
    'No hay movimientos en este mes.',
  );
  await expect(summary.getByRole('list', { name: 'Gastos por categoría' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mes siguiente' }).click();
  await expect(figures).toHaveText(['$ 81.550,00', '$ 100.000,00', '$ 18.450,00']);
});

test('cambiar la moneda base separa los movimientos viejos en "Otras monedas base"', async ({
  page,
}) => {
  await registerViaUi(page, 'Ceci', uniqueEmail('report-base'));
  await page.goto('/expenses');
  for (const movement of [
    { type: 'Ingreso', amount: '100000', category: 'Sueldo' },
    { type: 'Gasto', amount: '2500', category: 'Comida' },
  ]) {
    await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
    const form = page.getByRole('form', { name: 'Nuevo movimiento' });
    await form.getByRole('radio', { name: movement.type }).click();
    await form.getByLabel('Monto').fill(movement.amount);
    await form.getByLabel('Categoría').selectOption({ label: movement.category });
    await form.getByRole('button', { name: 'Guardar' }).click();
    await expect(form).toBeHidden();
  }
  const summary = page.getByRole('region', { name: 'Resumen del mes' });
  await expect(summary.getByRole('definition')).toHaveText([
    '$ 97.500,00',
    '$ 100.000,00',
    '$ 2.500,00',
  ]);

  await page.goto('/profile');
  await page.getByLabel('Moneda base').selectOption('USD');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  // Acotado a la sección: en Perfil hay otras regiones `status` (cargas y avisos).
  await expect(page.getByRole('region', { name: 'Cuenta' }).getByRole('status')).toHaveText(
    'Cambios guardados.',
  );

  const verify = async () => {
    await expect(
      summary.getByText(
        '2 movimientos de este mes se cargaron con otra moneda base y no se suman acá.',
      ),
    ).toBeVisible();
    await expect(summary.getByRole('definition')).toHaveText(['US$ 0,00', 'US$ 0,00', 'US$ 0,00']);
    const others = summary.getByRole('list', { name: 'Otras monedas base' });
    await expect(others.getByRole('listitem')).toHaveCount(1);
    await expect(others.getByRole('listitem')).toContainText('ARS');
    await expect(others.getByRole('listitem')).toContainText('Ingresos $ 100.000,00');
    await expect(others.getByRole('listitem')).toContainText('Gastos $ 2.500,00');
    await expect(others.getByRole('listitem')).toContainText('Balance $ 97.500,00');
  };
  await page.goto('/expenses');
  await verify();
  await page.reload();
  await verify();
});
