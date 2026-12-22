import { expect, test, type Locator, type Page } from '@playwright/test';
import { apiFor, registerViaUi, uniqueEmail } from './helpers';

/** Fecha de hoy del navegador, con el mismo criterio que reminders.spec.ts. */
async function localToday(page: Page): Promise<string> {
  return page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date()));
}

/** Despliega el formulario compacto de alta si todavía está colapsado. */
async function expandQuickAdd(form: Locator): Promise<void> {
  const more = form.getByRole('button', { name: 'Más opciones' });
  if (await more.isVisible()) await more.click();
}

const rgb = (hex: string) =>
  `rgb(${[1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)).join(', ')})`;

test('categorías: elegirla al editar, verla en el Resumen y en los puntos, y cambiarle el color', async ({
  page,
  isMobile,
}) => {
  const email = uniqueEmail('category-colors');
  await registerViaUi(page, 'Lucía', email);
  const api = await apiFor(page, email);
  const categories = await api<{ id: string; name: string; color: string }[]>(
    'GET',
    '/reminders/categories',
  );
  const salud = categories.find((c) => c.name === 'Salud')!;
  const trabajo = categories.find((c) => c.name === 'Trabajo')!;
  const today = await localToday(page);
  await api('POST', '/reminders', { title: 'Control', date: today });
  await api('POST', '/reminders', { title: 'Informe', date: today, categoryId: trabajo.id });

  await page.goto('/reminders');
  await page.getByRole('button', { name: 'Editar Control' }).click();
  const edit = page.getByRole('form', { name: 'Editar Control' });
  await edit.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Salud' });
  await edit.getByRole('button', { name: 'Guardar' }).click();
  const control = page
    .getByRole('region', { name: 'Hoy' })
    .getByRole('listitem')
    .filter({ hasText: 'Control' });
  await expect(control.getByText('Salud', { exact: true })).toBeVisible();
  await expect(control.locator('[data-category-dot]')).toHaveCSS(
    'background-color',
    rgb(salud.color),
  );

  await page.goto('/');
  const hub = page.getByRole('region', { name: 'Recordatorios de hoy' });
  await expect(hub.getByText('Salud', { exact: true })).toBeVisible();
  await expect(hub.getByText('Trabajo', { exact: true })).toBeVisible();

  // Puntos del calendario: cada uno con su color, con el día elegido o no, y en modo oscuro.
  const todayButton = page.locator('button[aria-current="date"]');
  const dots = todayButton.locator(isMobile ? '[data-dot]' : '[data-label-dot]');
  const colors = () =>
    dots.evaluateAll((all) =>
      all.map((dot) => {
        const { backgroundColor, borderTopColor, borderTopWidth } = getComputedStyle(dot);
        return borderTopWidth === '0px' ? backgroundColor : `aro ${borderTopColor}`;
      }),
    );
  const both = [rgb(salud.color), rgb(trabajo.color)].sort();
  const otherDay = `${today.slice(0, 8)}${today.endsWith('01') ? '02' : '01'}`;
  for (const fecha of [today, otherDay]) {
    await page.goto(`/reminders?vista=mes&fecha=${fecha}`);
    await expect(todayButton).toHaveAttribute('aria-pressed', String(fecha === today));
    await expect.poll(async () => (await colors()).sort()).toEqual(both);
    await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
    await expect.poll(async () => (await colors()).sort()).toEqual(both);
  }

  // Hecho: el punto queda como un aro del mismo color.
  await page.goto('/reminders?vista=mes');
  await page.getByRole('button', { name: 'Marcar Control como hecho' }).click();
  await expect
    .poll(async () => (await colors()).sort())
    .toEqual([`aro ${rgb(salud.color)}`, rgb(trabajo.color)].sort());

  await page.goto('/reminders/categories');
  await page.getByRole('button', { name: 'Editar Salud' }).click();
  const form = page.getByRole('form', { name: 'Editar Salud' });
  await form.getByRole('radio', { name: 'Color Pino', exact: true }).click();
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(form).toHaveCount(0);
  await page.goto('/reminders');
  await expect(control.locator('[data-category-dot]')).toHaveCSS(
    'background-color',
    'rgb(29, 120, 110)',
  );
});

