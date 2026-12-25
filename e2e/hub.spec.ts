import { expect, test, type Page } from '@playwright/test';
import {
  apiFor,
  demoFromIp,
  expectNoHorizontalScroll,
  registerViaUi,
  uniqueEmail,
} from './helpers';

test('Hub: resumen de gastos y hábitos de hoy con check en un toque', async ({ page }) => {
  await registerViaUi(page, 'Lu', uniqueEmail('hub'));
  await page.goto('/habits');
  await page.getByRole('button', { name: 'Nuevo hábito' }).click();
  await page.getByRole('form', { name: 'Nuevo hábito' }).getByLabel('Nombre').fill('Meditar');
  await page
    .getByRole('form', { name: 'Nuevo hábito' })
    .getByRole('button', { name: 'Guardar' })
    .click();
  await expect(page.getByRole('article', { name: 'Meditar' })).toBeVisible();

  // Un ingreso para que el resumen del Hub tenga un monto que verificar.
  await page.goto('/expenses');
  await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
  const movement = page.getByRole('form', { name: 'Nuevo movimiento' });
  await movement.getByRole('radio', { name: 'Ingreso' }).click();
  await movement.getByLabel('Monto').fill('12345');
  await movement.getByLabel('Categoría').selectOption({ label: 'Sueldo' });
  await movement.getByRole('button', { name: 'Guardar' }).click();
  await expect(movement).toBeHidden();

  await page.goto('/');
  const habits = page.getByRole('region', { name: 'Hoy' });
  await habits.getByRole('button', { name: 'Marcar Meditar como hecho hoy' }).click();
  await expect(habits.getByText('1 de 1 hechos')).toBeVisible();

  const expenses = page.getByRole('region', { name: 'Gastos del mes' });
  await expect(expenses.getByText('Balance')).toBeVisible();
  // Balance e Ingresos muestran el ingreso cargado; Gastos queda en cero.
  await expect(expenses.getByText('$ 12.345,00', { exact: true })).toHaveCount(2);
  await expect(expenses.getByRole('definition')).toHaveText(['$ 12.345,00', '$ 0,00']);
  await expenses.getByRole('link', { name: 'Nuevo movimiento' }).click();
  await expect(page.getByRole('form', { name: 'Nuevo movimiento' })).toBeVisible();
});

