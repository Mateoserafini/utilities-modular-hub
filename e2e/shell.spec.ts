import { expect, test } from '@playwright/test';
import { registerViaUi, uniqueEmail } from './helpers';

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
  async ({ page }) => {
    const menu = page.getByRole('dialog', { name: 'Menú' });
    const open = page.getByRole('button', { name: 'Abrir menú' });

    await open.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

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

    for (const section of ['Gastos', 'Hábitos', 'Módulos', 'Resumen']) {
      await open.click();
      await menu.getByRole('link', { name: section, exact: true }).click();
      await expect(menu).toBeHidden();
      await expect(page.getByRole('heading', { name: section })).toBeVisible();
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  },
);
