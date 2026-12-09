import { expect, test } from '@playwright/test';
import { openMenuIfMobile, registerViaUi, uniqueEmail } from './helpers';

test.beforeEach(async ({ page }) => {
  await registerViaUi(page, 'Dani', uniqueEmail('profile'));
});

test('perfil: guarda preferencias, aplica el tema y persisten tras recargar', async ({ page }) => {
  await page.goto('/profile');
  await page.getByLabel('Nombre').fill('Dani Gómez');
  await page.getByLabel('Moneda base').selectOption('USD');
  await page.getByLabel('Zona horaria').selectOption('Europe/Madrid');
  await page.getByRole('radio', { name: 'Oscuro' }).check();
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('status')).toHaveText('Cambios guardados.');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.reload();
  await expect(page.getByLabel('Nombre')).toHaveValue('Dani Gómez');
  await expect(page.getByLabel('Moneda base')).toHaveValue('USD');
  await expect(page.getByLabel('Zona horaria')).toHaveValue('Europe/Madrid');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('módulos: desactivar Hábitos lo saca del sidebar y persiste', async ({ page, isMobile }) => {
  await page.goto('/modules');
  const habits = page.getByRole('switch', { name: 'Hábitos' });
  await expect(habits).toHaveAttribute('aria-checked', 'true');
  await habits.click();
  await expect(habits).toHaveAttribute('aria-checked', 'false');

  await page.reload();
  await expect(page.getByRole('switch', { name: 'Hábitos' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await openMenuIfMobile(page, isMobile);
  const nav = page.getByRole('navigation', { name: 'Principal' }).last();
  await expect(nav.getByRole('link', { name: 'Gastos' })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Hábitos' })).toHaveCount(0);

  await page.goto('/habits');
  await expect(page.getByRole('heading', { name: 'Módulos' })).toBeVisible();
});
