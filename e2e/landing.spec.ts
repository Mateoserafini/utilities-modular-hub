import { expect, test, type Page } from '@playwright/test';
import { lowContrast } from './contrast';
import { expectNoHorizontalScroll } from './helpers';

/** Trae las imágenes diferidas y espera a que estén todas. */
async function loadShots(page: Page) {
  const shots = page.getByRole('main').getByRole('img');
  await expect(shots).toHaveCount(7);
  for (const img of await shots.all()) {
    await img.scrollIntoViewIfNeeded();
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
      .toBe(true);
  }
}

test('sin sesión, / muestra la landing y no redirige al login', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Tu plata, tus hábitos y tus pendientes en un solo lugar.',
  );
  for (const name of [
    'Anotá tus gastos',
    'Marcá tus hábitos',
    'Recordatorios que te avisan',
    'Compartí gastos en Grupos',
    'Hacé las cuentas antes de pagar',
  ]) {
    await expect(page.getByRole('heading', { level: 3, name, exact: true })).toBeVisible();
  }
  await expect(page).toHaveTitle(/Utilities Hub/);
});

test('el botón "Crear cuenta" lleva al registro', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('region', { name: 'Inicio' })
    .getByRole('link', { name: 'Crear cuenta' })
    .click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible();
  await page.getByRole('link', { name: 'Volver al inicio' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('la landing no desborda horizontalmente en mobile', { tag: '@mobile' }, async ({ page }) => {
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  }
});

test(
  'en el celular, probar, crear cuenta e iniciar sesión se ven sin bajar',
  { tag: '@mobile' },
  async ({ page }) => {
    await page.goto('/');
    const hero = page.getByRole('region', { name: 'Inicio' });
    for (const control of [
      hero.getByRole('button', { name: 'Probar sin registrarte' }),
      hero.getByRole('link', { name: 'Crear cuenta' }),
      hero.getByRole('link', { name: 'Iniciar sesión' }),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
  },
);

test('solo pide la sesión a la API y baja las capturas de un tema, que cargan', async ({
  page,
}) => {
  const api: string[] = [];
  const shots: { url: string; type: string | undefined; status: number }[] = [];
  page.on('request', (r) => {
    const { pathname } = new URL(r.url());
    if (pathname.startsWith('/api/')) api.push(pathname);
  });
  page.on('response', (r) => {
    const { pathname } = new URL(r.url());
    if (pathname.startsWith('/landing/'))
      shots.push({ url: pathname, type: r.headers()['content-type'], status: r.status() });
  });
  await page.goto('/');
  await loadShots(page);
  expect(api).toEqual(['/api/v1/auth/refresh']);
  expect(shots).toHaveLength(7);
  for (const shot of shots) {
    expect(shot.url).toContain('-light-');
    expect(shot.status).toBe(200);
    expect(shot.type).toBe('image/webp');
  }
});

test('las capturas no mueven la página al cargar', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/landing/*.webp', async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  const before = await height();
  release();
  await loadShots(page);
  expect(await height()).toBe(before);
});

test('contraste, objetivos de 44 px y sin desborde, en claro y oscuro', async ({ page }) => {
  await page.goto('/');
  await loadShots(page);
  await expectNoHorizontalScroll(page);
  const small = await page.locator('a[href], button').evaluateAll((elements) =>
    elements.flatMap((el) => {
      const { width, height } = el.getBoundingClientRect();
      // El enlace para saltar queda fuera de la pantalla hasta que recibe el foco.
      return width > 1 && (width < 43.5 || height < 43.5) ? [el.textContent] : [];
    }),
  );
  expect(small).toEqual([]);
  for (const theme of ['dark', 'light'] as const) {
    expect(await lowContrast(page, theme)).toEqual([]);
    await loadShots(page);
    for (const img of await page.getByRole('main').getByRole('img').all()) {
      await expect
        .poll(() => img.evaluate((el: HTMLImageElement) => el.currentSrc))
        .toContain(`-${theme}-`);
    }
  }
});

test('con teclado, el primer foco salta al contenido', { tag: '@desktop' }, async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Saltar al contenido' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(
    page
      .getByRole('region', { name: 'Inicio' })
      .getByRole('button', { name: 'Probar sin registrarte' }),
  ).toBeFocused();
});
