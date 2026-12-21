import { expect, test, type Locator, type Page } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

/** Fecha de hoy del navegador, con el mismo criterio que reminders.spec.ts. */
async function localToday(page: Page): Promise<string> {
  return page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date()));
}

/** Despliega el formulario compacto de alta si todavía está colapsado. */
async function expandQuickAdd(form: Locator): Promise<void> {
  const more = form.getByRole('button', { name: 'Más opciones' });
  if (await more.isVisible()) await more.click();
}

test('Calendario de recordatorios: ver, tachar, agregar para el día, cambiar a Semana y recargar (CU-20)', async ({
  page,
}) => {
  await registerViaUi(page, 'Lucía', uniqueEmail('reminders-calendar'));
  await page.goto('/reminders');
  await expect(page.getByRole('heading', { name: 'Recordatorios', level: 1 })).toBeVisible();

  const today = await localToday(page);
  const form = page.getByRole('form', { name: 'Nuevo recordatorio' });
  await expandQuickAdd(form);
  await form.getByLabel('Título').fill('Turno médico');
  await form.getByLabel('Fecha').fill(today);
  await form.getByLabel('Hora').fill('09:30');
  await form.getByRole('button', { name: 'Agregar' }).click();
  await expect(page.getByRole('region', { name: 'Hoy' }).getByText('Turno médico')).toBeVisible();

  // Lista -> Calendario: entra en Mes, con el día de hoy elegido.
  await expect(page.getByRole('radio', { name: 'Lista', exact: true })).toBeChecked();
  await page.getByRole('radio', { name: 'Calendario', exact: true }).click();
  await expect(page).toHaveURL(/[?&]vista=mes(&|$)/);
  await expect(page.getByRole('radio', { name: 'Mes', exact: true })).toBeChecked();
  const todayButton = page.locator('button[aria-current="date"]');
  await expect(todayButton).toHaveAttribute('aria-pressed', 'true');
  await expect(todayButton).toHaveAccessibleName(/, 1 recordatorio$/);

  // Sin scroll horizontal (390 px en Mobile).
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);

  // Detalle del día: tachar desde ahí.
  const detail = page.getByRole('region').filter({ has: page.getByRole('heading', { level: 3 }) });
  await expect(detail.getByText('Turno médico')).toBeVisible();
  await expect(detail.getByText('09:30')).toBeVisible();
  await detail.getByRole('button', { name: 'Marcar Turno médico como hecho' }).click();
  await expect(detail.getByRole('button', { name: 'Desmarcar Turno médico' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // "Agregar para este día" carga la fecha elegida.
  await detail.getByRole('button', { name: 'Agregar para este día' }).click();
  const addForm = page.getByRole('form', { name: 'Nuevo recordatorio' });
  await expect(addForm.getByLabel('Fecha')).toHaveValue(today);
  await addForm.getByLabel('Título').fill('Dentista');
  await addForm.getByRole('button', { name: 'Agregar' }).click();
  await expect(detail.getByText('Dentista')).toBeVisible();
  await expect(todayButton).toHaveAccessibleName(/, 2 recordatorios$/);

  // Mes -> Semana, y la vista sigue al recargar.
  await page.getByRole('radio', { name: 'Semana', exact: true }).click();
  await expect(page).toHaveURL(/[?&]vista=semana(&|$)/);
  await expect(page.getByRole('radio', { name: 'Semana', exact: true })).toBeChecked();
  await page.reload();
  await expect(page).toHaveURL(/[?&]vista=semana(&|$)/);
  await expect(page.getByRole('radio', { name: 'Calendario', exact: true })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Semana', exact: true })).toBeChecked();
  await expect(page.locator('button[aria-current="date"]')).toHaveAccessibleName(
    /, 2 recordatorios$/,
  );
  await expect(detail.getByText('Dentista')).toBeVisible();
  await expect(detail.getByText('Turno médico')).toBeVisible();
});
