import { expect, test } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

test.beforeEach(async ({ page }) => {
  await registerViaUi(page, 'Eva', uniqueEmail('categories'));
  await page.goto('/expenses/categories');
});

const SEEDED_EXPENSES = [
  'Alquiler',
  'Impuestos',
  'Luz',
  'Gas',
  'Comida',
  'Transporte',
  'Suscripciones',
  'Otros gastos',
];
const SEEDED_INCOME = ['Sueldo', 'Freelance', 'Otros ingresos'];

test('una cuenta nueva trae las categorías prearmadas', async ({ page }) => {
  const list = page.getByRole('list');
  for (const name of SEEDED_EXPENSES) {
    await expect(list.getByText(name, { exact: true })).toBeVisible();
  }
  await page.getByRole('tab', { name: 'Ingresos' }).click();
  for (const name of SEEDED_INCOME) {
    await expect(list.getByText(name, { exact: true })).toBeVisible();
  }
});

test('crear una categoría y editar una prearmada persiste tras recargar', async ({ page }) => {
  await page.getByRole('button', { name: 'Nueva categoría' }).click();
  const createForm = page.getByRole('form', { name: 'Nueva categoría' });
  await createForm.getByLabel('Nombre').fill('Mascotas');
  await createForm.getByRole('radio', { name: 'Ícono paw-print' }).click();
  await createForm.getByRole('radio', { name: 'Color #a855f7' }).click();
  await createForm.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Mascotas', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Editar Comida' }).click();
  const editForm = page.getByRole('form', { name: 'Editar Comida' });
  await editForm.getByLabel('Nombre').fill('Supermercado');
  await editForm.getByRole('radio', { name: 'Ícono shopping-cart' }).click();
  await editForm.getByRole('radio', { name: 'Color #16a34a' }).click();
  await editForm.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Supermercado', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('Mascotas', { exact: true })).toBeVisible();
  await expect(page.getByText('Supermercado', { exact: true })).toBeVisible();
  await expect(page.getByText('Comida', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Editar Supermercado' }).click();
  const reopened = page.getByRole('form', { name: 'Editar Supermercado' });
  await expect(reopened.getByRole('radio', { name: 'Ícono shopping-cart' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(reopened.getByRole('radio', { name: 'Color #16a34a' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});

test('eliminar una categoría sin movimientos la saca de la lista', async ({ page }) => {
  await page.getByRole('button', { name: 'Eliminar Gas' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('status')).toHaveText('Gas se eliminó.');
  await page.reload();
  await expect(page.getByText('Alquiler', { exact: true })).toBeVisible();
  await expect(page.getByText('Gas', { exact: true })).toHaveCount(0);
});
