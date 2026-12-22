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

export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(page.viewportSize()!.width);
}

export type Api = <T = unknown>(method: string, path: string, data?: object) => Promise<T>;

/**
 * Pedidos a la API como ese usuario, para sembrar datos sin pasar por los formularios; falla si no
 * responde 2xx.
 */
export async function apiFor(page: Page, email: string): Promise<Api> {
  const login = await page.request.post('/api/v1/auth/login', {
    data: { email, password: PASSWORD },
  });
  expect(login.status()).toBe(200);
  const token = ((await login.json()) as { data: { accessToken: string } }).data.accessToken;
  return async <T>(method: string, path: string, data?: object) => {
    const res = await page.request.fetch(`/api/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      ...(data ? { data } : {}),
    });
    expect(res.ok(), `${method} ${path} → ${res.status()}`).toBe(true);
    return res.status() === 204 ? (undefined as T) : ((await res.json()) as { data: T }).data;
  };
}

/** Las cuentas demo se limitan a 5 por hora e IP (CU-19): este test pide la suya desde otra. */
export async function demoFromIp(page: Page, ip: string): Promise<void> {
  await page.route('**/api/v1/auth/demo', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': ip } }),
  );
}

export async function openMenuIfMobile(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile) await page.getByRole('button', { name: 'Abrir menú' }).click();
}
