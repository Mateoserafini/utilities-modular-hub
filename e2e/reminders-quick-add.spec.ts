import { expect, test } from '@playwright/test';
import { expectNoHorizontalScroll, registerViaUi, uniqueEmail } from './helpers';

test('el alta rápida deja lugar para escribir el título en 390 px @mobile', async ({ page }) => {
  await registerViaUi(page, 'Lucía', uniqueEmail('quick-add'));
  await page.goto('/reminders');
  const form = page.getByRole('form', { name: 'Nuevo recordatorio' });
  const title = await form.getByLabel('Título').boundingBox();
  expect(title!.width).toBeGreaterThanOrEqual(170);
  // "Agregar" sigue en la misma línea que el título.
  const add = await form.getByRole('button', { name: 'Agregar' }).boundingBox();
  expect(Math.abs(add!.y + add!.height - (title!.y + title!.height))).toBeLessThan(12);

  // "Más opciones" despliega fecha, hora, repetición y, con hora, el aviso.
  for (const field of ['Fecha', 'Hora', 'Se repite', 'Aviso']) {
    await expect(form.getByLabel(field)).toHaveCount(0);
  }
  await form.getByRole('button', { name: 'Más opciones' }).click();
  for (const field of ['Fecha', 'Hora', 'Se repite']) {
    await expect(form.getByLabel(field)).toBeVisible();
  }
  await form.getByLabel('Hora').fill('10:00');
  await expect(form.getByLabel('Aviso')).toBeVisible();
  await expectNoHorizontalScroll(page);
});
