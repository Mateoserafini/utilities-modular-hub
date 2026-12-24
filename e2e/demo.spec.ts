import { expect, test } from '@playwright/test';

// El servidor limita a 5 cuentas demo por hora e IP (CU-19) y cada proyecto crea 2: con tres
// proyectos no alcanza, así que iphone pide las suyas como si viniera de otra IP.
test.beforeEach(async ({ page }, testInfo) => {
  if (testInfo.project.name !== 'iphone') return;
  await page.route('**/api/v1/auth/demo', (route) =>
    route.continue({
      headers: { ...route.request().headers(), 'x-forwarded-for': '203.0.113.7' },
    }),
  );
});

// Un solo flujo por proyecto y entrada.
test('cuenta demo: entra con un toque, ve datos de muestra y "Crear cuenta" empieza de cero', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByRole('region', { name: 'Inicio' })
    .getByRole('button', { name: 'Probar sin registrarte', exact: true })
    .click();

  await expect(page.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible();
  const banner = page.getByRole('region', { name: 'Cuenta demo', exact: true });
  await expect(banner).toContainText('Cuenta demo: se borra en 24 horas.');

  // Datos de muestra: hábitos, recordatorios y gastos.
  await expect(
    page
      .getByRole('region', { name: 'Hoy', exact: true })
      .getByText('Tomar agua', { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Hoy', exact: true })
      .getByText('Llamar al médico', { exact: true }),
  ).toBeVisible();
  const habits = page.getByRole('region', { name: 'Hoy' }).getByRole('listitem');
  await expect(habits.filter({ hasText: 'Tomar agua' })).toContainText('Racha: 5 días');
  await expect(habits.filter({ hasText: 'Leer 20 minutos' })).toContainText('Racha: 3 días');
  await page.goto('/reminders');
  await expect(
    page.getByRole('region', { name: 'Próximos' }).getByText('Reunión con el equipo'),
  ).toBeVisible();

  await page.goto('/expenses');
  await expect(page.getByText('Comida', { exact: true }).first()).toBeVisible();
  // El gasto en dólares es de ayer: el día 1 queda en el mes anterior.
  if (await page.evaluate(() => new Date().getDate() === 1)) {
    await page.getByRole('button', { name: 'Mes anterior' }).click();
  }
  await expect(
    page.getByRole('list', { name: 'Movimientos' }).getByText(/US\$\s?20,00/),
  ).toBeVisible();

  // Grupos no está disponible en la demo.
  await page.goto('/groups');
  await expect(
    page.getByRole('heading', { name: 'No disponible en la cuenta demo' }),
  ).toBeVisible();

  // Perfil: no se puede subir foto ni se muestra el email.
  await page.goto('/profile');
  await expect(
    page.getByText('No disponible en la cuenta demo. Creá una cuenta para usarla.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByLabel('Cambiar foto', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/^Email:/)).toHaveCount(0);

  // La sesión demo sobrevive a recargar y el banner sigue.
  await page.reload();
  await expect(banner).toBeVisible();

  await banner.getByRole('button', { name: 'Crear cuenta', exact: true }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue('');
});

test('cuenta demo desde /login entra al Hub (TST-068)', async ({ page, isMobile }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Probar sin registrarte', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible();
  const banner = page.getByRole('region', { name: 'Cuenta demo', exact: true });
  await expect(banner).toBeVisible();

  if (isMobile) {
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow, `overflow horizontal a ${width}px`).toBe(false);

      const bannerBox = await banner.boundingBox();
      const menuButton = page.getByRole('button', { name: 'Abrir menú' });
      const menuBox = await menuButton.boundingBox();
      expect(bannerBox).not.toBeNull();
      expect(menuBox).not.toBeNull();
      // El banner queda por encima del header y no tapa el botón "Abrir menú".
      expect(bannerBox!.y + bannerBox!.height).toBeLessThanOrEqual(menuBox!.y + 1);

      await menuButton.click();
      await expect(page.getByRole('dialog', { name: 'Menú' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog', { name: 'Menú' })).toBeHidden();
    }
  }
});
