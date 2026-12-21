import { expect, test, type Page } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

test.beforeEach(async ({ page }) => {
  await registerViaUi(page, 'Fede', uniqueEmail('tx'));
  await page.goto('/expenses');
});

async function addMovement(
  page: Page,
  values: { type?: 'Gasto' | 'Ingreso'; amount: string; category: string; description?: string },
) {
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  const form = page.getByRole('form', { name: 'Nuevo movimiento' });
  if (values.type) await form.getByRole('radio', { name: values.type }).click();
  await form.getByLabel('Monto').fill(values.amount);
  await form.getByLabel('Categoría').selectOption({ label: values.category });
  if (values.description) await form.getByLabel('Descripción (opcional)').fill(values.description);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toBeHidden();
}

test('cargar, editar y borrar movimientos persiste tras recargar', async ({ page }) => {
  const list = page.getByRole('list', { name: 'Movimientos' });
  await expect(list.getByText('No hay movimientos en este mes.')).toBeVisible();

  await addMovement(page, { type: 'Ingreso', amount: '850000', category: 'Sueldo' });
  await addMovement(page, { amount: '1500,50', category: 'Comida', description: 'Verdulería' });

  await expect(list.getByText('Verdulería')).toBeVisible();
  await expect(list.getByText('−$ 1.500,50', { exact: true })).toBeVisible();
  await expect(list.getByText('+$ 850.000,00', { exact: true })).toBeVisible();

  await page.reload();
  await expect(list.getByText('Verdulería')).toBeVisible();

  await page.getByRole('button', { name: 'Editar Verdulería' }).click();
  const edit = page.getByRole('form', { name: 'Editar movimiento' });
  await edit.getByLabel('Monto').fill('1600');
  await edit.getByRole('button', { name: 'Guardar' }).click();
  await expect(list.getByText('−$ 1.600,00', { exact: true })).toBeVisible();
  await expect(list.getByText('−$ 1.500,50', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Eliminar Sueldo' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(list.getByText('+$ 850.000,00', { exact: true })).toHaveCount(0);

  await page.reload();
  await expect(list.getByText('−$ 1.600,00', { exact: true })).toBeVisible();
  await expect(list.getByText('+$ 850.000,00', { exact: true })).toHaveCount(0);
});

test('un movimiento con fecha de otro mes aparece en ese mes', async ({ page }) => {
  const previousMonth = await page.evaluate(() => {
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    const yyyy = target.getFullYear();
    const mm = String(target.getMonth() + 1).padStart(2, '0');
    const formatted = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' }).format(
      target,
    );
    return {
      iso: `${yyyy}-${mm}-15`,
      heading: formatted.charAt(0).toUpperCase() + formatted.slice(1),
    };
  });

  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  const form = page.getByRole('form', { name: 'Nuevo movimiento' });
  await form.getByLabel('Monto').fill('300');
  await form.getByLabel('Categoría').selectOption({ label: 'Luz' });
  await form.getByLabel('Fecha').fill(previousMonth.iso);
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText(previousMonth.heading)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Movimientos' }).getByText('Luz')).toBeVisible();

  // El mes actual no se contaminó con ese movimiento.
  await page.reload();
  await expect(
    page.getByRole('list', { name: 'Movimientos' }).getByText('No hay movimientos en este mes.'),
  ).toBeVisible();
});

test('cancelar la eliminación conserva el movimiento, también tras recargar', async ({ page }) => {
  await addMovement(page, { amount: '700', category: 'Comida', description: 'Panadería' });
  const list = page.getByRole('list', { name: 'Movimientos' });
  await page.getByRole('button', { name: 'Eliminar Panadería' }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(list.getByText('Panadería')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Eliminar Panadería' })).toBeVisible();

  await page.reload();
  await expect(list.getByText('Panadería')).toBeVisible();
  await expect(list.getByText('−$ 700,00', { exact: true })).toBeVisible();
});
