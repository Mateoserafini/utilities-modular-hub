import { expect, test } from '@playwright/test';
import {
  PASSWORD,
  openMenuIfMobile,
  registerUnverifiedViaUi,
  registerViaUi,
  uniqueEmail,
  verifyEmailViaHook,
} from './helpers';

test('registro, verificación de email, sesión persistente, logout y login', async ({
  page,
  isMobile,
}) => {
  const email = uniqueEmail('auth');
  await registerUnverifiedViaUi(page, 'Ana E2E', email);

  // Sin verificar solo ve "Revisá tu correo", también en las rutas privadas.
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toHaveCount(0);
  await page.goto('/habits');
  await expect(page.getByRole('heading', { name: 'Revisá tu correo' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hábitos' })).toHaveCount(0);

  // Recién registrado: el reenvío espera 60 s y el botón muestra la cuenta regresiva.
  await expect(page.getByRole('button', { name: /^Reenviar en \d:\d\d$/ })).toBeDisabled();

  await verifyEmailViaHook(page, email);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await expect(page.getByText('Hola, Ana E2E')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();

  await openMenuIfMobile(page, isMobile);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Hola, Ana E2E')).toBeVisible();
});

test('contraseña incorrecta muestra un error', async ({ page }) => {
  const email = uniqueEmail('wrong');
  await registerViaUi(page, 'Beto', email);
  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill('incorrecta1');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('Email o contraseña incorrectos.');
});

test('registrar un email que ya existe muestra el error y no abre sesión', async ({ page }) => {
  const email = uniqueEmail('dup');
  await registerViaUi(page, 'Ana', email);
  await page.context().clearCookies();
  await page.goto('/register');
  await page.getByLabel('Nombre').fill('Otra Ana');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('alert')).toHaveText('Ya existe una cuenta con ese email.');
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole('heading', { name: 'Resumen' })).toHaveCount(0);
});

test('un link de verificación inválido muestra el error', async ({ page }) => {
  await page.goto('/verify-email?token=no-existe');
  await expect(page.getByRole('alert')).toHaveText(
    'El link de verificación no es válido o venció. Pedí uno nuevo.',
  );
  await page.getByRole('link', { name: 'Iniciar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
});

test('sin sesión, una ruta privada redirige al login', async ({ page }) => {
  await page.goto('/habits');
  await expect(page).toHaveURL(/\/login$/);
});

test('aislamiento total entre cuentas al cerrar sesión en el mismo navegador (TST-067)', async ({
  page,
  isMobile,
}) => {
  const emailA = uniqueEmail('iso-a');
  await registerViaUi(page, 'Cuenta A', emailA);

  await page.goto('/expenses');
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  const txForm = page.getByRole('form', { name: 'Nuevo movimiento' });
  await txForm.getByLabel('Monto').fill('9999');
  await txForm.getByLabel('Categoría').selectOption({ label: 'Comida' });
  await txForm.getByLabel('Descripción (opcional)').fill('Privado de A');
  await txForm.getByRole('button', { name: 'Guardar' }).click();
  await expect(
    page.getByRole('list', { name: 'Movimientos' }).getByText('Privado de A'),
  ).toBeVisible();

  await page.goto('/habits');
  await page.getByRole('button', { name: 'Nuevo hábito' }).click();
  const habitForm = page.getByRole('form', { name: 'Nuevo hábito' });
  await habitForm.getByLabel('Nombre').fill('Hábito secreto A');
  await habitForm.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('article', { name: 'Hábito secreto A' })).toBeVisible();

  await openMenuIfMobile(page, isMobile);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();

  // Cuenta B entra en el mismo contexto de navegador: cero datos de Cuenta A.
  await registerViaUi(page, 'Cuenta B', uniqueEmail('iso-b'));
  await expect(page.getByText('Hola, Cuenta B')).toBeVisible();
  await expect(page.getByText('Hábito secreto A')).toHaveCount(0);
  await expect(page.getByText('9.999,00')).toHaveCount(0);

  await page.goto('/expenses');
  await expect(
    page.getByRole('list', { name: 'Movimientos' }).getByText('No hay movimientos en este mes.'),
  ).toBeVisible();
  await expect(page.getByText('Privado de A')).toHaveCount(0);

  await page.goto('/habits');
  await expect(page.getByText('Todavía no tenés hábitos. Creá el primero.')).toBeVisible();
  await expect(page.getByText('Hábito secreto A')).toHaveCount(0);
});

test('"Ya verifiqué" informa si falta verificar y entra al Hub al verificarse sin recargar (TST-071)', async ({
  page,
}) => {
  const email = uniqueEmail('check-verified');
  await registerUnverifiedViaUi(page, 'Vero', email);

  await page.getByRole('button', { name: 'Ya verifiqué' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Todavía no verificaste tu email. Abrí el link del mail.',
  );

  await verifyEmailViaHook(page, email);
  await page.getByRole('button', { name: 'Ya verifiqué' }).click();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();
  await expect(page.getByText('Hola, Vero')).toBeVisible();
});
