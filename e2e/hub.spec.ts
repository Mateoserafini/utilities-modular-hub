import { expect, test } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

test('Hub: resumen de gastos y hábitos de hoy con check en un toque', async ({ page }) => {
  await registerViaUi(page, 'Lu', uniqueEmail('hub'));
  await page.goto('/habits');
  await page.getByRole('button', { name: 'Nuevo hábito' }).click();
  await page.getByRole('form', { name: 'Nuevo hábito' }).getByLabel('Nombre').fill('Meditar');
  await page
    .getByRole('form', { name: 'Nuevo hábito' })
    .getByRole('button', { name: 'Guardar' })
    .click();
  await expect(page.getByRole('article', { name: 'Meditar' })).toBeVisible();

  // Un ingreso para que el resumen del Hub tenga un monto que verificar.
  await page.goto('/expenses');
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  const movement = page.getByRole('form', { name: 'Nuevo movimiento' });
  await movement.getByRole('radio', { name: 'Ingreso' }).click();
  await movement.getByLabel('Monto').fill('12345');
  await movement.getByLabel('Categoría').selectOption({ label: 'Sueldo' });
  await movement.getByRole('button', { name: 'Guardar' }).click();
  await expect(movement).toBeHidden();

  await page.goto('/');
  const habits = page.getByRole('region', { name: 'Hábitos de hoy' });
  await habits.getByRole('button', { name: 'Marcar Meditar como hecho hoy' }).click();
  await expect(habits.getByText('1 de 1 hechos')).toBeVisible();

  const expenses = page.getByRole('region', { name: 'Gastos del mes' });
  await expect(expenses.getByText('Balance')).toBeVisible();
  // Balance e Ingresos muestran el ingreso cargado; Gastos queda en cero.
  await expect(expenses.getByText('$ 12.345,00', { exact: true })).toHaveCount(2);
  await expect(expenses.getByRole('definition')).toHaveText(['$ 12.345,00', '$ 0,00']);
  await expenses.getByRole('link', { name: 'Nuevo movimiento' }).click();
  await expect(page.getByRole('form', { name: 'Nuevo movimiento' })).toBeVisible();
});

test('Mobile: acción rápida abre el compositor de gastos', { tag: '@mobile' }, async ({ page }) => {
  await registerViaUi(page, 'Mati', uniqueEmail('fab'));
  await page.getByRole('button', { name: 'Acción rápida' }).click();
  await page.getByRole('menuitem', { name: 'Nuevo movimiento' }).click();
  await expect(page.getByRole('form', { name: 'Nuevo movimiento' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});

test(
  'Mobile: un monto de 9 dígitos se ve completo en el Hub y en el resumen, sin scroll horizontal',
  { tag: '@mobile' },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await registerViaUi(page, 'Gran', uniqueEmail('bigmoney'));
    await page.goto('/expenses');
    await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
    const movement = page.getByRole('form', { name: 'Nuevo movimiento' });
    await movement.getByRole('radio', { name: 'Ingreso' }).click();
    await movement.getByLabel('Monto').fill('987654321');
    await movement.getByLabel('Categoría').selectOption({ label: 'Sueldo' });
    await movement.getByRole('button', { name: 'Guardar' }).click();
    await expect(movement).toBeHidden();

    const noOverflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    const full = '$ 987.654.321,00';

    const summary = page.getByRole('region', { name: 'Resumen del mes' });
    await expect(summary.getByRole('definition').first()).toHaveText(full);
    expect(await noOverflow()).toBe(true);

    await page.goto('/');
    const hub = page.getByRole('region', { name: 'Gastos del mes' });
    await expect(hub.getByText(full, { exact: true })).toHaveCount(2);
    expect(await noOverflow()).toBe(true);
    // El balance entero entra en su caja: no queda cortado por el contenedor.
    const balance = hub.getByText(full, { exact: true }).first();
    expect(await balance.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  },
);
