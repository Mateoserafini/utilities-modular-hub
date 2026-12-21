import { expect, test, type Locator, type Page } from '@playwright/test';
import { openMenuIfMobile, registerViaUi, uniqueEmail } from './helpers';

/**
 * Fechas de ayer, hoy y el día de la semana de mañana a partir de un único instante local
 * (evita inconsistencia si el reloj cruza medianoche entre lecturas, TST-A6).
 */
async function localDates(
  page: Page,
): Promise<{ yesterday: string; today: string; tomorrowWeekday: string }> {
  return page.evaluate(() => {
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    const fmt = new Intl.DateTimeFormat('en-CA');
    const weekday = new Intl.DateTimeFormat('es-AR', { weekday: 'long' }).format(tomorrow);
    return {
      yesterday: fmt.format(yesterday),
      today: fmt.format(now),
      tomorrowWeekday: weekday.charAt(0).toUpperCase() + weekday.slice(1),
    };
  });
}

/** Despliega el formulario compacto de alta si todavía está colapsado (UI-E3-02). */
async function expandQuickAdd(form: Locator): Promise<void> {
  const more = form.getByRole('button', { name: 'Más opciones' });
  if (await more.isVisible()) await more.click();
}

test('Recordatorios: crear uno único y uno semanal, tachar, verlo en el Resumen y eliminar', async ({
  page,
  isMobile,
}) => {
  await registerViaUi(page, 'Lucía', uniqueEmail('reminders'));
  await openMenuIfMobile(page, isMobile);
  await page
    .getByRole('navigation', { name: 'Principal' })
    .getByRole('link', { name: 'Recordatorios' })
    .click();
  await expect(page.getByRole('heading', { name: 'Recordatorios', level: 1 })).toBeVisible();
  await expect(
    page.getByText('Todavía no anotaste nada. Agregá tu primer recordatorio arriba.'),
  ).toBeVisible();

  const { today, tomorrowWeekday } = await localDates(page);
  const form = page.getByRole('form', { name: 'Nuevo recordatorio' });

  await expandQuickAdd(form);
  await form.getByLabel('Título').fill('Turno médico');
  await form.getByLabel('Fecha').fill(today);
  await form.getByLabel('Hora').fill('09:30');
  await form.getByRole('button', { name: 'Agregar' }).click();
  await expect(form.getByLabel('Título')).toHaveValue('');

  await expandQuickAdd(form);
  await form.getByLabel('Título').fill('Gimnasio');
  await form.getByLabel('Fecha').fill(today);
  await form.getByLabel('Se repite').selectOption('weekly');
  await form.getByRole('checkbox', { name: tomorrowWeekday }).click();
  await form.getByRole('button', { name: 'Agregar' }).click();

  const todaySection = page.getByRole('region', { name: 'Hoy' });
  const upcoming = page.getByRole('region', { name: 'Próximos' });
  await expect(todaySection.getByText('Turno médico')).toBeVisible();
  await expect(todaySection.getByText('hoy · 09:30')).toBeVisible();
  await expect(upcoming.getByText('Gimnasio')).toBeVisible();
  await expect(upcoming.getByText(/^mañana · Cada semana/)).toBeVisible();
  await expect(todaySection.getByText('Gimnasio')).toHaveCount(0);

  await todaySection.getByRole('button', { name: 'Marcar Turno médico como hecho' }).click();
  await expect(
    todaySection.getByRole('button', { name: 'Desmarcar Turno médico' }),
  ).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/');
  const hub = page.getByRole('region', { name: 'Recordatorios de hoy' });
  await expect(hub.getByText('Turno médico')).toBeVisible();
  await expect(hub.getByRole('button', { name: 'Desmarcar Turno médico' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(hub.getByText('1 de 1 hechos')).toBeVisible();

  await hub.getByRole('link', { name: 'Ver recordatorios' }).click();
  await page.getByRole('button', { name: 'Eliminar Gimnasio' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('Gimnasio')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('region', { name: 'Hoy' }).getByText('Turno médico')).toBeVisible();
  await expect(page.getByText('Gimnasio')).toHaveCount(0);
});

test('Recordatorios: alta rápida Sin fecha, editar con Aviso y sección Vencidos (TST-069)', async ({
  page,
}) => {
  await registerViaUi(page, 'Clara', uniqueEmail('reminders-ext'));
  await page.goto('/reminders');
  await expect(page.getByRole('heading', { name: 'Recordatorios', level: 1 })).toBeVisible();

  const { yesterday, today } = await localDates(page);
  const form = page.getByRole('form', { name: 'Nuevo recordatorio' });

  // Alta rápida compacta (sin desplegar "Más opciones") → va a "Sin fecha".
  await form.getByLabel('Título').fill('Comprar lámpara');
  await form.getByRole('button', { name: 'Agregar' }).click();
  await expect(
    page.getByRole('region', { name: 'Sin fecha' }).getByText('Comprar lámpara'),
  ).toBeVisible();

  // Con fecha de hoy, hora y Aviso "15 min antes".
  await expandQuickAdd(form);
  await form.getByLabel('Título').fill('Reunión equipo');
  await form.getByLabel('Fecha').fill(today);
  await form.getByLabel('Hora').fill('14:00');
  await form.getByLabel('Aviso').selectOption('15');
  await form.getByRole('button', { name: 'Agregar' }).click();
  await expect(page.getByRole('region', { name: 'Hoy' }).getByText('Reunión equipo')).toBeVisible();

  // Con fecha de ayer → va a "Vencidos" y se refleja en el Hub.
  await expandQuickAdd(form);
  await form.getByLabel('Título').fill('Pagar patente');
  await form.getByLabel('Fecha').fill(yesterday);
  await form.getByRole('button', { name: 'Agregar' }).click();
  await expect(
    page.getByRole('region', { name: 'Vencidos' }).getByText('Pagar patente'),
  ).toBeVisible();

  // Recargar y editar "Reunión equipo": Aviso 15 min antes persiste; cambiar título y hora.
  await page.reload();
  await page.getByRole('button', { name: 'Editar Reunión equipo' }).click();
  const editForm = page.getByRole('form', { name: 'Editar Reunión equipo' });
  await expect(editForm.getByLabel('Aviso')).toHaveValue('15');
  await editForm.getByLabel('Título').fill('Reunión producto');
  await editForm.getByLabel('Hora').fill('16:30');
  await editForm.getByRole('button', { name: 'Guardar' }).click();

  const todaySection = page.getByRole('region', { name: 'Hoy' });
  await expect(todaySection.getByText('Reunión producto')).toBeVisible();
  await expect(todaySection.getByText('hoy · 16:30')).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole('region', { name: 'Hoy' }).getByText('Reunión producto'),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Sin fecha' }).getByText('Comprar lámpara'),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Vencidos' }).getByText('Pagar patente'),
  ).toBeVisible();

  // En el Hub aparece el contador de vencidos.
  await page.goto('/');
  const hub = page.getByRole('region', { name: 'Recordatorios de hoy' });
  await expect(hub.getByText('1 vencido')).toBeVisible();
});
