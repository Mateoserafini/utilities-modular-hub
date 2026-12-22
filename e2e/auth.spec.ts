import { expect, test } from '@playwright/test';
import {
  PASSWORD,
  apiFor,
  demoFromIp,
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

test('el ojo muestra y oculta la contraseña en login, registro y reseteo', async ({ page }) => {
  for (const path of ['/login', '/register', '/reset-password?token=cualquiera']) {
    await page.goto(path);
    const fields = page.getByLabel(/^(Contraseña|Contraseña nueva|Repetir contraseña)$/);
    await expect(fields.first()).toBeVisible();
    for (let index = 0; index < (await fields.count()); index++) {
      const field = fields.nth(index);
      const eye = field.locator('..').getByRole('button');
      await field.fill('secreta123');
      await expect(field).toHaveAttribute('type', 'password');
      await eye.click();
      await expect(eye).toHaveAccessibleName('Ocultar contraseña');
      await expect(field).toHaveAttribute('type', 'text');
      await expect(field).toHaveValue('secreta123');
      await eye.click();
      await expect(eye).toHaveAccessibleName('Mostrar contraseña');
      await expect(field).toHaveAttribute('type', 'password');
    }
  }
});

test('cambiar de cuenta o entrar a la demo sin recargar no muestra datos de la anterior', async ({
  page,
  isMobile,
}, testInfo) => {
  test.slow(); // dos registros por la UI y dos cambios de cuenta
  const nextEmail = uniqueEmail('switch-b');
  await registerViaUi(page, 'Cuenta B', nextEmail);
  await openMenuIfMobile(page, isMobile);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();

  const email = uniqueEmail('switch-a');
  await registerViaUi(page, 'Cuenta A', email);
  const api = await apiFor(page, email);
  await api('POST', '/habits', { name: 'Hábito secreto A' });
  await api('POST', '/reminders', { title: 'Recordatorio secreto A' });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Resumen' })).toBeVisible();

  // Desde acá no se recarga más: lo de A queda en la memoria de la app si no se limpia.
  await page.evaluate(() => ((window as unknown as { sameDocument: boolean }).sameDocument = true));
  const go = async (section: string) => {
    await openMenuIfMobile(page, isMobile);
    await page
      .getByRole('navigation', { name: 'Principal' })
      .last()
      .getByRole('link', { name: section, exact: true })
      .click();
    await expect(page.getByRole('heading', { name: section, level: 1 })).toBeVisible();
  };
  const signOut = async () => {
    await openMenuIfMobile(page, isMobile);
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  };
  const expectNothingOfA = async () => {
    await go('Hábitos');
    await expect(page.getByRole('status')).toHaveCount(0);
    await expect(page.getByText('Hábito secreto A')).toHaveCount(0);
    await go('Recordatorios');
    await expect(page.getByRole('status')).toHaveCount(0);
    await expect(page.getByText('Recordatorio secreto A')).toHaveCount(0);
  };
  await go('Hábitos');
  await expect(page.getByText('Hábito secreto A')).toBeVisible();
  await go('Recordatorios');
  await expect(page.getByText('Recordatorio secreto A')).toBeVisible();

  await signOut();
  await page.getByLabel('Email').fill(nextEmail);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('button', { name: 'Entrar' })).toHaveCount(0);
  await expectNothingOfA();

  await signOut();
  await demoFromIp(page, `203.0.113.${20 + testInfo.parallelIndex}`);
  await page.getByRole('button', { name: 'Probar sin registrarte' }).click();
  await expect(page.getByRole('region', { name: 'Cuenta demo' })).toBeVisible();
  await expectNothingOfA();
  expect(
    await page.evaluate(() => (window as unknown as { sameDocument?: boolean }).sameDocument),
  ).toBe(true);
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
