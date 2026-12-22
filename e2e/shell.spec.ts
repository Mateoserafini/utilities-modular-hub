import { expect, test } from '@playwright/test';
import { expectNoHorizontalScroll, registerViaUi, uniqueEmail } from './helpers';

test.beforeEach(async ({ page }) => {
  await registerViaUi(page, 'Caro', uniqueEmail('shell'));
});

test(
  'desktop: sidebar fijo con navegación entre secciones',
  { tag: '@desktop' },
  async ({ page }) => {
    const nav = page.getByRole('navigation', { name: 'Principal' });
    await expect(nav).toBeVisible();
    await expect(page.getByRole('button', { name: 'Abrir menú' })).toBeHidden();
    for (const section of ['Gastos', 'Hábitos', 'Módulos', 'Resumen']) {
      await nav.getByRole('link', { name: section, exact: true }).click();
      await expect(page.getByRole('heading', { name: section })).toBeVisible();
    }
  },
);

test(
  'mobile: sidebar off-canvas se cierra con Escape, tocando afuera y al navegar',
  { tag: '@mobile' },
  async ({ page, browserName }) => {
    const menu = page.getByRole('dialog', { name: 'Menú' });
    const open = page.getByRole('button', { name: 'Abrir menú' });

    await open.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    // El menú atrapa el foco (en los dos sentidos) y el fondo no se puede scrollear.
    await page.evaluate(() => document.body.style.setProperty('min-height', '3000px'));
    const rootOverflow = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).overflowY);
    await open.click();
    await expect(menu.getByRole('button', { name: 'Cerrar menú' })).toBeFocused();
    for (const key of ['Shift+Tab', 'Tab']) {
      for (let press = 0; press < 12; press++) {
        await page.keyboard.press(key);
        expect(await menu.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      }
    }
    expect(await rootOverflow()).toBe('hidden');
    // WebKit mobile no emula la rueda: ahí alcanza con el bloqueo de arriba.
    if (browserName === 'chromium') {
      const size = page.viewportSize()!;
      await page.mouse.move(size.width - 10, size.height / 2);
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    }
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();
    expect(await rootOverflow()).not.toBe('hidden');
    await page.evaluate(() => document.body.style.removeProperty('min-height'));

    await open.click();
    // Toca el fondo oscuro justo a la derecha del panel, calculado desde su caja.
    const panel = await menu.boundingBox();
    const backdrop = await page.getByTestId('drawer-backdrop').boundingBox();
    expect(panel).not.toBeNull();
    expect(backdrop).not.toBeNull();
    const outsideX = panel!.width + (backdrop!.width - panel!.width) / 2;
    await page
      .getByTestId('drawer-backdrop')
      .click({ position: { x: outsideX, y: backdrop!.height / 2 } });
    await expect(menu).toBeHidden();

    for (const section of [
      'Gastos',
      'Hábitos',
      'Recordatorios',
      'Dividir gastos',
      'Cómo pagar',
      'Grupos',
      'Módulos',
      'Resumen',
    ]) {
      await open.click();
      await menu.getByRole('link', { name: section, exact: true }).click();
      await expect(menu).toBeHidden();
      await expect(page.getByRole('heading', { name: section, level: 1 })).toBeVisible();
      await expect(page.getByRole('status')).toHaveCount(0);
      await expectNoHorizontalScroll(page);
    }
  },
);
