import { expect, test } from '@playwright/test';
import { openMenuIfMobile, registerViaUi, uniqueEmail } from './helpers';

test('Dividir gastos: aparece en el sidebar y lleva a la calculadora', async ({
  page,
  isMobile,
}) => {
  await registerViaUi(page, 'Mateo', uniqueEmail('splits-nav'));
  await openMenuIfMobile(page, isMobile);
  await page
    .getByRole('navigation', { name: 'Principal' })
    .last()
    .getByRole('link', { name: 'Dividir gastos' })
    .click();
  await expect(page).toHaveURL(/\/splits$/);
  await expect(page.getByRole('heading', { name: 'Dividir gastos' })).toBeVisible();
});

test('Dividir gastos: cargar personas, ver los pagos y copiar el mensaje', async ({
  page,
  context,
  browserName,
}) => {
  // Playwright no puede conceder ni leer el portapapeles en WebKit: ahí solo se comprueba "Copiado".
  const readsClipboard = browserName === 'chromium';
  if (readsClipboard) await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await registerViaUi(page, 'Mateo', uniqueEmail('splits'));
  await page.goto('/splits');

  await page.getByLabel('Nombre de la persona 1').fill('Mateo');
  await page.getByLabel('Monto de la persona 1').fill('30000');
  await page.getByLabel('Nombre de la persona 2').fill('Tomás');
  await page.getByLabel('Nombre de la persona 3').fill('Juan');

  const result = page.getByRole('region', { name: 'Resultado' });
  await expect(result.getByText(/^Tomás le paga \$\s10\.000,00 a Mateo$/)).toBeVisible();
  await expect(result.getByText(/^Juan le paga \$\s10\.000,00 a Mateo$/)).toBeVisible();

  await page.getByRole('button', { name: 'Copiar mensaje' }).click();
  await expect(page.getByRole('button', { name: 'Copiado' })).toBeVisible();
  if (readsClipboard) {
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.replaceAll('\u00a0', ' ').replaceAll('\r\n', '\n')).toBe(
      [
        'Total: $ 30.000,00 · cada uno: $ 10.000,00',
        '• Tomás le paga $ 10.000,00 a Mateo',
        '• Juan le paga $ 10.000,00 a Mateo',
      ].join('\n'),
    );
  }

  // Nada se guarda: al recargar vuelve vacía.
  await page.reload();
  await expect(page.getByLabel('Nombre de la persona 1')).toHaveValue('');
  await expect(page.getByRole('region', { name: 'Resultado' })).toContainText(
    'Agregá al menos 2 personas para dividir.',
  );
});
