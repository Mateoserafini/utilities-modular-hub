import { expect, test } from '@playwright/test';

test('sin sesión, / muestra la landing y no redirige al login', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Tu plata, tus hábitos y tus pendientes en un solo lugar.',
  );
  for (const name of ['Gastos', 'Hábitos', 'Recordatorios', 'Dividir gastos', 'Cómo pagar']) {
    await expect(page.getByRole('heading', { level: 3, name, exact: true })).toBeVisible();
  }
  await expect(page).toHaveTitle(/Utilities Hub/);
});

test('el botón "Crear cuenta" lleva al registro', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('region', { name: 'Inicio' })
    .getByRole('link', { name: 'Crear cuenta' })
    .click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible();
  await page.getByRole('link', { name: 'Volver al inicio' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('la landing no desborda horizontalmente en mobile', { tag: '@mobile' }, async ({ page }) => {
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  }
});
