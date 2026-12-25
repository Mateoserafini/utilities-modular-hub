import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { apiFor, registerViaUi, uniqueEmail, type Api } from '../helpers';

// Capturas reales de la app para la landing, en WebP, claro y oscuro, en 1x y 2x. Las codifica el
// canvas de Chromium (sin dependencias nuevas). Se corre con `pnpm landing:captures` cuando cambia
// alguna pantalla que se muestra; después se miran y se versionan los archivos.

const root = fileURLToPath(new URL('../..', import.meta.url));
const out = `${root}client/public/landing`;
const manifest = `${root}client/src/features/landing/captures.ts`;
const QUALITY = 0.8;
/** Aire alrededor de lo recortado, para que se vea la sombra de la tarjeta. */
const PAD = 8;

test.use({
  ...devices['Pixel 7'],
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  locale: 'es-AR',
  launchOptions: { args: ['--lang=es-AR'] },
});

const day = (offset: number) =>
  new Intl.DateTimeFormat('en-CA').format(new Date(Date.now() + offset * 86_400_000));

async function seed(api: Api): Promise<{ endpoint: string; groupId: string }> {
  for (const [name, color, icon, done] of [
    ['Tomar agua', '#2576a6', 'droplet', [0, 1, 2, 3]],
    ['Caminar', '#2b7a4b', 'footprints', [0]],
  ] as const) {
    const habit = await api<{ id: string }>('POST', '/habits', { name, color, icon });
    for (const offset of done) {
      await api('POST', `/habits/${habit.id}/toggle`, { date: day(-offset) });
    }
  }
  await api('POST', '/reminders', { title: 'Pagar la luz', date: day(-2) });
  await api('POST', '/reminders', { title: 'Llamar al médico', date: day(0), time: '10:00' });

  const categories = await api<{ id: string; name: string }[]>('GET', '/expenses/categories');
  for (const [type, category, amount, currency] of [
    ['income', 'Sueldo', '1850000', 'ARS'],
    ['expense', 'Alquiler', '420000', 'ARS'],
    ['expense', 'Comida', '38500.50', 'ARS'],
    ['expense', 'Suscripciones', '20', 'USD'],
  ] as const) {
    await api('POST', '/expenses/transactions', {
      type,
      amount,
      currency,
      categoryId: categories.find((c) => c.name === category)!.id,
      occurredAt: day(0),
    });
  }

  // Con un dispositivo anotado, "Primeros pasos" queda completo y el formulario muestra el aviso.
  const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${randomBytes(12).toString('hex')}`;
  await api('POST', '/notifications/subscriptions', {
    endpoint,
    keys: {
      p256dh: randomBytes(65).toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
  });
  const group = await api<{ id: string }>('POST', '/groups', { name: 'Viaje a Bariloche' });
  return { endpoint, groupId: group.id };
}

type Clip = { x: number; y: number; width: number; height: number };

/** El rectángulo que cubre esos elementos, con aire. */
async function around(...locators: Locator[]): Promise<Clip> {
  const boxes = [];
  for (const locator of locators) {
    await expect(locator).toBeVisible();
    // Las cajas son relativas a la ventana: se miden desde arriba, como el recorte.
    await locator.page().evaluate(() => window.scrollTo(0, 0));
    boxes.push((await locator.boundingBox())!);
  }
  const x = Math.min(...boxes.map((b) => b.x)) - PAD;
  const y = Math.min(...boxes.map((b) => b.y)) - PAD;
  return {
    x,
    y,
    width: Math.round(Math.max(...boxes.map((b) => b.x + b.width)) + PAD - x),
    height: Math.round(Math.max(...boxes.map((b) => b.y + b.height)) + PAD - y),
  };
}

async function grab(page: Page, clip: Clip): Promise<string> {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    (document.activeElement as HTMLElement | null)?.blur();
    return document.fonts.ready;
  });
  await expect(page.getByRole('status')).toHaveCount(0);
  // El botón flotante taparía el recorte.
  await page.addStyleTag({
    content: '[data-capture-hidden] { visibility: hidden !important; }',
  });
  const fab = page.getByRole('button', { name: 'Acción rápida' });
  if ((await fab.count()) > 0) {
    await fab.locator('..').evaluate((el) => el.setAttribute('data-capture-hidden', ''));
  }
  const png = await page.screenshot({ fullPage: true, clip, animations: 'disabled' });
  return png.toString('base64');
}

/** Apila los recortes (PNG 2x) y los codifica en WebP a 1x y 2x. */
async function encode(page: Page, parts: string[]) {
  return page.evaluate(
    async ({ parts, quality }) => {
      const images = await Promise.all(
        parts.map(async (data) => {
          const image = new Image();
          image.src = `data:image/png;base64,${data}`;
          await image.decode();
          return image;
        }),
      );
      const width = Math.max(...images.map((i) => i.width));
      const height = images.reduce((sum, i) => sum + i.height, 0);
      const full = document.createElement('canvas');
      full.width = width;
      full.height = height;
      let y = 0;
      for (const image of images) {
        full.getContext('2d')!.drawImage(image, 0, y);
        y += image.height;
      }
      const files = [width / 2, width].map((w) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = Math.round((height * w) / width);
        const context = canvas.getContext('2d')!;
        context.imageSmoothingQuality = 'high';
        context.drawImage(full, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL('image/webp', quality);
        if (!url.startsWith('data:image/webp')) throw new Error('El navegador no codifica WebP.');
        return { width: w, data: url.slice(url.indexOf(',') + 1) };
      });
      return { width: width / 2, height: Math.round(height / 2), files };
    },
    { parts, quality: QUALITY },
  );
}

test('capturas de la landing', async ({ page, browser }) => {
  mkdirSync(out, { recursive: true });
  const email = uniqueEmail('landing');
  await registerViaUi(page, 'Mateo', email);
  const api = await apiFor(page, email);
  const { endpoint, groupId } = await seed(api);

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  const otherEmail = uniqueEmail('landing-b');
  await registerViaUi(otherPage, 'Valentina', otherEmail);
  const otherApi = await apiFor(otherPage, otherEmail);
  const { token } = await api<{ token: string }>('POST', `/groups/${groupId}/invitation`);
  await otherApi('POST', '/groups/invitations/accept', { token });
  await other.close();
  const { members } = await api<{ members: { id: string }[] }>('GET', `/groups/${groupId}`);
  for (const [member, description, amount, currency] of [
    [members[0]!, 'Cabaña por tres noches', '240000', 'ARS'],
    [members[1]!, 'Excursión al cerro', '90', 'USD'],
  ] as const) {
    await api('POST', `/groups/${groupId}/expenses`, {
      description,
      amount,
      currency,
      date: day(0),
      paidByMemberId: member.id,
      participantIds: members.map((m) => m.id),
    });
  }

  const sizes: Record<string, { width: number; height: number }> = {};
  const save = async (name: string, theme: string, parts: string[]) => {
    const { width, height, files } = await encode(page, parts);
    const known = sizes[name];
    if (known) expect({ width, height }, `${name}: claro y oscuro miden igual`).toEqual(known);
    sizes[name] = { width, height };
    for (const file of files) {
      writeFileSync(`${out}/${name}-${theme}-${file.width}.webp`, file.data, 'base64');
    }
  };
  const open = async (path: string, ready: string) => {
    await page.goto(path);
    await expect(page.getByRole('main').getByText(ready).first()).toBeVisible();
    await expect(page.getByRole('status')).toHaveCount(0);
  };
  const main = page.getByRole('main');
  /** El botón principal que queda arriba asoma su sombra dentro del aire del recorte. */
  const hidePrimary = () =>
    main
      .locator('.stock-primary')
      .evaluateAll((els) => els.forEach((el) => el.setAttribute('data-capture-hidden', '')));

  for (const theme of ['light', 'dark'] as const) {
    await api('PATCH', '/users/me', { theme });

    // El inicio, como se ve en un celular angosto: desde arriba hasta lo primero de Hoy.
    await page.setViewportSize({ width: 360, height: 900 });
    await open('/', 'Hola, Mateo');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const first = page
      .getByRole('region', { name: 'Hoy' })
      .getByRole('listitem')
      .filter({ hasText: 'Llamar al médico' });
    const box = (await first.boundingBox())!;
    await save('inicio', theme, [
      await grab(page, { x: 0, y: 0, width: 360, height: Math.round(box.y + box.height + PAD) }),
    ]);
    await page.setViewportSize({ width: 390, height: 844 });

    await open('/expenses', 'Alquiler');
    const report = page.getByRole('region', { name: 'Resumen del mes' });
    await save('gastos', theme, [await grab(page, await around(report))]);

    await open('/habits', 'Tomar agua');
    await hidePrimary();
    const habits = await around(
      main.getByRole('article', { name: 'Tomar agua' }),
      main.getByRole('article', { name: 'Caminar' }),
    );
    await save('habitos', theme, [await grab(page, habits)]);

    await open('/reminders', 'Llamar al médico');
    await page.getByRole('button', { name: 'Más opciones' }).click();
    await page.getByLabel('Título').fill('Pagar el alquiler');
    await page.getByLabel('Fecha', { exact: true }).fill(day(1));
    await page.getByLabel('Hora', { exact: true }).fill('09:00');
    await page.getByLabel('Se repite').selectOption('monthly');
    const form = main.locator('form').first();
    // Hasta lo que dice del aviso: el resto del formulario no se muestra.
    const whole = await around(form);
    const alert = await around(page.getByText('Te avisamos'));
    await save('recordatorio', theme, [
      await grab(page, { ...whole, height: alert.y + alert.height - whole.y + PAD }),
    ]);

    await open('/groups', 'Viaje a Bariloche');
    await hidePrimary();
    const item = main.getByRole('listitem').filter({ hasText: 'Viaje a Bariloche' });
    const card = await grab(page, await around(item));
    await open(`/groups/${groupId}`, 'Cabaña por tres noches');
    const balances = main.getByRole('region', { name: 'Saldos' });
    await save('grupos', theme, [card, await grab(page, await around(balances))]);

    await open('/splits', 'Dividir gastos');
    for (const [index, [name, amount]] of [
      ['Mateo', '45000'],
      ['Sofi', '15000'],
      ['Juan', '0'],
    ].entries()) {
      await page.getByLabel(`Nombre de la persona ${index + 1}`).fill(name!);
      await page.getByLabel(`Monto de la persona ${index + 1}`).fill(amount!);
    }
    const result = page.getByRole('region', { name: 'Resultado' });
    await save('dividir', theme, [await grab(page, await around(result))]);

    await open('/payments', 'Cómo pagar');
    await page.getByLabel('Efectivo').fill('100000');
    await page.getByLabel('¿Cuánto rinde tu plata').fill('80');
    await page.getByLabel('Cuotas del plan 1').fill('6');
    await page.getByLabel('Cómo cargás el plan 1').selectOption('installment');
    await page.getByLabel('Valor del plan 1').fill('18000');
    const best = page
      .getByRole('list', { name: 'Opciones ordenadas' })
      .getByRole('listitem')
      .first();
    const option = await around(best);
    const panel = await around(result);
    await save('como-pagar', theme, [
      await grab(page, { ...option, x: panel.x, width: panel.width }),
    ]);
  }

  await api('DELETE', '/notifications/subscriptions', { endpoint });
  writeFileSync(
    manifest,
    [
      '// Generado por `pnpm landing:captures` (e2e/visual/landing.capture.ts): no editar a mano.',
      'export const CAPTURES = {',
      ...Object.entries(sizes).map(
        ([name, { width, height }]) =>
          `  ${name.includes('-') ? `'${name}'` : name}: { width: ${width}, height: ${height} },`,
      ),
      '} as const;',
      '',
    ].join('\n'),
  );
});
