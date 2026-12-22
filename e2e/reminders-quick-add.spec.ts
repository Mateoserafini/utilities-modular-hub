import { expect, test } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

test('el alta rápida deja lugar para escribir el título en 390 px @mobile', async ({ page }) => {
  await registerViaUi(page, 'Lucía', uniqueEmail('quick-add'));
  await page.goto('/reminders');
  const form = page.getByRole('form', { name: 'Nuevo recordatorio' });
  const title = await form.getByLabel('Título').boundingBox();
  expect(title!.width).toBeGreaterThanOrEqual(170);
  // "Agregar" sigue en la misma línea que el título.
  const add = await form.getByRole('button', { name: 'Agregar' }).boundingBox();
  expect(Math.abs(add!.y + add!.height - (title!.y + title!.height))).toBeLessThan(12);
});
