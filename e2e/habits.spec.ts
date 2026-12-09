import { expect, test } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

test('crear hábito, marcar hoy, ver la racha y que persista', async ({ page }) => {
  await registerViaUi(page, 'Juli', uniqueEmail('habits'));
  await page.goto('/habits');
  await expect(page.getByText('Todavía no tenés hábitos. Creá el primero.')).toBeVisible();

  await page.getByRole('button', { name: 'Nuevo hábito' }).click();
  const form = page.getByRole('form', { name: 'Nuevo hábito' });
  await form.getByLabel('Nombre').fill('Leer');
  await form.getByLabel('Grupo (opcional)').fill('Estudio');
  await form.getByRole('radio', { name: 'Ícono book-open' }).click();
  await form.getByRole('button', { name: 'Guardar' }).click();

  const card = page.getByRole('article', { name: 'Leer' });
  await expect(card.getByText('Racha: 0 días')).toBeVisible();

  await card.getByRole('button', { name: 'Marcar Leer como hecho hoy' }).click();
  await expect(card.getByRole('button', { name: 'Desmarcar Leer de hoy' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(card.getByText('Racha: 1 día')).toBeVisible();

  // Tildar ayer desde la matriz suma a la racha.
  const yesterday = card.getByRole('button', { name: /^Leer, / }).nth(5);
  await yesterday.click();
  await expect(yesterday).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByText('Racha: 2 días')).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole('article', { name: 'Leer' }).getByText('Racha: 2 días'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Desmarcar Leer de hoy' })).toBeVisible();
});

test('hábito en días específicos', async ({ page }) => {
  await registerViaUi(page, 'Kari', uniqueEmail('habits-weekly'));
  await page.goto('/habits');
  await page.getByRole('button', { name: 'Nuevo hábito' }).click();
  const form = page.getByRole('form', { name: 'Nuevo hábito' });
  await form.getByLabel('Nombre').fill('Gimnasio');
  await form.getByRole('radio', { name: 'Días específicos' }).click();
  await form.getByRole('checkbox', { name: 'Lunes' }).click();
  await form.getByRole('checkbox', { name: 'Jueves' }).click();
  await form.getByRole('button', { name: 'Guardar' }).click();
  const card = page.getByRole('article', { name: 'Gimnasio' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('button', { name: /\(no toca\)$/ })).toHaveCount(5);
});
