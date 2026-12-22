import { expect, test } from '@playwright/test';
import {
  PASSWORD,
  openMenuIfMobile,
  passwordResetTokenViaHook,
  registerViaUi,
  uniqueEmail,
} from './helpers';

const NEW_PASSWORD = 'clave-nueva-456';

test('recuperar la contraseña: pedir el link, elegir una nueva y entrar con ella', async ({
  page,
  isMobile,
}) => {
  const email = uniqueEmail('reset');
  await registerViaUi(page, 'Rita E2E', email);
  await openMenuIfMobile(page, isMobile);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();

  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
  await expect(page.getByRole('heading', { name: 'Recuperar contraseña' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Enviar link' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Si existe una cuenta con ese email, te mandamos un link para restablecer la contraseña.',
  );

  // El mail no se puede leer: el hook emite un token con el que se abre la pantalla real.
  const token = await passwordResetTokenViaHook(page, email);
  await page.goto(`/reset-password?token=${token}`);
  await page.getByLabel('Contraseña nueva', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Repetir contraseña', { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Tu contraseña se actualizó. Iniciá sesión con la nueva.',
  );

  await page.getByRole('link', { name: 'Iniciar sesión' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('Email o contraseña incorrectos.');

  await page.getByLabel('Contraseña', { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Hola, Rita E2E')).toBeVisible();

  // El link ya se usó: abrirlo otra vez muestra el error.
  await page.goto(`/reset-password?token=${token}`);
  await page.getByLabel('Contraseña nueva', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Repetir contraseña', { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Guardar contraseña' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'El link para restablecer la contraseña no es válido o venció. Pedí uno nuevo.',
  );
  await page.getByRole('link', { name: 'Pedir un link nuevo' }).click();
  await expect(page.getByRole('heading', { name: 'Recuperar contraseña' })).toBeVisible();
  await expect(page.getByText(/Vence en 30 minutos\./)).toBeVisible();
});

test('restablecer la contraseña revoca sesiones activas en otro contexto (TST-071)', async ({
  page,
  browser,
}) => {
  const email = uniqueEmail('reset-revoke');
  await registerViaUi(page, 'Seba', email);

  // Segundo navegador/contexto con sesión activa de la misma cuenta.
  const secondContext = await browser.newContext();
  const secondPage = await secondContext.newPage();
  try {
    await secondPage.goto('/login');
    await secondPage.getByLabel('Email').fill(email);
    await secondPage.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
    await secondPage.getByRole('button', { name: 'Entrar' }).click();
    await expect(secondPage.getByText('Hola, Seba')).toBeVisible();

    // Reseteo de contraseña desde el primer contexto.
    const token = await passwordResetTokenViaHook(page, email);
    await page.goto(`/reset-password?token=${token}`);
    await page.getByLabel('Contraseña nueva', { exact: true }).fill(NEW_PASSWORD);
    await page.getByLabel('Repetir contraseña', { exact: true }).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(page.getByRole('status')).toHaveText(
      'Tu contraseña se actualizó. Iniciá sesión con la nueva.',
    );

    // Al navegar a una ruta privada en el segundo contexto, su refresh token fue revocado → redirige a /login.
    await secondPage.goto('/habits');
    await expect(secondPage).toHaveURL(/\/login$/);
    await expect(secondPage.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  } finally {
    await secondContext.close();
  }
});
