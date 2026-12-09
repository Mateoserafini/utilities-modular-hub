import { expect, test } from '@playwright/test';
import { PASSWORD, openMenuIfMobile, registerViaUi, uniqueEmail } from './helpers';

test('registro, sesión persistente, logout y login', async ({ page, isMobile }) => {
  const email = uniqueEmail('auth');
  await registerViaUi(page, 'Ana E2E', email);
  await expect(page.getByText('Hola, Ana E2E')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();

  await openMenuIfMobile(page, isMobile);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Hola, Ana E2E')).toBeVisible();
});

test('contraseña incorrecta muestra un error', async ({ page }) => {
  const email = uniqueEmail('wrong');
  await registerViaUi(page, 'Beto', email);
  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña').fill('incorrecta1');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('Email o contraseña incorrectos.');
});

test('sin sesión, una ruta privada redirige al login', async ({ page }) => {
  await page.goto('/habits');
  await expect(page).toHaveURL(/\/login$/);
});
