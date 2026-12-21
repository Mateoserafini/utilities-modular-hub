import { expect, test } from '@playwright/test';
import { openMenuIfMobile, registerViaUi, uniqueEmail } from './helpers';

test('Cómo pagar: aparece en el sidebar y lleva a la calculadora', async ({ page, isMobile }) => {
  await registerViaUi(page, 'Mateo', uniqueEmail('payments-nav'));
  await openMenuIfMobile(page, isMobile);
  await page
    .getByRole('navigation', { name: 'Principal' })
    .last()
    .getByRole('link', { name: 'Cómo pagar' })
    .click();
  await expect(page).toHaveURL(/\/payments$/);
  await expect(page.getByRole('heading', { name: 'Cómo pagar' })).toBeVisible();
});

test('Cómo pagar: contado 100.000 vs 6 cuotas +10 % a 50 % anual recomienda las cuotas', async ({
  page,
}) => {
  await registerViaUi(page, 'Mateo', uniqueEmail('payments'));
  await page.goto('/payments');

  await page.getByLabel('Efectivo', { exact: true }).fill('100000');
  await page.getByLabel('¿Cuánto rinde tu plata o cuánta inflación esperás? (% anual)').fill('50');
  await page.getByLabel('Cuotas del plan 1').fill('6');
  await page.getByLabel('Cómo cargás el plan 1').selectOption('surcharge');
  await page.getByLabel('Valor del plan 1').fill('10');

  const result = page.getByRole('region', { name: 'Resultado' });
  const options = result.getByRole('list', { name: 'Opciones ordenadas' }).getByRole('listitem');
  const first = options.nth(0);
  await expect(first).toContainText('6 cuotas');
  await expect(first).toContainText('Recomendada');
  await expect(first).toContainText(/Vale hoy\s+\$\s97\.893,88/);
  await expect(first).toContainText(/Ahorrás\s+\$\s2\.106,12 frente a pagar en efectivo/);
  await expect(first).toContainText('Tasa anual implícita 39,18 %');
  await expect(options.nth(1)).toContainText('Efectivo');
  await expect(result).toContainText(
    'Con una tasa menor a 39,18 % anual conviene pagar de contado.',
  );

  // Nada se guarda: al recargar vuelve vacía.
  await page.reload();
  await expect(page.getByLabel('Efectivo', { exact: true })).toHaveValue('');
  await expect(page.getByRole('region', { name: 'Resultado' })).toContainText(
    'Cargá al menos un precio o un plan en cuotas.',
  );
});