test('Categorías de recordatorios: crear con color, asignar, verla en Lista y calendario, eliminarla (CU-21)', async ({
  page,
  isMobile,
}) => {
  await registerViaUi(page, 'Lucía', uniqueEmail('reminder-categories'));
  await page.goto('/reminders');
  await expect(page.getByRole('heading', { name: 'Recordatorios', level: 1 })).toBeVisible();

  // "Categorías" abre la pantalla, que trae las 5 iniciales.
  await page.getByRole('link', { name: 'Categorías', exact: true }).click();
  await expect(page).toHaveURL(/\/reminders\/categories$/);
  await expect(page.getByRole('heading', { name: 'Categorías', level: 1 })).toBeVisible();
  const categories = page.getByRole('list', { name: 'Categorías de recordatorios' });
  for (const name of ['Salud', 'Trabajo', 'Casa', 'Pagos', 'Personal']) {
    await expect(categories.getByText(name, { exact: true })).toBeVisible();
  }

  // Crear una con su color.
  await page.getByRole('button', { name: 'Nueva categoría' }).click();
  const createForm = page.getByRole('form', { name: 'Nueva categoría' });
  await createForm.getByLabel('Nombre').fill('Estudio');
  await createForm.getByRole('radio', { name: 'Color Pino', exact: true }).click();
  await createForm.getByRole('button', { name: 'Guardar' }).click();
  await expect(categories.getByText('Estudio', { exact: true })).toBeVisible();

  // Asignarla a un recordatorio nuevo, para hoy.
  await page.getByRole('link', { name: 'Volver a Recordatorios', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Recordatorios', level: 1 })).toBeVisible();
  const today = await localToday(page);
  const form = page.getByRole('form', { name: 'Nuevo recordatorio' });
  await expandQuickAdd(form);
  await form.getByLabel('Título').fill('Repasar apuntes');
  await form.getByLabel('Fecha').fill(today);
  await form.getByLabel('Categoría', { exact: true }).selectOption({ label: 'Estudio' });
  await form.getByRole('button', { name: 'Agregar' }).click();

  // Se ve en la Lista, con su nombre.
  const todaySection = page.getByRole('region', { name: 'Hoy' });
  const row = todaySection.getByRole('listitem').filter({ hasText: 'Repasar apuntes' });
  await expect(row).toBeVisible();
  await expect(row.getByText('Estudio', { exact: true })).toBeVisible();

  // Y en el calendario, con el punto del color (Mobile: punto del día; Desktop: antes del título).
  await page.getByRole('radio', { name: 'Calendario', exact: true }).click();
  const todayButton = page.locator('button[aria-current="date"]');
  await expect(todayButton).toHaveAccessibleName(/, 1 recordatorio$/);
  const dot = todayButton.locator(isMobile ? '[data-dot]' : '[data-label-dot]');
  await expect(dot).toHaveCount(1);
  await expect(dot).toHaveCSS('background-color', 'rgb(29, 120, 110)');
  const detail = page.getByRole('region').filter({ has: page.getByRole('heading', { level: 3 }) });
  await expect(detail.getByText('Estudio', { exact: true })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);

  // Eliminarla: el recordatorio sigue, sin categoría.
  await page.goto('/reminders/categories');
  await expect(page.getByRole('heading', { name: 'Categorías', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Eliminar Estudio' }).click();
  await expect(
    categories.getByText('Los recordatorios de esta categoría quedan sin categoría.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(categories.getByText('Estudio', { exact: true })).toHaveCount(0);

  await page.getByRole('link', { name: 'Volver a Recordatorios', exact: true }).click();
  const sameRow = page
    .getByRole('region', { name: 'Hoy' })
    .getByRole('listitem')
    .filter({ hasText: 'Repasar apuntes' });
  await expect(sameRow).toBeVisible();
  await expect(sameRow.getByText('Estudio', { exact: true })).toHaveCount(0);
});
