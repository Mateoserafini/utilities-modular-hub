import { expect, test } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

test.beforeEach(async ({ page }) => {
  await registerViaUi(page, 'Eva', uniqueEmail('categories'));
  await page.goto('/expenses/categories');
  // Espera a que la sesión termine de restaurarse antes de que un test navegue a otra ruta.
  await expect(page.getByRole('heading', { name: 'Categorías' })).toBeVisible();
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
  const expenses = page.getByRole('list', { name: 'Categorías de gastos' });
  for (const name of SEEDED_EXPENSES) {
    await expect(expenses.getByText(name, { exact: true })).toBeVisible();
  }
  await page.getByRole('tab', { name: 'Ingresos' }).click();
  const income = page.getByRole('list', { name: 'Categorías de ingresos' });
  for (const name of SEEDED_INCOME) {
    await expect(income.getByText(name, { exact: true })).toBeVisible();
  }
});

test('crear una categoría y editar una prearmada persiste tras recargar', async ({ page }) => {
  await page.getByRole('button', { name: 'Nueva categoría' }).click();
  const createForm = page.getByRole('form', { name: 'Nueva categoría' });
  await createForm.getByLabel('Nombre').fill('Mascotas');
  await createForm.getByRole('radio', { name: 'Ícono Mascotas' }).click();
  await createForm.getByRole('radio', { name: 'Color Ciruela' }).click();
  await createForm.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Mascotas', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Editar Comida' }).click();
  const editForm = page.getByRole('form', { name: 'Editar Comida' });
  await editForm.getByLabel('Nombre').fill('Supermercado');
  await editForm.getByRole('radio', { name: 'Ícono Supermercado' }).click();
  await editForm.getByRole('radio', { name: 'Color Bosque' }).click();
  await editForm.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Supermercado', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('Mascotas', { exact: true })).toBeVisible();
  await expect(page.getByText('Supermercado', { exact: true })).toBeVisible();
  await expect(page.getByText('Comida', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Editar Supermercado' }).click();
  const reopened = page.getByRole('form', { name: 'Editar Supermercado' });
  await expect(reopened.getByRole('radio', { name: 'Ícono Supermercado' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(reopened.getByRole('radio', { name: 'Color Bosque' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});

test('una categoría creada en la pestaña Ingresos es de ingresos y persiste', async ({ page }) => {
  await page.getByRole('tab', { name: 'Ingresos' }).click();
  await page.getByRole('button', { name: 'Nueva categoría' }).click();
  const form = page.getByRole('form', { name: 'Nueva categoría' });
  await form.getByLabel('Nombre').fill('Consultoría');
  await form.getByRole('button', { name: 'Guardar' }).click();
  const income = page.getByRole('list', { name: 'Categorías de ingresos' });
  await expect(income.getByText('Consultoría', { exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole('tab', { name: 'Ingresos' }).click();
  await expect(
    page
      .getByRole('list', { name: 'Categorías de ingresos' })
      .getByText('Consultoría', { exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Gastos' }).click();
  await expect(
    page
      .getByRole('list', { name: 'Categorías de gastos' })
      .getByText('Consultoría', { exact: true }),
  ).toHaveCount(0);
});

test('eliminar una categoría con movimientos la archiva y conserva el historial', async ({
  page,
}) => {
  await page.goto('/expenses');
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  const form = page.getByRole('form', { name: 'Nuevo movimiento' });
  await form.getByLabel('Monto').fill('300');
  await form.getByLabel('Categoría').selectOption({ label: 'Luz' });
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();
  await expect(page.getByRole('list', { name: 'Movimientos' }).getByText('Luz')).toBeVisible();

  await page.goto('/expenses/categories');
  await page.getByRole('button', { name: 'Eliminar Luz' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Luz tiene movimientos: quedó archivada y se conserva en tus reportes.',
  );
  const list = page.getByRole('list', { name: 'Categorías de gastos' });
  await expect(list.getByText('Luz', { exact: true })).toHaveCount(0);

  await page.reload();
  await expect(list.getByText('Alquiler', { exact: true })).toBeVisible();
  await expect(list.getByText('Luz', { exact: true })).toHaveCount(0);

  // El movimiento histórico sigue mostrando su categoría archivada.
  await page.goto('/expenses');
  await expect(page.getByRole('list', { name: 'Movimientos' }).getByText('Luz')).toBeVisible();
});

test('eliminar una categoría sin movimientos la saca de la lista', async ({ page }) => {
  await page.getByRole('button', { name: 'Eliminar Gas' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('status')).toHaveText('Gas se eliminó.');
  await page.reload();
  await expect(page.getByText('Alquiler', { exact: true })).toBeVisible();
  await expect(page.getByText('Gas', { exact: true })).toHaveCount(0);
});
