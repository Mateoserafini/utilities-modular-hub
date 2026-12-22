import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { demoFromIp } from '../helpers';
import { day, expect, newEndpoint, ORIGIN, stubPushService, test } from './device';

// Bloques D, F y G de Documents/pendientes.md que necesitan el build con service worker.

test('cerrar sesión con los avisos activos quita este dispositivo de la cuenta', async ({
  device,
  page,
}) => {
  const add = (title: string, time: string) =>
    device.api('POST', '/reminders', { title, date: day(), time });
  await add('Antes', '09:00');
  await add('Después', '10:00');
  expect(await device.tick(day(), '09:00')).toHaveLength(1);

  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();

  expect(await device.api('GET', '/notifications/subscriptions')).toEqual([]);
  expect(
    await page.evaluate(async () =>
      (await navigator.serviceWorker.ready).pushManager.getSubscription(),
    ),
  ).toBeNull();
  expect(await device.tick(day(), '10:00')).toEqual([]);
});

test('la cuenta demo puede activar los avisos', async ({ page, context }) => {
  await context.grantPermissions(['notifications'], { origin: ORIGIN });
  await stubPushService(context, newEndpoint());
  await demoFromIp(page, '203.0.113.9');
  await page.goto('/login');
  await page.getByRole('button', { name: 'Probar sin registrarte' }).click();
  await expect(page.getByRole('region', { name: 'Cuenta demo' })).toBeVisible();

  await page.goto('/profile');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.getByRole('button', { name: 'Activar en este dispositivo' }).click();
  const devices = page.getByRole('region', { name: 'Dispositivos con avisos' });
  await expect(devices.getByText('Este dispositivo', { exact: true })).toBeVisible();
  // Se desactiva para que los ticks siguientes no la recorran.
  await page.getByRole('button', { name: 'Desactivar en este dispositivo' }).click();
  await expect(devices.getByText('Ningún dispositivo tiene')).toBeVisible();
});

test('una versión nueva avisa en la app abierta y "Recargar" la activa', async ({ page }) => {
  // Se "publica" otra versión cambiando el service worker del build que sirve el preview.
  const worker = fileURLToPath(new URL('../../client/dist/sw.js', import.meta.url));
  const original = readFileSync(worker, 'utf8');
  await page.goto('/login');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const notice = page.getByText('Hay una versión nueva');
  await expect(notice).toHaveCount(0);
  try {
    writeFileSync(worker, `${original}\n// otra versión\n`);
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await expect(notice).toBeVisible();
    const reloaded = page.waitForEvent('load');
    await page.getByRole('button', { name: 'Recargar' }).click();
    await reloaded;
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
    await expect(notice).toHaveCount(0);
  } finally {
    writeFileSync(worker, original);
  }
});
