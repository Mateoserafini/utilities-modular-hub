import { expect, test, type Locator, type Page } from '@playwright/test';
import { apiFor, expectNoHorizontalScroll, registerViaUi, uniqueEmail } from './helpers';

/** Fecha de hoy del navegador, con el mismo criterio que reminders.spec.ts. */
async function localToday(page: Page): Promise<string> {
  return page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date()));
}

/** Despliega el formulario compacto de alta si todavía está colapsado. */
async function expandQuickAdd(form: Locator): Promise<void> {
  const more = form.getByRole('button', { name: 'Más opciones' });
  if (await more.isVisible()) await more.click();
}

/** "14 de marzo de 2026", como termina el nombre accesible de un día antes de la cantidad. */
function spoken(date: string): string {
  const value = new Date(`${date}T12:00:00Z`);
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-AR', { ...options, timeZone: 'UTC' }).format(value);
  return `${part({ day: 'numeric' })} de ${part({ month: 'long' })} de ${part({ year: 'numeric' })}`;
}

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

test('calendario: lunes primero, tocar un día, mes viejo, futuro, semana, recargar y desde el detalle editar y eliminar', async ({
  page,
  isMobile,
}) => {
  test.slow();
  const email = uniqueEmail('calendar-nav');
  await registerViaUi(page, 'Lucía', email);
  const api = await apiFor(page, email);
  const today = await localToday(page);
  const [year, month] = today.split('-').map(Number) as [number, number];
  const oldMonth = new Date(Date.UTC(year, month - 4, 1)).toISOString().slice(0, 7);
  const routine = await api<{ id: string }>('POST', '/reminders', {
    title: 'Rutina',
    date: `${oldMonth}-01`,
    time: '08:00',
    recurrence: 'daily',
  });
  await api('POST', `/reminders/${routine.id}/complete`, { date: `${oldMonth}-10` });

  const day = (date: string) =>
    page.getByRole('button', { name: new RegExp(`^\\S+ ${spoken(date)}(,|$)`, 'i') });
  const press = (target: Locator) => (isMobile ? target.tap() : target.click());
  const check = page.getByRole('button', { name: 'Marcar Rutina como hecho' });
  const uncheck = page.getByRole('button', { name: 'Desmarcar Rutina' });
  const days = page.getByRole('button', { name: / de \d{4}(,|$)/ });

  // El mes empieza en lunes; hoy y el día elegido se distinguen.
  await page.goto('/reminders?vista=mes');
  await expect(days.first()).toHaveAccessibleName(/^lunes /i);
  await expect(page.getByText('LuMaMiJuViSáDo')).toBeVisible();
  const other = `${today.slice(0, 8)}${today.endsWith('15') ? '16' : '15'}`;
  await press(day(other));
  await expect(day(other)).toHaveAttribute('aria-pressed', 'true');
  await expect(day(today)).toHaveAttribute('aria-pressed', 'false');
  await expect(day(today)).toHaveAttribute('aria-current', 'date');
  const fill = (target: Locator) =>
    target.evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect.poll(async () => (await fill(day(other))) !== (await fill(day(today)))).toBe(true);
  await expect(day(today).locator('.ring-2')).toBeVisible();
  await expectNoHorizontalScroll(page);
  if (isMobile) {
    const box = (await day(other).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }

  // Mes viejo: lo tachado sigue tachado, el resto no.
  for (const back of [1, 2, 3]) {
    await press(page.getByRole('button', { name: 'Anterior', exact: true }));
    // Un segundo toque antes de que se dibuje el mes partiría del mes anterior al primero.
    const shown = new Date(Date.UTC(year, month - 1 - back, 1));
    const name = new Intl.DateTimeFormat('es-AR', { month: 'long', timeZone: 'UTC' }).format(shown);
    await expect(
      page.getByRole('heading', { level: 2, name: `${name} ${shown.getUTCFullYear()}` }),
    ).toBeVisible();
  }
  await press(day(`${oldMonth}-10`));
  await expect(uncheck).toHaveAttribute('aria-pressed', 'true');
  await press(day(`${oldMonth}-11`));
  await expect(check).toBeEnabled();

  await press(page.getByRole('button', { name: 'Hoy', exact: true }));
  await expect(day(today)).toHaveAttribute('aria-pressed', 'true');
  await expect(check).toBeEnabled();

  // Un día futuro de la rutina no se puede tachar.
  const tomorrow = addDays(today, 1);
  await page.goto(`/reminders?vista=mes&fecha=${tomorrow}`);
  await expect(check).toBeDisabled();

  // Semana: 7 días de lunes a domingo con sus horas.
  await press(page.getByRole('radio', { name: 'Semana', exact: true }));
  await expect(days).toHaveCount(7);
  await expect(days.first()).toHaveAccessibleName(/^lunes /i);
  await expect(days.last()).toHaveAccessibleName(/^domingo /i);
  await expect(days.filter({ hasText: '08:00 Rutina' })).toHaveCount(7);
  await expectNoHorizontalScroll(page);
  await press(page.getByRole('button', { name: 'Siguiente', exact: true }));
  await expect(day(today)).toHaveCount(0);
  await press(page.getByRole('button', { name: 'Hoy', exact: true }));
  await expect(day(today)).toHaveAttribute('aria-pressed', 'true');

  // Recargar conserva la vista y el día elegido.
  await page.goto(`/reminders?vista=mes&fecha=${today}`);
  await press(day(other));
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Mes', exact: true })).toBeChecked();
  await expect(day(other)).toHaveAttribute('aria-pressed', 'true');

  // Agregar para otro día, y editar y eliminar desde el detalle.
  await press(page.getByRole('button', { name: 'Agregar para este día' }));
  const add = page.getByRole('form', { name: 'Nuevo recordatorio' });
  await expect(add.getByLabel('Fecha')).toHaveValue(other);
  await add.getByLabel('Título').fill('Vacuna');
  await add.getByRole('button', { name: 'Agregar' }).click();
  // El día suma la rutina y el nuevo.
  await expect(day(other)).toHaveAccessibleName(/, 2 recordatorios$/);
  await page.getByRole('button', { name: 'Editar Vacuna' }).click();
  const edit = page.getByRole('form', { name: 'Editar Vacuna' });
  await edit.getByLabel('Título').fill('Refuerzo');
  await edit.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('button', { name: 'Eliminar Refuerzo' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('button', { name: 'Editar Refuerzo' })).toHaveCount(0);
});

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
