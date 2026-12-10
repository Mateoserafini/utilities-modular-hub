import { expect, test, type Page } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

/** "miércoles 9 de diciembre" para ayer, en la zona horaria del navegador (la que usa la app). */
async function yesterdayLabel(page: Page): Promise<string> {
  return page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const weekday = new Intl.DateTimeFormat('es-AR', { weekday: 'long' }).format(d);
    const month = new Intl.DateTimeFormat('es-AR', { month: 'long' }).format(d);
    return `${weekday} ${d.getDate()} de ${month}`;
  });
}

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
  const yesterday = card.getByRole('button', {
    name: new RegExp(`^Leer, ${await yesterdayLabel(page)}:`),
  });
  await yesterday.click();
  await expect(yesterday).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByText('Racha: 2 días')).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole('article', { name: 'Leer' }).getByText('Racha: 2 días'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Desmarcar Leer de hoy' })).toBeVisible();
});

test('tildar solo ayer da racha de 1 día y marcar hoy la lleva a 2', async ({ page }) => {
  await registerViaUi(page, 'Nico', uniqueEmail('habits-streak'));
  await page.goto('/habits');
  await page.getByRole('button', { name: 'Nuevo hábito' }).click();
  const form = page.getByRole('form', { name: 'Nuevo hábito' });
  await form.getByLabel('Nombre').fill('Correr');
  await form.getByRole('button', { name: 'Guardar' }).click();
  const card = page.getByRole('article', { name: 'Correr' });
  await expect(card.getByText('Racha: 0 días')).toBeVisible();

  const yesterday = card.getByRole('button', {
    name: new RegExp(`^Correr, ${await yesterdayLabel(page)}:`),
  });
  await yesterday.click();
  await expect(yesterday).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByText('Racha: 1 día')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Marcar Correr como hecho hoy' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  await card.getByRole('button', { name: 'Marcar Correr como hecho hoy' }).click();
  await expect(card.getByText('Racha: 2 días')).toBeVisible();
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

  await page.reload();
  await expect(
    page.getByRole('article', { name: 'Gimnasio' }).getByRole('button', { name: /\(no toca\)$/ }),
  ).toHaveCount(5);
});
