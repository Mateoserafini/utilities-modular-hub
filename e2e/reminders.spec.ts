import { expect, test, type Page } from '@playwright/test';
import { openMenuIfMobile, registerViaUi, uniqueEmail } from './helpers';

/** "Hoy" y el día de la semana de mañana, en la zona horaria del navegador (la que usa la app). */
async function localDates(page: Page): Promise<{ today: string; tomorrowWeekday: string }> {
  return page.evaluate(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const weekday = new Intl.DateTimeFormat('es-AR', { weekday: 'long' }).format(tomorrow);
    return {
      today: new Intl.DateTimeFormat('en-CA').format(new Date()),
      tomorrowWeekday: weekday.charAt(0).toUpperCase() + weekday.slice(1),
    };
  });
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

  await form.getByLabel('Título').fill('Turno médico');
  await form.getByLabel('Fecha').fill(today);
  await form.getByLabel('Hora').fill('09:30');
  await form.getByRole('button', { name: 'Agregar' }).click();
  await expect(form.getByLabel('Título')).toHaveValue('');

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
