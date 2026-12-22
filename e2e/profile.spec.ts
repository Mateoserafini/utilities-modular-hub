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
  // Acotado a la sección: en Perfil hay otras regiones `status` (cargas y avisos).
  await expect(page.getByRole('region', { name: 'Cuenta' }).getByRole('status')).toHaveText(
    'Cambios guardados.',
  );
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.reload();
  await expect(page.getByLabel('Nombre')).toHaveValue('Dani Gómez');
  await expect(page.getByLabel('Moneda base')).toHaveValue('USD');
  await expect(page.getByLabel('Zona horaria')).toHaveValue('Europe/Madrid');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('perfil: detectar la zona horaria y previsualizar el tema sin guardar', async ({
  page,
  isMobile,
}) => {
  await page.goto('/profile');
  const zone = page.getByLabel('Zona horaria');
  const browserZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  await zone.selectOption('Europe/Madrid');
  await page.getByRole('button', { name: 'Detectar automáticamente' }).click();
  await expect(zone).toHaveValue(browserZone);

  const html = page.locator('html');
  await page.getByRole('radio', { name: 'Oscuro' }).check();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  // Salir sin guardar vuelve al tema guardado.
  await openMenuIfMobile(page, isMobile);
  await page
    .getByRole('navigation', { name: 'Principal' })
    .last()
    .getByRole('link', { name: 'Resumen', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('preferencias de tarjeta: modo de pago e IIBB persisten tras recargar', async ({ page }) => {
  await page.goto('/profile');
  const form = page.getByRole('form', { name: 'Compras en dólares' });
  await expect(form.getByRole('radio', { name: /En pesos/ })).toBeChecked();
  await expect(form.getByLabel('IIBB de tu provincia (%)')).toHaveValue('2,00');

  await form.getByRole('radio', { name: /Con dólares/ }).check();
  await form.getByLabel('IIBB de tu provincia (%)').fill('3,5');
  await form.getByRole('button', { name: 'Guardar preferencias' }).click();
  await expect(form.getByRole('status')).toHaveText('Preferencias guardadas.');

  await page.reload();
  const reloaded = page.getByRole('form', { name: 'Compras en dólares' });
  await expect(reloaded.getByRole('radio', { name: /Con dólares/ })).toBeChecked();
  await expect(reloaded.getByLabel('IIBB de tu provincia (%)')).toHaveValue('3,50');
});

test('módulos: desactivar y reactivar Hábitos conserva sus datos', async ({ page }) => {
  await page.goto('/habits');
  await page.getByRole('button', { name: 'Nuevo hábito' }).click();
  const form = page.getByRole('form', { name: 'Nuevo hábito' });
  await form.getByLabel('Nombre').fill('Leer');
  await form.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('article', { name: 'Leer' })).toBeVisible();

  await page.goto('/modules');
  const habits = page.getByRole('switch', { name: 'Hábitos' });
  await expect(habits).toHaveAttribute('aria-checked', 'true');
  await habits.click();
  await expect(habits).toHaveAttribute('aria-checked', 'false');
  await habits.click();
  await expect(habits).toHaveAttribute('aria-checked', 'true');

  await page.goto('/habits');
  await expect(page.getByRole('article', { name: 'Leer' })).toBeVisible();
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
  await expect(nav.getByRole('link', { name: 'Gastos', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Hábitos' })).toHaveCount(0);

  await page.goto('/habits');
  await expect(page.getByRole('heading', { name: 'Módulos' })).toBeVisible();
});

test('notificaciones: Perfil muestra la sección con el botón para activarlas (CU-17)', async ({
  page,
}, testInfo) => {
  // Chromium sin cabeza informa siempre el permiso como rechazado (aunque se conceda): se simula el
  // estado inicial de un navegador normal. No hace falta un servicio push real.
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'default' });
  });
  await page.goto('/profile');
  const section = page.getByRole('region', { name: 'Notificaciones' });
  await expect(section.getByRole('heading', { name: 'Notificaciones' })).toBeVisible();
  const activate = section.getByRole('button', { name: 'Activar en este dispositivo' });
  if (testInfo.project.name === 'iphone') {
    // CU-17: en un iPhone sin la app instalada no hay botón, se explica cómo instalarla.
    await expect(section.getByText(/^En iPhone, primero instalá la app/)).toBeVisible();
    await expect(activate).toHaveCount(0);
  } else {
    await expect(activate).toBeVisible();
  }
});