test('Mobile: acción rápida abre el compositor de gastos', { tag: '@mobile' }, async ({ page }) => {
  await registerViaUi(page, 'Mati', uniqueEmail('fab'));
  await page.getByRole('button', { name: 'Acción rápida' }).click();
  await page.getByRole('menuitem', { name: 'Nuevo movimiento' }).click();
  await expect(page.getByRole('form', { name: 'Nuevo movimiento' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});

test(
  'Mobile: un monto de 9 dígitos se ve completo en el Hub y en el resumen, sin scroll horizontal',
  { tag: '@mobile' },
  async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await registerViaUi(page, 'Gran', uniqueEmail('bigmoney'));
    await page.goto('/expenses');
    await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
    const movement = page.getByRole('form', { name: 'Nuevo movimiento' });
    await movement.getByRole('radio', { name: 'Ingreso' }).click();
    await movement.getByLabel('Monto').fill('987654321');
    await movement.getByLabel('Categoría').selectOption({ label: 'Sueldo' });
    await movement.getByRole('button', { name: 'Guardar' }).click();
    await expect(movement).toBeHidden();

    const noOverflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    const full = '$ 987.654.321,00';

    const summary = page.getByRole('region', { name: 'Resumen del mes' });
    await expect(summary.getByRole('definition').first()).toHaveText(full);
    expect(await noOverflow()).toBe(true);

    await page.goto('/');
    const hub = page.getByRole('region', { name: 'Gastos del mes' });
    await expect(hub.getByText(full, { exact: true })).toHaveCount(2);
    expect(await noOverflow()).toBe(true);
    // El balance entero entra en su caja: no queda cortado por el contenedor.
    const balance = hub.getByText(full, { exact: true }).first();
    expect(await balance.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  },
);

/** Controles de la página que quedan debajo del "+" (con alguno debajo, el botón se esconde). */
async function underQuickAction(page: Page): Promise<string[]> {
  const button = page.getByRole('button', { name: 'Acción rápida' });
  await expect(button).toBeVisible();
  const own = (await button.boundingBox())!;
  return page.locator('main :is(a[href], button, input, select, label)').evaluateAll(
    (controls, box) =>
      controls
        .filter((control) => {
          const r = control.getBoundingClientRect();
          return (
            r.left < box.x + box.width &&
            r.right > box.x &&
            r.top < box.y + box.height &&
            r.bottom > box.y
          );
        })
        .map((control) => control.getAttribute('aria-label') ?? control.textContent ?? ''),
    own,
  );
}

const PHONES = [
  { width: 390, height: 844 },
  { width: 412, height: 915 },
];

async function quickActionIsFree(page: Page, ready: () => Promise<void>): Promise<void> {
  for (const size of PHONES) {
    await page.setViewportSize(size);
    await page.goto('/');
    await ready();
    await expect(page.getByRole('status')).toHaveCount(0);
    // La plata se ve entera sin bajar: el balance y la carga de un movimiento.
    const month = page.getByRole('region', { name: 'Gastos del mes' });
    await expect(month.locator('p[title]')).toBeInViewport({ ratio: 1 });
    await expect(month.getByRole('link', { name: 'Nuevo movimiento' })).toBeInViewport({
      ratio: 1,
    });
    expect(await underQuickAction(page), `${size.width} px`).toEqual([]);
    await expect(page.getByRole('button', { name: 'Acción rápida' }).locator('..')).toHaveCSS(
      'opacity',
      '1',
    );
    await expectNoHorizontalScroll(page);
  }
}

test(
  'Mobile: el "+" se ve al entrar, con cuenta nueva y con datos',
  { tag: '@mobile' },
  async ({ page }) => {
    const email = uniqueEmail('hub-fab');
    await registerViaUi(page, 'Mati', email);
    await quickActionIsFree(page, () =>
      expect(page.getByRole('region', { name: 'Primeros pasos' })).toBeVisible(),
    );

    const api = await apiFor(page, email);
    const today = await page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date()));
    for (const name of ['Tomar agua', 'Leer 20 minutos antes de dormir', 'Caminar']) {
      await api('POST', '/habits', { name });
    }
    await api('POST', '/reminders', { title: 'Llamar al médico', date: today, time: '10:00' });
    await api('POST', '/reminders', { title: 'Reunión con el equipo', date: today, time: '15:30' });
    await api('POST', '/reminders', { title: 'Pagar la luz', date: '2026-01-05' });
    await api('POST', '/groups', { name: 'Viaje a Bariloche' });
    await quickActionIsFree(page, () =>
      expect(
        page.getByRole('region', { name: 'Grupos' }).getByText('Viaje a Bariloche'),
      ).toBeVisible(),
    );
  },
);

test(
  'Mobile: el "+" se ve al entrar en la demo',
  { tag: '@mobile' },
  async ({ page }, testInfo) => {
    // IP propia: las demos se limitan por hora e IP (CU-19).
    await demoFromIp(page, testInfo.project.name === 'iphone' ? '203.0.113.21' : '203.0.113.20');
    await page.goto('/');
    await page
      .getByRole('region', { name: 'Inicio' })
      .getByRole('button', { name: 'Probar sin registrarte', exact: true })
      .click();
    await expect(page.getByRole('heading', { name: 'Resumen', exact: true })).toBeVisible();
    await quickActionIsFree(page, () =>
      expect(page.getByRole('region', { name: 'Probá la demo' })).toBeVisible(),
    );
  },
);
