import { expect, test } from '@playwright/test';
import { CATEGORY_COLORS } from '../shared/src/categories';
import { lowContrast } from './contrast';
import { apiFor, registerViaUi, uniqueEmail } from './helpers';

// Bloque G de Documents/pendientes.md: en modo oscuro (y claro) se lee todo, con la paleta completa.
test('contraste: Resumen, Recordatorios, Hábitos, categorías y Gastos en claro y oscuro', async ({
  page,
  isMobile,
}) => {
  test.slow();
  const email = uniqueEmail('contrast');
  await registerViaUi(page, 'Sol', email);
  const api = await apiFor(page, email);
  const today = await page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date()));

  for (const [index, color] of CATEGORY_COLORS.entries()) {
    const habit = await api<{ id: string }>('POST', '/habits', { name: `Hábito ${index}`, color });
    if (index % 2 === 0) await api('POST', `/habits/${habit.id}/toggle`, {});
    await api('POST', '/reminders/categories', { name: `Tono ${index}`, color });
  }
  const categories = await api<{ id: string }[]>('GET', '/reminders/categories');
  for (const [index, category] of categories.slice(-4).entries()) {
    const reminder = await api<{ id: string }>('POST', '/reminders', {
      title: `Pendiente ${index}`,
      date: today,
      time: '10:00',
      categoryId: category.id,
    });
    if (index % 2 === 0) await api('POST', `/reminders/${reminder.id}/complete`, {});
  }

  const failures: string[] = [];
  for (const [path, ready] of [
    ['/', 'Hola, Sol'],
    ['/reminders', 'Pendiente 1'],
    ['/reminders?vista=mes', 'Agregar para este día'],
    ['/habits', 'Hábito 11'],
    ['/reminders/categories', 'Tono 11'],
    ['/expenses', 'No hay movimientos en este mes.'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(ready).first()).toBeVisible();
    await expect(page.getByRole('status')).toHaveCount(0);
    // El "+" escondido no se mide: en el Resumen tiene que estar a la vista para medirse ahí.
    if (path === '/' && isMobile) {
      const floating = page.getByRole('button', { name: 'Acción rápida' }).locator('..');
      await expect(floating).toHaveCSS('opacity', '1');
    }
    for (const theme of ['dark', 'light'] as const) {
      failures.push(...(await lowContrast(page, theme)).map((f) => `${path} ${f}`));
    }
  }
  expect(failures).toEqual([]);
});

// El anillo azul de foco casi no se ve sobre el amarillo: en la hoja pera va en su tinta.
for (const colorScheme of ['light', 'dark'] as const) {
  test(`foco sobre la hoja pera: anillo en tinta, en ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/');
    const sheet = page.locator('.pear-sheet').first();
    const control = sheet.locator('a, button').first();
    await control.focus();
    const ink = await sheet.evaluate((el) => getComputedStyle(el).color);
    await expect(control).toHaveCSS('outline-style', 'solid');
    await expect(control).toHaveCSS('outline-color', ink);
  });
}
