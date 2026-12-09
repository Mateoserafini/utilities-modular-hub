import { expect, test } from '@playwright/test';

test('PWA: manifest válido, íconos accesibles y meta tags de iOS', async ({ page, request }) => {
  await page.goto('/login');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/manifest.webmanifest',
  );
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute(
    'content',
    'yes',
  );
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    '/icons/apple-touch-icon.png',
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0f766e');

  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const manifest = await res.json();
  expect(manifest).toMatchObject({ name: 'Utilities Hub', display: 'standalone', start_url: '/' });
  const sizes = manifest.icons.map(
    (i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`,
  );
  expect(sizes).toEqual(expect.arrayContaining(['192x192:any', '512x512:any', '512x512:maskable']));

  for (const icon of [
    ...manifest.icons.map((i: { src: string }) => i.src),
    '/icons/apple-touch-icon.png',
  ]) {
    const iconRes = await request.get(icon);
    expect(iconRes.ok(), icon).toBe(true);
  }
});
