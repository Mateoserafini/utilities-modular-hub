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

  await page.goto('/');
  const habits = page.getByRole('region', { name: 'Hábitos de hoy' });
  await habits.getByRole('button', { name: 'Marcar Meditar como hecho hoy' }).click();
  await expect(habits.getByText('1 de 1 hechos')).toBeVisible();

  const expenses = page.getByRole('region', { name: 'Gastos del mes' });
  await expect(expenses.getByText('Balance')).toBeVisible();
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
