import { expect, test, type Locator } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

/**
 * Celda de ayer en la matriz de 7 días que devuelve el servidor (índice 5 de 7: anteúltimo día,
 * antes de "Hoy"). Evita carreras de medianoche con `new Date()` en el navegador (TST-A6).
 */
function yesterdayCell(card: Locator, habitName: string): Locator {
  return card.getByRole('button', { name: new RegExp(`^${habitName}, `) }).nth(5);
}

test('crear hábito, marcar hoy, ver la racha y que persista', async ({ page }) => {
  await registerViaUi(page, 'Juli', uniqueEmail('habits'));
  await page.goto('/habits');
  await expect(page.getByText('Todavía no tenés hábitos. Creá el primero.')).toBeVisible();

  await page.getByRole('button', { name: 'Nuevo hábito' }).click();
  const form = page.getByRole('form', { name: 'Nuevo hábito' });
  await form.getByLabel('Nombre').fill('Leer');
  await form.getByLabel('Grupo (opcional)').fill('Estudio');
  await form.getByRole('radio', { name: 'Ícono Lectura' }).click();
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
  const yesterday = yesterdayCell(card, 'Leer');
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

  const yesterday = yesterdayCell(card, 'Correr');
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

test('editar hábito y eliminar vs archivar persiste tras recargar (TST-070)', async ({ page }) => {
  await registerViaUi(page, 'Sofi', uniqueEmail('habits-manage'));
  await page.goto('/habits');

  // Hábito sin check-ins → se edita y luego se elimina físicamente.
  await page.getByRole('button', { name: 'Nuevo hábito' }).click();
  let form = page.getByRole('form', { name: 'Nuevo hábito' });
  await form.getByLabel('Nombre').fill('Estirar');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('article', { name: 'Estirar' })).toBeVisible();

  await page.getByRole('button', { name: 'Editar Estirar' }).click();
  const editForm = page.getByRole('form', { name: 'Editar Estirar' });
  await editForm.getByLabel('Nombre').fill('Yoga');
  await editForm.getByRole('radio', { name: 'Días específicos' }).click();
  await editForm.getByRole('checkbox', { name: 'Martes' }).click();
  await editForm.getByRole('checkbox', { name: 'Viernes' }).click();
  await editForm.getByRole('button', { name: 'Guardar' }).click();

  await expect(page.getByRole('article', { name: 'Yoga' })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('article', { name: 'Yoga' }).getByRole('button', { name: /\(no toca\)$/ }),
  ).toHaveCount(5);

  // Hábito con check-in → al eliminarlo queda archivado con aviso.
  await page.getByRole('button', { name: 'Nuevo hábito' }).click();
  form = page.getByRole('form', { name: 'Nuevo hábito' });
  await form.getByLabel('Nombre').fill('Caminar');
  await form.getByRole('button', { name: 'Guardar' }).click();
  const walkCard = page.getByRole('article', { name: 'Caminar' });
  await walkCard.getByRole('button', { name: 'Marcar Caminar como hecho hoy' }).click();
  await expect(walkCard.getByText('Racha: 1 día')).toBeVisible();

  await page.getByRole('button', { name: 'Eliminar Yoga' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('status')).toHaveText('Yoga se eliminó.');
  await expect(page.getByRole('article', { name: 'Yoga' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Eliminar Caminar' }).click();
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Caminar quedó archivado: se conserva su historial.',
  );
  await expect(page.getByRole('article', { name: 'Caminar' })).toHaveCount(0);

  await page.reload();
  await expect(page.getByText('Todavía no tenés hábitos. Creá el primero.')).toBeVisible();
});
