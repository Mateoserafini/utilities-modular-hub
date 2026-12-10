import { expect, test } from '@playwright/test';

test(
  'sin sesión, el login no desborda horizontalmente en mobile',
  { tag: '@mobile' },
  async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  },
);
