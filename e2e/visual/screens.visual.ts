import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { lowContrast } from '../contrast';
import { apiFor, registerViaUi, uniqueEmail, type Api } from '../helpers';

// Capturas de las pantallas principales con datos, en claro y oscuro, en
// visual-output/<proyecto>/<tema>/. Junto a ellas, audit.txt: desborde horizontal, objetivos de
// menos de 44 px, textos recortados y contraste bajo. No falla por lo que encuentra: se mira.

const day = (offset: number) =>
  new Intl.DateTimeFormat('en-CA').format(new Date(Date.now() + offset * 86_400_000));

async function seed(api: Api): Promise<{ groupId: string; endpoint: string }> {
  for (const [name, color, icon, done] of [
    ['Tomar agua', '#2576a6', 'droplet', [0, 1, 2, 3]],
    ['Leer 20 minutos antes de dormir', '#565cb0', 'book-open', [1, 2]],
    ['Caminar', '#2b7a4b', 'footprints', [0]],
  ] as const) {
    const habit = await api<{ id: string }>('POST', '/habits', { name, color, icon });
    for (const offset of done) {
      await api('POST', `/habits/${habit.id}/toggle`, { date: day(-offset) });
    }
  }

  const reminderCategories = await api<{ id: string; name: string }[]>(
    'GET',
    '/reminders/categories',
  );
  const categoryId = (name: string) => reminderCategories.find((c) => c.name === name)!.id;
  for (const reminder of [
    { title: 'Llamar al médico para pedir turno', date: day(0), time: '10:00', category: 'Salud' },
    { title: 'Reunión con el equipo', date: day(0), time: '15:30', category: 'Trabajo' },
    { title: 'Regar las plantas', date: day(-3), category: 'Casa', recurrence: 'daily' },
    { title: 'Pagar la luz', date: day(-2), category: 'Pagos' },
    { title: 'Cumpleaños de Sofía', date: day(3), category: 'Personal' },
    { title: 'Renovar el registro de conducir', date: day(12) },
    { title: 'Comprar yerba' },
  ]) {
    const { category, ...body } = reminder;
    await api('POST', '/reminders', {
      ...body,
      ...(category ? { categoryId: categoryId(category) } : {}),
    });
  }

  const categories = await api<{ id: string; name: string }[]>('GET', '/expenses/categories');
  for (const [type, category, amount, description, currency] of [
    ['income', 'Sueldo', '1850000', 'Sueldo', 'ARS'],
    ['expense', 'Alquiler', '420000', 'Alquiler del departamento', 'ARS'],
    ['expense', 'Comida', '38500,50', 'Supermercado', 'ARS'],
    ['expense', 'Suscripciones', '20', 'Suscripción en dólares', 'USD'],
    ['expense', 'Transporte', '12000', 'Carga de SUBE', 'ARS'],
  ] as const) {
    await api('POST', '/expenses/transactions', {
      type,
      amount: amount.replace(',', '.'),
      currency,
      description,
      categoryId: categories.find((c) => c.name === category)!.id,
      occurredAt: day(0),
    });
  }

  const group = await api<{ id: string }>('POST', '/groups', { name: 'Viaje a Bariloche' });
  const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${randomBytes(12).toString('hex')}`;
  await api('POST', '/notifications/subscriptions', {
    endpoint,
    keys: {
      p256dh: randomBytes(65).toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
  });
  return { groupId: group.id, endpoint };
}

/** Problemas medibles de la pantalla actual. */
async function measure(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const name = (el: Element) =>
      (el.getAttribute('aria-label') || el.textContent || el.getAttribute('type') || el.tagName)
        .trim()
        .slice(0, 40);
    if (document.documentElement.scrollWidth > window.innerWidth) {
      found.push(`desborde horizontal: ${document.documentElement.scrollWidth}px`);
    }
    const controls = 'a[href], button, input, select, textarea, [role="switch"], [role="checkbox"]';
    for (const el of document.querySelectorAll(controls)) {
      // Un radio o checkbox nativo se toca en su etiqueta.
      const target = el.matches('input[type="radio"], input[type="checkbox"]')
        ? (el.closest('label') ?? el)
        : el;
      const box = target.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) continue;
      if (getComputedStyle(el).display === 'inline' && el.closest('p')) continue;
      if (box.width < 43.5 || box.height < 43.5) {
        found.push(`menos de 44px: ${name(el)} ${Math.round(box.width)}×${Math.round(box.height)}`);
      }
    }
    for (const el of document.body.querySelectorAll('*')) {
      const style = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      if (box.width <= 1 || style.overflowX !== 'hidden') continue;
      if (el.scrollWidth > el.clientWidth + 1) found.push(`recortado: ${name(el)}`);
    }
    return found;
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`capturas ${theme}`, async ({ page, browser }, testInfo) => {
    const folder = fileURLToPath(
      new URL(`../../visual-output/${testInfo.project.name}/${theme}/`, import.meta.url),
    );
    const audit: string[] = [];
    let index = 0;
    const shot = async (label: string, fullPage = true) => {
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByRole('status')).toHaveCount(0);
      const contrast = await lowContrast(page, theme);
      // Las diferidas y las que cambian con el tema (landing) tienen que estar antes de capturar.
      await page.evaluate(() =>
        Promise.all(
          Array.from(document.images, (image) => {
            image.loading = 'eager';
            return image.decode().catch(() => {});
          }),
        ),
      );
      const file = `${String(++index).padStart(2, '0')}-${label}`;
      await page.screenshot({ path: `${folder}${file}.png`, fullPage, animations: 'disabled' });
      audit.push(...[...(await measure(page)), ...contrast].map((line) => `${file}: ${line}`));
    };
    const open = async (path: string, ready: string) => {
      await page.goto(path);
      await expect(page.getByRole('main').getByText(ready).first()).toBeVisible();
    };

    await open('/', 'Tu plata');
    await shot('landing');
    await open('/login', 'Iniciar sesión');
    await shot('login');

    const email = uniqueEmail('visual');
    await registerViaUi(page, 'Mateo', email);
    const api = await apiFor(page, email);
    await api('PATCH', '/users/me', { theme });
    const { groupId, endpoint } = await seed(api);

    // Otra persona en el grupo, con un gasto de cada una.
    const other = await browser.newContext();
    const otherEmail = uniqueEmail('visual-b');
    const otherPage = await other.newPage();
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

    await open('/', 'Hola, Mateo');
    await shot('hub');
    await open('/expenses', 'Supermercado');
    await shot('gastos');
    await page.getByRole('button', { name: 'Nuevo movimiento' }).click();
    await page.getByLabel('Moneda').selectOption('USD');
    await page.getByLabel('Monto').fill('20');
    await shot('gastos-form');
    await open('/expenses/categories', 'Alquiler');
    await shot('gastos-categorias');
    await open('/habits', 'Tomar agua');
    await shot('habitos');
    await page.getByRole('button', { name: 'Nuevo hábito' }).click();
    await shot('habitos-form');
    await open('/reminders', 'Comprar yerba');
    await shot('recordatorios');
    await page.getByRole('button', { name: 'Más opciones' }).click();
    await page.getByLabel('Fecha', { exact: true }).fill(day(1));
    await page.getByLabel('Hora', { exact: true }).fill('09:00');
    await page.getByLabel('Se repite').selectOption('weekly');
    await shot('recordatorios-form');
    await open('/reminders?vista=mes', 'Agregar para este día');
    await shot('calendario-mes');
    await open('/reminders?vista=semana', 'Agregar para este día');
    await shot('calendario-semana');
    await open('/reminders/categories', 'Personal');
    await shot('recordatorios-categorias');
    await open('/groups', 'Viaje a Bariloche');
    await shot('grupos');
    await open(`/groups/${groupId}`, 'Cabaña por tres noches');
    await shot('grupo-detalle');
    await page.getByRole('button', { name: 'Agregar gasto' }).click();
    await shot('grupo-form');
    await open('/profile', 'Dispositivos con avisos');
    await shot('perfil');
    await open('/modules', 'Grupos');
    await shot('modulos');
    if (testInfo.project.name !== 'desktop') {
      await page.getByRole('button', { name: 'Abrir menú' }).click();
      await shot('menu', false);
    }

    await api('DELETE', '/notifications/subscriptions', { endpoint });
    writeFileSync(`${folder}audit.txt`, `${audit.join('\n')}\n`);
  });
}
