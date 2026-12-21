import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'secreta123';

export function uniqueEmail(prefix = 'e2e'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

/** Completa el registro; la cuenta queda sin verificar, en la pantalla "Revisá tu correo". */
export async function registerUnverifiedViaUi(
  page: Page,
  name: string,
  email: string,
): Promise<void> {
  await page.goto('/register');
  await page.getByLabel('Nombre').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('heading', { name: 'Revisá tu correo' })).toBeVisible();
}

/** Marca el email como verificado con el hook de E2E (el test no puede leer el mail). */
export async function verifyEmailViaHook(page: Page, email: string): Promise<void> {
  const res = await page.request.post('/api/v1/__e2e/verify-email', { data: { email } });
  expect(res.status()).toBe(204);
}

/** Emite un token de recuperación con el hook de E2E (el test no puede leer el mail). */
export async function passwordResetTokenViaHook(page: Page, email: string): Promise<string> {
  const res = await page.request.post('/api/v1/__e2e/password-reset-link', { data: { email } });
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { data: { token: string } };
  return body.data.token;
}

/** Registra, verifica el email y deja al usuario en el Hub. */
export async function registerViaUi(page: Page, name: string, email: string): Promise<void> {
  await registerUnverifiedViaUi(page, name, email);
  await verifyEmailViaHook(page, email);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
}

export async function openMenuIfMobile(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile) await page.getByRole('button', { name: 'Abrir menú' }).click();
}
