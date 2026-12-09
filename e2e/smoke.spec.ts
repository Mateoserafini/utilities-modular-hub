import { expect, test } from '@playwright/test';

test('la app carga y ve la API sana', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Utilities Hub' })).toBeVisible();
  await expect(page.getByTestId('api-status')).toHaveText('API: ok');
});

test('sin overflow horizontal', async ({ page }) => {
  await page.goto('/');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
